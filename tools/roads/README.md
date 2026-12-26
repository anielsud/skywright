# Road rebuild harness (#603 step 1)

The regression harness for rebuilding a place's roads and tunnels on measured data (#603; findings and design in #599).
It changes no roads. Every later step is measured against it, so fixing one place can't quietly break another.

## Working model

1. **Every problem becomes a case first.** A viewer pin, bug report or finding becomes an entry in
   `tools/roads/cases/<place>.json`: a spot plus a property that must hold there. Cases are never deleted, so a fixed
   problem stays checked.
2. **Bad data or wrong method?**
   - **Bad data** (one-off: an untagged tunnel, a mislabelled bridge, a DEM artefact): add an entry to the place's
     corrections (`assets/real/<place>/roads.json`). It can only act on its own stretch of road.
   - **Wrong method** (a whole category): a code change. It affects everywhere, so it needs a change report.
3. **Change report.** The bake is deterministic, so the chunks whose files changed are exactly the chunks a change
   touched. The rule: the target improves, and everything else stays the same or gets better. A chunk that got worse
   means the fix is too broad. Narrow it; don't accept the regression.
4. **Four gates, all required:** the bake-time validators, the scorecard (no stratum worse), the case list, and
   before/after shots of the test spots.
5. **Ship behind the per-place switch** (`"measured"` in `roads.json`).

## The pieces

| file | what |
|---|---|
| `score.mjs` | the scorecard: #599's stratified sample + dense metrics for the test areas + the cases, as JSON and a table |
| `cases.mjs` | the case checker, and viewer pins -> draft cases |
| `cases/<place>.json` | the place's test areas and case list (committed) |
| `report.mjs` | the change report between two bakes |
| `metrics.mjs` | the per-station measures shared by all of these |
| `world.mjs` | a World on the working tree's bake or another (a git revision or a directory) |
| `place.mjs` | reads `assets/real/<place>/roads.json` (the switch and the corrections) |
| `dem_fetch.py` | fetches the 1 m DEM truth into the local cache |
| `structures.py` | the place's mapped structures (`assets/real/<place>/structures.json`): each tunnel way's OSM tag, each mapped portal's measured roadbed |
| `../bake/dem.mjs` | reads the DEM cache in the game's frame (shared with the bakes) |

All Node commands run from the repo root with `node --import ./tools/test/node/setup.mjs ...`. Building the NYC World
takes about 5 s.

### Truth: the 1 m DEM

USGS 3DEP 1 m bare earth (NYC's 2017 LiDAR; 3DEP alone in NJ). It is cached locally in the **main checkout's**
`.cache/dem/<place>/truth/`, which every worktree shares, and only `dem_fetch.py` writes (`SKY_DEM_CACHE=dir` overrides it). It is never committed. The
cache holds mosaics over areas and a pack of 50 m windows round single stations; `tools/bake/dem.mjs` documents the
format.

Ask the 3DEP server for pixels that are **square in degrees**. Otherwise it widens the box it returns, about its
centre, to make them square, and the rows come back stretched 1.32× north–south at NYC. The #599 prototype's
mosaics were stretched this way, and were metres off away from their centres. `dem_fetch.py` asks for square
pixels; its mosaics and windows agree with each other, and with step 2's tiles, to a few mm (median).

    python3 tools/roads/dem_fetch.py nyc mosaic gwb -11600 -4100 -9900 -2400   # a 1 m mosaic over a game-frame box
    python3 tools/roads/dem_fetch.py nyc windows stations.json                 # 50 m windows round [[x, z], ...]

The scorecard fetches any sample stations it lacks by itself, once. `windows` asks 4 at a time (polite to the public
server), cuts a stalled request at 40 s and retries it with backoff (5 tries), and saves the pack every 24 windows, so a
stopped run resumes where it left off; it exits 1 if any window failed (run it again). As of 2026-12-08 (#603 step 4b)
the NYC cache holds mosaics for the four test areas and windows for every sample station (the last 391 took 5.6 min). A place with no cache still scores; only the height
measures are missing.

### Scorecard

    node --import ./tools/test/node/setup.mjs tools/roads/score.mjs nyc [--bake REV|DIR] [--out FILE]

The output is `reports/roads/score-nyc.json` (gitignored) plus a table. It runs in about 60 s, most of it meshing the
chunks the sample lands in. The sections:

- **Stratified sample:** road class (street / main / highway) × stratum (flat, sloped, waterfront, junction, ramp,
  portal, elevated, tunnel). The sample uses at most 30 stations per stratum, and the seed is fixed, so the same
  network gives the same 646 stations. For each stratum it reports:
  - its population;
  - the game's cross-slope >4%, and the measured ground's;
  - "bank on level": game cross-slope >4% where the real roadbed is under 2%;
  - centre height vs the DEM (median / p90 / share >1 m);
  - steps >0.5 m;
  - the traffic car minus its deck.
- **Test areas:** every 10 m of every street, main road and highway in each area listed in `cases/<place>.json`.
- **Cases:** the case list.

The output is deterministic, so any difference between two runs is real.

`--compare FILE` lists every stratum and area measure that got worse or better against another scorecard, plus any
case that flipped. With the place's switch on, anything worse exits 1; this is gate 2, "no stratum worse".
`tools/roads/baseline/nyc.json` is NYC before the rebuild (main 1.394.0, 2026-12-07); its numbers are in #603. Use `--bake HEAD~3` or `--bake DIR` to score
another bake with today's code.

### Cases

    node --import ./tools/test/node/setup.mjs tools/roads/cases.mjs nyc [--bake REV|DIR] [--only id,id]   # ~6 s
    node tools/roads/cases.mjs pins nyc [--pins FILE] [--append]       # .viewer/pins.jsonl -> draft cases

A case looks like this:

    { "id", "x", "z", "property", "threshold", "r" (m, default 15), "roads" (classes), "note", "source" }

Each property is measured on the stations every 2 m along the chosen roads within `r` of the spot:

- `cross_slope_max`: the drawn carriageway's largest cross-slope;
- `height_vs_dem_max`: the largest |drawn surface − DEM| at grade;
- `no_step`: the largest jump between 1 m samples along the centre;
- `traffic_on_deck`: the largest |car − deck| (in a tube, the deck is the tube's floor). Elsewhere the deck is the
  surface under the car: the higher of a deck (`World.groundAt`) and the layout's surface, either no more than 0.5 m
  over the car. Before step 5 the deck was looked for up to 4.5 m over the network's height, so at a stacked interchange
  it was often a deck over the road the car was on;
- `portal_near`: the distance from the spot, which is a *mapped* portal (the end of an OSM `tunnel` way), to the
  nearest end of a game tube;
- `structure`: the nearest station's structure (`tunnel` / `bridge` / `grade`).
- `uv_seam_max` (#603 step 3b): the largest jump in the markings' along coordinate (m, folded into the 9 m dash period)
  where a road within `r` crosses a chunk's edge (both chunks' stored stretches) or runs on into the next way, end to end
  and in line, outside a junction's circle (no dashes are painted inside it);
- `gore_present` (#603 step 3b): how many gores (`src/layout/outline.js` `gores`) have their tip within `r`; passes at
  `threshold` or more.
- `kerb_off_max` (#608): the largest |pavement − carriageway edge − 0.15| beside the roads within `r` (physics, as the
  scorecard's kerb measure);
- `wall_len` / `wall_present` (#608): metres of retaining wall (`walls.js`, the fine mesh) within `r`: at most `threshold`
  where none should stand (an expressway at grade), at least `threshold` where a real one must stay (a trench's side).

The checker reports pass and fail for every case. It exits non-zero only when the place's switch is on.

Draft cases from pins guess the property from the pin's note. Check the property and threshold, then drop `"draft"`.
Cases seeded from #599 that fail today are the targets of steps 2–4. Cases that pass today guard against regressions.

### Corrections and the per-place switch: `assets/real/<place>/roads.json`

    { "measured": false,
      "corrections": [ { "id": "...", "from": [x, z], "to": [x, z], "kind": "highway", "set": "tunnel|bridge|grade",
                         "note": "...", "source": "..." } ] }

- **`measured`** is the per-place switch. It is the place's data, not a URL param, and it is off everywhere now.
  - Later steps turn the measured-data roads on with it.
  - The harness's gates are enforced only while it is on.
  - A missing file means off.
  - It also switches the measured ground (step 2): `tools/realworld/demground.py <place>` bakes the 1 m DEM into the
    place's `hi.bin.gz`, `fine.bin.gz`, `meta.json` and `city.bin.gz` when it is on, and restores today's files byte for
    byte when it is off (`tools/test/bakekeys.js` checks which).
  - It also switches the measured roads (step 3): the layout bake (`tools/bake/layout.mjs`, `bakeLayout` `opts.measured`)
    pulls each street's, main road's and highway's profile to the median of the measured ground across its carriageway
    (smoothed within the grade and vertical-curve limits as before), and stores the place's chunks with `wj` (format.js):
    their junctions are no tilted planes but the arms' own level surfaces blended (rules.js `warp`). Since step 4 no
    junction keeps its plane (`jp` stays empty).
  - It also switches merges and surfaces (step 3b):
    - **Gores:** where two one-way main roads or highways leave one node at grade within 25° of each other (a dual
      carriageway parting, a slip road leaving or joining), the wedge between them, from the nose's tip until the
      carriageways are 2.5 m apart (30 m at most), is tarmac with a painted gore: edge lines and chevrons
      (`outline.js` `gores`, `mesh.js` `GORE`, `runtime.js` `roadMat`). It is no longer a kerb's point between two outlines.
    - **Continuous markings:** each road's along coordinate continues along the chain of ways it runs on into, end to end
      and in line, and across chunk edges (`bake.js` `chainAt`, the chunk header's `su`). Before this, it restarted at 0 at
      every way's end and every chunk's edge, so the dashes and the pavement's slabs jumped there.
      A chain of ways that closes into a loop restarts at a way starting in a junction's circle, where no dashes are
      painted; chains have no length cap (#608: the cap of 400 ways restarted long chains mid-road).
    - **Gores at two-way forks** (#608): a two-way main road or highway forking at a shallow angle gets a gore too, but only
      where a third road ends at the node running on against both (the stem they part from), so an acute street corner
      keeps its kerb (`outline.js` `gores`, `GORE_STEM`).
    - **Pavements between roads at different heights** (#608, `rules.js` `blendedIn`): a pavement's outer edge is its own
      road's (`EDGE_CE`; before, a frontage road's edge was blended metres down into the trench beside it). Off every
      carriageway, where two or more footprints cover a point (a median, a pavement between parallel roads, a junction's
      corner), each road keeps its own height by its kerb and the surface slopes between (inverse distance, `PAVE_P`), with
      points a metre in from each kerb (`mesh.js` `FLAT_IN`). A step (the seam) is kept only where that slope would be
      steeper than `PAVE_SLOPE` (1:6.7) across, carriageway edge to carriageway edge.
    - **At-grade walls** (#608, `rules.js` `hwLot`): a city lot beside an expressway at grade, where the measured ground at
      the edge is within `LOT_AGREE` of the road and no steeper than `LOT_SLOPE` from it, blends to the expressway's edge,
      so `walls.js` stands no wall there. In a trench or beside a deck the measured ground is off the road and the wall stays.
  - It also switches the structures to the data (step 4): `demground.py` names `structures.json` in `meta.json`, so
    the network bake (`tools/bake/network.mjs`, key `netData`) reads it:
    - **Tunnels** are where OpenStreetMap tags them `tunnel=yes` (or `culvert`). A building passage, or a way on a
      negative layer with no tunnel tag, is a road at grade (`realworld.js` `network`).
    - Every mapped tunnel is a tube from portal to portal (`netGrade.js`), not where 8 m of cover on the 13.7 m grid
      says. Each **mapped portal** is pinned at the measured roadbed just outside it: the 25th percentile of the 1 m DEM
      3–12 m out along the approach, across the carriageway (`structures.py`), held over the water level, except in a
      cut on dry land (step 4b, `netGrade.js` `PORTAL_DRY`): where the ground within 40 m either side of the approach
      rises over the water, the portal stays at its measured roadbed under the sea level (the Battery Park Underpass's and
      the Brooklyn-Battery Tunnel's walled troughs, ~3 m under it), and the open cut a moved mouth leaves (`dryCut`) is
      held no higher than that.
    - Inside, the dive (`tubes.js` `diveTubes`) keeps one grade under the ground and the water, with `DATA_SLACK`
      (3 m) of the layout's fill (`rules.js` `FILL_MAX_DATA`) allowed on land: the measured ground is smoothed, so a
      headwall's cliff comes out a slope. The first `DATA_ZONE` (25 m) in from a mapped portal is a tube whatever its
      twin does; the headwall is moved in only as far as the ground (with that fill) reaches its lintel.
    - **The lip's rim** (step 4b, `mesh.js` `rimOut`): a point of a portal's opening's rim that a paved surface shares (a
      pavement, verge or rail bed running up to the headwall) takes the lip's height, the ground's held within the
      headwall, wherever the paved height would leave the opening's edge outside what covers it (under the lintel
      behind the mouth, over the headwall's top beside it). Before, those points kept the pavement's height, metres
      under the lintel: 25 of NYC's portal-gap fallbacks.
    - **Decks, one smooth profile each** (step 4c, `tubes.js` `smoothDecks`, in place of step 4's `deckEnvelope`, whose local
      raises falling off at the ramp grade left humps of 0.01-0.03 /m curvature). Each deck (its runs joined end to end at one
      level) and its twin carriageway's (opposite one-ways side by side on one OSM layer) are fitted as one least-squares curve,
      its bending (squared curvature; `DK_LEN` by class) against:
      - the LiDAR's deck surface where the survey measured it (`structures.json` `decks`, `tools/roads/dsm_decks.py`, read as
        `deckM` in `realworld.js`), faded out within `DK_SPAN` of a suspended span (a landmark's baked deck, which stays put);
      - at an outer end a road on the ground goes on from: the measured roadbed out along the approach, unless the survey
        measured the deck within `DK_END_NEAR` m of the end, or further along beyond `DK_END_G` of it (then the deck carries on
        as measured and the approach ramps to it in the layout's solve);
      - its twin's surface beside it.

      It is held at or over what it clears (an active set: held stations let go when the fit would lift them): every way
      crossing under it at its measured roadbed (not lowered), a road along it under its carriageway, a lower layer's deck
      (fitted first), and each open railway under it, over its bed's floor (the lowest of the natural ground across it) by 4.8 m,
      `DECK_DEPTH` and 0.3 m. Where the survey measured the deck (within `DK_END_NEAR` m along it) those bounds go only up to it
      (the bare earth under a bridge is filled in, so the floors there read high). A deck OSM splits at the bed's edge is
      carried on over the bed (`rails.js` `decksOverRails`), and fitted over the tracks.
    - **Deck ends and the bounds** (step 4c): an end a road on the ground goes on from (no survey within `DK_END_NEAR` m) is held at
      that road's measured roadbed, and the clearance bounds are capped at what the deck can climb from its held ends (`DK_G`: 5%
      highway, 7% main, 10% street) and from the survey's stations. LiDAR stations are checked against the others' lower median within
      `DK_MED` m (a roof, a tower, a truck), and one more than `DK_OFF_NEAR` m off the network's deck is kept only under `DK_OFF_HIGH` m
      over the ground (the Helmsley Building's roof over the Park Ave viaduct is not). A suspended span the survey measured (the GWB's,
      20 m under the LiDAR in bake.py's profile) is fitted too, its towers and cables on the drawn deck; a lower level the survey can't
      see is held `DK_STACK` m under the one over it. Decks are tied only on one OSM layer.
    - **Ramps as wide as their lanes** (`realworld.js`): a one-way highway-class way (a motorway's or trunk's ramp) with 1-2 lanes and
      no OSM width is lanes x 3.5 m + 1 m, not its class's 10.5 m (bake.py `HWIDTH`); a ramp with no lanes tag takes them from the ramp
      way it runs on from. The 10.5 m ramp overlapped the carriageways beside it at a diverge, so one strip stood on two levels (-7,-9).
    - **Level splits** (`bake.js`): a junction's members are only stations at its level (`JN_LEVEL`); a pavement doesn't reach a
      carriageway more than `PAVE_LEVEL` m above or below it (a street at a trench's edge over the ramp in it, -15,-9); a road's stations
      under a deck take their roadbed from its own stations either side (the bare earth is filled in under the deck).
    - **A city's lots stand on the ground** (`rules.js` `lot`, switch on only): a lot takes its height from the nearest streets on the
      ground, never a deck's or a tube's. A lot 30 m from a street bridge stood at the bridge's height; with the bridge lowered onto the
      LiDAR, the hillside by the ramp beside it fell 3 m (8,20).
      Known limitation: the lot model flattens a hillside between streets to their level. By the ramp at 8,20 the lots stand about
      4 m under the LiDAR's slope (41 to 37 m); not fixed here.
    - **Deck profiles bend through each node's true neighbours** (`tubes.js` `smoothDecks`): the bending term's chord uses the real
      distances, and only its weight is floored at `DK_LMIN`. A node 0.1 m from a deck's end had stood 0.24 m over it, on a line
      through a point 4 m away (the Cross Bronx ramp's end).
    - **Runtime, switch on only** (`roads.js`): physics (`roadSurface`) keeps only the deck and tube stretches of a road the baked
      layout draws (the whole road's surface stood up to a metre over the layout's tarmac past a deck's end); a deck's parapet is left
      open where a road joins it from the side; no terminus box where a deck ends inside a carriageway at its level (a diverge's gore);
      no physics point within 1 m of a deck stretch's end (`END_MIN`: a 0.1 m last segment left the one before it a joint, whose round
      end put a 5 m disc of deck out over the approach, cars 0.47 m under it at the Cross Bronx).
    - **Nothing under a deck is lowered to clear it** (`bake.js` `deckCeil` with the switch on: the deck rises; the stations it
      would have lowered are counted as `deckCeil.short`). A railway deck clears a road under it at the road's measured roadbed
      (`deckProfiles`).
    - **Railways on their cut's floor** (`bake.js` `roadbedMedian`): each station's target is the lowest of the natural
      ground across its bed (not a blurred mean), then no higher than the floor along its line allows at `FLOOR_G` (1%): the
      bare earth under a street bridge over the cut is filled in. A track beside another track's tube is not held over it
      (`crownFloor`). The Harlem Line at Concourse Village: LiDAR ground points (ASPRS class 2) put the cut's floor at
      6.2-6.9 m, the 1 m DEM at 6.4-7.7 m away from the bridges; the 2 m tiles' 3.8 m was wrong.
    - **Covered railways at depth** (`bake.js` `coveredFloors`): a railway OSM maps in a tunnel (`tunnel=yes` or a negative
      layer: a covered cut under buildings) runs at the floor of the open track it joins (through the covered ways between),
      a tube all along, its mouths moved in only as far as the ground, with the layout's fill, reaches the lintel (as a mapped
      road tunnel's). Not where the open track it joins meets a railway viaduct (its height is the deck's, not the ground's).
  - It is a separate file, not a field in `meta.json`, because `meta.json` is part of the network bake's key and
    editing it would stale `net.bin.gz` (#372).
  - It also bakes the traffic lanes (step 5, `tools/bake/lanes.mjs`, `src/laneBake.js`): `assets/real/<place>/lanes.bin.gz`
    (NYC: 1.8 MB), and the layout's `index.json` says `"lanes": 1`. Each lane segment off decks and tubes is sampled every
    1 m on the surface its cars drive on: the layout's fine mesh as the game makes it (from the bake's points, on a worker
    per core), or today's roads in a chunk that falls back (`World.groundAt`). A segment from a deck's end onto the ground
    starts at the deck's height and then follows the ground. Points are added where the surface bends more than 2 cm from
    the straight line (Douglas-Peucker), and each lane stores the surface's height at the junction it ends at, for the
    turns through it. The game (`vehicles.js` `bakedLanes`, `LaneGraph.useBaked`) uses the file only when its keys are
    the World's network's (`World.netKey`) and the layout's (`laneBake.js` `layKey`), and its counts are the graph's.
    Then no lane point is lifted onto the layout when a chunk arrives, and no car samples the surface each frame. Until
    the file arrives, and wherever it has nothing, the surface is sampled as before. `all.mjs` runs `lanes.mjs` after each
    place's layout. With the switch off, `lanes.mjs` removes the file. `bakekeys.js` checks its keys and the lane code's
    (`LANE_CODE`). Run it alone after a scoped bake: `node --import ./tools/test/node/setup.mjs tools/bake/lanes.mjs nyc`
    (about 1 min; `--force` bakes it with the switch off, to compare).
- **`corrections`** fix bad source data where it is.
  - Each entry selects the stretch of ONE road between two points; both points must lie within 15 m of that road's
    centre line. `kind` is optional.
  - Each entry sets what that stretch really is.
  - The layout bake (`tools/bake/layout.mjs`, in the solve) reads the file with `fetch`, so it is part of the solve's
    cache key. An edit re-runs the solve, and only the chunks whose bytes change are re-checked and rewritten.
  - The bake checks that every entry matches a road. With the switch on, an entry that doesn't match fails the bake.
  - **Corrections are applied only when the switch is on**, and the stages that use them come in steps 4+. When
    corrections start changing the network, they must also go into the network bake's key (`tools/bake/network.mjs` `netData`).

### Change report

    node --import ./tools/test/node/setup.mjs tools/roads/report.mjs nyc [--base REV|DIR] [--new DIR] \
         [--target ix0..ix1,iz0..iz1 ...] [--allow 'ix,iz;ix,iz'|all] [--json FILE]

- The defaults are `--base HEAD` (what's committed) and `--new` = the working tree.
- The changed chunks are those whose file (named by its bytes' hash) differs, or that now fall back.
- For each changed chunk it reports, before and after:
  - height vs DEM (p90, and the count >1 m off);
  - cross-slopes >4%;
  - steps >0.5 m;
  - traffic >0.5 m off its deck;
  - the cases in it.
- Then it lists every chunk that got WORSE, with a viewer link to its worst station.
- It exits 1 if a chunk outside `--target` got worse and isn't covered by `--allow`.
- Cost: about 11 s for 9 changed chunks (two Worlds in parallel). A full-city change costs more, because every changed
  chunk is meshed on both sides.

### Scoped bakes (the inner loop)

    node tools/bake/scoped.mjs nyc:-18,-9:-18,-8:-18,-7:-17,-9:-17,-8:-17,-7:-16,-9:-16,-8:-16,-7     # warm World: ~15-20 s
    node --import ./tools/test/node/setup.mjs tools/bake/layout.mjs nyc:-18,-9:...                    # cold: ~30 s

**A scoped bake is byte-identical to the full bake** of the same code in its chunks (since #603's bake-speed PR). It
solves only the network about its chunks, held to the committed full bake at the edges:

- **The reference.** Every full bake (`all.mjs`, `layout.mjs nyc:all`) keeps each station's solved height in
  `.cache/bake/<place>/ref/`, in its own checkout and the main checkout (so a PR's full bake, once merged, holds every worktree's scoped bakes on main), named by the layout index it wrote (its mesh key left out, so a restamp keeps it; the newest
  4 kept, ~45 MB each for New York). A scoped bake looks up the one for HEAD's `index.json`, here or in the main
  checkout's `.cache` (where the integrated bakes run). It says which in its log: `held to the full bake <key> (HEAD)`.
  `NOT HELD` means no reference was found: the bake is the old local solve, and chunks near its edge differ from a full
  bake's. One full bake of the base (`all.mjs nyc`, before changing code) makes one.
- **The local solve.** Each way that reaches within `FREE` + 150 m of the chunks is taken whole, so the stations and the
  stored shapes are the full bake's. Stations further than `FREE` m from the chunks are pinned at the reference heights,
  and junctions are held whole or not at all. The relax rounds and the enforce passes run the full bake's counts, because
  they stop on the state of the whole network.
- **`FREE` is 2500 m** (`LAYOUT_FREE=m` to change it). The solve has hard constraints (grade limits, levels, deck pins),
  and it doesn't converge: every enforce runs its 400-pass cap. A difference at the held edge therefore travels a long way
  through them. Measured on the unchanged code, 2026-12-08, against the full bake: with `FREE` at 400 m, heights were up
  to 3.5 m off in Washington Heights. At 1500 m, Washington Heights and Lower Manhattan came out identical, but the GWB
  approaches did not (2 m off). At 2500 m all three test areas came out byte-identical: all 27 chunk files, their fine
  points and `index.json`, so `git status` stays clean. A smaller `FREE` is faster but not exact: use it to look, never to
  judge a change report.
- **Marking chains are held too.** A scoped bake carries the full bake's marking-chain lengths, so a change that moves where runs
  split (a ramp's width moving a junction's circle) shows false `uv_seam_max` failures in a scoped bake. An unheld bake of the same
  areas (`LAYOUT_REF=none`) tells them apart; the full bake settles them (#603 step 4c: the GWB interchange and the Cross Bronx).
- **What a code change shows.** The held edge stays the committed bake's, so a scoped bake shows the change within `FREE` of
  its chunks, against everything else as committed. Compare it straight with what's committed: `report.mjs nyc` (the
  default `--base HEAD`). You don't need a base scoped bake first.
- **Areas.** Chunks more than 2 apart are baked as separate areas, each with its own local solve, on one World. Name
  several test areas in one call and each gets its own solve, not one that covers the city between them.
- **The World** loads the network bake (`net.bin.gz`) when it's keyed to today's network code: ~9 s for New York, not ~24.
  After an edit to `NET_CODE` the network is worked out again (the log says so). `SKY_NETBAKE=0` forces that.
- **The warm server** (`scoped.mjs`): the first call starts one per checkout and place, which builds the World once
  (~3 GB). Each call hands it the bake. The bake's code (`tools/bake`, `tools/roads`, `src/layout`) is loaded fresh for
  each bake, so a rule edit shows at once. An edit to anything else the World was built from (`NET_CODE`, the place's
  data) restarts it, which costs one World build. `node tools/bake/scoped.mjs stop` stops the servers; an idle one stops
  after 30 min.
- **The bake lock** still applies: a scoped bake uses the cores for its checks and ~3 GB of memory.

Loop costs (New York, 3×3, measured 2026-12-08 under load 6-14; before = main 1.394.x):

| | before | after |
|---|---|---|
| scoped 3×3, cold | 62 s (World 24, network 30, solve 1, checks 4, files 2), not a full bake's | ~30 s (World 9, network 3.5, solve ~10, checks 4, files 2), byte-identical |
| scoped 3×3, World warm | – | 15-20 s |
| full NYC: network step | 41 s | 14 s (railWays: pairs of rail tunnels and decks whose boxes are 8 m+ apart skipped, the same result) |

For the full rebake once per PR, compare against `--base HEAD`.

### Keys and restamps

The game itself works nothing out: each stored file has its stamp (key) in its header, `src/stamps.js` says which one the game
was built for, and a file with another, a broken one or none is an error at load that names it. The bakes write that table
(`tools/bake/stamps.mjs --write`); `stamps.mjs --check` says whether every stamp is still today's code's and data's, and
`tools/release.py` won't release if one isn't.

A bake is keyed to the code that made it: `net.bin.gz` to `NET_CODE`'s text, the layout index's `mk` to `MESH_CODE`'s, and
`groundmap.png` to the index. `tools/test/bakekeys.js` fails CI on any key that isn't today's. So an edit the outputs never
reach (a branch only taken with the `measured` switch on, a comment, a refactor) stales every place, switch off too. It
used to need the all-places rebake (10-13 min quiet, up to 76 min under load) only to restamp the keys. Now:

    node --import ./tools/test/node/setup.mjs tools/bake/restamp.mjs [place ...]    # --dry: check only

For each place whose keys aren't today's, it proves the outputs are unchanged and writes the new keys, byte for byte what
a full bake would write:

- **The network** is worked out again in full and compared with `net.bin.gz`, all but the key.
- **The layout** is sampled: held scoped bakes of the place's test areas (`cases/<place>.json`) and 3 more 3×3 areas spread
  over it (`--areas N`). Every chunk file and fine-points file must come out as committed. This needs the reference
  heights (a full bake of the committed layout on this machine or in the main checkout).
- **The fine points** are sampled: 300 more chunks (`--mesh N`; all of a smaller place) meshed with today's `MESH_CODE`.
- **Then the keys:** `net.bin.gz`'s header, the index's `mk`, and `groundmap.png`'s `layout` text. A place with the measured
  roads on gets its `lanes.bin.gz` re-baked. A stale setbacks overlay (`SETBACK_CODE` or `city.bin` changed) isn't
  restamped: that needs `all.mjs`.

Any difference: nothing is restamped, it exits 1, and the place needs its full bake.

**The full all-places bake (`all.mjs --verify`) is still required:**

- when a change is meant to alter a switch-off place's roads;
- when the change touches code the switch-off bake runs (anything not behind the `measured` switch: the sample could miss a
  chunk it changes);
- when `restamp.mjs` finds a difference or has no reference;
- for the integrated bake after merging a batch.

The restamp is for edits that can't reach the switch-off outputs. The CI check is unchanged: a key that isn't today's still
fails.

### Test areas (inner loop) and spots

`cases/nyc.json` `areas`:

| area | chunks | covers |
|---|---|---|
| Washington Heights | -18..-16, -9..-7 | hill junctions, Trans-Manhattan trench |
| Lower Manhattan | -12..-10, 24..26 | Battery underpass, Brooklyn-Battery portal |
| GWB approaches (NJ) | -23..-21, -8..-6 | interchange |

To scoped-bake one (see "Scoped bakes" above):

    node tools/bake/scoped.mjs nyc:-18,-9:-18,-8:...

It takes 15-20 s with a warm World, ~30 s cold. Bake the 3×3 ring, not just one chunk.

Then view it with `python3 tools/viewer/serve.py` and the links in #603.
