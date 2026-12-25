# Ground port notes (#642 P1)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The ground layers ([`terrain.js`](../terrain.js):
`world.terrain`, `world.patch`, `world.detail`; [`tiles.js`](../tiles.js): `world.tiles.group`;
[`farfield.js`](../farfield.js): `farfield`), their shared [`groundKit.js`](../groundKit.js) (textures) and the global slots
([`frameGlobals.js`](../frameGlobals.js)).

**Who does what.** These layers, the roads' ribbons (`roads.js`) and the layout's streets (`layout.js`) are drawn by C++ in a
pen's records (`LAYERS.md`): `kern/land.h` (every piece of ground: its program, parameters, textures, whether it is shown),
`kern/streets.h` (the layout's chunks and blocks made into meshes), `kern/farland.h` (the far field and which of its sectors
are in view). `src/landK.js` is the page's side: a *skin* names where a kind of ground's numbers and pictures come from (the
three materials' uniforms); once a frame `feed()` reads each of them once into the C++'s bank and one call draws the frame.
Nothing in the bank changed: no piece is looked at again. The layer files fetch materials, hand arrays over once as they
come and take them back. Tests: `tools/test/landk.js` (against the JavaScript it was ported from, `tools/test/ref/land.js`).

Patterns that worked:

- **Uniform values from the same objects Classic reads.** A three material's `userData.U`, `shaders.js` `FOG` / `TUBES` /
  `LEAN_U`, `Layout.U`: the draw side reads them each frame and sends a parameter only when its value changed
  (`LandK.feed`, `kern/land.h dress`). Both modes then see the same values with no copy to keep in step. `gfx/test/materials/bind.js` has the
  uniform-to-parameter names per family.
- **Build-side state the game changes in place** (World's core chunks: the layout's `trimCore` rewrites a chunk's index and draw range; `cover`
  sets `layers.mask = 0`): keep the World's own `BufferGeometry` as the data, upload an attribute again when its `version` moved (`needsUpdate`),
  mirror `drawRange` and `visible` / `layers.mask`. These objects are World-owned and few; never walk a scene graph for this.
- **The ground round the camera** (`world.patch`, `world.detail`) is worked out in C++ (`kern/closeup.h`, `src/closeUpK.js`) and uploaded from where
  it lies, when its square has moved and it is shown. Anything finer that draws all of a square's ground is asked for in one place: `CloseUp::detail`,
  the line marked "what else draws this ground".
- **Streamed things in New mode make no three objects** (`tiles.js`, `farfield.js` check `CLASSIC` from `mode.js`): the
  build side leaves its arrays on its record (`tile.draw`, `far.draw`), the draw side uploads them and sets the field to
  null, so nothing keeps a CPU copy for drawing. Subscribe to the build side's own notes (`TerrainTiles.onTile`) and
  check for replacements it does not note (a tile rebuilt at another detail replaces the old one silently).
  **Since the arrays are gone, the next flight's layer in the same World (a Fly again, a vehicle switch) cannot upload
  them again**: whatever the core holds for them must outlive the layer while its World does (`tiles.js` `HELD`, as the city's and the towns'
  houses, `src/lastingK.js`: the meshes and maps kept, only drawables and instances made per flight; held through
  WeakRefs so a World is never kept by it). Before readiness 3 every restart dropped the tiles and drew none until each
  was built again (0 of 40 at New York, the space view's pale patch). The far field rebuilds at each flight's start.
- **`onBeforeRender` work** is called from `update` (the far field's sectors in view, `kern/farland.h see` -> `DRAW_RANGE`); the layout's
  `cover` of a mesh that is no longer a three object is the same test (`Layout.drawnOver`) when `maskVer` moves.
- **Textures from three objects**: `kit.tex(t)` uploads a `DataTexture`'s array or an `ImageBitmap` (web upload) once,
  and again when `t.version` moves; three's filters, wrap and anisotropy become sampler bits (`samplerOf`). Low caps
  anisotropy at `aniso.js` `LOW_ANISO`. A texture shared by several layers is the kit's, destroyed a task after the last layer
  goes (its users, the material instances, are destroyed after the layer's `dispose`).
- **Per-frame records are absolute state.** `Layers.show` writes visibility for the drawables made through
  `ctx.drawable`; a layer that also sets visibility itself must send it every frame (one `VISIBILITY` record for all its
  drawables), not only on change, or a cached "unchanged" hides a `show` behind it.
- **Stats per family**: every ground drawable is on `BITS.ground` (16) besides `world`; the core counts draws and
  triangles per bit (`stats.layerDraws`), and `gfx.statsConfig({ culled: true })` gives the after-culling counts
  (`layerVisible`), which is what Classic's `renderer.info` counts. (The port first had one bit each for terrain, tiles,
  far field and layout; 64 and 128 are the sky's offscreen bits, which view 1 does not draw, so they were merged.)

Traps:

- **Integer textures cannot be bound** (`MI_TEXTURE` refuses RGBA32UI): bit masks go as 16-bit halves in RGBA32F
  (`layout_cut.glsl`'s `layBits`).
- **The core binds no dummy** to a sampler that was never set: bind every sampler a material declares (a 1x1 white
  `DataTexture` will do).
- **parity.py and the sky table**: everything derived from the table reaches the ground's fog and light: the lite fog's
  ring (`FOG_RING`) and envLite's horizon and zenith (`World.atmo`), not only the fog colour. Since the sky port they are
  real in New mode, so the default comparison uses them; `--sky <hex>` pins them all in both modes. parity.py does not
  force a kept owner visible (the game hides the detail patch from high up).
- **NYC's ground at Low is mostly the layout's**: inside drawn layout chunks the core terrain, patch and detail are cut or
  hidden, so poses in Manhattan show little of them; a pose high and far shows the core, the tiles and the far field.
- **The lean ground programs, picked per drawable** (#642 ground adopt; `gfx/materials/CONVENTIONS.md` "Cheap ground
  programs"). Each family (`terrain_low_layout` for the core terrain, patch and tiles; `terrain_low_detail`;
  `terrain_low_rot` and `terrain_low` in the layout) has a ladder of lean outputs, cheapest first, each with the
  features it keeps: `_nc` none, `_lean` the city paving, `_m` + the far-imagery edge and the tunnel mouths, `_s` + the
  terrain shadow (normal and lighting per pixel), `_f` + the rock bands (every feature). `kern/land.h need`
  takes each feature's own fragment condition over the drawable's box (tubeBox / tubeY with tubeN, rockK.w, shadowOn,
  satHi's inner rect, coverR) and `outOf` the first output that has them all, when any of those numbers moves (the tubes follow the
  camera, a low sun turns the terrain shadow on): a change is a `DRAWABLE_SET_MI` (terrain, layout: one instance per
  output; tiles: a new instance per tile). The layout_lean outputs require no custom attribute (the tiles' and core
  chunks' meshes have only positions: no 0x319 on their swaps). Every lean output is warm-drawn at create (a degenerate
  triangle per instance, `warmUp`, as buildings.js; since #642 D1 the core's warm-up, from `OUTPUTS`: LAYERS.md "Warm-up"). The layout family's lean outputs keep the normal per pixel (the tiles' normal maps carry relief at
  twice the mesh's spacing: per-vertex lighting would blur it); the others light per vertex unless shadow or rock bands
  need the normal per pixel.
