# Buildings port notes (#642 P2, part)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The layer is [`buildings.js`](../buildings.js)
(`world.towns.city`), its records [`src/cityDraw.js`](../../../cityDraw.js), its build side `src/realCity.js`.

- **A part of an owner.** The city's meshes are only some of `world.towns.group`'s children (landmarks, rails and
  lakes are others). Its parity file, `tools/test/parity_layers/buildings.py`, names such a part (`owner`, `keep`): Classic shows the owner, takes the owner's
  other objects off the camera's layers (layer 30, whole subtree) unless one of the parts asked for keeps them. The
  first port also had a `before` hook switching Classic to what it drew (`FAR.d = Infinity`, `SKY.on = false`); with
  the far forms ported (below) the city's parts need none.
- **Records, not three.** In New mode the build side fills plain records (`CoreGeo`, `CoreDraw`) where Classic made
  `BufferGeometry` / `Mesh`; its own logic (levels, culling decisions, occlusion) writes the same fields it wrote on
  the meshes (`visible`, the draw range, `userData.occL`). `CoreAttr` keeps the few fields of `BufferAttribute`
  that shared code writes (`cityBuild.js farPut`, `destruction.js setFlag`: `array`, `sent`, `addUpdateRange`,
  `needsUpdate`), so those keep working unchanged and the layer sends the ranges as `MESH_DATA` byte ranges.
- **Shared vertices, many index lists.** The core has no mesh that shares another's vertex buffers, and a drawable
  has no box of its own (it is culled by its mesh's box). A tall group's cells share its vertices, so its mesh holds
  one index list: the group mesh's, then every cell's, each drawable a range of it; and each drawable is culled
  against the camera's frustum by its own box, which also keeps the core's stats after culling. That test was the
  layer's own, in JavaScript every frame; since #642's glue work the core does it (`DRAW_BOX`, `gfx/core/drawbox.inl`)
  from the box the layer sends once and again when it changes.
- **Vertex layout on the build side.** `int16 x3` positions become `i16x4` (w = 1), the `int8` normals Filament
  tangent quaternions (`i16x4` normalized), `u8x3` colours `u8x4`, the `u8` damage byte `u8x4`: 32 bytes a vertex
  (Classic's 21). Converted at upload, a buffer at a time (6 MB a frame at most); the writer's arrays dropped once
  sent, as Classic's `onUpload` did.
- **Integer textures.** The core refuses to bind `RGBA32UI` (INTERFACE.md section 8), so `building_low`'s facade
  words (`tFacU`) are an `RGBA32F` table of 16-bit halves (2 texels a facade program), split from `FAC_UTEX`.
- **Mesh lifetime.** A World can outlive a flight (a restart keeps it): the meshes stay in the core with the
  World's records, only the drawables are made per flight; another World's meshes are destroyed at the next create.
- **Not ported yet** (New mode draws without them, Classic unchanged): relief and signs (Medium up), destruction
  effects, interiors. The far forms and roof furniture: next section.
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
  own per-kind counts are in `ctx.stats` (`city.core.stats`: submitted drawables and triangles per kind before the
  frustum test, `pre` / `preTris`; `occluded` is no longer counted: occlusion is the core's, below); after the frustum
  test and the occlusion, the core's `layerVisible[5]` (statsConfig culled).
- **Occlusion in the core** (#642, draw-side CPU). Classic runs `realCity.js occlude` (`occlusion.js`) from `main.js`
  every page frame (~4 ms at 4x CPU throttle in the NYC flight); New mode does not call it: the core runs the same
  algorithm (`gfx/core/occlusion.inl`, INTERFACE.md `OCC_*`). The layer sends, once each record is made: its
  occluders (`OCC_BOXES`: realCity.js puts each record's on it as `occs`, with the tile and the place in the tile's
  lists `occlude()` visits them in, `ti` / `tj` / `ord`; a tall group's cells can be made before its occluders are
  assigned, so they are queued again, `CoreCity.occAgain`, as is a far set whose bounds are made again) and the boxes
  it is tested by (`OCC_DRAW`, `occlusion.js worldBounds`, the kinds `occlude()` tests: group, fa, cell, far, low,
  furn); per drawn frame only what changes: a record's build-side `visible` for its occluders (`OCC_LIVE`), damaged
  buildings (`OCC_DEAD`, from `destruction.js states`), the switch (below `OCC.h` m over the ground: one `heightAt` a
  frame) and settings (`OCC_CONFIG`). `tools/test/occlusion_parity.py` runs the JavaScript `occlude()` beside it on
  every drawn frame (its records' `occ` drawn by nobody) and compares: the same counts and pixels, the same occluded set.

- **Distance levels in the core, and only changed records** (#642, draw-side CPU). Classic runs `realCity.js levels`
  (once the camera has moved 20 m: each tall group's height level, its cells near / far / in its far set, a far
  cell's facing sectors, the roof furniture's visibility and far level, the far city's classes). New mode runs
  `levelsCore`: the groups, cells and furniture are sent to the core once (`LOD_GROUP`, `LOD_CELL`, `LOD_FURN`;
  `realCity.js lodSync`, again for a group when its far copies arrive, `lodQ`; a low tile's furniture as it is made
  and dropped, `lodTile`), and each page frame one synchronous call (`gfx.cityLod`, `sg_city_lod`) answers with the
  same decision (`gfx/core/citylod.inl`): one word when the gate is shut, else every group's answer and the cells and
  furniture whose answer changed, which `levelsCore` writes into the records exactly as `levels` would (the far sets,
  `tallFrom` / `farVer` and `skyN` follow from the group answers as before). A record's `visible`, `setDrawRange` and
  a furniture kind's `far` mark it in `CoreCity.dirty` when they change (cityDraw.js accessors), so the layer's update
  looks only at those, the drawables made since and the users of a geo whose ranges it sent (`geo.users`: the facade
  split, the damage carving), and at every record only when something they all share changed (a sub-layer shown,
  the towns hidden from high up, the day's outputs swapped, `NEAR_FIRST`, `DMG.ver`); the roof furniture's window
  values go to the drawn ones when the shared instances' did. The submitted counts (`stats.pre` / `preTris`) are kept
  per record (`d.pc`, `d.pt`). Proof: `tools/test/lod_parity.py` (the JavaScript `levels` beside the core's on every
  frame, every field compared; the layer's sent state against a full look at every record, every frame).

## Far forms and roof furniture (P2b)

Same layer and records; what the second buildings port added and the traps it met.

- **Sub-layers.** One layer module draws every building record, but each part is its own registered layer id so
  `parity.py` can show it alone: `world.towns.city` (near cells, the tall groups' own far level, low tiles),
  `world.towns.city.far` (far cells and far sets), `world.towns.city.sky` (far skyline blocks),
  `world.towns.city.furn` (roof furniture) and `farCity` (the far city: Classic's owner of that name). The extra ids
  are stubs that hold only their shown state. Their parity entries (`tools/test/parity_layers/buildings.py`) share
  one prep that flushes the tall groups and far copies, then steps frames until the skyline, the far city, the low
  tiles and the layer's uploads have all settled, the same in both modes. A child of an owner is kept if any of the
  parts asked for keeps it (`parity.py`: several parts of one owner shown together).
- **Records per layout.** `CoreGeo` has a layout (`cityDraw.js LAYOUT`): `city` (a writer's), `sky` (a skyline block:
  positions `f32x3` metres), `far` (the far city's `int16` x 4 positions and two colours, converted nowhere), `unit` (a roof furniture unit
  shape). The layer has the vertex layout and conversion of each (`LAYOUTS`).
- **Each triangle's indices stored once (#642 city memory).** A tall group's index list is its levels list (the
  buildings a far group draws, tallest first; its own far copies written over it once made) and then its cells' lists,
  in a serpentine order of the cell grid (`cellOrder`), and nothing else: no index room is kept for far cells or far
  sets (until #698 there was: 24.8 M slots for 9.9 M near indices). A far cell (past `FAR.d` while its group is near)
  draws its own cell's main range (`farCellCore`: every sector 0, so the core's `lodFarRange` gives all of it); the
  cells have no far copies of their own in New mode (`farPlan`: the group's job only). A far set draws the far cells'
  main ranges, neighbours in the list joined (`farRuns`), as the record's parts (`DRAW_PARTS` with `FA_NEAR`, so the
  core draws them whenever the record is shown, each culled and ranked by its box: `partsSend`). The cells are one run
  of the facade split (`geo.runs = [0, lvN]`), so a run of neighbouring cells is one range of each half: a far set is
  1-3 parts a half where its copy was one draw. The far copies' simplified walls saved a few triangles and their sectors
  vertex work only (the back faces are culled anyway); the picture is the near cells' (no visible change at the
  route's poses).
- **16-bit indices: tall groups in chunks.** A group whose vertices and far room pass 65,535 is made as several groups of
  the same key and centre (`tallChunksCore`), each a core mesh of whole cells under 65,536 vertices (its buildings' runs
  copied out of the writer's, `map` each near vertex's place), its own levels list and far copies (the group's far job
  for its cells, made over the whole group's index and pack and mapped into the chunk). The levels decide each chunk as a
  group (the same centre: the same distances; `lod_parity` compares them as groups). Damage reaches the near vertices
  through the writer as before: its `geo` is a `DmgSplit` that passes each run's bytes to its chunk. NYC Low: 57 chunks
  for 20 groups, every city mesh 16-bit.
- **Puts wait for the upload.** A put made before its geo is in (a skyline block's first draw index, the group's
  far level) is kept until the whole index has gone, then applied in order. Clearing it on upload lost the skyline.
- **Kept arrays.** A tall group's vertices are kept until its far copies are made (`farFree` -> `coreFreeQ` ->
  `geo.free`); then the shade bytes and plain bits go too (only far copies were sent through them). Its dmg bytes and
  stack ranks are always kept (`CoreAttr.keep`): damage rewrites the dmg buffer alone. A low tile's shade bytes go with
  its colours at upload.
- **No far skyline in New mode (#642 city memory).** Classic merges the far groups' far levels into one mesh per 4 x 4
  groups (skyline.js): a copy of their vertices (34.8 MB on the GPU, 45 MB of JS copies at NYC Low). In New mode each
  far group draws its own far level from its own mesh (`skyOn` is Classic's only), one draw per far group: its levels
  run is not reordered by facade (`geo.unsplit`) and it draws whole with `facade_lean`, whose vertex stage takes a
  composed code (a ground-floor piece) as `facade_lean_gf`'s does (its ground code, colour, storey v, band shade; no doors
  or shop colours: a few pixels from 1.8 km). The pixel program is unchanged (273 SPIR-V instructions, one read, no
  branch); the vertex stage 546 -> 643 instructions, two fetches more (only for a composed code).
- **Roof furniture** is one instanced drawable per `FurnK` (a kind per tall group or low tile), the same split as
  Classic's `InstancedMesh`, so one culling box each (`CoreInst`: the layer's frustum test and the core's
  `INSTANCES_CREATE` box). The unit shapes are one core mesh per kind and tier, shared by every drawable; a tank's
  far level (`FURN_FAR`) is the second half of its unit mesh, chosen by draw range. Each instanced drawable needs
  its own material instance (the core requires it); with the global slots only its window values go per instance,
  and only when they change (`stats.furnParams`).
- **The far city** is `kern/horizon.h`: what draws what, which mesh is next, and the meshes whole, in the layout the
  core takes (`far` below is sent as it is), with their cull pieces. `src/farCity.js` makes each a core record. A mesh
  takes over from another only once it is in the core (`hzIn`), so nothing goes while its replacement uploads.
  `far_city_low.mat` is Lambert with the face normal
  from screen derivatives (as three's `flatShading`); `interpolation: flat` would flatten the per-vertex fog too.
  It reads the global slots (`SG_GLOBALS 1`).
- **From high up.** `World.highHide` hides the towns, then sinks and hides the far city, inside three's
  `scene.onBeforeRender`, which New mode never runs. The layer reads `World.high`, `World.farGone` and the far
  city's group `position.y` (a stub object in New mode) and applies them itself (visibility, `XFORM_LIST`).
- **Occlusion boxes.** `occlusion.js worldBounds` turns a record's `userData.occL` into `occB` once and drops
  `occL`; a record has no geometry box to fall back on, so a far cell takes its near cell's `occB` when there is one
  (else its `occL`). Missing this threw from `worldBounds` in a flight.
- **What still reads three objects in New mode.** None of these build a three geometry, mesh or material for
  drawing: the far city's `group` is a stub `{ visible, position }` for `highHide`; `furnGeo`'s three geometry is made
  only in Classic (the unit shapes are arrays, `furnShape`); `occlusion.js` reads the records' `userData`,
  `matrixWorld` and `visible`, as before.
- **Stacked buildings in the same planes (the Midtown tower).** At the 150 m cruise over Midtown (33rd St looking
  north) one glass tower's facade and a nearby roof differed (0.87 / 255, 2.3% over 8/255). Not the test: the cause is
  duplicate coplanar geometry from the build side, which Classic has too. The tower is four `building:part` records on one
  footprint (0-162 m, 178-222, 222-238, 262) with gaps between their heights, so `base()` grounds three of them and each
  is built from the street up: three walls in every facade plane, different facade programs on each (a roof pair two
  blocks south is an outline and its part, both 18.5 m). Classic's LEQUAL depths tie there (three's depth near 1 is
  coarse in the float depth buffer), so the later building in the group's index list wins; Filament's reversed Z keeps
  4x finer depth at that range, the walls stop tying and the rounding picks a winner pixel by pixel. Moving the near
  plane flips regions in both modes; LESS instead of LEQUAL changes 2.8% of Classic's pixels and 0.9% of New's.
  Fix (New only): `realCity.js stackRanks` ranks each tall group's buildings, 1 + the highest rank of the earlier ones
  whose box overlaps half of its or theirs (at most 15), into the `dmg` attribute's spare byte (`custom2.y`), and
  `building_low.mat` moves a ranked vertex towards the camera along its view ray by 4e-6 of its distance a rank (0.6 mm
  at 140 m a rank, nothing moves on screen; a few vertex ALU ops, no per-pixel cost), so the later building wins, as in
  Classic. Near cells at that pose: 0.89 / 2.39% before, 0.35 / 0.69% after (far cells 0.038 / 0.156% to 0.022 / 0.131%);
  still over the 0.5% bar. What still differs is Classic's own fighting (its moire on the tower, the roof pair where its
  depths don't tie and rounding keeps the earlier one), which moves with Classic's near plane. Poses:
  `tools/test/parity_layers/buildings_poses.json` (the four of P2b and `tower`, 70 m from that facade, where Classic
  fights over most of it and New draws one facade: 0.38 / 0.86% before, 0.44 / 0.91% after). The real fix is the build
  side's (not grounding a part over another part's footprint, or not building an outline its parts repeat): it changes
  Classic's picture and the setbacks tapes (`base` is taped), so it is its own change. Low tiles
  (the city worker's cells) and skyline blocks carry no ranks.
- **Draw order: nearest box first** (#642). Filament sorts opaque draws of one priority by a coarse log2 bucket of the
  distance to the drawable's box centre, then by material, so the low tile the camera stands in (centre hundreds of
  metres off) drew after the tiles beyond it: at street level (the diagnostics' pose B) 0.93 of the screen shaded for
  nothing (`tools/gfx/fragcount.py`). Each drawable now gets a priority in the world channel from the camera's distance
  to the nearest point of its box (0 inside, then doubling rings from 64 m), worked out by the core every frame from
  the drawable's `DRAW_BOX` (`SG_BOX_NEAR_FIRST`; it was the layer's `nearPri` and a `DRAW_ORDER` on each change);
  `NEAR_FIRST.on = false` puts Filament's order back (the diagnostics' 'B centre order' row: the layer sends every box
  again without the flag).

## The cheapest exact facade output (#642 facade adopt)

The tablet's facade bench (#642 "Facade bench and comparison run, tablet") found that a dormant block costs the Adreno 619
6-9 ms a screen though no pixel takes it: the night terms by day, the composed-facade path on a plain-coded wall, the
damage carving on an undamaged cut-out wall. The layer now draws each part with an output that leaves the block out
where that is exact (`FACADE` in `buildings.js`; the outputs in `gfx/materials/CONVENTIONS.md` "Program size"):

- **Day and night.** `uDark` at most 0.08 makes every night term 0, so by day the `_day` outputs draw. The layer swaps
  every drawable's material when `uDark` passes `DAY_OFF` (0.06) and back below `DAY_ON` (0.03), so dusk does not flap
  and the day's output never draws past 0.06. Roof furniture (`building_low_f` / `fdd`) keeps the full programs; the
  far city has no night terms. Every facade output is drawn once at create (a degenerate triangle each, unculled, for
  a few drawn frames: `warmUp`; since #642 D1 the core's warm-up does it at the loading screen from `OUTPUTS`, LAYERS.md
  "Warm-up"), because `Material::compile` does not prevent the first-draw stall under Chrome.
- **Plain and composed.** A triangle whose three corners have a plain code (`atl.x` < 64) draws with `_pl` / `_pl_day`
  (no composed path, the code's constants from the vertex stage), the rest with `building_low` / `_day`. The layer
  does the split as it sends the index lists (the build side is unchanged but for `geo.runs` below): each run of the
  list it sends (the first upload, cut at the build side's record starts, `geo.runs`, and each put) is reordered,
  plain triangles first, each kind in its own order, with a bit per triangle and a count per 32. Any range of the
  build side's list (levels, a far cell's sectors, a skyline block's concatenation) is then one range of each kind
  (`mapRange`), so a record is two drawables, its composed half (`d.id`) and its plain half (`d.tw`), with the same
  box (frustum test, near-first priority), the same occlusion bounds (`OCC_DRAW`, so the same answer; the occluders
  stay the record's) and the record's visibility. The plain bits per vertex come from the `atl` bytes as they are sent
  (`geo.plain`, a bit a vertex). `stats.split`: ranges outside every run (`miss`, 0 expected) and ranges cut at
  their run's end (`clamp`: a run written over a frame before the build side's range follows it).
- **Draw order.** Filament sorts the opaque draws of one priority and distance bucket by material, in the order the
  materials were made: a bucket's halves draw kind by kind, which shades fragments the one-draw record did not
  (overdraw within a bucket). The plain outputs are made first (they are the cheaper ones to overdraw): at the
  diagnostics' poses the shaded fragments of the city were -0.7% (A), +5.5% (B) and +1.8% (route 2 s) of before,
  composed first +0.6%, +4.2%, +28%.
- **Cut-out walls.** An undamaged cut-out geo draws with `building_low_dd_nc` / `_dd_nc_day` (the alpha test, no
  carving); once a vertex of it carries a damage slot (a dmg byte 1..254 as it is sent, `geo.dmgd`, kept from then
  on) with `building_low_dd`, which has no day output (damage is rare). Both halves of a cut geo draw with the cut
  output.

- **The near split** (#642 near split). A tall group's cell is one drawable ~500 m across whose triangles draw in their
  list's order, far before near: with the camera in it, 0.4-1.1 screens of facade were shaded and covered. The build
  side orders a cell's buildings by piece (`tallAssemble.js NEAR_PIECES`: the cell cut 6 x 6 by footprint centre, tallest
  first in each piece) and keeps each building's runs and box (`partsOf`: `cell.m.parts`); the layer sends each half's
  pieces as index ranges of the list as sent (a piece's main run and its late run, mapped through the facade split,
  `mapRange`) with the piece's box, once and again when the geo's split changes (`partsSend`, `NEAR_SPLIT`); the core
  draws the pieces on their own, ranked by box, while the camera is within `NEAR_SPLIT.d` (250 m) of the cell
  (`DRAW_PARTS`, `gfx/core/drawbox.inl`). The piece order is bad for a cell drawn whole near the camera (B: 2.3 screens
  wasted against main's 0.6), so the split is what makes it pay; far cells waste little either way. Counts and options:
  STATUS.md "The camera's own cell split near the camera"; `tools/gfx/nearsplit.py`.

- **The wall cut** (#642 facade cut). Composed facade codes (>= 64) were 82-96% of the walls on screen, and 97-99% of their
  pixels draw what their upper code draws, through the composed program (`_day` 10-11 ms a screen on the tablet, `_pl_day`
  8.0; at night 23.3 against `_pl` 12.5 / `_pl_dk` 11.3). In New mode the city's writers (`cityBuild.js MeshW.cutWall`,
  switched on by `cellWriter` when `CityBuilder.coreCut`: the page's `CityScenery` and the city worker, told by `cwInit`;
  far copies, relief and Classic unchanged) cut each composed quad along its height into strips of the composed code
  (ground floor, band, door; top line, cornice shade), each one position unit past its line, and the upper piece between,
  written with the upper code, so the layer's split draws it in the plain range. The moved and new corners carry their edge
  in a fourth attribute (`xs`, CUSTOM3: layout `cityX` for a geo that has any, `layOf`), from which `building_low.mat`'s
  vertex stage works out what the quad interpolated there (v, atl.z, fog). The far skyline's copies bake those values in
  (skyline.js skyCompact: no `xs` there); the far copies' vertex room is sized without the strips (realCity.js
  tallMeshCore), their index room is not (a far cell keeps some buildings' near triangles, strips and all). By night the
  plain range draws `building_low_pl_dk` past `FACADE.DARK_ON` (0.97) and `building_low_pl` again under `DARK_OFF` (0.94),
  as the day's swap does (exact while uDark >= 0.93; warm-drawn at create). `FACADE.comp` (src/gfxDiag.js 'B / C cut,
  composed program') draws the plain halves with the composed outputs again: the same triangles through the old program.
  Counts and pictures: STATUS.md "Composed walls drawn by the plain program"; the rule for building walls: CONVENTIONS.md
  "Composed walls by day".
- **The lean facade** (#642 facade lean adopt; supersedes the strips and `xs` above). `facade_lean` draws every undamaged
  solid geo's plain half and `facade_lean_gf` its composed half, day and night (`FACADE`, `LEAN`; `want`): the day / night
  swap and the `building_low_pl*` / `building_low*` outputs are only `FACADE.old` now (src/gfxDiag.js 'B / C today's
  programs': the same triangles through the programs before, for the tablet). The writers' cut (`MeshW.cutWall`) makes
  pieces with their own code (ground floor with its composed code, band, upper floors; a top piece only for a band-coloured
  parapet), the values at their rows baked in (no CUSTOM3: layout `city` for every geo), and a byte a vertex (`sh`, beside
  the colour as its side array `color.rank`: CUSTOM0 w, `padSh`) with the flood bit and the top line's code for the
  per-pixel parapet select; skyline.js compacts and merges it with the rest. `v()` writes any other composed code as its
  upper code; the far copies' writers (`farRun`) likewise (`FACADE_CUT.lean`, set by `CityScenery` and the city worker's
  init). The layer's own atlas pass (`leanAtlas.js`: the packed atlas per code into a 112 x 112 x 69 array + `lcodes`, the
  cut-out cells' alpha from the colour atlas) runs at create and when the packed atlas repaints (`ctx.leanMs`, `leanN`).
  Its layers past the 64 codes are the detail layers (#642 facade detail, `src/facades.js LEAN_VAR`: a moulded cornice, the
  bands' mouldings, a shop's awning), named by a piece's byte (1 + the layer): the cut writes a cornice's layer in the upper
  piece's byte (and a band-coloured top piece's), a band piece's own (its v 0..1 over the band, atl.w 0, not floodlit), and
  `facade_lean_gf` finds a ground code's awning layer in `lcodes` (row 1 w) and draws it on some three-bay groups. The room's
  dark edge spares a window's mullions and transom (`bar`): Classic's light crosses are back. 4.6 MB (decimal) an atlas.
  Its mips are the pass's own (`leanAtlas.js`, #642 facade lean finish: decided per texel so the windows keep their contrast
  far off; never `generateMipmaps`). The lean outputs are warm-drawn with the rest. An undamaged geo with cut-out cells draws its plain half with
  `facade_lean_cut` (none at NYC Low); a damaged geo both halves with `building_low_dd`. Counts, memory and pictures:
  STATUS.md "The lean facade in the game".

- **Cull pieces, furniture blocks, the plain program, made with its output (#642 cull2).** A far set ('fa') is drawn as
  cull pieces: each far cell's main range by its near record's pieces (`FAR_CELL_PIECES`, not ranked meanwhile; a lone
  far cell likewise); a far city mesh as cull pieces of 480 triangles in its own order (kern/horizon.h `pieces`:
  its draw ranges by class and facing keep their meaning), sent again when the far city sinks; roof furniture in 64 m
  blocks (`FURN_BLOCKS`). A split geo's plain half draws with `facade_lean_p` (`LEAN_PLAIN`: no composed-code path in
  the vertex stage, 660 -> 563 SPIR-V instructions (at #711), 4 -> 2 texel fetches). The city's meshes declare uv1 over uv0's
  bytes (`UV1_ALIAS`, no memory) and a record is made with the output it draws with (`want`), not building_low first:
  Filament's 'missing required attributes' went from ~13,800 to ~380 a flight start, ~40 to under 1 a second in flight.
- **At night** (#642 night city): the layer's night values are unchanged (`leanParams`: uDay, uDark, the night factor, the
  street-lamp glow; uLit, uProf); the program's lamps (colour ramp per kind, Classic's far threshold for the lights) are in
  `facade_lean.mat` (CONVENTIONS.md "Night"). To compare the two renderers' night look: `tools/gfx/nightlook.py` (shoot per
  renderer, then stats and sheets; STATUS.md "The city at night").
- **By day and at low sun above Low** (#642 low sun): the `_r` outputs, `facade_lean_fu_r` and `far_city_low_r` (picked
  by `leanTier`, as the rooms' outputs are) light the walls with the environment's colours instead of the lean sky fill
  and give the panes the reflection of their reflected ray (CONVENTIONS.md "The facades' light above Low"; switches:
  quality.js `LOOK`, `Layers.setLook`). To compare the two renderers by day: `tools/gfx/lowsun.py` (walls by their face to
  the sun, roofs, streets, glass and brick; STATUS.md "Low sun").

## The far walls (#642 lod-far)

- Past FAR.d (1 km from a cell's box: the core's `LOD_*`, unchanged) a tall group's far cells, its far set and its own
  levels (till the far copies are written over them) draw the cells' **far lists**: every cut wall as its quad before
  the cut (src/cityBuild.js `FAR_WALLS`, `MeshW.cutWall` / `farEnd`), the rest of the triangles as in the near list.
  No vertex of its own (the quad's corners are the cut's: the upper piece's top row and the ground piece's bottom row);
  +4.1 M indices (8.3 MB) for NYC.
- The far lists are one run after the cells' near lists (`geo.runs`, `geo.farRun`): not split by facade (`splitAll`),
  drawn as the composed half with `facade_lean_fu` (a composed code read as its upper code in the vertex stage), the
  plain twin empty. A far set's record covers the far lists only (`g.cb`, `g.cn`): `mapRange` clamps a range to the run
  its start is in, and a record over both runs drew nothing of the second.
- `FAR_WALLS.draw` false at run time (src/gfxDiag.js 'A/B far walls cut'): the far cells and far sets on their near lists
  again (`realCity.js farWallsSwap`: ranges, pieces, program, the far count sent to the core's levels again); a far
  group's own levels keep the far stream.
- Counts (vertcount.py, A / B / C): `city.far` 124 / 41 / 145 -> 75 / 27 / 87 M instructions, its sub-pixel triangles
  27 / 9 / 34 k -> 13 / 4 / 16 k; its draws 24 / 10 / 18 -> 46 / 34 / 38 (the far lists' runs break more often: not
  explained, see STATUS.md).
