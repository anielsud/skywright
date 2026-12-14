# NYC road rebuild: stages, records and locks

Agreed with the owner on 2026-12-13. Supersedes the open-problems list in `net/HANDOFF-2026-12-13.md`. Tracker: #638.

## Principle

Split by what the 2017 scan can see.

- **Open ground** (seen from above, at ground level): heights from the DEM, materials from the city's outlines. No road
  model decides geometry.
- **Visible decks**: one surface per structure, from the scan's deck points.
- **Hidden roads** (under a deck, in a tunnel, built after the scan): authored. A few height pins per road, eased between.

Centimetre accuracy is not a goal. Tolerances of about 10 cm are fine.

## Stages

Each stage reads only the locked output of the stages above it and writes a file the stage browser can show.

| # | Stage | Decides | Unit |
|---|---|---|---|
| 0 | Sources | What data we have, dated and aligned | tile (raster), city (vector) |
| 1 | Observed | What the scan saw: ground height, deck tops, where it saw nothing | tile |
| 2 | Network | Which roads exist, how they chain and connect, each one's level | road |
| 3 | Heights | One height profile per road: measured, eased or pinned | road |
| 4 | Plan shape | Centre line, width, kerbs, lane placement, merges, gores, junction areas | road |
| 5 | Ground surfaces | The tile's whole ground: roadbed, junctions, medians, sidewalks, lots, terrain | tile |
| 6 | Structures | Decks, walls, portals, piers, parapets | structure |
| 7 | Lanes and markings | Lane lines, stop bars, crosswalks, traffic paths | road, then tile |
| 8 | Game export | Chunk files, detail levels, physics | tile |
| 9 | In game | Gates, shots, tablet check | place |

## Phases (the same for every stage)

1. **Define**: inputs, output file, the checks that say what "right" means.
2. **Build** on the easy area (B).
3. **View** in the stage browser.
4. **Sweep** the tile classes: plain grid, boulevard with medians, viaduct crossing, stacked interchange, tunnel portal.
5. **Accept and lock.**

## Order of work

1. Stages 0-4 citywide, as whole-road records. Lock stage 2 citywide, then 3, then 4.
2. Then tile work, stages 5-9.

Scope is the five boroughs. New Jersey stays on today's roads.

## Locking

- A stage's **output data** is what locks. Stage N can lock only when stage N-1 is locked for the same unit.
- Unlocking a stage voids the later locks that depend on it, visibly.
- Units that pass the stage's checks lock automatically. The owner reviews one example per class and every flagged
  exception.
- Locked data is a fixed end for its neighbours: later work treats it as a measurement and cannot move it.
- Anything unresolved at a tile edge (an eased or hidden run, a structure) locks as one group with what it continues into.

## The network record (stages 2-4)

Fields marked **new** were found missing by the area B spike (2026-12-13).

**Per road** (a way belongs to exactly one road; a road never revisits a node)

| Field | Stage | Notes |
|---|---|---|
| id, name, class, OSM ways in order | 2 | |
| one-way, lanes per direction | 2 | **new**; from tags, else CSCL, else a rule; record which |
| level class per stretch: ground, deck, under, tunnel; seen or hidden | 2 | with the stations where each starts and ends |
| height per station, with source: measured, eased, pinned | 3 | open ground reads the DEM; the profile matters on decks and hidden runs |
| centre line and left/right carriageway edge per station | 4 | measured from the city roadbed; cannot be computed on the fly everywhere |
| where the lanes sit across the roadbed (parking side, offset) | 4 | **new** |

**Per junction or join**

| Field | Stage | Notes |
|---|---|---|
| node identity, roads meeting, end-to-end or side join | 2 | |
| which road continues which across a plain join | 2 | **new**; for unbroken lines |
| junction area polygon | 4 | **new**; where paint stops, where stop bars and crosswalks go |

**Per structure**

| Field | Stage | Notes |
|---|---|---|
| footprint polygon | 2 | the bare-earth DEM drops under a deck, so the ground is cut here |
| roads and junctions that ride it, roads under it | 2 | |
| deck top heights, end heights tied to the ground at each end | 3 | **new** (end ties) |
| clearance bound, with every hold reported | 3 | a bound, never a target |

**Per lane** (stage 7 output, built from the above)

| Field | Notes |
|---|---|
| path with heights from its own surface, link to the traffic graph's lane, merge and begin links | **new** |

## Stage 8: whole-tile ground replacement

Owner decision, 2026-12-13. A measured tile replaces the tile's **whole ground**, not a hole cut for the paved part.

Why: the spike dropped measured roads into today's ground in area B. Today's game is more than 0.5 m off the DEM on 9% of
one chunk's roadbed (up to 5 m, around the bridge), so the new roads stood above lots, buildings and deck ends that still
sat at today's heights.

Consequences to settle in stage 8's Define phase:

- Everything that reads ground height takes it from the measured ground: lots and setbacks, buildings, trees, street
  furniture, pedestrians, traffic.
- The seam moves from "road edge against today's ground" to "measured tile against an unmeasured tile". It needs a
  hand-over rule at tile edges.
- Today's rule-built decks and tunnels inside a measured tile either move onto the measured ends or are replaced by stage 6.

## Tools

- Stage browser: `stages/` (`run.sh B C`, `serve.sh`, port 8371). Shows today's scripts; to be relabelled to these stages.
- Citywide sources, network and census: `city/` (census page on port 8372).
- Area B spike: `spike/`.

## Amendments from stage 8's Define phase (2026-12-13, proposed; see `STAGE8-WHOLE-TILE.md`)

Why today's game is off the measured ground near structures: NYC's current measured ground was built from USGS 3DEP
tiles, which have holes around decks wider than the decks; the rebuild uses NOAA's 2017 1 ft bare-earth DEM. Streets near
decks were graded on the holed ground, and the layout rules pull lots and banks toward them.

- **Stages 0-1**: one DEM product for measured tiles (NOAA 2017), fetched as whole tiles, plus a map of where the DEM
  sources disagree.
- **Stage 5**: output covers the whole tile: lot, terrain, rail-bed and water kinds, and kerb and step faces.
- **Stage 6**: adds retaining walls, and which chunks each structure spans.
- **Stage 8** splits in two:
  - **8a, ground input** (data only, non-local): rebuild the game's ground files from the one DEM for the measured chunks
    and the ring round them, then rebake. Every existing consumer follows with no game-code change.
  - **8b, surface export**: a whole-chunk surface file replacing the chunk's fine mesh behind the mesh's own interface.
  - Unit: a measured set of whole chunks plus a ring, with structures at least 40 m clear of its edge.
- **Records**: add a per-tile record (chunk set, DEM product and date, kinds, height grid, faces, neighbour edge heights),
  walls per structure, deck-lane heights per lane.
- **Tools**: the Node World and the bake tools (lanes, setbacks, ground map) do not apply a surface file today.

## Requirement: the map continues cleanly past the baked area (owner, 2026-12-13)

Outside the baked New York area the map must carry on cleanly, with sparser procedural content. The baked area's outer
edge is therefore a designed hand-over, not a cut:

- **Stages 2-4**: a road that leaves the baked area keeps its record up to the edge, with its height, width and lane count
  at the edge stored, so whatever is generated outside can continue it.
- **Stages 5 and 8**: the ground at the outer edge meets the outside ground with no step, by the same hand-over rule used
  between a measured tile and an unmeasured one.
- **Stage 9 check**: fly and drive across the outer edge at named spots; no step, gap, wall or road that ends in nothing.
- The same applies at the inner boundary where the five boroughs meet New Jersey on today's roads.

## Scope (owner, 2026-12-13)

The rebuild covers the five boroughs **inside today's baked area** only. The baked area is not extended: southern Staten
Island and the strip of Queens south of latitude 40.5644 (the OSM cache's edge) stay outside, and that edge is part of the
clean-continuation boundary above.

## Scope, corrected (2026-12-13, measured from the game's data)

"Today's baked area" is the layout extent in `assets/real/nyc/layout/index.json`: 4,665 chunks of 500 m. The earlier
wording in this file ("southern Staten Island and the Queens strip") was wrong. Outside the baked area: **all of Staten
Island**, about 57 km² of southern Brooklyn and about 25 km² of southern Queens. In scope: 549 km² of city land and
8,592 km of road. No roads are drawn outside the baked area today.

- Hand-over crossings: 435 (236 at the baked edge in Brooklyn and Queens; 199 at the city line, mostly Westchester and
  Nassau; 9 to New Jersey from Manhattan, mid-river, needing authored heights).
- In-scope chunks outside the fine ground square have only the coarse far ground (about 117 m spacing; 1,742 km of road,
  mostly north Bronx and east Queens). Stage 8a needs a ground target there.
- Locks at stages 1-2 are on per-sample states and work units, not on whole groups.
- Open policy questions: structures built after the 2017 scan; `covered` roads versus bored tunnels as level classes.

Review queue: `~/.cache/skywright-real/nyc/planimetric/city/queue/queue.md`; map on port 8372.

## Owner decisions on scope and defaults (2026-12-13, later; supersedes "keep to today's baked area")

- **Scope is all five boroughs.** The rest is baked too: all of Staten Island, southern Brooklyn and southern Queens join
  the rebuild. Hand-over crossings are then at the city line only. Extending the game's baked map there (ground, buildings,
  trees, layout chunks) is new game-side work beyond roads; stages 0-4 cover it first.
- **Structures built after the 2017 scan are `decide`**, worked through individually with the other unclear places. No
  default, and no 2021 scan fetch (it did not help on the case explored earlier).
- **Approved defaults** (queue patterns): 1 ground patch away from roads -> NOAA; 2 mixed surfaces -> keep samples on the
  line between measured ends, ease the rest; 4 and 6 street under a structure -> the DEM when it meets both measured ends
  within 0.3 m; 5 short tunnel with both portals measured -> straight slope if <= 150 m and <= 6%; 7 ground patch at a
  road -> NOAA when the scan's ground at the road agrees within 0.3 m; 8 stacked levels -> OSM's level order when slopes
  and clearances are plausible.

## State after the five-borough run (2026-12-13, evening)

- **Scope**: all five boroughs. 101,157 ways chained into 36,915 roads; both chaining rules hold with 0 violations.
  Hand-overs: 253, at the city line only (Westchester 105, Nassau 133, New Jersey 15).
- **Road km by state**: plain ground 10,673.5; seen on structures 387.0; eased 33.2; closed by an approved default 16.9;
  open: hidden 65.5, post-scan 63.3, mixed 8.3, no data 6.0.
- **New game map area** (in the city, outside today's baked area): 231.7 km² of land, 1,140 chunks with land, 2,661.5 km of
  road. It has no game ground, buildings or layout yet.
- **Final open queue**: 1,545 units (1,270 in today's baked area, 275 in the new area); 857 closed by defaults, each
  listed with its rule. Queue: `~/.cache/skywright-real/nyc/planimetric/city/queue/queue.md`.
- **Defaults as tightened by audit** (10 random closures each): default 1 closes on NOAA only where NOAA is continuous
  with its own surroundings (bump or pit under 1 m) - as first approved it failed 6 in 10; defaults 4 and 6 also count the
  steps into the stretch from its measured ends.
- **Ground check**: NOAA against the game's ground (smoothed 3DEP) inside the game's fine-ground square, against raw 3DEP
  outside it; the outside check is the stricter one.
- **Caveat**: "the DEM meets the measured ends" is trivially true where the ends are themselves DEM-sourced (outside the
  point zones). Overpass refuses browser-like User-Agents; use a plain generic one.
- **Owed**: point re-fetch for 7 deck units with no scan points (`zones_ext.py` must start from the current zones).
- **Review tool**: `tools/proto/review/` (port 8375); answers in `tools/proto/review/answers.json`.

## Stage 1 rule: the reading of what is over the road at a hidden stretch's end (2026-12-13, late)

At a tunnel portal, or where a road dives under a deck or a street, the first "measured" samples past the hidden stretch
often read the thing over it (the street over the portal, the headwall, the deck). Example: the Lincoln Tunnel's Manhattan
portal read 9.9 m (the street) where the road is at about -0.9 m, and both ramps starting at that node read it too; the
solver climbed 101% to it. `city/observed.py over_end()` now drops such readings upstream (hidden, reading kept as `h_end`,
flag `over_end`, records in `observed/over_end.json`; review tool: over bit 8, drawn struck through).

Rule, per hidden stretch end, walking up to 25 m outward along the road and across road-end joins: the road's own profile is
the first measured scan sample at least 2 m out with a second one within 1 m + 10% x distance (a line fitted to them, grade
clamped to 10%). A reading before it is dropped when all hold: (a) at least 2 m above that profile; (b) within 1 m of what
the scan reads over the hidden road's last two samples (street ground over a tunnel, deck layers, the over_road reading;
hidden samples tagged ground, under or tunnel only); (c) the road's own surface seen lower at that spot (lowest ground cell,
the deck layer under the top, or 3 class 2/17 points within 3 m, each within 1 m of the profile), or for a ground reading the
DEM at least 2 m below it. The walk stops at the first reading that fails; a sample before a junction drops only if no
branch keeps it.

- **Dropped**: 108 samples at 89 stretch ends (0.54 km): bored-tunnel portals, ground readings, 31 (2 on ramps joined at the
  portal); under a structure, deck readings, 71; under a structure, ground readings, 5; covered, 1.
- **Before -> after**: open units 1,478 -> 1,460 (road units 581 -> 563); open km hidden 76.3 -> 75.4, no data 7.7 -> 7.7,
  mixed 8.2 -> 7.3, post-scan 12.8 -> 12.8. Stretch end > 4 m off a reading 2-8 m further out: 70 places -> 24; both ends
  > 4 m apart and steeper than 8%: 86 -> 55. Open units whose steepest solved grade exceeds 8%: 293 -> 286 (most of the
  dropped readings were already left out of the solve by the review tool's flags). Default 5 closes 9 more short tunnels,
  default 8 6 more stacked places; R0330 (130th Street) and R0867 reopen (their closures rested on a false portal reading).
- **Unit ids**: 1,121 of 1,126 kept, 0 new, 5 retired (wholly resolved). Every saved answer attaches as before.
- **Audit** (10 dropped and 10 kept suspect ends, profile + points): 0 of 10 drops overturned; 1 of 10 kept should have been
  dropped (East New York Avenue: a reading of the wall or street beside the cut, not of the structure over it).
- **Left for the owner**: readings of what is beside the road; false readings of the ground UNDER a deck road (the opposite
  defect); long stretches that read the deck above for more than 25 m; deck-tagged hidden stretches.

## Lane-width policy (owner, 2026-12-13, night; both halves approved)

Trust the measured roadbed width and adjust the lanes (`plan/`, commit 9bf6ebe2c).

- **Too narrow**: drop parking first, then a travel lane, never below one lane per direction. A pinch under 30 m keeps its
  lanes.
- **Too wide**: widen parking to 3.0 m; add parking on a side with none (right first) unless OSM says no parking; add a
  travel lane only where the count came from a rule; the rest is an unmarked margin split between the edges. Margins of
  3.3 m or more are reported (112 km).

## Stage 1 rules: the other false readings at a hidden stretch's end (2026-12-13, night)

`city/observed.py end_fixes()` runs after `over_end()`, with the same walk outward from a hidden stretch's end (25 m, across
road-end joins, a sample on several paths dropped only if no path keeps it) and the same tolerances (2 m step, 1 m match).
Each drop is hidden, its reading kept as `h_fix`, the rule as `end_fix` (records in `observed/end_fix.json`; review tool:
over bits 16-128, drawn struck through, hover names the rule).

- **under_end** (the ground UNDER a road on a deck): a ground reading at the bare earth (within 1 m of the DEM) at least 2 m
  below the road's own deck profile (two consistent deck readings on a deck-tagged sample, within 40 m outward or across the
  stretch), with a scan deck layer at the reading itself within 1 m of that profile. Not when the stretch end is an
  over_end drop, nor when the readings carry on at their own level (the next reading past them, or the first one across the
  stretch when it is nearer their level than the deck's): then they are a ground road of their own.
- **beside_end** (the rim of a cut BESIDE the road): a band-only ground reading at least 2 m above the road's own profile
  further out, with the band's lowest ground cell within 1 m of that profile.
- **over_both** (what is over the road, road seen on both sides; covers deck-tagged stretches and runs up to 60 m): the
  road's own profile on the near side and on the far side of the stretch meet on a line no steeper than 8%; a reading at
  least 2 m above that line AND above each side's profile carried at its own grade, within 1 m of what is over the hidden
  road, is dropped; readings on the line are walked past; a path whose two profiles do not meet keeps its readings.
- **zone_cut_gap**: the zone-cut walk (DEM-only samples past a seen deck become no-data) also starts across 1-2 hidden samples.

- **Dropped**: 78 samples: under_end 14 at 11 stretch ends (0.07 km), beside_end 1 (East New York Avenue), over_both 50 at
  16 ends (0.26 km: Atlantic Avenue and 31st Street and Queens Boulevard under elevated trains, Van Wyck middle deck, ...),
  zone_cut_gap 13 at 2 places (LIE, Henry Hudson Parkway).
- **Before -> after**: open units 1,460 -> 1,453 (road units 563 -> 556); open km hidden 75.4 -> 75.7, no data 7.7 -> 7.7,
  mixed 7.3 -> 7.0, post-scan 12.8 -> 12.8. Stretch end > 4 m off a reading 2-8 m out: 24 -> 19 places; both ends > 4 m apart
  and steeper than 8%: 55 -> 39. Open road units steeper than 8% (today's answers): 285 -> 275. Default 8 closes 4 more
  (R0496, R0697, R0849, R0867); R0264 and R0807 reopen (their default-4 closures rested on a false ground end).
- **Unit ids**: 1,115 of 1,121 kept; 1 new (R1204, split from R0486); 6 retired (R0177, R0341, R0698, R0840, R0846 now
  eased; R0497 merged into R0496). Every saved answer attaches as before.
- **Audit** (10 random drops, 10 random kept suspect ends, profile + points): 0 of 10 drops wrong; 2 of 10 kept should go
  (R0374: two layers over the hidden road; a Kew Gardens ground dip, post-scan). The first version's 38 drop groups were all
  looked at; its faults (readings continuing one side's own profile, ground roads running on under a deck, a clash with
  over_road at Harlem River Drive) set the guards above.
- **Left for the owner**: stacked levels where either level can be the road (R0060 Staten Island Expressway/Verrazzano, Belt
  Parkway R0168, Roosevelt Avenue R0609/R0612, R0455); deck-over-deck readings with no hidden sample (Van Wyck R0743's other
  carriageway); long ground readings under a deck or along a trench rim (BQE R0039, R0070); a likely over_road() miss at
  Harlem River Drive R0571 (the ramp deck dropped as "over the road").

## Stage 1 rule: the reading AT a node where hidden roads meet (2026-12-14)

Owner's report: "Morris Ave is supposed to connect to E 175th" (R0869, Bronx). Both roads end at one node under the Grand
Concourse, both arrive hidden (tunnel-tagged) from about 15.4-16.2 m, and the node's sample read the Concourse (30.69 m), so the
place solved a 72% climb to a false node. over_end() and over_both have no road profile beyond a node where every road ends.
`city/observed.py over_node()` runs after end_fixes() (reading kept as `h_fix`, rule `over_node`, END_FIX code 5, records in
`observed/end_fix.json`; review tool: over bit 256, struck through, hover names the rule; `over` is now uint16).

Rule, per network node where ways meet or a way ends: the node's reading is the nearest sample of a road there within 3 m, with
the readings continuing it (within 1 m) up to 10 m out; any other road seen at the node at another height keeps it. Arms: each
road through the node gives two, each road ending there one, carried across road-end joins (every path must agree). Dropped
when (a) at least one arm arrives hidden and the reading is within 1 m of what the scan reads over a hidden arm's first two
hidden samples (over_end()'s (b)); (b) every arm's own profile (first consistent pair of readings past the node's, within 60 m,
not readings of what is over that arm) stands at least 2 m + 8% x its distance below the reading; an arm with no profile counts
only when it is hidden and the reading matches what is over it; at least one arm has a profile.

- **Dropped**: 5 samples at 3 nodes, all looked at (profile + points), 5 of 5 right: R0869's node (30.69 over ~15.8 m); the
  Lincoln Tunnel's Manhattan helix portal node in R0339 (two ramp starts read 8.77 m, the structure over the portal, with
  every ramp at -1.0 m 5 m away); R0455's ramp from the Queens-Midtown Expressway ending on a ramp of the BQE-LIE interchange
  (33.3 m, the deck above, both ramps at about 25 m).
- **Before -> after**: open units 1,453 -> 1,452 (road units 556 -> 555): R0869 closes by default 5 (short tunnel, both
  portals measured), its node at 15.81 m, 1.55% steepest, 14.1 m under the Concourse; reopened, the review solve gives 15.79 m.
  Open km hidden 75.67 -> 75.63, mixed 7.02 -> 7.00. Stretch end > 4 m off a reading 2-8 m out: 19 -> 19; both ends > 4 m
  apart and steeper than 8%: 39 -> 38. Open units steeper than 8% (today's answers): 272 -> 271. R0455's ramp end drops from
  33.4 m to 25.0 m (warnings 13 -> 8); R0339 moves at most 1 cm (the review tool already left the reading out).
- **Unit ids**: 1,116 of 1,116 kept, 0 new, 0 retired; all 28 saved answers attach as before.
- **Near misses kept** (the rule's guards): readings where one road arrives seen at the reading's own level (Bruckner
  Boulevard, Fordham Road, BQE ramps); nodes with no arm profile at all (LaGuardia terminal arrival roads); one inner node of
  a single way (an FDR-bound ramp under two decks, 36.2 m over ~16 m: a likely over_road() miss, not a node).
- **Root cause, left for stage 2** (`city/levels.py`, not changed here): `w['levels']` rounds interval ends to 0.1 m, so the
  sample at a way's own end (s = L) falls outside its interval: 3,128 way-end samples carry the wrong tag class (deck 1,970,
  under 897, tunnel 261), R0869's node sample among them (tagged ground on a tunnel way). And a way the road runs against its
  node order, after the road's first, loses its road-order end sample (s[0] is dropped in node order): 13,874 ways; Morris
  Avenue stops 5.8 m short of the node. Fixing either changes the sample set (a full observed re-run).
- **East 175th Street "gap"** (east of the node, to way 232489968; Morris Avenue restarting as 232489971): not a missing link.
  OSM and CSCL agree: the lower street (East 175th west of the Concourse, under it, into Morris Avenue south) meets at the node;
  East 175th east and Morris Avenue north start at 31 m on the Concourse's service roads, 15 m higher, and only footways,
  crossings and steps lie between. Citywide (rough, the game's minor-way cache): 55 places in the five boroughs where a named
  road stops and restarts within 150 m with an uncached OSM way joining the two ends: 16 by service ways only (alleys,
  driveways, parking aisles: candidate drivable links), 1 by a service way and a footway, 38 by pedestrian ways only
  (pedestrian streets and plazas).
