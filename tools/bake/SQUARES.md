# From the final squares to the live game: New York's new roads

Checked in the code and by running every step for the 1,129 test squares (2026-12-24). The whole switch was then run once on a copy of the site with the whole city (4,844 squares); the sizes in 3 are that copy's.
`P` is the drawing's folder (`tools/proto` on its own branch), `O` is `P/stages/out`, `S` is `assets/real/nyc/squares`.

**The switch itself is one file**: `assets/real/nyc/squares.json`. With no squares in it (as committed today) the game is the old one; with squares, the new roads are on wherever there is one.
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
3. `node tools/bake/fits.mjs <setbacks.bin.gz> S` writes `S/buildings.gz` (2 s).
4. `node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc S` writes `S/farcity.bin.gz` (15 s; format 2, stored by column: `tools/bake/farPack.mjs`; the game refuses any other).
5. `node tools/bake/squares_index.mjs S --off 'sign_*'` writes `assets/real/nyc/squares.json`. Always last. `--off` names parts that are not to be drawn: the traffic bake's own signs and posts, which `kern/signs.h` draws. (Until 1.495.0 also piers, railings, barriers and tunnel fronts, which an earlier ground bake had in it: today's has not, and for two days the city had none.) The index counts the squares with road signs (`signs`): with any, `kern/signs.h` makes no gantries and no one-way arrows on the squares; street names and stop signs it always makes. `tools/bake/city_in.sh WORK TRAFFIC OUT [SIGNS]` does steps 1 to 5 into a new folder, but writes the index to `OUT/index.json`. Add `--water` only once the squares have rivers of their own.
6. Take the line `assets/real/nyc/squares` out of `.gitignore`; `S` must be a real folder, not a link (`tools/manifest.py` follows none).
7. Trim the old layout, now that `squares.json` says where there are squares, and make again what is keyed to its index:
   `node tools/bake/layout_trim.mjs nyc` says what would go; with `--write` it does it (1,917 of 3,021 chunks, 42.7 MB). Then, each with `node --import ./tools/test/node/setup.mjs`: `tools/bake/setbacks.mjs nyc` (16 s), `lanes.mjs nyc` (38 s), `groundmap.mjs nyc` (55 s). Delete the old `assets/real/nyc/farcity.bin.gz`.
   If the shore or the set of squares changed: `<venv python> P/plan/draw/sea_mask.py <WORK>/in assets/real/nyc/squares.json tools/bake/nyc_sea.png`, then `python3 tools/bake/sea_heights.py` (the coarse heights round the city, far.bin.gz, are sea where the squares or the photograph have sea: no false islands or shoals at the city's edge) and `node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/net.mjs nyc` (the older roads' network stands on those heights).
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

## 4. Old New York files

| file (MB) | at the switch |
|---|---|
| `farcity.bin.gz` (16.6) | delete: the index's `far` names the new one, and the suites follow it |
| `layout/`: 1,917 of its 3,021 chunks (42.7) | `tools/bake/layout_trim.mjs` deletes those that touch a square, which `src/layout/runtime.js` never fetches, and takes them out of `index.json`. The other 1,104 (20.1) are New Jersey and the rim: stay. Setbacks, lanes and ground map are keyed to that index: bake them again (2, step 7; the suites `layoutcheck` and `bakekeys` hold them to it) |
| `trees.bin.gz` (3.0) | not before a change in `src/flora.js`: without the file it returns early and leaves out the cells the squares' own trees are in |
| `groundmap.png` (4.3) | stays for New Jersey; baked again on the trimmed layout it is empty over the squares: 1.55 |
| `setbacks.bin.gz` (0.25) | stays: 2,500 buildings outside the drawing are still built the old way, and without it `src/realCity.js` works out the whole old road index at load |
| `signs.json.gz` (0.67) | stays: New Jersey's signs, and the gantries on the new roads as long as the bake has no road signs |
| `net.bin.gz`, `roads.bin.gz`, `lanes.bin.gz`, `structures.json`, `osm.json` (12.0) | stay: New Jersey's roads and traffic, rails, place names. A cut to New Jersey would need a bake of its own |
| `city.bin.gz` (17.3) | stays, **unchanged**: a building is known by its place in it |
| `bridges*.bin.gz`, `hi.*`, `far.*`, `fine.bin.gz`, `geo.bin`, `cover.png`, `canopy.bin.gz`, `meta.json`, `card.jpg` | stay: landmark bridges, land, photos, parks, the menu |

## 5. Old code

None can be deleted at the switch. New Jersey and the other three places (canyon, islands, Lauterbrunnen) still use the baked layout (`src/layout/`), the old roads (`src/roads.js`, `src/net*.js`, `src/laneGraph.js`, `src/laneBake.js`), the setbacks (`src/setback.js`, `src/layout/setbacks.js`) and their bakes. `src/layout/runtime.js` also starts the squares' own streaming, and people need `world.layout` (`src/crowd.js`), so New York keeps a layout index even if it were empty.
Once New Jersey has squares too, only New York's own can go: `src/groundMap.js`, `src/streetTrees.js`, `src/fineGround.js`, the setbacks' tape (`src/layout/setbacks.js`) and `farcity.mjs` without a folder. `src/setback.js` stays even then: the other places' villages use it (`src/villageK.js`, `src/realBuildings.js`, `src/destruction.js`).

## A place that is no city (Bora Bora, the Grand Canyon, the Jungfrau)

**None of the old roads is opened there** (`net.bin.gz`, `roads.bin.gz`, `layout/`). The one scheme for every such place, whoever used to ask the old roads for something:

- *What the squares can say, they say*: the ground and its kind, lanes, crossings, where trees may stand once a square is in. Street lamps are placed parts on them, as New York's are (`p/`, `parts.gz`; one post, `parts.txt` road_lamp).
- *What is needed before any square is in*, or by what never looks at one, is one small record of what the roads left, `roadside.bin.gz` (`kern/roadside.h` has the format; Bora Bora's is 56 KB): the terrain's points they had levelled, to the bit, for each size of grid (the coarse land, the squares made in the game and everything that stands on either take their heights from it); the streets' lines and widths (what plants, the launch pad and houses keep off); the few houses whose walls were measured on a road's own surface; the plazas; where 'On the road' starts.
- Nothing is worked out from it at load but the lists by cell that were made of the network before. A place has it or not by one flag (`kern/placeFiles.h` HAS_SIDE); a game that asks for it asks for none of the old files, and its World has no layout, no network and no road tiles (`World.aside`, `Making::aside`): when the last place has the flag, all that is behind its other side goes, and the flag.

`tools/bake/layout_roadside.sh islands` makes both (half a minute): `roadside.mjs` reads them off Worlds made the old way, of the old files, at every quality, so it only writes down what stood there; it stops where something can't be told exactly (streets not in whole cm, a lamp on a square with no file). The old files stay in the repository for the bakes and the tests (`E.ldOld`, `nodeWorld(..., { old: true })`); the site's download leaves them out (`tools/manifest.py`). The record names the network it was read off (`src/stamps.js` roadside): **bake it again after the network** or the terrain's heights. The `roadside` suite compares the place with the one made of the old files.
What is not the same: a tree beside a road in the far distance, till its square is in, stands on the levelled ground, not on the road's own surface (up to some 40 of 700,000 trees are there or not by that, a thousand or two a few mm higher or lower). A place with railways or road tunnels has not been through this yet: the tunnels' walls (`Making::roads` walls) and a deck's underside over old ground are not in the record.

`tools/bake/layout_squares.sh islands` (or `canyon`) makes a place's squares of its old baked layout, with no data of its own (half a minute, the Canyon over a minute): `layout_cut.mjs` has the game's own code mesh every chunk and its bridges, walls and paint, and cuts them at the squares' borders; `layout_squares.cpp` thins them into near and far; `squares.cpp --country` packs them; `squares_index.mjs --country` writes `squares.json` (`bed`: the ground goes on under the place's water, no ground is a paved lot).
A square is stored only where something is built: a road, a pavement, a bank, a bridge. All others are made in the game, by a stream worker, of the heights it has anyway (`kern/bare.h`, what a worker is sent: `tools/bake/bare.mjs`). The index only says where: `m`, runs of squares, those where the layout's natural ground is more than 0.3 m from the terrain's grid and one all round each stored one; `r`, those of them that are there only for that (the rim: they turn into the terrain's own heights). And `x`: a cell of the grid is two triangles, and which way the old bake split it follows no rule; on a cliff the two ways are metres apart. Where they are over 1 m apart in the middle, the index says which it was (7,000 cells), and the made ground goes through that middle. So no stored square lies beside the terrain.
Both squares at a border work its points out alike. A stored one's are made so when it is baked, so **a change of the natural ground (a place's heights, the airport's or a stunt pad's levelling, the snapping at the water) means baking its squares again**; the `bare` suite fails until then, where the squares are there.
A pavement's slabs and a track's ruts follow their street: a stored square has the streets near it at the end of its painted lines (`kern/squares.h` Ways).
A place with fine cliffs (`cliff.bin.gz`) has them in its squares: a stored one in full whatever the setting, a made one as Settings > Cliff detail says (`kern/bare.h` LIFT_CM: how near to them; `src/bare.js` liftsOf). The painted ledges are fainter there, as they were on the old fine chunks (`kern/scene.h` soilTo).
A railway's track is a placed part, 5.2 m of it at a time, laid along the line it had (`layout_rails.mjs`: `p/` and `parts.gz`, as New York's); its bed is ground, its bridges are structures of the square. The deck is put in from both sides: a square's faces are seen from one only.
**What drives there.** `tools/bake/layout_ways.sh islands` (seconds; `layout_squares.sh` runs it too) makes the squares' ways (`t/`, `kern/ways.h`) of the place's old lanes: `lanes_cut.mjs` writes down the lanes as the game has them, with their junctions, lights and names, `lanes_ways.cpp` cuts them at the squares' borders, lays them on the stored ground, joins them, and adds pavements to walk on and the painted crossings; the rules stand at its head. It opens each file as the game does and says how far off the ground a lane is at worst. Junctions with no room for a car between them become one, turns going right through, and a short lane between two is driven slower: else cars stood across both, each waiting for the other. No lights, names or stop signs are made up: a place that had none has none. The index is made with `--as` the old one, which keeps what only `layout_squares.sh` knows (`m`, `r`, `x`).
Once an index has any `t`, no old lane that touches a square is driven, so squares without a road need no file. A road on a square the game makes itself has no stored ground to lie on, and that square's ground would have no road in it either: the converter stops and names the place (bake the ground again: a square with a road is stored).
How many cars there are, how far out and which (`kern/cars.h` ABOUT, THICK, DRAWN_): as on the old roads, with no taxis or city buses. Nobody walks there: people are New York's (`src/crowd.js`, `kern/placeRest.h` crowd).
**Tunnels.** A road's tube is `TUBE`, its carriageway `FLOOR`, its strips of light `LAMP`; a railway's tube is `TUBE` too, over a bed of `BALLAST`. The faces are turned to the tunnel's middle line, since a square's have one side; portals, and every bridge, are put in from both. These are New York's kinds, but out of a city the game gives them the old roads' look, lit by the day (`kern/sheets.h` landed).

**Tall squares.** A square over 655 m from its lowest point to its highest is stored in height steps of 2 cm, up to 1,310 m (`kern/squares.h` `TALL`, a bit in the file; every other file is as it was). The cut makes its heights even, and those of its borders in the stored squares beside it.

**The Jungfrau** (`lauterbrunnen`): about 5 minutes, 2 of them the cut; 2,121 stored squares, 23 of them tall.

## The land round New York

New York's own squares were made of survey data; New Jersey and the rest round them had only the old baked roads. `sh tools/bake/layout_squares.sh nyc --round` makes squares of those as at a place that is no city, in `assets/real/nyc/round`, and puts them into the city's index as one more key, `round`. Trying something: `ONLY="--only -31,-13,-24,-6"` does a few squares, `CUT=<folder>` keeps the cut and uses it again. **After the city's own squares are baked again, this has to be run again**: its border is theirs.

**Why one index with a part inside it, and not two, or one mixed list.** A square already says whose its water is, but the index said it once for all. Two indexes would have meant two streams, two pools, two tables and a border between them in everything that asks for the ground. So there is one table, and a square's flags (`Slot::is`) say what it is: 16 no city's, 64 its ground, 128 its ways are from the round's folder. The city's keys, its bake's `id` and its files' addresses stay as they were: nobody downloads the city again, and none of its files changes by a byte. A square costs no more to look up. The land's squares have materials and a table of colours of their own (`squares_town`), in draws of their own, so the city's shader has not a line more to run; a place without such land makes neither. Tarmac and paint have the city's colours there too, so that a bridge is one road from end to end. Those materials have both air photographs, the close one and the wide one, and go from one into the other over the last 280 m of the close one, as the ground without squares does (`photoAt`); a square of the city has one or the other.

**The border** (`tools/bake/round.mjs`). The land's square takes the city's points along the side they share, at the city's heights, and the land behind is raised or lowered to meet them, over 30 to 60 m. Where the city has water the land goes under it: the city's water has no bed. Bridges and tunnels meet the city's own the same way, each by the deck it runs into. A square of the land beside the city is always stored, never made in the game.

**What the city lacks.** Its survey ends at a line, and here and there its roads do too, inside its last squares. From the border the old bridges and tunnels are followed inwards until the city's own roads begin (6 m from them; one over or under does not count), and what is found is added to a copy of the city's square in `round` (`own`): all the city's file has, then the old road, laid on the city's ground or hung as high as its deck. That is one square, the middle of the George Washington Bridge. A road that lies on the ground ends at the border, as it always did: in Nassau, along z = -6400, the city's squares go on for some way with nothing on them, and a street that went on would only end further in. Where both have a road the city's is the only one. Of the city's placed parts only those are left out of the copy that stand in the way (the parapet round the end of a deck that goes on now). A tunnel the city has too, within 20 m, is the city's: the two sets of data have the tubes in the Hudson and the harbour some way apart, and up to 12 m in height, so a tube there has a step or an end where the city's ground stops. Nobody can see it.

**What drives.** The old lanes become ways as elsewhere (`lanes_ways.cpp`), cut where the city's roads begin. There each of the city's lanes that ended or began with nothing is joined to the nearest of the land's, over 60 m; several into one let each other in. Those squares of the city have a copy of their ways in `round/t`, in which every number the city's file has stays. (The city's own lanes in the river tunnels lead on into squares it has no file for. Those are squares of the land now, with other lanes: in the copy such a lane ends there, and is joined like the others.)

**What is still opened of the old roads**: `net.bin.gz`, `roads.bin.gz` and `layout/index.json`. The layout's chunks are not (`"all": true`; `tools/manifest.py` keeps them off the site). The chunks that the site lost when the city's squares came are in `tools/bake/round/nyc`, for this bake only. Three of them were gone from the history too and were baked again from the old network; two of those without their railways, whose trenches the old game never showed there.

**Numbers** (December 2026): 1,763 squares stored, 1,566 made in the game, 1 of the city's with more on it; 32.4 MB (near 17.8, far 9.1, ways 4.5, parts 1.0) where the old chunks were 19.9; the index 134 KB before, 169 after. 48,266 lanes, 3,005 km. All of it is made in about two minutes from a kept cut; the cut itself takes some 25. `tools/test/round.js` checks all of this over the stored files.
