# Road structures port notes (#642 P3, road structures)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). Three layers, one owned material source
([`gfx/materials/struct_low.mat`](../../../../gfx/materials/struct_low.mat)), one core record extension (`DRAW_BOX`
`SG_BOX_FAR`). Their parity needs: [`tools/test/parity_layers/road_structures.py`](../../../../tools/test/parity_layers/road_structures.py).

| Layer | Classic objects | Output |
|---|---|---|
| [`world.roadGroup.structures`](../roadStructures.js) | part of `world.roadGroup` ([src/roadsK.js](../../../roadsK.js), [kern/roadTiles.h](../../../../kern/roadTiles.h), per road tile): bridges (`concrete`: decks, parapets, girders and railings by tier, pier caps, 8-sided piers, abutments), tubes (`tubeMat`: walls, vault, walkways, mouth plates, portals' headwalls outside the baked layout), the tubes' light strips (`tubeLight`), the street lamps' posts (`poleMat`, an InstancedMesh a tile) and their glow (`lampMat`, additive points) | `struct_low` (concrete, tube), `struct_low_unlit` (strips), `struct_low_inst` (posts, 1-texel records), `lamp_pts_low` (glow) |
| [`world.towns.bridges`](../landmarkBridges.js) | the landmark bridges and the Statue of Liberty's pedestal, stored models (src/bridges.js; baked by tools/bake/bridges.mjs, which stands them on the network's decks): a mesh a bridge with its detail levels as draw ranges, Low's suspenders as lines, the others' cables | `building_low_ddn`, `struct_low_line`, `struct_low_cable` |
| [`world.towns.bridgeLights`](../landmarkBridges.js) | Ultra: the bridges' night lights, from the same file, with the runway lights' material once the World has it | `lamp_pts_low` (`things.h points`) |
| [`world.layout.structures`](../layoutStructures.js) | objects of `world.layout.group` (src/layout/runtime.js): `layout walls <chunk>`, `layout block <k> walls` (retaining walls), `layout rails <chunk> near` (rails and sleepers), `layout rails <block> ballast` / `deck` / `tube` | `struct_low_tex`, `struct_low_vcol`, `struct_low_det`, `struct_low` |

All four are drawn by C++ ([`kern/things.h`](../../../../kern/things.h) `built`, `posts`, `span`; the page's side [`src/thingsK.js`](../../../thingsK.js)): a layer hands
each mesh over once with the kind of thing it is, and C++ makes the records, shows, places and drops it. Checked by the suite `structk` (tools/test/structk.js) beside the JavaScript it was
(tools/test/ref/airlayers/).

## Inventory (NYC Low unless stated; Classic's objects, what streams, what Classic does per frame)

- **world.roadGroup**: 137 road tiles (2.5 km squares), built nearest first as the camera nears (`group.userData.update`,
  World.update, the frame's `roads` budget), drawn to `ROAD_D` 4 km at Low; a tile's lamp posts to `POLE_D` 1 km (twice
  `DETAIL_D`). Per tile, merged per material: one bridge mesh (position + normal, indexed by `mergeAll`), one tube mesh,
  one light-strip mesh, one posts InstancedMesh (88 vertices, 48 triangles a post), one Points of lamp heads, and the
  road ribbons (below). At the start (18 tiles built): bridges 157k triangles in 16 meshes, tubes 28k in 6, strips 3k in 6,
  4,523 posts (217k triangles) in 17 sets, 4,523 lamp heads; the whole place: 2,881 roads with decks, 101 with tubes,
  10,358 lamps once every tile is built. Lamps: on `main` roads (and not real-place streets, highways or mountain roads),
  every 4-6 points, placed again on a baked layout chunk's kerb when it arrives (`relamp`: the tile's lamp objects
  swapped). Per frame Classic: the tile build budget; every 20 m moved, each tile's meshes shown within D, its posts
  within POLE_D; World.update sets `lampMat.opacity` (dusk to dawn) and hides the whole group from high up.
  Transparency: the lamp glow only (additive, no depth write). Emissive: the tubes' lining (0x2a2924) and the strips
  (MeshBasic, not tone mapped). No animation.
- **The ribbons in the same tiles** (tarmac, shoulders, pavements and kerbs, the decks' and tubes' carriageway, paths,
  plazas, skirts; `road_low`-family three materials with `rinfo` / `rjunc`): at NYC Low only the roads outside the baked
  layout's chunks are meshed (`mapped`: wholly-baked roads never are), a few thousand triangles at the start; on islands
  (no baked roads) they are most of the place's roads. Ported since in their own layer (`world.roadGroup.ribbons`,
  [world-rest.md](world-rest.md): the `street_low` lean family and `path_low_vl`).
- **The landmark bridges**: one file for Medium, High and Ultra (Medium's mesh is the start of High's, High's of Ultra's; a tier
  opens and sends only its part), one for Low, each array sent as it lies in the file. Their texture coordinates are half floats: sent
  as such (read as whole numbers, the stone was one flat colour).
- **world.layout.group's structures**: per chunk walls (shown while their block has no merged walls), per fine chunk
  rails and sleepers, per block ballast, rail decks with their piers, rail tubes; made and removed with the chunks
  (runtime.js). NYC start: 15 + 2 wall meshes (37k triangles), rails 1 near (0.7k), 2 decks (10k), 1 tube;
  Lauterbrunnen: 27 + 5 walls (24k), 6 near rails (138k), 5 decks (8.8k), 7 tubes (1.8k).
- **Not in any of these** and still unported: the rail line (`net.rail`: no place has one today). The Statue of Liberty and the road ribbons: ported since
  ([world-rest.md](world-rest.md)).

## How they are drawn

- **Static data uploaded once per streamed piece.** roadStructures.js asks the road group each drawn frame for what it hasn't had (roadsK.js `fresh`,
  `took`): a tile's meshes as the one block its job gave, read where it lies (things.h by `thingsRoad`), or its lamps placed again, for which the old ones go; layoutStructures.js listens to what the layout's Place says comes and goes (`src/place.js` `onAdd`,
  `onRemove`), no walk of the scene; landmarkBridges.js uploads once at the flight's start, and C++ picks each bridge's level by the camera's distance from its line
  (`Things::levels`).
- **Draw distances in the core.** Each tile drawable has a `DRAW_BOX` with `SG_BOX_FAR` (new, gfx/core/drawbox.inl):
  culled by the frustum and past `far` m of its box horizontally, every frame, from the box sent once: D + 0.21 TILE for
  the meshes and the glow, POLE_D + 0.21 TILE for the posts (roads.js measures from the tile's circle, centre less
  0.71 TILE; a box's nearest point is within 0.21 TILE of that). The JavaScript sends visibility only when the game's
  state changes (the layer shown, the group hidden high up, the lamps on).
- **Posts by instancing.** One shared 88-vertex mesh; per tile one instance set of 1-texel records (x, y - 0.2, z, yaw),
  one material instance each (the core binds an instance table to its material instance: a second set on one is
  refused, `IN_USE`). A tile holds a few thousand posts at most, far under 32,767.
- **Lamps at night are points, not lights.** The heads are `lamp_pts_low` points (the glow map, additive, sized with
  distance as three's PointsMaterial), shown while `lampMat` is (World.update's opacity, sent as `pts.z`); the ground's
  pools are the lean pavement program's (`street_low_walk_lean_lamp`).
- **Lean programs** (`gfx/materials/CONVENTIONS.md`): the untextured outputs work out the whole colour per vertex
  (standard light with the albedo, tone map, encode, fog) and the fragment writes one variable: no read, no branch.
  The walls and the ballast read their one texture per pixel and take the light per vertex as albedo factors. Metalness
  (posts 0.6, rails 0.8) scales the diffuse; no environment reflection at Low.
- **Warm draws**: struct_low, _unlit, _inst and lamp_pts_low (roadStructures.js) and _tex, _vcol, _det
  (layoutStructures.js) are drawn once off screen at the layer's start (3 drawn frames), so the night's first glow or a
  chunk's first wall in flight does not stall a frame (Chrome compiles a program at its first draw).

## What differs from Classic (by look; pictures in the PR)

- Per-vertex lighting on the concrete: the faces are flat and matte, so it matches; a long deck face under a low sun
  can show its specular as a gradient rather than a spot.
- The glow points: the same size and colour rules (lamp_pts_low as the traffic's lights).
- The posts' metal: diffuse darkened by the metalness, no reflection (Classic has none at Low either).

## Counts (Mac, #642 road structures)

- **Parity** (`parity_all.py --quick`, NYC noon): alone, `world.roadGroup.structures` MAD 0.026 / 0.043 / 0.040 (cruise,
  street, harbour; at most 0.19% of pixels over 8/255), `world.towns.bridges` 0.003-0.005, `world.layout.structures`
  0.000-0.019; draws New / Classic about equal (20 / 22, 20 / 23, 14 / 14 for the road structures).
- **Fragments** (`tools/gfx/fragcount.py`, 1920 x 934, New after against main): pose A +0.035 per pixel, +39 draws;
  pose B +0.014, +48 draws; on the Brooklyn Bridge deck (`--at BR=-4356:47:12047:104.4`) +0.062, +20 draws, of which
  struct_low 0.216 per pixel shaded and 0.082 of the screen owned (Classic's world.roadGroup there: 0.214 / 0.082).
- **Core-submitted at pose B** (the three layers hidden one at a time): road structures 23 draws / 159k triangles,
  landmarks 5 / 6k, layout structures 12 / 284k (the near rails and sleepers round Midtown are most of it).
- **CPU per drawn frame** (`tools/test/drawcost.py`, 4x throttle, interleaved with main, load 8-23): the three layers'
  updates 0.10-0.15 ms together; the core's render +0.5 / -0.04 / +0.08 ms at A over three pairs: within the noise.
- **Memory in the core** (NYC Low, pose B): road tiles 9.3 MB (18 tiles; posts 16 B each), landmarks 0.3 MB, layout
  structures 52 MB as first written, of which the near rails 47 MB: now their colour and metalness in 4 bytes a vertex
  (about 30% less for them); the same arrays Classic uploads.

## Draw distances (#642 vertex cost)

- **The rails** (`layoutStructures.js RAILS_FAR`): a fine chunk's rails and sleepers are culled past 400 m (horizontally, to
  the mesh's box: `DRAW_BOX` far). From the street pose B the rail yard west of Penn Station (one mesh, 247k triangles,
  529k vertices, ~700 m off) was a fifth of the frame's vertex work and drew no pixel: behind the towers, and every one
  of its triangles in the frustum under a pixel's area (`tools/gfx/vertcount.py`). Pictures with the rails hidden at A,
  B and the route's 2 s changed no pixel past the frames' own noise. Classic still draws them: New against Classic at a
  pose with the yard far off in view differs by those sub-pixel specks.
- **The lamp posts** (`struct_low_inst`, one instanced draw a tile within 1 km): in blocks of 125 m squares, those in view and
  within `POLE_D` drawn. Whole, they were 108k triangles at A, 10% of the vertex work, 37.6k of the biggest tile's 41.4k outside the frustum.

## Traps

- **An instance table belongs to one material instance.** `INSTANCES_CREATE` on a second drawable with the same material
  instance logs `IN_USE` ("instance N holds the rows of instances M") and the drawable is refused: every later record on it
  is `DEAD`.
- **The parity file uses `objects` for the layout's structures** (they are world.layout.group's children, and layout.py's
  prep takes them off Classic's camera for the ground's own shots): wanted, `objects` puts them back on.

- **Cull pieces and lamp blocks (#642 cull2).** A tile's bridge and tunnel meshes are cull pieces of 250 m squares
  (`STRUCT_PIECES`, pieces.js); a tile's lamp posts are sorted by 125 m block, each block's box sent with
  `instanceBlocks` (`LAMPS`), its far `POLE_D` from the block (roads.js shows a tile's posts while the camera is within
  POLE_D of the tile's circle, so posts up to POLE_D + 1.4 tiles off were drawn: under 0.15 px wide). The layer's
  vertex work went from 122 / 119 / 119 M instructions (A / B / C) to 8 / 15 / 15. `LAMPS.on` false at run time: the
  same records whole (src/gfxDiag.js 'A/B lamps whole').
