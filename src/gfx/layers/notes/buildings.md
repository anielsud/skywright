# Buildings notes (#642)

From [`src/gfx/LAYERS.md`](../../LAYERS.md). The layer is C++: `kern/cityDraw.h` makes and keeps up to
date what is drawn, `kern/town.h` says what shows of the near city, `kern/horizon.h` of the far one, `kern/walls.h` has the wall
programs. [`buildings.js`](../buildings.js) fetches the materials, [`wallPics.js`](../wallPics.js) uploads the pictures, and `src/realCity.js`
and `src/farCity.js` hand over what was built through `src/cityDraw.js`. How it came to be, with counts and tablet times, is
in [`src/gfx/STATUS.md`](../../STATUS.md) and this file's history.

## Meshes

- **Made whole by the city's kernels.** `kern/cityOut.h bufsOut` writes the six buffers as the core holds them (32 bytes a
  vertex), the index list is split by program (`splitTo`), and a cell's draw pieces come with it (`kern/cityTall.h`). The page
  converts nothing, and lets the arrays go once they are uploaded.
- **A tall group** is one mesh: its own levels' list (what a far group draws, tallest first), its cells' lists, then their far
  lists. Every cell, far cell and far set is a range of it. Past 65,535 vertices a group is several meshes of whole cells
  (chunks), so indices stay 16-bit; `SplitGeo` (realCity.js) passes damage on to the right one.
- **Far copies** (simplified buildings for a group's own levels) are written into room kept at the end of the group's vertices,
  and their list over the group's own, never longer than it.
- **Far lists** draw a cell past 1 km: each wall as the one quad it was before the ground floor was cut from it, on the cut's
  own corners, so no vertices of their own.
- **Handed over as they are used up.** The module's memory never shrinks and a city's meshes at the start are ~150 MB, so they wait
  on the page and go in at most 6 MB ahead of what a frame sends (`CityK.feed`), with what was written into them meanwhile, in
  order; the module lets go of each once it is sent.
- **A World outlives a flight** (a restart keeps it): its meshes stay in the core, only the drawables are made again. The meshes go
  when both the World and the layer have let go, whichever is first (`src/lastingK.js`); the module they are in waits for that
  (`src/lentK.js` keep).

## Damage

`destruction.js` marks a building's vertices with a byte: 0 intact, 1-254 its slot in the damage table, 255 gone. The buffer's
second byte is the vertex's stack rank, written again with it. The first mark turns on the geo's cut program, a slot the
carving one.

**Stack ranks**: several parts of one building can stand on the same footprint, each built from the street up, so their walls lie in
one plane and the depth test picks a winner by rounding. Each building ranks one above the earlier ones it overlaps, and the
vertex shader moves it 4e-6 of its distance a rank towards the camera, so the later one wins. The real fix (not building a part
over another's footprint) would change the setback tapes.

## Order, pieces, culling

- Filament sorts opaque draws by a coarse bucket of the distance to a box's CENTRE, then by material. A ~500 m cell the camera stands
  in would draw after everything beyond it, so the core ranks each drawable by its box's nearest point (`NEAR_FIRST`).
  Within a rank the material made first draws first: the walls' program before the ground floors'.
- A drawable is culled by its own box (`DRAW_BOX`), as the mesh's covers the whole group.
- Distance levels are the city's own (`kern/town.h`: each drawable a row, what changed sent by `cityDraw.h` tell); occlusion is the
  core's (`occlusion.inl`). A drawable's box and pieces go when it is first shown. A tall group's cells can be made
  before their occluders are known, and a far set's bounds change: both are then sent again (`redo`).
- `World.highHide` hides the towns from high up and sinks the far city; the layer reads `World.high`, `farGone` and the far
  city's height itself.

## Roof furniture

One instanced drawable per kind and tall group or low tile, over a unit shape shared by all; its instances in blocks of 64 m, the
ones in view drawn. Each needs a material instance of its own (the core's rule), so the window lights go to each, when they
change.

## The atlas

`leanAtlas.js` (`kern/atlas.cpp`) bakes the packed atlas per code into a texture array with its own mips (windows keep their contrast far off: never
`generateMipmaps`), again when the photos repaint it. Layers past the 64 codes are details (a moulded cornice, a band, an awning),
named by a vertex's shade byte.
