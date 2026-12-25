# From the final squares to the live game: New York's new roads

Checked in the code and by running every step for the 1,129 test squares (2026-12-24). Whole-city sizes are estimates from those (the drawing has 4,844 squares).
`P` is the drawing's folder (`tools/proto` on its own branch), `O` is `P/stages/out`, `S` is `assets/real/nyc/squares`.

**The switch itself is one file**: `assets/real/nyc/squares.json`. With no squares in it (as committed today) the game is the old one; with squares, the new roads are on wherever there is one.
Squares, parts, traffic and buildings must all be made of the **same drawing**; only the buildings are checked for it (`fits.mjs`, `squares_index.mjs`, `src/cityFits.js`), and only by which squares there are.

## 1. Bake, in this order

| | command | gives |
|---|---|---|
| ground | `P/plan/bake_build.sh <tmp>`; make two empty folders; `BAKE_THREADS=3 BAKE_PACK=<n> BAKE_FAR=<f> <tmp>/bake_ground O/design_city - 15 2` (four more numbers, `a0 a1 c0 c1`: only those squares) | `<n>/<a>_<c>.gz`, `<f>/<a>_<c>.gz` |
| traffic | `P/plan/bake_traffic.sh design_city design_city_b <folder under O>` | `<a>_<c>.bin.gz`, `check.json`, `index.json` |
| parts | `clang++ -std=c++17 -O2 tools/bake/parts.cpp -lz -o <tmp>/parts` | |
| buildings | in P: `O/buildings/bin/buildings --city <game>/assets/real/nyc/city.bin.gz --plan O/traffic_work/plan.bin --squares O/design_city --els O/design_els_r3 --els O/design_rail_c --out <folder> --threads 3` (31 s) | `setbacks.bin.gz`, `report.json` |

Traffic must be baked against **all** squares: a folder of some leaves the sidewalks out everywhere else (`traffic_x`: 7,809 walk lines on the test squares, 135,100 with all). The files in `O/traffic` (15:03) are too old for the game: no `l_merge_dm`, `l_split_dm`, which `kern/ways.h` insists on. Bake the city **in one run, without ranges** (93 s, 3.8 GB of memory): baked in ranges, squares on either side of a cut disagree by a centimetre or more, or by a whole link, and the suite `ways` fails (32 links of 169,742 with three cuts).

## 2. Put in place, in this order

1. Copy `<n>` to `S/n`, `<f>` to `S/f`, the traffic to `S/t` **with `.bin.gz` renamed `.gz`** (not its two `.json`). Near and far must be the same squares, and no traffic where there is no ground.
2. `<tmp>/parts squares S O/design_els_r3 O/design_rail_c O/props` writes `S/p/*.gz` and `S/p/names.txt`; `<tmp>/parts library S/parts.gz tools/bake/parts.txt O/design_els_r3 O/design_rail_c O/props`. (Three squares and the library made again: the same bytes.)
3. `node tools/bake/fits.mjs <setbacks.bin.gz> S` writes `S/buildings.gz` (2 s).
4. `node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc S` writes `S/farcity.bin.gz` (11 s).
5. `node tools/bake/squares_index.mjs S --off 'pier*,parapet*,barrier*,portal*,gallery*,tunnel_lamp,sign_*'` writes `assets/real/nyc/squares.json`. Always last. `--off` names the parts the ground files still have in them (piers, railings, tunnel fronts) and the signs, which `kern/signs.h` draws. Add `--water` only once the squares have rivers of their own.
6. Take the line `assets/real/nyc/squares` out of `.gitignore`; `S` must be a real folder, not a link (`tools/manifest.py` follows none).
7. `node tools/test/node/run.mjs`. The suites `newroads`, `parts`, `ways` run their real-square cases only when `S` is there.

Nothing is needed in the deploy: `tools/manifest.py` packs whatever lies under `assets/`, and a pack's name has its hash.

## 3. Sizes (MB)

| | test squares | whole city |
|---|---|---|
| `n` near ground | 25.8 | 102 to 111 |
| `f` far ground | 7.6 | 30 to 32 |
| `t` traffic | 13.1 | 52 (4,859 squares, baked) |
| `p` parts | 4.9 | 16.1 |
| `parts.gz`, `buildings.gz`, `farcity.bin.gz` | 0.05, 2.0, 16.7 | the same |
| **new** | 70 | **219 to 230** |
| old files that can go (below) | | 59 |

| | today | after |
|---|---|---|
| download at launch (all places, `src/predownload.js` takes everything) | 297 | **457 to 468** |
| whole site (each file is on it twice: by itself and in a pack) | 642 | **962 to 984** |

**Both aims are missed as things stand**: the download grows by about 55%, and the site ends within 2 to 4% of the 1 GB limit. The files hardly pack better: brotli, many squares together, saves 10% on `n`, 8% on `f`, 26% on `t`, 18% on `p` (about 32 MB in all). What would help, for the owner to choose:
- leave the single files of `S` out of the site and serve only the packs: site -220 MB; a device whose pack fails then has no second way to it;
- fetch New York's packs when New York is first chosen, not at launch;
- fewer triangles in `n` (its limits are the 15 and 2 cm in the ground bake), the largest part.
Every new bake also adds its size to the git history.

## 4. Old New York files

| file (MB) | at the switch |
|---|---|
| `farcity.bin.gz` (16.6) | delete: the index's `far` names the new one. The suites `farcity`, `horizonk` and `gunzipkern` read the old one: point them at the new |
| `layout/`: 1,917 of its 3,021 chunks (42.7) | delete those that touch a square; `src/layout/runtime.js` never fetches them. The other 1,104 (20.1) are New Jersey and the rim: stay. There is **no tool** for this yet: `index.json` has to lose them too, and then `setbacks.bin.gz` and `lanes.bin.gz`, whose keys are made from that index, must be baked again (`tools/bake/setbacks.mjs nyc`, `lanes.mjs nyc`; the suites `layoutcheck` and `bakekeys` hold them to it) |
| `trees.bin.gz` (3.0) | not before a change in `src/flora.js`: without the file it returns early and leaves out the cells the squares' own trees are in |
| `groundmap.png` (4.3) | stays for New Jersey, but nothing of it is used over squares: could be cleared there |
| `setbacks.bin.gz` (0.25) | stays: 2,500 buildings outside the drawing are still built the old way, and without it `src/realCity.js` works out the whole old road index at load |
| `signs.json.gz` (0.67) | stays: the expressway gantries come from it on the new roads too |
| `net.bin.gz`, `roads.bin.gz`, `lanes.bin.gz`, `structures.json`, `osm.json` (12.0) | stay: New Jersey's roads and traffic, rails, place names. A cut to New Jersey would need a bake of its own |
| `city.bin.gz` (17.3) | stays, **unchanged**: a building is known by its place in it |
| `bridges*.bin.gz`, `hi.*`, `far.*`, `fine.bin.gz`, `geo.bin`, `cover.png`, `canopy.bin.gz`, `meta.json`, `card.jpg` | stay: landmark bridges, land, photos, parks, the menu |

## 5. Old code

None can be deleted at the switch. New Jersey and the other three places (canyon, islands, Lauterbrunnen) still use the baked layout (`src/layout/`), the old roads (`src/roads.js`, `src/net*.js`, `src/laneGraph.js`, `src/laneBake.js`), the setbacks (`src/setback.js`, `src/layout/setbacks.js`) and their bakes. `src/layout/runtime.js` also starts the squares' own streaming, and people need `world.layout` (`src/crowd.js`), so New York keeps a layout index even if it were empty.
Once New Jersey has squares too, only New York's own can go: `src/groundMap.js`, `src/streetTrees.js`, `src/fineGround.js`, the setbacks' tape (`src/layout/setbacks.js`) and `farcity.mjs` without a folder. `src/setback.js` stays even then: the other places' villages use it (`src/villageK.js`, `src/realBuildings.js`, `src/destruction.js`).
