# Stage 6: structures (NYC road rebuild)

Per structure (a deck: what a road or junction rides over a void), a record and geometry built from measurement, and the
walls between upper and lower ground; then stage 8's export (`../stage8/`) carries them into the measured chunks' surface
files, replacing today's rule-built decks there. Plan: `../PIPELINE.md` (stage 6, the per-structure record).

```
tools/proto/structures/run.sh                 # structures, the export's sheets, the checks (nothing written to the game)
tools/proto/structures/run.sh --pack --bake   # ... surface files + index entries written, keyed bakes under /tmp/sky-bake.lock
S6_PY=<python with numpy scipy shapely triangle matplotlib>   # the city venv lacks triangle and matplotlib
```
Outputs: `~/.cache/skywright-real/nyc/planimetric/city/structures/` (`structures.json`, `structures.npz`,
`view_<id>.png`, `tin/`, `checks.json`, `checks_game.json`; about 60 MB).

## The set

Area B is **6 chunks** (box -6000,-3500 to -5000,-2000: `S8_SET`), not stage 8's first 4. The Melrose Avenue viaduct
crossed the old set's south edge (its deck ended 3 m inside it, where stage 8 tied the ground 2.3 m up to it), and the
junction over the rail cut at (-5439,-3229) lay in the ring outside. PIPELINE's rule (a structure within 40 m of the edge
pulls its chunks in) adds -12,-7 and -11,-7. The new edge's neighbours (-13,-7, -10,-7, -12,-8, -11,-8) were rebaked on
8a's ground; their meshes are the rim.

## What is built (`structures.py`)

| Part | From | Rule |
|---|---|---|
| footprint | the city's `transport_struct` (2300 road, 2320 rail); the checked ground's "kept deck" cells (src 2 where NOAA stood >= 1.5 m over the fill, on a slope < 25%); class 17 cells >= 0.5 m over the checked ground | union, closed and opened 1.5 / 0.75 m; where the city drew the structure its polygon is the outline and the raster pieces add only what reaches > 2 m past it (>= 3 m wide); then `smooth_poly`: the raster runs Douglas-Peucker 2 m (the city's vertices kept), corners cut (Chaikin twice, <= 0.6 m); < 60 m2: none |
| top | class 17 per-cell medians (top layer), NOAA where it kept the deck (weight 0.7), stage 1's seen-deck readings (0.5) | thin-plate least squares on 1 m cells over the footprint + 1.6 m, Huber 0.15 m, ties as near-hard rows |
| ties / edges | the outline every 1 m: the ground 1.2, 2 and 3 m outside (past the DEM's blur of a cut's edge) within 0.75 m of the deck 0.8 m inside (median): a tie (the deck = that ground); tie runs < 3 m: edges; edge runs < 3 m between ties within 1.5 m: ties | edges get an edge face (1.6 m down) and a parapet (1.0 m, 0.3 m thick); beside a tie the street's dip (the DEM's blur) is filled to the tie's height (`ground_fix`) |
| kerbs | the deck's walk (city sidewalk, median, else) | KERB 0.12 m over the deck's roadbed nearest it (within 8 m), never under the deck's top; at a tie the ground's own walk height; kerb faces `d.faces` as the ground's |
| built | the top's rise over the checked ground, p90 >= 1 m | else the checked ground carries it (recorded) |
| ground under | the checked ground; cells the scan did not see (no class 2 point within ~1.5 m) filled as `ground_checked.py` fills a deck's mask (from the low rim, zero flux elsewhere), never above the checked ground; NOAA's blur of a deck's edge beside it (src 2, slope >= 25%) the checked fill | "the cut stays a cut" |
| rides / under / meets | stage 4 stations (level 2) and stage 1's own heights of the same road (within 0.75 m of the top: rides; 2 m below: under) | junction areas from `plan/junctions.json` |
| clearance | the top over the checked ground on each rail run or road under | a bound, reported, never applied |
| walls | the city's `retaining_wall` (4000, 2460) in <= 6 m pieces; a deck's tie sides over a cut (the outline itself, src 2); the DEM's steps (> 3 m within 4 m, within 30 m of a rail or 15 m of a deck: the mid-height contour, smoothed as an outline; a piece along a tie side, within 3 m and 30 degrees, dropped), each a wall where the ground differs >= 1 m at +-3 m | the low side's 5 m band is its own height class in the ground sheet: a vertical face, not a slope |

## Into stage 8 (`export6.py`, hooks in `../stage8/tile_tin.py` when `S6_DIR` is set)

- **Ground sheet:** the built footprints are the hidden ground (checked ground, kinds fill / rail bed kept); today's deck
  runs that touch a built deck are replaced (no ties to them); a tube's ground is the seen ground over it. The walls' bands
  are the class `lo`; fill and `lo` each from their own cells, the wall's 2 m blur in neither, the band blended into the
  ground past 3.5 m. Faces between `lo` and another class over 0.3 m are kind `wall` (13). The footprints' outlines (2 m
  along the ties) and the bands' are in the PSLG. Ground triangles under a deck within 0.25 m of it are `lower` (not
  drawn: the deck covers them).
- **Deck sheet `d`** per chunk: the footprint's piece, its outline on the ground sheet's own vertices (a tie vertex takes
  the ground's height there, from the ground triangle across that edge: no step), refined to 5 cm against the top; kinds
  from the city's roadbed / median (else walk); edges flagged. Index `sh`: the footprints + 3 m and the replaced runs, so
  `roads.js` hides today's decks there (`holeAt`) and `World.groundAt` asks `Layout.deckAt` first.
- **Compact form:** `pack.mjs` writes the ground sheet Morton-ordered and delta-coded (`g.enc` 1:
  `src/layout/surfaceDeck.js` `encodeWhole` / `decodeWhole`, exact round trip): about a third smaller.
- **Game:** `src/layout/surfaceDeck.js` `applyDeck` after `surfaceWhole.js` `applyWhole` (one line in `surface.js`): the deck
  top as ribbons (roadbed marked by `markCarriageway`, unless the file has its own markings `p`; walk and kerbs as the
  ground's pavement), `m.deckS` for physics, the underside as the rails' deck concrete; the walls (g.faces kind 13) and
  the edge faces with their parapets as `m.walls` segments (walls.js SEG_N): runtime.js `wallsFor` draws them as solid
  boxes (the retaining walls' material) and gives them to the cars and walkers (`wallBoxes`); today's deck ribbons in the
  chunk dropped; wall faces' ground copies made `lip`. Not in MESH_CODE / NET_CODE / SETBACK_CODE / LANE_CODE.
- **Ground map:** `tools/bake/groundmap.mjs` paints a measured deck's top (`m.deckS`) over the ground under it, so the far
  look and a chunk's fade-in show the deck as roadbed and walk (they showed the photo's pale concrete: the "beige" decks).
- **Lanes:** `tools/bake/lanes.mjs` / `lanesWork.mjs` bake deck lanes in a chunk with measured decks on `m.deckS` (a lane
  not more than 1.5 m below it, as `World.groundAt`).

## Checks (`checks.py`: the sheets; `checks.mjs`: the game, a probe; `tiers.mjs`: the probe at every quality tier)

C1/G1 deck vs the scan's deck points; C2/G2 the step at every deck end; C3/G3 ground under a deck vs the rail bed; C4
every retaining_wall piece with a step has a face; C5/G5 the road centre lines and lanes on decks vs the deck; C6 outline
roughness (segments < 2 m turning > 30 degrees, zigzags); C7 deck and ground the same class across every tie edge, and the
deck's kerb step against the ground's; G6 drops of more than 1 m round the decks with no wall or parapet box at them.
Numbers for area B are in the session's report and `checks*.json`.

## Not done / known

- Piers: none (the city's 2310 polygons in B are thin edge strips, not piers).
- s6_0087 (a street over a narrow cut, -5052,-2737): the scan classed its deck as ground (class 2) and unclassified (1),
  no class 17; the checked ground is NOAA there (src 1: NOAA's deck kept as the ground, 9.7 m, over a cut at ~3.6 m), so
  no kept cells and it is not built. Stage 1 change it needs: `ground_checked.py` to take the city's 2300 polygons standing
  >= 3 m over the ground round them as a deck mask (filled from the low rim, src 2), as it does for the scan's decks.
- The 6 city retaining-wall pieces with no face are 2-5 m from the set's outer edge, inside the hand-over rim (heights
  blended to today's mesh over 40 m, weight ~0 at the edge), so the step fades out there: a stage 8 hand-over matter.
- A stacked interchange needs a footprint per level (class 17 layers split by height, not one union), top fits per level,
  a deck-to-deck tie as well as deck-to-ground, `deckAt` choosing among several sheets by the asker's height, and
  "unseen under a deck" judged per level.
