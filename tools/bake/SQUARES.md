# From the final squares to the live game: New York's new roads

Checked in the code and by running every step for the 1,129 test squares (2026-12-24). The whole switch was then run once on a copy of the site with the whole city (4,844 squares); the sizes in 3 are that copy's.
`P` is the drawing's folder (`tools/proto` on its own branch), `O` is `P/stages/out`, `S` is `assets/real/nyc/squares`.

**The switch itself is one file**: `assets/real/nyc/squares.json`. Every road of every place is in its squares; where the index has none there is bare land.
Squares, parts, traffic and buildings must all be made of the **same drawing**; only the buildings are checked for it (`fits.mjs`, `squares_index.mjs`, `src/cityFits.js`), and only by which squares there are.

## 1. Bake, in this order

| | command | gives |
|---|---|---|
| ground | `P/plan/bake_build.sh <tmp>`; make two empty folders; `BAKE_THREADS=3 BAKE_PACK=<n> BAKE_FAR=<f> <tmp>/bake_ground O/design_city - 15 2` (four more numbers, `a0 a1 c0 c1`: only those squares) | `<n>/<a>_<c>.gz`, `<f>/<a>_<c>.gz` |
| traffic | `P/plan/bake_traffic.sh design_city design_city_b <folder under O>` | `<a>_<c>.bin.gz`, `check.json`, `index.json` |
| parts | `clang++ -std=c++17 -O2 tools/bake/parts.cpp -lz -o <tmp>/parts` | |
| buildings | in P: `O/buildings/bin/buildings --city <game>/assets/real/nyc/city.bin.gz --plan O/traffic_work/plan.bin --squares O/design_city --els O/design_els_r3 --els O/design_rail_c --out <folder> --threads 3 --fronts` (`--fronts`: version 4, the ground before each street wall, which this game needs; about a minute) | `setbacks.bin.gz`, `report.json` |

Traffic must be baked against **all** squares: a folder of some leaves the sidewalks out everywhere else (`traffic_x`: 7,809 walk lines on the test squares, 135,100 with all). The files in `O/traffic` (15:03) are too old for the game: no `l_merge_dm`, `l_split_dm`, which `kern/ways.h` insists on. Bake the city **in one run, without ranges** (93 s, 3.8 GB of memory): baked in ranges, squares on either side of a cut disagree by a centimetre or more, or by a whole link, and the suite `ways` fails (32 links of 169,742 with three cuts).

## 2. Put in place, in this order

1. Copy `<n>` to `S/n`, `<f>` to `S/f`. Near and far must be the same squares. Then `tools/bake/squares.sh S` (`tools/bake/squares.cpp`; about half a minute for the city, 4 threads; `--low-sea` for a bake without water of its own, the index's `--water` left out) makes both into the game's own format, in place: near and far become one set of points. `f` holds the far square whole; `n` only what a near one has more, and can be opened only over its `f` (`kern/squares.h` says how they are laid out). Every square is opened again as the game does and must have the same triangles by place and kind, near and far, or nothing is replaced. The bake's own files are refused by the game ("not made by tools/bake/squares.sh"), and files already made by the converter. The traffic is made into the game's own format, not copied: `clang++ -std=c++20 -O2 -ffp-contract=off -Ikern tools/bake/ways.cpp -lz -o <tmp>/ways`, then `<tmp>/ways <traffic> S/t S/n` (some 10 s for the city; only the squares that have ground). The bake's files are version 1, `P/plan/TRAFFIC_FORMAT.md`, which also says what each array means; the game reads only version 2, `kern/waysPack.h`: without the arrays it has no use for, and half as big. Every file is read back and must give the very same numbers, or it fails. A file of version 1 left in `S/t` is refused by the game ("a format this game does not know").
2. `<tmp>/parts squares S O/design_els_r3 O/design_rail_c O/props` writes `S/p/*.gz` and `S/p/names.txt`; `<tmp>/parts library S/parts.gz tools/bake/parts.txt O/design_els_r3 O/design_rail_c O/props`. The new road signs are one more such folder, last in both (the road pipeline's `plan/signs`: its `parts.bin.gz` and its squares): gantries, posts and panels are parts like the others, and what is written on the panels goes into the same `p` files (`kern/parts.h` Board, Mark). Left out, all is as before. (Three squares and the library made again: the same bytes.) With `--bridges assets/real/nyc/bridges.bin.gz` after the sets, the road's pillars (and the ties between them) are left out where one of the 8 landmark bridges' models holds the deck: 655 of them on 21 squares.
3. `node tools/bake/fits.mjs <setbacks.bin.gz> S` writes `S/buildings.gz` (2 s). Then `node tools/bake/fits_keep.mjs S assets/real/nyc/squares`: the 1,749 buildings round the city that this drawing says nothing of, carried over from the file there was. (They stand on the squares made of the old roads. `fits_old.sh`, at the tag `old-roads`, wrote down once how the old streets' lines and the stored setbacks had them, mask bit 16384: `g` in cm, the street wall down into the ground. With every building in it the index says `every`.) Then `node tools/bake/looks.mjs S` (10 s): one look for each building the map has in pieces, and no walls twice (#876). It goes by `tools/bake/looks_nyc.json.gz`, the whole buildings' outlines, years, uses, materials and colours; `looks_osm.py` says how that was made, and is only needed for a new `city.bin.gz`. After it `node --import ./tools/test/node/setup.mjs tools/bake/feet.mjs S`: a building over a road tunnel ends at that tunnel's roof (it asks the squares, so they and `squares.json` must be there).
   Then the subway's entrances (4 min): `python3 tools/bake/subway.py` finds each a place on the new pavements among the new parts, puts them into `p/` with `parts add` (an earlier run's are taken out) and their shapes into `parts.gz`. If `parts.gz` has just been made anew it has none of them and needs nothing; else the one before them is taken from git (`--before <commit>`).
4. `node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc S` writes `S/farcity.bin.gz` (15 s; format 2, stored by column: `tools/bake/farPack.mjs`; the game refuses any other).
5. `node tools/bake/squares_index.mjs S --off 'sign_*' --land <the index before, or a file of names>` writes `assets/real/nyc/squares.json`. Always last. `--off` names parts that are not to be drawn: the traffic bake's own signs and posts, which `kern/signs.h` draws. (Until 1.495.0 also piers, railings, barriers and tunnel fronts, which an earlier ground bake had in it: today's has not, and for two days the city had none.) The index counts the squares with road signs (`signs`): with any, `kern/signs.h` makes no gantries and no one-way arrows on the squares; street names and stop signs it always makes. `tools/bake/city_in.sh WORK TRAFFIC OUT [SIGNS]` does steps 1 to 5 into a new folder, but writes the index to `OUT/index.json`. Add `--water` only once the squares have rivers of their own.
6. Take the line `assets/real/nyc/squares` out of `.gitignore`; `S` must be a real folder, not a link (`tools/manifest.py` follows none).
7. If the shore or the set of squares changed: `<venv python> P/plan/draw/sea_mask.py <WORK>/in assets/real/nyc/squares.json tools/bake/nyc_sea.png`, then `python3 tools/bake/sea_heights.py` (the coarse heights round the city, far.bin.gz, are sea where the squares or the photograph have sea: no false islands or shoals at the city's edge).
   Then `python3 tools/bake/edge_photo.py` (the aerial photographs take the squares' green where the city ends) and step 4 and 5 again, as roofs are coloured from the photographs; and `node --import ./tools/test/node/setup.mjs tools/bake/bridges.mjs nyc`, as the landmark bridges stand on the squares' ground.
8. `node tools/test/node/run.mjs`. The suites `newroads`, `parts`, `ways` run their real-square cases only when `S` is there; `farcity`, `horizonk`, `gunzipkern` read the far city that `squares.json` names (`tools/test/farfile.js`).

**On the site the squares are in packs only.** The deploy runs `tools/manifest.py --site`: everything under a `squares/` folder is put in `assets/packs/` and its single file deleted (never run `--site` in a checkout; it is meant for the deploy's own copy). The page reads such a file with `siteBytes()` (`src/packs.js`): from the device's cache; not there, its whole pack is fetched, cut up and kept; on a local server, which has no manifest, the single file. Who else reads single files: `sw.js` when a file is not in a cache, and browsers without a service worker; neither needs the squares' (`siteBytes` works without `sw.js`).

**Near ground, parts and traffic (`n`, `p`, `t`) come after the launch.** Their packs are blocks of 10 x 10 squares (4 km), marked as later in the manifest; the block round the airfield comes at launch. Once the hangar stands, a thread of its own (`src/packWorker.js`) fetches them all, those nearest the player first; a square the game asks for has its pack fetched at once. After that everything is on the device, as before.
`assets/manifest.json` (made by the deploy) has three more numbers a pack for it: `[path, size, hash, later (0 or 1), x, z]`.

## 3. Sizes (MB)

| | whole city |
|---|---|
| `n` near ground | 98.5 (127.7 with rivers and 5,624 squares; 99.1 since near and far share their points) |
| `t` traffic | 51.8 (54.3 in the bake of 1.468.0; 26.1 since it is packed as version 2: 28 less, here and in the totals below) |
| `f` far ground | 26.7 (33.6; 26.4 since then) |
| `p` parts | 16.1 |
| `parts.gz`, `buildings.gz`, `farcity.bin.gz` | 0.05, 2.1, 16.7 (`farcity.bin.gz` as of 1.468.0 26.2; 12.3 since it is stored by column, its boxes to 25 cm) |
| **new** | **211.8** |
| old files gone or smaller: layout 42.7, old far city 16.6, ground map 2.8, lanes 1.1; setbacks 0.9 bigger | -62.3 |

| | today | after |
|---|---|---|
| download before the hangar opens | 296.8 | **282.0** |
| in the background after it | 0 | 164.3 (81 packs, the largest 4.9) |
| in all | 296.8 | 446.4 |
| whole site | 642.7 | **781.4** (993.2 with the single files left in) |

The start-up bake's few files (`assets/boot/`) are in neither column. What fills the 282: New York 119 (far ground 27, old layout 20, `city.bin` 17, far city 17, the rest 38), canyon 43, Lauterbrunnen 37, walls 24, models 11, pictures 10, hangar 10, sounds 6, islands 6, all else 14.
What more there is to be had, none of it needed: the other packed files' single copies (234.5 MB of the site), at the price of the second way to a file when a pack fails; `f`, or the other places, in the background too.
Every new bake also adds its size to the git history.

The new roads' cars have a file of their own, `assets/traffic/far.bin.gz` (47 KB): each body's farthest level, about 120 triangles, made by `tools/traffic/far.mjs` from the bodies' own models (run it again when they change). Without it the level before is drawn.

## The old roads: the tag `old-roads`

Until 1.509.0 the repository had a second road system: a network and a layout baked of OpenStreetMap's roads, and the game's code to draw and drive them. The squares of Bora Bora, the Canyon, the Jungfrau and the land round New York were made of it, and every place's `roadside.bin.gz`. All of it went once every place was on squares. The tag `old-roads` (1.509.0, c0132e7bf) has it as it was: the converters (`tools/bake/layout_*`, `lanes_*`, `round.mjs`, `roadside.mjs`, `fits_old.*`, `groundmap.mjs`, and the bakes of the old roads themselves, `all.mjs`; `tools/roads/`; `tools/realworld/cliffs.py`), the game's code they ran, and the data they read (`assets/real/<place>/` `layout/`, `net.bin.gz`, `roads.bin.gz`, `lanes.bin.gz`, `setbacks.bin.gz`, `structures.json`, and `tools/bake/round/nyc`).

It is needed for one thing: making those squares again, after a change of a place's heights, or of its airport's or stunt pads' levelling (New York's all come of the road pipeline).

1. `git worktree add <folder> old-roads`.
2. **First of all, check that a square made there still is what the game reads today**: compare `kern/squares.h`, `points.h`, `waysPack.h`, `parts.h`, `bare.h` and `roadside.h`, and `squares.cpp`, `parts.cpp` and `squares_index.mjs` here, between the tag and now. Where a format has changed since, bring that change to the tools there, or convert what they make. (`tools/bake/ground.cpp` there stops at "not the same opened again", its check of itself being older than `points.h`: take the one from here.)
3. There, with the changed data copied in: `sh tools/bake/layout_squares.sh PLACE`. It makes everything, `roadside.bin.gz` and the index too.
4. Copy over `assets/real/PLACE/squares` (not New York: all its squares are the road pipeline's now), `squares.json` and `roadside.bin.gz`; then here `node --import ./tools/test/node/setup.mjs tools/bake/stamps.mjs --write`, and the suites `bare`, `squares`, `squarejoin`, `round`, `laneways`, `roadside`, `bakekeys`.

What was kept of the old data here, as a tool still reads it: `lauterbrunnen/roads.bin.gz` (`tools/realworld/swissheights.py`), `lauterbrunnen/cliff.bin.gz` (`ground.sh`, below) and `nyc/roads.json` (`tools/realworld/demground.py`). None is in the site's download. `groundmap.png` can no longer be made; `src/groundMap.js` still reads it.

## A place that is no city (Bora Bora, the Grand Canyon, the Jungfrau)

The tools named from here on are at the tag `old-roads`, but for `squares.*`, `squares_index.mjs`, `parts.cpp`, `bare.mjs`, `ground.*`, `ground_in.mjs` and `phototiles.py`, which are here.

The one scheme for every such place, whoever used to ask the old roads for something:

- *What the squares can say, they say*: the ground and its kind, lanes, crossings, where trees may stand once a square is in. Street lamps are placed parts on them, as New York's are (`p/`, `parts.gz`; one post, `parts.txt` road_lamp).
- *What is needed before any square is in*, or by what never looks at one, is one small record of what the roads left, `roadside.bin.gz` (`kern/roadside.h` has the format; Bora Bora's is 56 KB): the terrain's points they had levelled, to the bit, for each size of grid (the coarse land, the squares made in the game and everything that stands on either take their heights from it); the streets' lines and widths (what plants, the launch pad and houses keep off); the few houses whose walls were measured on a road's own surface; the plazas; where 'On the road' starts.
- Nothing is worked out from it at load but the lists by cell. Every place has one.

`tools/bake/layout_roadside.sh islands` makes both (half a minute): `roadside.mjs` reads them off Worlds made the old way, of the old files, at every quality, so it only writes down what stood there; it stops where something can't be told exactly (streets not in whole cm, a lamp on a square with no file). The record names the network it was read off (`src/stamps.js` roadside): **bake it again after the terrain's heights**.
What is not the same: a tree beside a road in the far distance, till its square is in, stands on the levelled ground, not on the road's own surface as it once did (up to some 40 of 700,000 trees are there or not by that, a thousand or two a few mm higher or lower). Railways and tunnels need nothing in the record: a railway's track is a set of parts, which `layout_roadside.sh` leaves as it is and puts the lamps beside, and all the old tunnels are on squares. If Low's coarser ground finds the start on the road a few metres off the other qualities', theirs is kept.

`tools/bake/layout_squares.sh islands` (or `canyon`) makes a place's squares of its old baked layout, with no data of its own (half a minute, the Canyon over a minute): `layout_cut.mjs` has the game's own code mesh every chunk and its bridges, walls and paint, and cuts them at the squares' borders; `layout_squares.cpp` thins them into near and far; `squares.cpp --country` packs them; `squares_index.mjs --country` writes `squares.json` (`bed`: the ground goes on under the place's water, no ground is a paved lot).
A square is stored only where something is built: a road, a pavement, a bank, a bridge. All others are made in the game, by a stream worker, of the heights it has anyway (`kern/bare.h`, what a worker is sent: `tools/bake/bare.mjs`). The index only says where: `m`, runs of squares, those where the layout's natural ground is more than 0.3 m from the terrain's grid and one all round each stored one; `r`, those of them that are there only for that (the rim: they turn into the terrain's own heights). And `x`: a cell of the grid is two triangles, and which way the old bake split it follows no rule; on a cliff the two ways are metres apart. Where they are over 1 m apart in the middle, the index says which it was (7,000 cells), and the made ground goes through that middle. So no stored square lies beside the terrain.
Both squares at a border work its points out alike. A stored one's are made so when it is baked, so **a change of the natural ground (a place's heights, the airport's or a stunt pad's levelling, the snapping at the water) means baking its squares again**; the `bare` suite fails until then, where the squares are there.
A pavement's slabs and a track's ruts follow their street: a stored square has the streets near it at the end of its painted lines (`kern/squares.h` Ways).
**Rugged ground** (`g`, `d`; the Canyon, the Jungfrau). A place may have measured heights finer than its terrain's grid (`~/.cache/skywright-real/<id>/heights.bin.gz`, or its `cliff.bin.gz`; `tools/realworld/cliffs.py <id>`: which ground is rugged, and how far round it they fade out). Natural squares with any of them are then stored too, as points alone (`kern/points.h`, about 2 bytes a point): as many points as the ground needs, none where it is plain, and the game joins them up itself. `g/<a>_<c>.bin` is what every tier has, `d/` what High and Full cliff detail add. Nothing about the Canyon is in the format: a place needs its heights and its line in `cliffs.py`.
A stored square with a road has the fine heights in it as well. Its border is baked, with the normals there, in its files' own gz header (`tools/bake/ground.cpp edges`), as no recipe in the game knows them. Squares made in the game are plain ground only, and one lies all round the rugged ones, so that no fine edge meets the terrain.
**That step alone** is here: `sh tools/bake/ground.sh canyon` (2.5 minutes; the Jungfrau 10 s) makes `g/` and `d/` again, of the squares the index has (`g`), the game's own heights and the finer ones (`ground_in.mjs`; the Canyon's only in `~/.cache`). As things are it gives the very same bytes. `ground.cpp edges` is for squares just made: those stored have had it. Which squares there are, or finer heights made anew (`cliffs.py` keeps them off the old roads), means the tag. Settings > Cliff detail says how much of `d/` is drawn.
A railway's track is a placed part, 5.2 m of it at a time, laid along the line it had (`layout_rails.mjs`: `p/` and `parts.gz`, as New York's); its bed is ground, its bridges are structures of the square. The deck is put in from both sides: a square's faces are seen from one only.
**What drives there.** `tools/bake/layout_ways.sh islands` (seconds; `layout_squares.sh` runs it too) makes the squares' ways (`t/`, `kern/ways.h`) of the place's old lanes: `lanes_cut.mjs` writes down the lanes as the game has them, with their junctions, lights and names, `lanes_ways.cpp` cuts them at the squares' borders, lays them on the stored ground, joins them, and adds pavements to walk on and the painted crossings; the rules stand at its head. It opens each file as the game does and says how far off the ground a lane is at worst. Junctions with no room for a car between them become one, turns going right through, and a short lane between two is driven slower: else cars stood across both, each waiting for the other. No lights, names or stop signs are made up: a place that had none has none. The index is made with `--as` the old one, which keeps what only `layout_squares.sh` knows (`m`, `r`, `x`).
Once an index has any `t`, no old lane that touches a square is driven, so squares without a road need no file. A road on a square the game makes itself has no stored ground to lie on, and that square's ground would have no road in it either: the converter stops and names the place (bake the ground again: a square with a road is stored).
How many cars there are, how far out and which (`kern/cars.h` ABOUT, THICK, DRAWN_): as on the old roads, with no taxis or city buses. Nobody walks there: people are New York's (`src/crowd.js`, `kern/placeRest.h` crowd).
**Its photograph near by** (`photo/<i>_<j>.avif`, `photo.json`; `tools/realworld/phototiles.py`): tiles of 1.2 km, 1024 px where the ground is rugged and 256 where not. The game holds those round the camera in one picture and goes over into the whole photograph at the edges (`src/nearPhoto.js`).
**From far off.** Past the squares that are shown now the place's old ground is drawn, by its coarse grid. Wherever the shown squares end, not only at the index's edge, a bank goes down or up to it (`kern/sheets.h` `ends`, heights in `kern/scene.h` `rims`); without it the sky shows through as white broken lines. A far square's bare ground is shaded without the fine cliffs, stored, kept as points or made (`kern/bare.h`, normals, `CALM`): from there they are specks that sparkle. Only at a green place: a desert is rock all over, and keeps them.

**Tunnels.** A road's tube is `TUBE`, its carriageway `FLOOR`, its strips of light `LAMP`; a railway's tube is `TUBE` too, over a bed of `BALLAST`. The faces are turned to the tunnel's middle line, since a square's have one side; portals, and every bridge, are put in from both. These are New York's kinds, but out of a city the game gives them the old roads' look, lit by the day (`kern/sheets.h` landed).

**Tall squares.** A square over 655 m from its lowest point to its highest is stored in height steps of 2 cm, up to 1,310 m (`kern/squares.h` `TALL`, a bit in the file; every other file is as it was). The cut makes its heights even, and those of its borders in the stored squares beside it.

**The Jungfrau** (`lauterbrunnen`): about 5 minutes, 2 of them the cut; 2,121 stored squares, 23 of them tall.

## The land round New York

New Jersey, lower Westchester and a strip of Nassau are squares of the same map as the city, drawn, baked and put in with it (steps 1 to 7 above, in one go; the road pipeline's `outside/` folder has what they are made of and the order: public survey heights, a bridge scan of New Jersey, the map's streets, and the city's own rules for widths, junctions, bridges and railways). Until then they were made of the old baked roads, in a folder and a part of the index of their own (`round`; tag `old-roads`).

The index says which they are: `land` (`squares_index.mjs --land <file>`, names of squares, or the index before). The game marks them (`kern/squares.h` Slot 16), and that does two things:

- **How they look** (`squares_town`): open land shows the aerial photograph as it is, on cliffs rock, paved where the land cover says so; no lots. It has both photographs and goes from the close one into the wide one over the last 280 m of the close one. Tarmac and paint have the city's colours: a bridge is one road from end to end.
- **How many cars** (`kern/cars.h` LAND): fewer than in the city.

A lane leads on into a square there isn't only where the map ends. Past the squares the terrain goes on as before; a bank joins the two. `tools/test/round.js` checks the line between city and land.
