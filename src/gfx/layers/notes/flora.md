# Vegetation port notes (#642 P4)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide).

Layers: [`flora.js`](../flora.js) (`world.flora.group`: the near and mid models of trees, shrubs, logs and rocks, a
city's street trees with them, and the octahedral impostors; `canopy`: the far canopy). Materials:
`gfx/materials/veg_low.mat` (`veg_low`, `veg_low_rock`, `veg_low_grass`, `veg_low_blade`), `octimp_low.mat` (`octimp_low`, `octimp_low_solid`),
`impcap_low.mat`, `impsup_low.mat`, `canopy_low.mat`; the frame-wide values are the global slots (`SG_GLOBALS 1`).
Every quality. The ground cover: [medium-content.md](medium-content.md).

- **Drawn by C++.** `kern/grove.h` keeps the cells and their plants, once each, and makes the records (`veg_low`'s 12 numbers, `octimp_low`'s 8) and
  blocks; `kern/trees.h` makes the drawables, sets and pictures from them and writes the renderer's records (the pen: LAYERS.md "A layer
  drawn by C++"); `kern/canopy.h` does the far canopy. The page (`flora.js`, `src/groveK.js`) sends the camera in and the records on.
  `src/flora.js` has the plants' models, how far each quality's trees go, and hands out the cells to make.
- **What else reads them.** `Flora.hit` / `trunks` (collision, the walker) and `lateNow` ask the same cells. `World.waitingOn`
  waits on `flora.captured` / `rockCaptured`: the layer sets them when its capture is done. `flora.group.visible` (World's
  high-altitude hiding, goto.py's `noTrees`) and `canopy.group.visible` are three groups (empty) and the layer follows them.
- **Draw grain.** A drawable a variant and detail for the models, in blocks round the camera at High and Ultra. The impostors within
  700 m: a drawable a 550 m square and form, nearest first, shown for a form only while its box reaches that form's band of distances.
  Past that: one a chunk of 3 x 3 cells, or a far block of 18 x 18, a block a cell, the small things last so that a far one draws fewer.
  Eight corners and one view from 1.3 km (`octimp_far`), four corners past 2.4 km, a triangle for a far block past 2.5 km.
  A set over 32,767 (Filament's `MAX_INSTANCE_COUNT`) is split by count.
- **A chunk isn't sent again for each cell that changes in it**: a far block is about 100,000 trees at Ultra. It waits half a second
  (a block 1.5 s) unless a third of it is new (`due`).
- **The grass sits in fixed pages** of its sets' buffers: a 16 m cell is sent once, as it's made; what is drawn is the pages in reach.
- **Every instance set is checked against the limit** (`gfx.js createInstances`: a set outside 1..32,767 is a
  `console.error` naming the drawable and is listed in `gfx.instanceLimit`), and `Layers.instanceReport()` gives each
  layer's largest set (capacity) and count on one drawable since the page loaded (`parity_all.py` records it per map in
  `sweep.json`, `per_map.<map>.instances`).
- **The plants' models are stored** (`assets/models/plants.bin.gz`, `src/plantModels.js`, made by `tools/models/plants.mjs`): a corner is 32 bytes
  (uv `u16x2`, normal `i8x4`, colour `f16x4`, wind `u8x4`; a stone's uv `f32x2`, it repeats) where it was 48, and goes to the core as it lies in the
  file. Comparing pictures of them: freeze `FOG.uTime` and wait for the far cells, or sway and streaming look like a change.
- **New York's street and park trees are whole branches (#1013)**, not leaf cards: `tools/flora/boughs.py` paints a branch 2.2 to 2.7 m long with its leaves at true size
  (lower third of the leaf picture, which is 2048 x 3072 since), and `whole()` in `tools/models/plants.mjs` hangs it along real limbs. A species is one row of `WHOLE` there. Light is worked
  out per corner from how much leaf stands over and round it (`shaded`). Every form has the same boughs in the same places, so none jumps where one form takes over: near folds each along its middle
  (a flat one shows from under 30 m), the middle one leaves out a third and draws the rest larger. Paint tufts with holes between them: leaves spread evenly shrink to a solid green fin by 40 m.
- **Right by the camera (14 m; 20 m at High and Ultra) a tree is its `twigs` form** (#1020): each bough is some 15 twigs with sharp leaves, each folded along its stem and tipped its own way, where they are painted
  on the bough's sheet (`tools/flora/boughs.py` writes their places to `tools/flora/twigs.json`; run it, then bake the plants). 12,000 to 25,000 triangles, so only the few trees that near: `kern/grove.h` `closest`,
  looked for again every 4 m. The `near` form comes in over the last of it, in dots. Bark there is at its true size (`rindOn`).
- **The other places' plants are made the same way (#1022)**: `tools/flora/needles.py` paints their branches (spruce, fir, larch, pine, juniper, birch, the islands' large leaves, sagebrush), a palm's leaf, birch bark and
  the Canyon's low scrub; `boughs.py` puts them in the picture (2048 x 4096 since). In `tools/models/plants.mjs`: `conifer()` (`CONIFER`, whorls up a trunk), `dome()` (`DOME`: junipers, pinyons, rain trees), `bush()`, and `WHOLE`
  for beech, birch, almond, mango and cottonwood. To try one: change its row, `bake.mjs plants`, look from 10 m, 40 m and across a valley. Worth knowing:
  - Whorls spaced evenly up a spruce leave its tip a bare stick with a knob on it: `taper` sets them closer towards the top.
  - The middle form picks its boughs by another share than the one they are turned by (the golden section), or a whole side goes missing. A tree under 14 m keeps more of them: it has few.
  - A bough longer than 2.7 m is parted into three near by, or its leaves are twice their size.
  - The close forms are stored in rounder numbers (`pack(g, true)`): 15.4 MB became 11.9, and nothing to see.
  - Scrub and ferns on the ground have colours of their own (`grass()` in `kern/woods.h`); grass takes the ground's.
- **Leaves are lit at their corners** (`veg_low.mat`): light is the picture's colour times a number, plus a little shine, so a pixel only multiplies; and a pixel that is air is thrown away before anything else is done. 10 to 15% more
  frames in a wood on the tablet, the same picture.
- **Each tuft of grass has a distance of its own** (the record's last number, `grass()` in `kern/woods.h`, a share of the quality's reach): one distance for all made a ring where the grass ended (#1052).
- **Bark is one grey photograph** (`rind`, mean 0.2 in linear light) times a colour at the corners. Before, a dark photograph times a dark colour gave trunks of 1% brightness: black.
- **Every quality sends only the trees in view.** `models()` cuts them into blocks of up to 16 by which of 16 ways they are from the camera. Low and Medium had none until #1020: a tree behind you cost as much as one in front.
- **What only the grass does is in the grass's own program** (`VEG_GRASS`): code no tree runs still costs every corner of every tree. The blades near by have a third (`VEG_BLADE`): solid, lit at their corners.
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

- **Grass (#1032).** How it is made and what broke on the way:
  - The strips are painted by `tools/flora/turf.py` (turf, a meadow strip, two fern fronds; `--look OUT.png` shows them)
    and pasted into the foliage pictures by `boughs.py`. Turf is plain grey round one average (`MEAN` 0.40; `ART` 0.4 in
    `kern/woods.h`): its colour comes from the ground. After shrinking a picture, bleed the colours again
    (`dilate_rgb`), or the blades get dark specks at their edges.
  - The patches' shapes are `cover()` in `tools/models/plants.mjs` (bake: `tools/models/bake.mjs plants`); where they
    stand, how tall and what leans is `grass()` in `kern/woods.h`. The ground's colour goes along for a 5 x 5 grid a
    cell (75 numbers), the slope packed in slot 9 of the record.
    `woods::HUES` says how many: the workers' job checks it (`kern/jobs.cpp` cellsJob), and four tests make colours of
    their own (`woodsk`, `newroads`, `settingk` through the jobs, and the browser's `jobs/floraworker.js`).
  - `veg_low.mat`, `lawn`: a patch sinks into the ground with distance, lies on its slope, and near by takes its colour
    from the same close photograph as the ground (`kern/sheets.h` `tellGrass()` -> `kern/trees.h` `grass()`). The ground
    itself has blades from above near by (`squares_low.mat`, `tGrit`'s green). To hide the edge of a patch, make the two
    agree in colour; do not tint the patch by hand. Each corner reads the
    photograph where it stands, not once for the whole patch: on the Jungfrau's sharp tiles (0.4 m a pixel) patches
    of one colour showed as jagged dark pieces.
  - The colours were screen values used as light, on both sides (`kern/around.h` `arColours`, `src/flora.js`
    `colours()`): patches looked pale. They are converted now, so don't add a gain to make up for it.
  - A new parameter or picture in a material reads as black until `node gfx/build/warm_manifest.mjs` is run, and a source
    with variants (`veg_low`, `veg_low_sh`, `veg_low_rock`, `veg_low_rock_sh`) needs all of them built.
- **Grass as blades (#1032, after the owner's photo of an alpine field).** What replaced the patches near the camera:
  - Two grasses: short (kind 0: lawns, airfields) and long (kind 1: meadows, the islands, New York's empty lots). Which grows where:
    `grass()` in `kern/woods.h`. Empty lots are 3 in `cover.png` (`LONG`), written by `tools/bake/emptylots.py` from the city's list
    of lots; run it again after `yardgrass.py`.
  - Near by (`NEAR_` in `kern/trees.h`) every blade, stem, seed head and flower is a shape of its own (`blades()`, `lawnNear`,
    `meadowNear` in `tools/models/plants.mjs`), past that painted strips (`turf.py` `meadow`). The blades have no sides in the file:
    a corner is its foot, how far to the side and how far it leans, and `veg_low.mat` (`stalk`) makes it at least a pixel wide.
  - The near ones are drawn from the cells' own records, kept in `Plot.rec`, in blocks of 4 m so that only those in view are drawn.
  - The wind is in `veg_low.mat` (`gust`): waves that run over the field, lighter where they lay it over.
  - Straw is a colour of its own, as light as the ground under it allows; strips take it from a constant in the shader. Given in the
    strips' corners as well it was applied twice, and fields turned orange.
  - Round your vehicle it lies flat (`PRESSED`, `kern/round.h`), and nothing grows through houses and porches (`indoors`, `kern/flora.h`).
  - In `goto.py` pictures the first place at High has no grass for about 25 s: it is only late. Use a longer `--wait`.
  - `Greens` (`kern/setup.h`) is copied by length in `src/flora.js` `greens()`: a new number there needs that length changed too.
- **Light in a wood's shade (#1033, High and Ultra).** Under the real shadows a leaf kept only the sky's light: next to nothing facing
  sideways or down, on top of the shade painted into the tree, and the grade's contrast took what was left to 0. `leafRound`
  (`leaf_light.glsl`) adds the sun's light that comes by way of the leaves round it, in the light and in the shadow alike, so a shadow
  is never the lighter. Only in `veg_low_sh`: Low and Medium have no shadows and are as they were. `LEAF_ROUND` 0.3 was chosen by
  looking (0.2 still black crowns, 0.45 flat). Share of the picture under 8 of 255, before and after: Lauterbrunnen [560, -890]
  heading 30 at noon 43 and 11% (Medium: 6), Ultra 44 and 11%, a wood on Bora Bora [2600, -2600] 15 and 2%. Nothing tests it: look again
  there with `goto.py` after changing the light on leaves. Behind a hill there is no sun to pass on: that dusk is another matter.
- **Trees when the sun is low or behind a hill (#1063, every quality).** With no sun on it a tree had only the sky's light and came out black while
  the sky was still bright. `leafSky` (`leaf_light.glsl`, and the same sum in `tree_far.mat`) has leaves pass the sky's light on: how much is one
  number a frame (`kern/weather.h` `leafSky`, in the spare fourth number of slot 6), 0 by day, all of it where a hill takes the sun and less than half elsewhere.
  Stronger sky light alone does not do it: the fields go white before the trees can be seen. The grass is left out: it is lit as its ground is.
  The sky's light on everything now fades with the sky (`dusk`), not with the sun. Nearly black at Medium, before and after: Lauterbrunnen [560, -890]
  heading 30 at 17.5 h 77 and 27%, the valley from above (heading 180, dist 300) 32 and 1%, at 18 h 61 and 14% (after: with the trees of #1058).
- **An airfield's grass is blades near by and nothing past them** (#1032): the painted strips, a hand high on mown ground, are stars from above. The Canyon's tufts stay. Its colour is the photograph's as
  stored, which has the airfield painted in already: don't tint it again.

## Soft edges, and no dots of ground (#1060)
- A leaf's edge covers as many of a pixel's samples as it has of the pixel (`alphaToCoverage`), at Low and Medium, which draw with four samples. Filament makes the coverage itself: `(alpha - maskThreshold) / fwidth(alpha) + 0.5`, and throws away what is below the threshold, so the threshold is 0.02 and the shaders hand it `alpha - 0.48`. High and Ultra have one sample a pixel and smooth afterwards: their cut is the plain one (`rough.x` 0 in `octimp_low`, the `SG_SHADOW` twins of `veg_low`).
- Trap: never let `fwidth` see per-pixel noise. Where a picture goes from one view to the next its outline is made of dots, and there it is the plain cut; softened, every such tree had a dark halo.
- Model and picture must fade by the same distance. The picture went by the tree's middle and the model by its foot, so from above some dots belonged to neither and the ground showed through.

## How soon the trees are there (#1073)
- On the website a job goes to the workers once a frame, so cells a job x jobs at once (`BATCH`, `JOBS`, `kern/flora.h`) is what sets the pace: 16 x 2 took 7 s round Lauterbrunnen (7,800 cells), 32 x 3 takes 4, with no slower frames on an M1 Pro. A `Job` holds 32 cells: more wrote past its end and no tree came at all.
- In flight the website keeps up: at 300 m/s rarely more than 60 cells behind, for a second.
