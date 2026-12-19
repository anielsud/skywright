# Buildings port notes (#642 P2, part)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The layer is [`buildings.js`](../buildings.js)
(`world.towns.city`), its records [`src/cityDraw.js`](../../../cityDraw.js), its build side `src/realCity.js`.

- **A part of an owner.** The city's meshes are only some of `world.towns.group`'s children (landmarks, rails and
  lakes are others). Its parity file, `tools/test/parity_layers/buildings.py`, names such a part (`owner`, `keep`): Classic shows the owner, takes the owner's
  other objects off the camera's layers (layer 30, whole subtree), and runs a `before` hook as the flight starts to
  switch Classic to what the port draws so far (here `FAR.d = Infinity` and `SKY.on = false`).
- **Records, not three.** In New mode the build side fills plain records (`CoreGeo`, `CoreDraw`) where Classic made
  `BufferGeometry` / `Mesh`; its own logic (levels, culling decisions, occlusion) writes the same fields it wrote on
  the meshes (`visible`, the draw range, `userData.occL`). `CoreAttr` keeps the few fields of `BufferAttribute`
  that shared code writes (`cityBuild.js farPut`, `destruction.js setFlag`: `array`, `sent`, `addUpdateRange`,
  `needsUpdate`), so those keep working unchanged and the layer sends the ranges as `MESH_DATA` byte ranges.
- **Shared vertices, many index lists.** The core has no mesh that shares another's vertex buffers, and a drawable
  has no box of its own (it is culled by its mesh's box). A tall group's cells share its vertices, so its mesh holds
  one index list: the group mesh's, then every cell's, each drawable a range of it; and the layer culls each
  drawable against the camera's frustum itself (its own box), which also keeps the core's stats after culling.
- **Vertex layout on the build side.** `int16 x3` positions become `i16x4` (w = 1), the `int8` normals Filament
  tangent quaternions (`i16x4` normalized), `u8x3` colours `u8x4`, the `u8` damage byte `u8x4`: 32 bytes a vertex
  (Classic's 21). Converted at upload, a buffer at a time (6 MB a frame at most); the writer's arrays dropped once
  sent, as Classic's `onUpload` did.
- **Integer textures.** The core refuses to bind `RGBA32UI` (INTERFACE.md section 8), so `building_low`'s facade
  words (`tFacU`) are an `RGBA32F` table of 16-bit halves (2 texels a facade program), split from `FAC_UTEX`.
- **Mesh lifetime.** A World can outlive a flight (a restart keeps it): the meshes stay in the core with the
  World's records, only the drawables are made per flight; another World's meshes are destroyed at the next create.
- **Not ported yet** (New mode draws without them, Classic unchanged): roof furniture (instanced,
  `building_low_f`), far cells (a cell past `FAR.d` draws its near mesh), the far skyline (`skyline.js`: each far
  group draws its own mesh), the far city (`farCity.js`: not loaded in New mode), relief and signs (Medium up).
- **Two twins.** As Classic's `useSolid`, a geo with cut-out cells (frames, railings) or damage draws with
  `building_low_dd` (colour atlas + `tData`, alpha test, damage carving from `DMG.data`), the rest with the solid
  `building_low` (packed atlas, no discard); a drawable is switched (`DRAWABLE_SET_MI`) when its geo's `dmg.cut` turns
  on. Most tall groups have a cut cell somewhere, so most of the skyline draws with the cut twin, as in Classic.
- **Frame-wide values** (fog, sun, hemisphere, ambient, exposure, the lean sky fill) are the core's global slots:
  `building_low.mat` (all four variants) is `SG_GLOBALS 1`. Only the window lights and material colours (`bld`, `uLit`,
  `uProf`, `diffuse`, `emissive`) go per material instance, and only when they change (2 instances). The port first fed
  all of them per instance, about 25 parameter records a frame on each instance.
- **Stats**: every building drawable is on `BITS.city` (32) besides `world`. (The port first had one bit each for tall
  groups, cells and low tiles, 16 / 32 / 64; 64 is the sky's offscreen bit, which view 1 does not draw.) The layer's
  own per-kind counts are in `ctx.stats` (`city.core.stats`: drawn and triangles per kind, culled, occluded).
