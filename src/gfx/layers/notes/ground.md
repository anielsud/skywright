# Ground port notes (#642 P1)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The ground layers ([`terrain.js`](../terrain.js):
`world.terrain`, `world.patch`, `world.detail`; [`tiles.js`](../tiles.js): `world.tiles.group`;
[`farfield.js`](../farfield.js): `farfield`), their shared [`groundKit.js`](../groundKit.js) and the global slots
([`frameGlobals.js`](../frameGlobals.js)). Patterns that worked:

- **Uniform values from the same objects Classic reads.** A three material's `userData.U`, `shaders.js` `FOG` / `TUBES` /
  `LEAN_U`, `Layout.U`: the draw side reads them each frame and sends a parameter only when its value changed
  (`kit.set`). Both modes then see the same values with no copy to keep in step. `gfx/test/materials/bind.js` has the
  uniform-to-parameter names per family.
- **Build-side state the game mutates in place** (World's core chunks, patch and detail: `updatePatch` rewrites their
  arrays; the layout's `trimCore` rewrites a chunk's index and draw range; `cover` sets `layers.mask = 0`): keep the
  World's own `BufferGeometry` as the data, upload an attribute again when its `version` moved (`needsUpdate`), mirror
  `drawRange` with `DRAW_RANGE` and `visible` / `layers.mask` with `VISIBILITY`. These objects are World-owned and few;
  never walk a scene graph for this.
- **Streamed things in New mode make no three objects** (`tiles.js`, `farfield.js` check `CLASSIC` from `mode.js`): the
  build side leaves its arrays on its record (`tile.draw`, `far.draw`), the draw side uploads them and sets the field to
  null, so nothing keeps a CPU copy for drawing. Subscribe to the build side's own notes (`TerrainTiles.onTile`) and
  check for replacements it does not note (a tile rebuilt at another detail replaces the old one silently).
- **`onBeforeRender` work** is called from `update` (the far field's `cull(camera, part)` -> `DRAW_RANGE`); the layout's
  `cover` of a mesh that is no longer a three object is the same test (`Layout.drawnOver`) when `maskVer` moves.
- **Textures from three objects**: `kit.tex(t)` uploads a `DataTexture`'s array or an `ImageBitmap` (web upload) once,
  and again when `t.version` moves; three's filters, wrap and anisotropy become sampler bits (`samplerOf`). Low caps
  anisotropy at `aniso.js` `LOW_ANISO`, as main.js caps three's (the null renderer reports 1, so don't read
  `anisoMax()` in New mode). A texture shared by several layers is the kit's, destroyed a task after the last layer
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
