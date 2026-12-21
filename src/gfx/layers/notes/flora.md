# Vegetation port notes (#642 P4)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide).

Layers: [`flora.js`](../flora.js) (`world.flora.group`: the near and mid models of trees, shrubs, logs and rocks, a
city's street trees with them, and the octahedral impostors; `canopy`: the far canopy). Materials:
`gfx/materials/veg_low.mat` (`veg_low`, `veg_low_rock`), `octimp_low.mat` (`octimp_low`, `octimp_low_solid`),
`impcap_low.mat`, `impsup_low.mat`, `canopy_low.mat`; the frame-wide values are the global slots (`SG_GLOBALS 1`).
Low only (Medium and above have near detailed models, shadow-casting near trees and ground cover: not ported).

- **The build side writes into stand-ins.** In New mode (`World.renderer.isNullRenderer`) `src/flora.js` and
  `src/farCanopy.js` make no three `InstancedMesh`, material, render target or impostor mesh: `mkInst`, `impBuf` and the
  chunk meshes are plain records (`coreAttr` / `coreMesh`: typed arrays, `count`, `visible`, a `version` bumped where
  three's `needsUpdate` would flag an upload). Everything else (placement, streaming, `updateNear`, `updateNearImp`,
  `updateImpostors`, `placeImpostors`, the canopy's quadtree) runs unchanged and decides what is drawn; the layer reads
  the records each frame and rewrites a table only when its version moved. Classic's path is the old code.
- **What still reads the old objects.** `Flora.hit` / `trunks` (collision, the walker) and `lateNow` read the cells'
  arrays, not three objects: unchanged in both modes. `World.waitingOn` waits on `flora.captured` / `rockCaptured`: the
  layer sets them when its capture is done. `flora.group.visible` (World's high-altitude hiding, goto.py's `noTrees`)
  and `canopy.group.visible` are still three groups (empty in New mode) and the layer follows them.
- **Draw grain.** One instanced drawable per variant for the near models (its box over its instances, which Classic
  does not cull at all), one per impostor chunk (the 4-spoke diamond, its box the chunk's bounding sphere's), one per
  canopy block, as Classic. Each instanced drawable has its own material instance (an instance table needs one).
- **Low's near impostor forms are split by place** (#642 fault 1): Classic draws Flora's one near buffer (to 850 m:
  40,720 trees at Lauterbrunnen, 36,248 at the canyon) as two unculled draws (the alpha-tested star to 400 m, the solid
  one to 700 m), but the core refuses an instance set over 32,767 (Filament's `MAX_INSTANCE_COUNT`) and the drawable then
  drew nothing: the whole near band was missing. The layer now buckets the buffer into 550 m tiles of the world grid (2 x
  2 flora cells; stable, so Flora's front-to-back ring order holds within a tile), each tile a drawable per form with a
  box over its own crowns (impVar's radius and centre height times the scale), a tile over 32,767 split again by count.
  A tile is shown for a form only when its box reaches that form's distance band from the camera (the shaders test
  each crown against the band anyway), and the core frustum-culls the rest, which Classic's two draws never were. Tiles
  that empty go to a pool (hidden) and are reused. An impostor chunk over 32,767 (a far block in dense forest: 31,323
  trees, capacity 40,720 with Flora's 1.3 headroom, at Lauterbrunnen `high_far`) is split by count over drawables with the
  chunk's sphere. Draws, flora alone (New submitted / after culling, Classic): Lauterbrunnen falls 48 / 33 against 29,
  airfield 32 / 14 against 10, `high_far` 10 / 10 against 8; canyon airfield 36 / 17 against 14, `low_out` 27 / 14
  against 6, `high_far` 12 / 8 against 6.
- **Every instance set is checked against the limit** (`gfx.js createInstances`: a set outside 1..32,767 is a
  `console.error` naming the drawable and is listed in `gfx.instanceLimit`), and `Layers.instanceReport()` gives each
  layer's largest set (capacity) and count on one drawable since the page loaded (`parity_all.py` records it per map in
  `sweep.json`, `per_map.<map>.instances`).
- **The impostor capture: two views, one material.** `impcap_low` writes the albedo or the normal by the per-view global
  slot 3 (`getMaterialGlobal3().x`: 0 / 1), two views of the same drawables into an sRGB and an RGBA8 target with one
  depth texture, mipmaps regenerated after each view. The next frame Low's support table (`impsup_low`, Classic's loops,
  once) reads levels 1 and 2 of the albedo. Measured against Classic's atlas read back (Lauterbrunnen, 25 variants,
  1280 x 1280): albedo 99.97% of texels exact, normals 99.98%, the support table 100%.
- **The capture's layer bit: none of its own.** A capture view sees only its own small orthographic box, so it needs a
  bit with no clip-space or camera-following drawable (not the offscreen bits: the sky's and clouds' bake quads are
  written straight to clip space; not `world`: the sky dome rings whatever camera draws it) and a place no other drawable
  on that bit reaches. It uses the `city` stats bit (the buildings: world-space, culled) 5 km under sea level, for the 3
  frames of the capture behind the loading screen; the city's draw counts include it for those frames. The records are
  about the capture drawables' own transform (`impcap_low`: `getWorldFromModelMatrix()`), which Filament makes
  camera-relative, so the depth costs nothing. Albedo texels exact against Classic's atlas read back: world-space records
  at the origin 99.97% (Lauterbrunnen, 25 variants), 5 km down 96.97% (NYC, 18 variants); about the transform 5 km down
  99.999%, normals and support table 100% (NYC). `hud` is free again for the HUD port.
- **A step of the capture waits for a frame the core drew.** A `renderView(v, 'once')` view stays pending through a frame
  the core skips (`Renderer::beginFrame` false: the GPU behind on a loaded machine) and draws on the next frame that
  renders, so the next step's changes (the capture drawables hidden, the support pass's objects destroyed) landed in the
  same packet as the pending render: an empty atlas or support table and no impostors for the whole flight. Each step
  now waits until `gfx.stats().frame` (frames rendered) has moved. Without the wait, one NYC start in two read back an
  empty support table; the first port's "5 km down nothing was drawn" was most likely this, not the depth.
- **Visibility is absolute state, sent every frame.** `Layers.show(id, true)` (parity.py's `Layers.only`) shows every
  drawable of a layer; a layer caching "unchanged" never hid the far canopy's replaced blocks and the hidden impostor
  chunks again. That was the "far-canopy blocks New draws and Classic does not" (cp_1500m): New drew all 38 made blocks
  where FarCanopy showed 22; three's frustum test culling 13 of the 22 was right (they are behind the camera). Both
  layers now send one visibility record with all their drawables each frame.
- **`uploadImage` needs the texture made first.** In the same packet as its `TEXTURE_CREATE` the GL texture does not
  exist yet and `uploadImage` takes the canvas bytes path, whose premultiplied round trip darkened every partly
  transparent texel (the impostor albedo was 7% darker). The layer flushes the creation first (`gfx.flush()`).
- **Every sampler bound.** The core binds no dummy: leaves bind a 1x1 white texture to `normalMap`, and the terrain's
  shadow and late images start on it too.
- **Testing.** Trees stream from the camera with the worker lanes, so two launches have different trees at a pose unless
  both stream under the test stepper: run `parity.py --later` (all cells on the page, a fixed number a step) and give
  poses an explicit `cam` / `look` (a pose's ground height moves when a layout chunk arrives, and the camera with it).
  The wind's time is pinned for both sides by `tools/test/parity_layers/flora.py` (`World.t` and `FOG.uTime`), and its
  prep steps the World and flora until flora is quiet (no cell queued, no impostor rebuild, no terrain tile awaited):
  without it the far edge's chunks were part-built by however far the last job got (Classic against Classic 1.9 of 255).
  A residual of 0.1-0.2 of 255 at cp_1500m is a far park's cells still streaming (New against New is the same).
- **Not ported / known residuals.** Medium and above (near detailed models, shadows, ground cover, the full impostor
  form). The frame-wide values are the global slots' uniform array since #666 (`${SG_GLOBALS_PARAM}`), no texture read.

- **Impostor blocks (#642 cull2).** An impostor chunk's records in blocks of 64 in Flora's own order (`IMP_BLOCKS`:
  nothing moved, so its counts keep their meaning), each block's box over its crowns sent before the records: the core
  draws the blocks in view only, still one draw. The layer's vertex work 61 / 56 / 56 -> 45 / 41 / 39 M (A / B / C).
