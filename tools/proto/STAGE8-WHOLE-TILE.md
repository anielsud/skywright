# Stage 8, Define: whole-tile ground replacement

For the owner, 2026-12-13. Read-and-design only: no game code edited, nothing baked. Plan: `PIPELINE.md` stage 8. Tracker #638.

Each claim says how it was checked:
- **[read]**: from the code, cited as `file` `function`.
- **[probe]**: measured with a read-only Node probe on the committed data (HEAD 3d5376d12) or a numpy script. The method is in the appendix.
- **[inferred]**: reasoned from the above, not measured.

## Recommendation

**Use the hybrid (option c), in two layers:**

1. **Fix the input first.** For the measured tiles and the ring round them, rebuild the measured ground from one DEM, with a filter that keeps walls. Then rebake the layout there. Every existing consumer follows with no game-code change: the network grade, the layout mesh, lots, buildings, the coarse level, the far city and the neighbouring chunks.
2. **Then add a whole-chunk surface file.** In each measured chunk it replaces the whole fine mesh: roads, sidewalks, medians, lots and terrain, plus stage 6's decks and stage 7's paint. It keeps the mesh's interface, so physics, heights, kinds, the workers, rails, trees and the crowd follow for free. Only the bake-time consumers and today's decks need work.

**Why both layers:**
- The first layer alone fixes most of the height gap. It still lets the road model decide kerbs, widths and decks, and the plan's principle says it shouldn't.
- The second layer alone leaves the coarse level, the far city, the network's deck ends and the neighbouring chunks on the wrong ground. You would see those as pops, seams and floating buildings.

**The first step is cheap and tells us how much the second layer must carry.** It is a data-only rebuild of area B's ground, then the probe again.

## Question 1: why today's game is off the DEM near the bridge

**Short answer:** the 4.6 m grid is not the main cause, and neither is the road grading pulling the street down on its own. Three things stack up:

1. **The game's ground was built from a different DEM product.**
   - NYC's "one measured ground" (#604, #606) is USGS 3DEP, fetched from the National Map ImageServer (`tools/realworld/demground.py` `dem_means`, `dem_grid`). It feeds `hi.bin.gz` plus `fine.bin.gz`, which everything reads [read].
   - The spike used NOAA's NYC 2017 topobathy bare-earth DEM at 1 ft (`tools/proto/surface/fetch2017.py`).
   - At this bridge the two disagree by up to 12.7 m. 3DEP has a hole about 30 m wider than the mapped bridge, and the hole takes in the street approach [probe].
2. **Step 7 (#638, commit c57f8e7e9, already in the committed layout) pulls road heights onto the measured surface everywhere except near decks.**
   - The pull is 0 within 10 m of a deck end and fades in over the next 30 m (`tools/bake/surface.mjs` `endW`, END_FREE 10, END_FADE 30) [read].
   - So within 40 m of every deck end, the street keeps the network's profile. That profile was graded on the 3DEP ground with the hole in it (`src/netGrade.js` `gradeReal`, terr = the layout's natural ground; `src/roadgrade.js` `profileRoad`; the bridge-growing rule "until the deck is within ~1.2 m of the ground") [read].
3. **The layout rules then pull lots and banks toward that street** (`src/layout/rules.js` `makeRules`, ground/lot/bank). The 3DEP filter is a lesser fourth cause: a 3×3 median then a Gaussian, σ = 1 cell, on the 4.6 m grid (`demground.py` `main`) [read].

**The named point, East 156th St at (-5745, -2369), chunk -12,-5** [probe]:

| What | Height (m) |
|---|---|
| NOAA 2017 DEM (the spike's "measured") | 13.71 |
| USGS 3DEP tile (what NYC's measured ground was built from) | 7.8 |
| Game's natural ground: hi grid 8.60 + fine residual −0.40 (`rules.js` `naturalGround`) | 8.20 |
| Network road points along E 156th St: x −5761 / −5747 / −5733 (deck starts) / −5720 (on the deck) | 14.84 / 12.09 / 11.39 / 13.40 |
| Natural ground under those points | 11.54 / 8.37 / 7.52 / 7.40 |
| Layout station height there, and the fine mesh the player stands on (tarmac) | 11.53, 11.53 |
| A lot 21 m south (−5745, −2390): game / natural ground / NOAA | 11.66 / 13.69 / 14.1 |

**What the profiles show** [probe]:
- Along x = −5745:
  - NOAA has the street at 13.7 up to z ≈ −2364, then the rail cut at 7.9 to the north.
  - 3DEP is already at 7.6 by z = −2380. Its cut edge is 16 m further south, on the street itself.
- Along z = −2369:
  - NOAA is low only over x −5725 to −5705 (20 m), which matches OSM's bridge flag starting at x −5733.
  - 3DEP is low over x −5755 to −5705 (50 m).
- My reading [inferred]: 3DEP removed more than the deck as "bridge". I have not checked this against imagery.

**The whole chunk, -12,-5, on the city's roadbed polygons** (1 m cells with a NOAA DEM value) [probe]:
- 1,814 of 19,179 cells (9.5%) are more than 0.5 m off. This reproduces the spike's 9%. The median error is 0.08 m and the worst is 4.96 m.
- Sidewalk cells: 12.5% are more than 0.5 m off, worst 8.46 m.

| Distance from a deck or a deck's end | Roadbed cells | > 0.5 m off | Where the two DEMs disagree | Where the game's ground is > 0.5 m off 3DEP (the filter) |
|---|---|---|---|---|
| 0–10 m | 449 | 56% | 215 | 76 |
| 10–40 m | 4,520 | 22% | 346 | 462 |
| 40–80 m | 2,726 | 4.1% | 80 | 52 |
| over 80 m | 11,484 | 4.0% | 0 | 7 |

**Reading the table:**
- **68% of the bad cells are within 40 m of a deck**, which is exactly step 7's fade zone.
- **Nearly all the "over 80 m" cells (458 of 461) are one strip** (x −5824…−5768, z −2244…−2080). It is city roadbed that the mesh draws as ground, banked up about 1.1 m by the rules toward a road 3.6 m above the DEM. Both DEMs agree there, so this is the rules, not the ground.
- **The other three chunks of B are nearly right already.** Roadbed cells over 0.5 m: -12,-6 0.0%, -11,-5 0.0%, -11,-6 5.5%. The -11,-6 errors are one banked strip, about 0.6 m high, with the natural ground correct there.
- The two DEMs agree to 0.5 m on 100% of those three chunks' roadbed, against 95.9% in -12,-5.

**What a better ground would give.** I rebuilt the ground from the NOAA DEM at the game's grid spacing and checked it against the roadbed of -12,-5 [probe; the grid alignment is arbitrary, not the hi grid's]:

| Ground | Roadbed > 0.5 m | p99 | max |
|---|---|---|---|
| Game's natural ground today | 8.1% | 5.79 | 6.28 |
| 4.6 m, today's filter (3×3 median, σ 1 cell) | 3.8% | 1.09 | 3.32 |
| 4.6 m, no filter | 0.5% | 0.27 | 2.26 |
| 2.3 m, no filter | 0.1% | 0.11 | 1.90 |

**What this means for "whole-tile replacement"** [inferred from the above]:
- Away from structures, today's measured ground plus step 7 already put about 96% of the roadbed within 0.5 m. The new surface's main gains there are kerbs, medians and exact outlines, not heights.
- What really has to be replaced:
  1. the **DEM source** for the measured tiles (one product, whole tiles, not the road band);
  2. **everything near structures**: deck approaches, deck ends, the cut walls;
  3. **rule-built lots and banks**.
- Points 1 and 2 also feed the network grade, so fixing the input moves the roads, deck ends, lots and the coarse level together.

## Question 2: everything that reads ground height or ground kind

**One choke point.** Inside a baked layout chunk, almost every run-time reader goes through that chunk's fine mesh `m` (pos, phys, idx, tk) via `mesh.js` `physAt`. World.sampleGrid, groundAt and heightAt all resolve to `Layout.heightAt` or `Layout.ground`. The workers get the same arrays through `Layout.physData` and `ground.js` `addChunk` [read].

The prototype changes `m` in the worker before it is shared (`layoutWork.js` → `surface.js` `applySurface`) [read]. So anything that reads `m` follows a surface file. The gaps are in the bake-time tools and in the readers that use the network or the ground grid instead of the mesh.

Keyed file lists: **NET** = `src/netBake.js` NET_CODE; **MESH** = `src/layout/meshPack.js` MESH_CODE; **SETBACK** = `src/layout/setbacks.js` SETBACK_CODE; **LANE** = `src/laneBake.js` LANE_CODE. Editing one makes the baked files keyed to it stale.

| Consumer | Reads from (function) | Bake or run | Follows a whole-chunk surface today? | What it needs | Key on the code it would touch |
|---|---|---|---|---|---|
| Player physics: plane, car, bike, walker | `world.js` `groundAt`: launch pad, then the prototype's `Layout.deckAt`, then `RoadSurface.q` (today's decks and tubes), then `Layout.ground` (physAt, tk mapped to a surface type), then `waterOver`; `collide.js` `groundUnder`, `groundAtPoint` | run | ground yes; decks no (today's decks come from the network) | today's decks hidden in measured chunks (`roads.js` `roadSurface` `offPieces`, as the prototype's `holeAt` does); measured decks through `deckAt` | none (world.js, roads.js, runtime.js are unkeyed) |
| Height queries: camera, HUD radar altitude, callouts, missions, land starts | `World.sampleGrid` / `heightAt` → `Layout.heightAt` | run | yes | none | none |
| Workers: flora, low city tiles | `ground.js` `sampleGrid`, `layoutAt`, `kindAt` on the shared chunk arrays (`runtime.js` `physData`) | run | yes (applySurface runs in the worker before sharing) | none | none |
| Tall buildings: their ground and setbacks | `setbacks.bin` holds each footprint's lowest and highest ground, from `Layout.heightAt` in the Node World (`tools/bake/setbacks.mjs`). Footprints are cut back from the layout's building lines (`layout/setbacks.js` `chunkLines`: the pavement's outer edge from the runs' rule widths). The game reads the overlay (`realCity.js` tap) | bake | **no**: the Node World's `lazyLayout` (`tools/test/node/world.mjs`) meshes chunks without `sf`, and `layoutKey` ignores `sf` | apply `sf` in the Node World; put `sf` into `layoutKey`; building lines from the measured sidewalk edge | **SETBACK** (`layoutKey` is in layout/setbacks.js) |
| Low buildings | `realBuildings.js` `L.placeY` at the footprint; `cityWork.js` `layoutY` → `Ground.layoutAt` | run | yes | none | none |
| Far city, buildings off the layout | `city.bin` g0/g1 from the measured ground grid (`demground.py` `city_ground`), then `farcity.bin` (`tools/bake/farcity.mjs`) | bake (data) | follows the ground grid, not the mesh | regenerate with the new ground input | data only |
| Trees: street, park, wild | `floraGen.js`: heights from `W.sampleGrid`, skips paved points (`pavedAt`, `kindAt`); `trees.bin` holds positions only | run (worker) | yes | none | none |
| Far canopy | `canopy.bin` from `hi.bin` only (`tools/realworld/canopy.py`) | bake (data) | follows the hi grid | regenerate with the new ground input | data only |
| Street lamps | `roads.js` (around line 396) `Layout.edgeAt`: 1.5 m past the rule kerb of the layout's runs; heights through `placeY` | run | heights yes; positions **no** (rule widths) | `edgeAt` from the surface's kerb kinds in measured chunks | none |
| Traffic signals | `signals.js`: walks `kindAt` to the kerb; `placeY` | run | yes | none | none |
| Signs | `signs.js` `groundY` → `placeY`, `kindAt` | run | yes | none | none |
| Pedestrians | `crowd.js`: `LY.kindAt` (pavement kinds), `LY.heightAt`; `inRoad` comes from the network's segments | run | kinds and heights yes; `inRoad` uses rule geometry | stage 5 kinds mapped to pave/tarmac (the prototype does this, `surface.js` `tkOf`) | none |
| Traffic lanes | `lanes.bin`: each lane point's height baked from the fine mesh (`tools/bake/lanesWork.mjs` meshChunk + physAt, no `sf`); lanes on decks and in tubes keep the network's heights (NONE) | bake | **no**: no `sf`, deck lanes stay at network heights, `layKey` ignores `sf` | apply `sf`; bake deck lanes from the deck sheet; `sf` in `layKey`. Lane x/z stay OSM's until stage 7's lanes v2 | **LANE** (laneBake.js `layKey`, laneGraph.js) |
| Traffic without lanes.bin, parked and loose cars | `vehicles.js`: `graph.surf = placeY`, `pathPoint` heightAt, `groundAt` for loose cars, `sampleGrid` for parked cars | run | yes | none | none |
| Water | `draw.js` `drawBuffers(m, wl)` (the chunk's water); `world.js` `waterOver` (`rawHeight`: the ground grid) | run | mesh: only if the surface has water; physics follows the ground grid | stage 5 water and shore kinds (none in B) | none |
| Coarse ground and the fine-to-coarse fade | the coarse level is `meshChunk(..., 'coarse')` from the layout file and the ground grid, drawn in 4×4 blocks (`runtime.js` `blockMesh`, `fadeStep`); skirts down to today's ground where there's no neighbour (`skirt`) | run | **no**: it is built from the inputs, not the surface | the input fix (hybrid), or a coarse level of the surface | none if inputs change; **MESH** if mesh.js changes |
| Chunk edges with neighbours | edge points stored in each layout file (`format.js` eg) and heights from the rules on both sides; `runtime.js` `edgeH` (sampleGrid) where there is no neighbour | bake + run | not on its own | outer rim = the neighbour's edge points and heights (see question 3) | none |
| Minimap and ground map | `groundmap.png` from each chunk's fine mesh by kind (`tools/bake/groundmap.mjs` meshChunk, no `sf`); its key hashes `index.json` | bake | **no** (the key goes stale, which bakekeys catches, but the tool can't apply `sf`) | apply `sf` | none (groundMapKey) |
| Airport ground | `airportGround.js`: the game's own airfield near the origin | bake + run | n/a | keep measured sets away from the airport box (`world.js` `inAirportBox`) | **NET** |
| Tunnels and tubes | `layout/tubes.js` from the network's tube runs; mesh.js portal lips; `rules.js` `offClamp` (the ground over a tube); `RoadSurface` tube floors | bake + run | no | keep today's tubes and leave the portal lips open in the surface, or keep portal tiles out of the first sets | **NET** (tubes.js, rules.js), **MESH** (mesh.js) |
| Today's road decks | network heights (`roadgrade.js` bridges, `netGrade.js`); drawn by `roads.js` `buildRoadMeshes`; physics `RoadSurface`; the ground kept under the deck (`rules.js` `offClamp`); piers (`bridgeDetail.js` sampleGrid) | bake + run | no | hidden in measured chunks (prototype `holeAt`); stage 6 deck sheets with end ties | none for hiding (roads.js); **NET** to change the network's decks |
| Rails and rail decks | `draw.js` `railBuffers(L, m)`: rails on `physAt` of the mesh, applied after the surface (layoutWork.js); rail decks and piers from the runs and sampleGrid (`runtime.js` `railsFor`) | run (worker) | rails on the ground yes (the surface needs a ballast or bed kind); rail decks no | stage 5 rail bed; stage 6 rail decks | none (draw.js) |
| Retaining walls | `layout/walls.js` from the mesh (`m.walls`), `wallBoxes` for physics | run | the prototype drops them inside the hole; a whole chunk drops them all | stage 6 walls as faces plus collision boxes | **MESH** (walls.js) if wall code changes |
| The network grade itself | `netGrade.js` `gradeReal` on `naturalGround` (the ground grid) → `net.bin.gz` | bake | follows the ground grid | none, if the input is fixed | **NET** for code; `net.bin`'s data key includes `hi.bin` and `fine.bin` bytes (`netBake.js` `netData`) |
| Step 7's measured outlines and heights in the layout format | `tools/bake/surface.mjs` `surfaceHeights`, `surfaceChunks` | bake | n/a | stays: it is what the neighbours and the coarse level show | none (a tool) |

## Question 3: the cheapest sound way to replace a tile's whole ground

| | (a) Change the input | (b) A new per-chunk file supersedes the mesh | (c) Hybrid: (a) over the set and ring, then (b) inside the set |
|---|---|---|---|
| What changes | `hi.bin`/`fine.bin` over the measured set from one DEM with a wall-keeping filter; the layout is rebaked there. Step 7 already carries the roadbed, sidewalk and median outlines in today's format. Optional: stage 3 profiles fed to the grade | measured chunks get a whole-chunk TIN (all kinds, decks, paint). The worker builds `m` from it, so meshChunk is skipped | both |
| Consumers that follow for free | **all of them**, including coarse, far city, canopy, the network grade, deck ends, lanes and setbacks (after their normal rebake) | every run-time reader of `m`: the physics ground, heights, kinds, workers, trees, crowd, signals, signs, rails | all |
| Consumers that still need work | none; but kerbs stay a 0.15 m rule, decks and walls stay rule-built, and walls stay 4.6 m slopes (worst 2.26 m left near the cut, probe) | setbacks, lanes and ground map (bake tools must apply `sf`); today's decks hidden; walls; coarse level; lamps (`edgeAt`) | as (b), minus the coarse level, far city and neighbour drift |
| Keyed files touched | no code. **Data:** `fine.bin`/`hi.bin` bytes → NYC `net.bin` stale (the data key) → NYC network rebake; the layout chunks whose ground changed and their baked points (`pm`); `setbacks.bin`, `lanes.bin`, ground map (keyed to the chunk files); `city.bin`, `farcity.bin`, `canopy.bin` | **SETBACK** (`sf` into layoutKey), **LANE** (`sf` into layKey, deck lanes): NYC setbacks and lanes rebaked and restamped. No NET or MESH if the surface is applied in layoutWork.js | both sets once; afterwards, new sets are data plus scoped bakes |
| Seam with an unmeasured neighbour | none to speak of: the ground grid blends over 150 m outside the set (`demground.py` BLEND), and the rules work on both sides | neighbour's edge at today's ground: up to metres off at a cut, so a 40 m blend inside the tile carries the whole error | the neighbour stands on the corrected ground, so the blend carries only kerb and outline detail |
| Today's decks and tunnels inside | stay rule-built, regraded on the right ground; I expect the E 156th St dip to go [inferred, step 1 checks it] | replaced by stage 6 sheets; tubes kept with portal lips open | as (b) |
| Triangles, bytes, load on the tablet | about today's; a few more fine points near walls (`mesh.js` FINE_MIN). Bytes about +0 | -12,-5 near level about 24k triangles vs 10k today (#638 projection for a fully covered chunk; lots add an estimated +1–3k at a coarse tolerance [inferred]). That is past today's p99 (17.6k) but under the max (32.7k). sf about 55–60 KB a busy chunk (the hole version was 53 KB). Load: decoding a TIN is cheaper than fine meshing, which was most of the worker time (#475) | as (b) |
| Locality | **non-local**: `gradeReal` pins long ways at junctions, so a regrade can move roads outside the set. The change report has to bound it | local to the set | the input part is non-local, as (a) |
| Meets the plan's principle ("no road model decides geometry")? | no: rule kerbs, widths, decks | yes inside the set | yes inside the set |

**Recommendation: (c), with (a) as its first step.**
- (a) costs no game code and fixes the cause found in question 1.
- (b) on top replaces what the format cannot carry.
- (b) alone would leave the coarse level popping by up to 5 m at -12,-5 and the far city's footings on the 3DEP ground. It would also make the tile-edge blend carry metre-scale errors.

**Frame triangles.** The spike measured +1.1% frame triangles with the hole version in B. Whole chunks add the lots at a coarse tolerance. I expect about +1.5–2% in B [inferred]; step 6 measures it.

**Hand-over rule at the set's edge (c):**
- **Measured to measured.** The set's TIN is built once over the whole set, with the chunk lines as constraints, then split. Edge points are identical by construction.
- **Measured to unmeasured.** The set's outer rim takes the neighbour's fine-mesh edge points and heights exactly. Over the last 40 m inside, heights blend from the measured surface to the neighbour's, as #638 step 7's `blend`.
- **Choosing the set.** No deck, tube, portal or junction box within 40 m of the outer boundary. A structure that crosses the boundary pulls its chunks into the set (PIPELINE's "locks as one group" rule). The ground input covers the set plus the ring, with the 150 m blend.

**What I'm unsure of:**
1. **Whether the regrade on the corrected ground brings the deck approaches onto the DEM.** `profileRoad`'s grade limits, the bridge-growing rule and step 7's fade could still leave a step at deck ends. Step 1 answers this with one scoped bake.
2. **Which DEM is right at the bridge.** I believe NOAA, because it matches OSM's bridge extent. I have not looked at imagery or points.
3. **How far the NYC regrade moves roads outside B.** Unmeasured.
4. **The triangle cost of lots and terrain at whole-chunk scale.** Not measured; the #638 numbers cover paved areas only.
5. **Whether the fade from measured fine to rule-width coarse roads shows on Low.** I expect it to be sub-pixel past the fine ring. Not looked at.
6. **Building lines.** Footprints are cut back from rule building lines, not the city's sidewalk edge. Moving to the measured edge touches `realCity.js` and the setbacks bake.

## Question 4: stage 8's contract

**Unit.** A measured set of whole 500 m layout chunks, plus its ring. B's set is -12,-5; -12,-6; -11,-5; -11,-6.

**Inputs (locked stage outputs for the set):**

| From | Per | Content |
|---|---|---|
| Stage 1 (Observed) | tile | One bare-earth DEM product for the whole set and ring (not the road band), with its date; where it saw nothing |
| Stage 5 (Ground surfaces) | tile | One coverage of kind polygons (roadbed, sidewalk, median, gore, bike, lot or park or terrain, rail bed, water). Heights on a 1 m grid, smoothed within each kind. Kerb and step faces between kinds (polylines with heights on both sides). Hidden ground (under decks) marked authored |
| Stage 6 (Structures) | structure | Deck top sheet (outline and heights); edges (parapet or joint); end ties (station, height = stage 5 ground); piers; retaining walls (polyline, top and bottom heights); portals |
| Stage 7 (Lanes and markings) | road, then tile | Paint polygons with colour; lane paths with heights from their own surface; links to LaneGraph lanes; stop bars, crosswalks |
| Stages 2–3 | road | Which roads ride which deck; each road's level per stretch (for hiding today's decks and for lanes) |

**Outputs:**
- **Ground input (step 1):** `hi.bin.gz` and `fine.bin.gz` rebuilt over the set and ring, then the data bakes: `net.bin`, the layout chunks in the ring and their `pm`, `city.bin`, `farcity.bin`, `canopy.bin`, `setbacks.bin`, `lanes.bin`, `groundmap.png`.
- **Surface:**
  - per measured chunk, `assets/real/nyc/layout/<ix>_<iz>.<layout hash>.s<hash>.bin.gz`: a whole-chunk ground sheet with kinds and faces, a deck sheet with edges, and paint;
  - an `index.json` entry `sf` (the prototype's `sh` hole mask is no longer needed: the whole chunk is measured);
  - `lanes.bin` with deck lanes from the deck sheet.

**Checks that define "right".** All are deterministic counts or geometry; none depends on timing.

| # | Check | Pass |
|---|---|---|
| 1 | Edge points between two measured chunks: x, z, y on both sides, every edge point plus a sweep every 0.5 m | identical (0.000 m) |
| 2 | Outer rim against an unmeasured neighbour | the rim's heights equal the neighbour's mesh at every edge point (0.000 m); in the 40 m blend, slope ≤ today's slope there, steps ≤ 0.1 m |
| 3 | Surface vs stage 5, at every 1 m cell of open (not hidden) ground | p99 ≤ 0.10 m, max ≤ 0.25 m away from faces |
| 4 | Surface vs the stage 1 DEM, roadbed and sidewalk cells (today: -12,-5 roadbed 9.5% over 0.5 m) | ≥ 99.5% within 0.5 m |
| 5 | Kinds: stage 5's kind vs the mesh's `tk` (mapped as `surface.js` `tkOf`), boundary cells excluded | ≥ 99% agree |
| 6 | Consumers on the ground, read from the game's own placements in a Node World built with `sf`. Buildings: no footprint corner with ground more than 0.3 m above its base or more than 1.0 m below it. Trees, lamps, signals, signs: base within 0.2 m, none on roadbed kinds. Pedestrians: on walk kinds, within 0.05 m. `lanes.bin` points: within 0.02 m (laneBake TOL), on roadbed or deck. Rails: within 0.05 m of the bed | 0 failures (each failure becomes a case) |
| 7 | Coarse vs fine in measured chunks, a 5 m sample | p95 ≤ 0.3 m, max ≤ 1.0 m |
| 8 | Drawing: shader program count; draws per measured chunk; frame triangles at named spots (E 156th St, the CVE bridge, the Harlem Line cut, plus the owner's A/B pins), counted from a fixed camera in the shot harness | program count unchanged; draws ≤ today's per-chunk maximum (9); frame triangles ≤ today's densest NYC spot |
| 9 | Bytes | each `sf` ≤ 200 KB (owner, 2026-12-13: raised from 129 KB so streets keep the 10 cm tolerance); place total recorded against the 1 GB site limit |
| 10 | Switch-off identity: chunks without `sf`, and the other places | byte-identical meshes (restamp.mjs sample, then `all.mjs --verify`) |
| 11 | Physics probes: walker over a kerb, car across a deck end, landing on E 156th St | step ≤ the walker's step-up; no wheel more than 0.05 m off the surface |

## Question 5: build plan

Estimates are in agent-hours. Each step ends with something you can see.

| # | Step | You see | Hours |
|---|---|---|---|
| 1 | **Ground input for B, data only.** Fetch the NOAA DEM for the 4 chunks and the ring (whole tiles). Add a per-set source and filter to `demground.py` (no median, σ 0, f = 3: no format change). Scoped layout bake of the 4×4 chunks, then rerun this note's probe. No game code | the question 1 tables before and after, per chunk and by distance from decks; viewer shots of E 156th St and the CVE bridge | 3 |
| 2 | **Whole-set TIN, bake side.** The prototype's tools with a full mask: the stage 5 product for the whole tile (lots and terrain from the DEM), stage 6 deck sheets for both bridges, one TIN over the set split at chunk lines, outer rim from the neighbours | per-chunk triangles and bytes against the table above; edge sweep 0.000; checks 3–5 | 4 |
| 3 | **In game.** Index flag; the worker builds `m` from `sf` and skips meshChunk; today's decks hidden per chunk; `deckAt`; stage 6 walls as faces and collision boxes. Unkeyed files only | B side by side, live vs ours, in the viewer (including low views under the decks); program count; draws per chunk. **Owner stop** | 4 |
| 4 | **Bake-time consumers follow.** Node World, `lanesWork.mjs`, `setbacks.mjs` and `groundmap.mjs` apply `sf`; `sf` into `layoutKey` and `layKey`; deck lanes from the deck sheet; NYC setbacks and lanes restamped (**SETBACK**, **LANE**) | check 6's consumer table: worst above and below, per kind of consumer | 4 |
| 5 | **Edges and coarse.** Hand-over gates at the set's rim; coarse vs fine; fade shots | check 2 per edge, check 7 numbers, fade shots on Low | 2 |
| 6 | **Gates and review.** One full NYC bake; cases, scorecard, change report (bounding road moves outside B); frame triangles at the spots; one tablet bench | a comment with the numbers and viewer links. **Owner stop** | 3 |
| | **Total for B** | | **20** |

**Step 1 decides the rest.** If it brings B's roadbed under about 1% over 0.5 m on its own, then the surface's job is kerbs, medians, decks and paint. In that case, the "mid" detail level and the lot triangles could be dropped from step 2.

## What survives from #638's "step 8 design"

**Survives:**
- Two sheets (ground, deck) with their kinds mapped to today's surface types, so `kindAt` and the crowd keep working.
- Physics through `physIndex`/`physAt` on the sheets, with no new acceleration structure, and the stated query cost.
- `deckAt` before `RoadSurface` in `World.groundAt`.
- Chunk edges from one area TIN split at chunk lines (0.000 m).
- The tablet method and the per-chunk numbers, the near/mid LOD decision, and markings as strips in the near-rails mesh (no new program).
- Traffic: lanes.bin v2 with lane choice and merges (still stage 7's, after this).
- Migration: switch-off byte identity, one restamp, `--verify` on the other places, the harness changes. "Not in MESH_CODE" also survives.

**Changes:**
- **The hole mask is gone.** The 1 m `sh` cells and `holeAt` become a per-chunk flag. roads.js filters today's decks by chunk.
- **The rim is only at the set's outer edge,** not around paved polygons.
- **"Terrain stitch" is dropped.** It eased today's ground for 10 m round the hole; the input fix replaces it.
- **Hand-over lines move to chunk lines.** The set is chosen so structures stay 40 m clear of its boundary, instead of lines bent across roads.
- **Sizes grow** by the lots.
- **"net.bin untouched" holds for code only.** The ground input changes `net.bin`'s data key.

## Changes to suggest for PIPELINE.md

1. **Stage 0/1:** name one DEM product for measured tiles and fetch whole tiles, not the road band.
   - The game's measured ground (#604, USGS 3DEP via the ImageServer) and the spike's (NOAA 2017 topobathy bare earth, 1 ft) disagree by up to 12.7 m at B's bridge.
   - Add a "sources disagree" map to stage 1's output.
2. **Stage 5's unit is the whole tile.** Add lot, park and terrain, rail bed and water kinds with heights, and the kerb and step faces, to its output.
3. **Stage 6:** add retaining walls (the cut wall beside E 156th St) to "structures". Also add a record field for the structure's chunks, so the measured set can include them.
4. **Split stage 8 into 8a and 8b.**
   - 8a, ground input: rebuild `hi.bin`/`fine.bin` over the set and ring, then the data bakes.
   - 8b, surface export.
   - 8a is non-local (the network regrade), so it needs its own change report.
5. **Define the stage 8 unit:** a measured set of whole layout chunks, plus a ring; structures 40 m clear of its edge.
6. **Record tables:** add a **per tile** record (stages 5–7) and widen two existing ones.

   | Record | Field | Stage | Notes |
   |---|---|---|---|
   | per tile (new) | chunk set | 5 | the measured set's chunks |
   | per tile (new) | DEM product and date | 1 | one product per set |
   | per tile (new) | kind coverage | 5 | the kind polygons |
   | per tile (new) | height grid | 5 | 1 m, smoothed within each kind |
   | per tile (new) | faces | 5 | kerb and step faces with heights on both sides |
   | per tile (new) | neighbour edge heights | 8 | what the rim must meet |
   | per structure | walls | 6 | retaining walls: polyline, top and bottom heights |
   | per lane | deck lanes' heights from the deck sheet | 7 | today they keep the network's heights |

7. **Tools:** note that the Node World (`tools/test/node/world.mjs` `lazyLayout`) and the bake tools don't apply `sf` today. Any check or bake run there reads today's ground in measured chunks.
8. **Record that #638 step 7 is already in the committed layout for A and B.** It stores outlines in the layout format and pulls road heights onto the measured surface except near deck ends. It stays as what the neighbours and the coarse level show.

## Appendix: method

- **Probe server:** `node --import ./tools/test/node/setup.mjs tools/test/node/probe.mjs serve nyc DIR`, then `probe.mjs ask DIR p.mjs` (World built once in 4.6 s).
- **Per-cell values:** for each 1 m cell of the spike's city-polygon raster that has a NOAA DEM value (`spike_B_g5.npz`, 67,451 cells), the probe printed:
  - `physAt` on the chunk's fine mesh, and its `tk`;
  - `rules.js` `naturalGround` and `World.real.fineAt`;
  - the nearest street run's height (`makeRules` `nearest`);
  - the distance to the nearest deck or deck end of the layout's runs.
- **Today's ground is the committed data:** the Node lazy layout meshes without `sf` (world.mjs), so the prototype's uncommitted surfaces did not enter these numbers. I read `Layout.ground`/`heightAt` directly, not `World.groundAt`, because the prototype's roads.js edit drops today's decks there.
- **3DEP values:** read with bilinear interpolation from the cached tiles in `~/Development/skywright/.cache/dem/nyc/tiles` that `demground.py` built the ground from.
- **Network profile:** read from `World.net.roads` (pts y, terr).
- **The scripts (p1, p1b, p2, p3, an1–an6) are in a session scratchpad, which may be cleared.** The steps above are enough to redo them.
