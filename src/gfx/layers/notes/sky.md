# Sky port notes (#642 P5a)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). Drawn by C++ through the pen: `kern/skies.h` (`Dome`, `SkyTable`), called by [`sky.js`](../sky.js) (`world.sky`). What it does: the
sky-view table is baked by the core (an offscreen view, `gfx/materials/sky_lut.mat`), its two CPU rows come back by readback, and the dome is `sky_low.mat`.

- **One table a World, held by what reads it** (`src/skyK.js SkyTable`): the dome, the overcast decks and the sea of cloud. Whichever of them comes first in a frame has it baked; the last
  to go drops it, so nothing is ever bound to a texture that is gone. The page asks for the rows read back (a promise) and hands them to C++, which fits the haze's curves from
  them (`SkyTable.rows`, `down`) straight into `kern/air.h`'s numbers; the World gets the two mean colours it lights by.
- **The moon's face** is put up from its image straight into the texture. Nothing else may be queued for that texture first: the core's own upload runs later and covers the picture (the
  moon was a plain grey disc for as long as a grey fill was queued before it). A grey texel stands in until the image is here.
- **Tests**: `tools/test/airdraw.js` runs the sky, clouds, water and weather beside the JavaScript they were ported from (`tools/test/ref/sky/`) on real Worlds.

- **The atmosphere colours are the game's own objects, now correct in New mode.** `World.atmo.horizon` / `zenith`,
  `scene.fog.color` (so the clear colour), `FOG.envLite*`, the water's, clouds' and deck's sky colours: all
  set by `World.applyLighting` exactly as in Classic, which the sky layer calls again when its readback lands. Read them
  from there (or from the global slots, `frameGlobals.js`, which are fed from them): never recompute sky colours in a layer.
- **Latency.** A new light (sun, haze) bakes the table that frame; its colours arrive two frames later (the readback's
  frame plus the promise). While the light keeps changing (a fast clock) the World's next `applyLighting` takes them, so
  there is no extra call; once it settles, one more `applyLighting` runs. For a test: wait at least 3 frames after
  `setTime` / `setWeather` before reading colours. `SkyTable.count` (src/skyK.js) counts bakes, reads and applies.
- **Offscreen passes: `BITS.offscreen` (128), `BITS.offscreenHigh` (64).** View 1 draws every bit but these
  (coreLoop.js). A bake pass puts its full-screen drawable on such a bit and makes its own view with
  `viewLayers(BITS.offscreen, view)`. Two passes that must not see each other's quads need two bits; all 8 bits are now
  taken (LAYERS.md "Bits"), so a third pass shares one of these with a pass on another frame, or a stats bit is given up.
- **The dome follows `World.sky.visible`** (hidden in overcast, storm and the like, where the clear colour is the sky),
  sent when it changes. Its values and the camera's clip matrix come from `kern/air.h`. It first drew in every weather; parity hid that because it forced a
  kept Classic owner visible (fixed with the integration of the sky, ground and buildings ports).
- **The bake quads are shown whatever is hidden.** `Layers.show` / `only` must not hide them: with `world.sky` hidden a change of light once baked an empty table, and every colour read from it went dark.
  They belong to the table, not to a layer, on the offscreen bits, which only the bake views draw.
- **Full-screen and far-plane geometry: device domain.** `vertexDomain : device` with `material.clipSpaceTransform`
  (a mat4 parameter) gives any clip position. Filament then maps clip z as `z * -0.5 + 0.5` *without* w, so a clip z of
  exactly 1 lands on the far plane (reversed-Z 0) whatever w is: the dome's transform is the projection times the view
  rotation with its z row set to (0, 0, 0, 1). Use culling off on such drawables (`culling: false`): Filament would test
  the mesh's box against the frustum in world space.
- **Draw order: blended draws go in channel 5 (`ORDER.transparent`, 40..46).** `ORDER.sky` is now 47 (it was 56,
  channel 7, which would have painted over every blended draw). `orderOf3` still maps a renderOrder of 1..9999 to
  channel 4 (`ORDER.ordered`): right for opaque things with an order of their own, wrong for blended ones (the cloud
  deck has renderOrder 1 and is blended): a blended port must put itself in channel 5 and carry the three order as
  the blend order (`drawOrder(id, ORDER.transparent, { blendOrder, globalBlend: true })`).
- **Render-target texels are GL rows** (row 0 = the target's bottom = uv.y 0), as three's are, so a table baked by the
  core samples with the game's own lookups unchanged, and `readback(target, x, y, ...)` counts y from the bottom as
  three's `readRenderTargetPixels` does. Uploaded images are the other way up: the core's row 0 is the image's top, where
  three's `flipY` puts it at v = 1. A material that samples an uploaded image at a computed coordinate (not a mesh uv,
  which Filament flips) flips v itself (the moon's face in `sky_low.mat`).
- **Stars twinkle by game time** (`uTime`): parity.py pins it to 0 on both sides whenever `world.sky` is shown
  (`tools/test/parity_layers/sky.py`).
- **Up high** (space.js): the table is re-baked from the camera's height into a second target (`BITS.offscreenHigh`,
  its own view) whenever the World bakes one there, and Low's haze from high up is read from it
  (`SkyTable.down`: one row looking down, per bake from 4 km, and once from 20 km after each change of
  light). The sky above the horizon, the stars by daylight and the glare round the sun match Classic at 20 km.
- **The planet from high up** (#642 world rest, [world-rest.md](world-rest.md)): `sky_low_space`, swapped in while space > 0.
- **Not ported:** the table's ground-map rows (`sky_lut.mat` writes them black: the local world's far edge does not
  fade into a coarse map of the planet as in Classic), the cirrus layer (none at Low), the dome at
  Medium and above (there the game's dome reads the table per pixel and fades below the horizon into `fogTarget`; New
  mode draws the Low dome at every tier, so below the horizon it takes Low's fog ring, which only Low keeps up to date).
  The table and the CPU colours are right at every tier. The reflection environment
  (`envSky`, Medium and above) is not drawn in New mode.
