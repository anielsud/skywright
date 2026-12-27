# Towns port notes (#642 towns)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The buildings are drawn by C++
([`kern/homes.h`](../../../../kern/homes.h)); the layer module [`towns.js`](../towns.js) has their materials, pictures and frame, and draws the other two of its three ids,
`world.towns.chunks` (the towns' buildings outside a city), `world.towns.rails` (the railways) and `world.towns.river` (the
canyon's river), all parts of Classic's
`world.towns.group` (`src/realBuildings.js` RealScenery). Parity needs: [`tools/test/parity_layers/towns.py`](../../../../tools/test/parity_layers/towns.py),
poses [`towns_poses.json`](../../../../tools/test/parity_layers/towns_poses.json).

## Inventory (Classic, Low)

- **The chunks.** A place with no city (islands, the canyon, Lauterbrunnen) builds its mapped footprints in C++
  (`kern/village.h`, the page's side `src/villageK.js`) a 1 km square at a time (2 km from Medium up): the squares within
  3.5 km of the start at load, the others once the camera is within the view and 1 km more, a frame's share at a time, or
  at once where something asks what is solid there. (Lauterbrunnen has 876 squares; at Low a flight sees those within 4.5 km.)
  Everything a building has is in its square's mesh, one vertex run per building (destruction.js): walls (facade programs
  on the street walls: plinths, doors, a chalet's masonry ground floor, shops), roofs (gable, hip, cut to the footprint,
  flat, thatch), fascias, barge boards, ridge caps, steeples, verandas, motel walkways (iron railings), chalet balconies
  (carved railings), bungalow decks on stilts, piers and jetties; from High, gutters and downpipes. The kernel hands over
  each square's pieces straight to `kern/homes.h` in the same module, which keeps only their positions once they are sent.
  A house is always planned on the ground without the baked layout (its type and heights hang on the ground, and the
  layout's chunks are in or not as the camera has moved), then moved onto the layout's.
- **What the build side writes later.** `relayout`: a baked layout chunk arriving moves each building standing in it onto
  its surface. `destruction.js setFlag`: a damaged building's dmg bytes. Both go into the piece while it is still here, else as vertex runs
  with the next frame.
- **The railways.** `kern/cityShown.h` Railways (after the start, World.later), a square a job of the stream workers': per 2 km square a fine ballast ribbon, a coarse one
  (every 5th point) and the two steel rails (Lauterbrunnen 243 meshes, 313k triangles; the canyon 51; New
  York's lines too). MeshStandardMaterial (ballast 0x4e463e rough; steel 0x8b9097, metalness 0.8), polygon offset, and
  `layout.clip`: inside a baked layout chunk the layout lays its own rails, so Classic discards these pixels there (a
  texture of the layout window's bits read per pixel). Shown by distance once the camera has moved 20 m: steel within 600
  m, ballast within 4 km, the fine ballast within 1.5 km and the coarse past it.
- **The river** (`buildRivers`, the canyon's Colorado: a ribbon on the downhill surface, one mesh, MeshStandardMaterial with
  a drifting ripple normal map): `world.towns.river`, `river_low` (#642 looks rest; before it `struct_low`, flat: no
  ripples or glints). The diffuse light per vertex with Classic's colour; per pixel ONE read of the river's own ripple map
  (its canvas uploaded once, mipmapped, at Classic's uv and drift: the layer sends the offset while the river shows), the
  normal tilted by it (normalScale 0.45, the ribbon taken as near flat), Schlick's Fresnel, envLite's sky at the reflected ray
  (x 0.5, Classic's envMapIntensity) and the sun's GGX glint at roughness 0.3: 118 fragment instructions, 1 read, no branch;
  vertex 361 (struct_low's was 428). Still differs: Classic's chop is a little coarser and its glints bigger near the camera.
- **Not this layer's**: the city (`world.towns.city` and its sub-layers), the landmarks and cables (`world.towns.landmarks`),
  New York's bridges (`world.towns.bridges`), the lakes (`world.water`'s objects).

## How they are drawn

- **The cut on the build side** (`kern/village.h` Mesh::cut). A wall written with a facade program is written
  as plain pieces, each with the atlas code its pixels draw in Classic's composed path (building_low.mat): a grid over the
  wall in (u, y), rows at the program's lines (the ground floor's top, the shade's foot under a band, the band's top, a
  doorUp door's first floor) and columns at the door's bay and, for shops, every bay; each cell the code Classic picks at
  its middle: a doorUp door (bay 0, v < 1, over any plinth), the ground floor (bay 0's door, door2 every n-th bay, else the
  ground code, v rescaled to the ground floor's height or 3 m for a plinth), the band, the upper floors. Tints as Classic's:
  the ground colour, the band colour, a shop's colour by three-bay group (the lean program's palette, Classic's hash in
  single precision), the shade under a band as the corners' colour. Neighbouring cells with the same code, v and tint are
  one quad. So every town triangle is plain-coded and `facade_lean` draws all of them: no composed path, no `_gf`.
  The cost: +50% vertices against Classic's quads (Lauterbrunnen within 5 km of the start: 595k -> 895k).
- **The vertex layout** is the city's (`kern/walls.h` CITY_AT, 28 B a vertex: int16 positions about the piece's middle with
  1/16 m in the transform, the int8 normal's quaternion, uv halves, colour, atl, dmg), converted from the chunk's three
  arrays at upload. A chunk is cut into pieces of whole primitives under 65,536 vertices (16-bit indices; the Builder writes
  each primitive's triangles after its vertices, so a run of the index list spans one vertex range). After the upload the
  chunk's uv and index arrays are dropped (only the draw side read them); positions, normals, colours, atl and dmg stay
  (relayout, destruction.js `look` and `setFlag` read and write them).
- **Two drawables a piece**: its triangles with a cut-out cell (railings, frames: `leanAtlas.js LEAN_CUT`) with
  `facade_lean_cut` (alpha test), the rest with `facade_lean`, so the discard is only where a railing is. A piece with a
  damage slot in its dmg bytes draws both with `building_low_dd` (the city's damage path: carving, holes, the fallen top).
  The pictures are the city layer's (`wallPics.js`), made again for this layer from the same atlas.
- **In the core, not in JavaScript**: each drawable's box (`DRAW_BOX`) culls it by the frustum and past Classic's view
  (`far` = RealScenery.view, horizontally from the box), ranks it near-first, and within 250 m of the box the core draws its
  tiles on their own, nearest first (`DRAW_PARTS`: each drawable's triangles are ordered by 125 m tile). Per frame
  the C++ sends only the window values (when they change) and visibility when the towns are shown or hidden (high up:
  `World.high`). A chunk is uploaded once the camera is within view + 1 km of it, a 6 MB budget a frame.
- **Night**: `facade_lean`'s own lit windows, from the game's window values (`BLD_U`, the place's light profile) and the
  towns' material's emissive (World.update: `windowMats`), the street-lamp glow on the walls' feet.
- **Rails** (`struct_low`, Classic's colours, roughness and metalness, Classic's polygon offsets): uploaded once within
  their distance + 1 km; shown by Classic's own rule once the camera has moved 20 m (the fine / coarse swap needs a near
  bound the core's `far` does not have). Instead of `layout.clip`'s per-pixel discard, each triangle whose middle lies in a
  chunk the layout window has on is left out of the index, written again when the window's bits change.
- **A World outlives a flight**: the chunk meshes stay in the core with the towns (`src/lastingK.js`), a next flight makes only the
  drawables.

## What differs from Classic (by design or not done)

- The lean facade's look, as the city's: windows' glass and lit rooms by flats, no interior mapping (Low has none anyway),
  shop colours another pick of the same palette where the GPU's `sin` differs from JavaScript's single-precision one. Since
  #642 facade detail the windows' mullions and frames are back (the atlas's dark edge spares them: `kern/atlas.cpp bar`), and
  `kern/village.h` Mesh::cut writes the detail layers (`src/facades.js LEAN_VAR`) through the piece byte (CUSTOM0 w, runs kept in the
  geometry's `userData.shR`, put in by this layer's `conv`): a shop group's striped awning where Classic's hash gives one (the
  shop's colour, not Classic's second pick), a band's mouldings (its v 0..1 over the band). The mouldings are a fixed shading.
- Below a building's floor datum (its downhill foot) a plinth (metric: 3 m tiles) runs on at its own scale, v linear in ly and
  negative there (#642 facade detail: before, v ran from 0 at the wall's foot and the plinth's texture was stretched); another
  ground code still runs linearly from the foot (Classic holds v at 0 below the datum: a row there would cost +10% vertices).
- A rail triangle across a layout chunk's edge is kept or dropped whole (Classic clips per pixel).

## The walls' far level (#642 vehicles rest)

- `Mesh::cut` (kern/village.h) writes each
  wall it cuts into more than one piece once more whole: one quad, the upper code from the foot to the top, the
  building's colour (as the city's far walls, cityBuild.js FAR_WALLS). The pieces' index ranges and the quad's go in
  `geometry.userData.lv` (near, far). Classic never sets it: its picture is unchanged.
- `Village::pack` (kern/village.h) orders each tile's triangles shared / near / far (per kind: main and cut-out cells) and gives each part its
  level and the tile's box over all three, so a tile switches as one; `kern/homes.h place` always sends a piece's parts with
  the distance `TOWN_FAR.d` (1 km; the core's `SG_PARTS_LEVELS`, INTERFACE.md): the ranked near split within 250 m and cull
  pieces past it as before, each part drawn only on its side of 1 km. `TOWN_FAR.d` changed at run time re-sends the
  parts (the popping check sets 1e9: every wall cut); `__skyTownFar = false` before the game loads: no far quads.
- What it costs: +272 k vertices at Lauterbrunnen (33.3 -> 41.8 MB of town meshes). What it saves: a third of the towns'
  vertex work from the air at Lauterbrunnen. Past 1 km the ground floor's door, shop and band colours become upper
  floors (one-pixel lines along the walls' feet in the popping check). Not done: merged roofs.
