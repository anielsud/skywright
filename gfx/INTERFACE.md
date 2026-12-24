# Render core interface (I1)

The game talks to the render core (`gfx/core/`, stock Filament 1.82.0, C++) only through **packets of
binary records**: typed data and integer handles, no object graph. The C header
[`gfx/core/skygfx.h`](core/skygfx.h) is the normative layout; this document is the prose and the rules.
The JS wrapper is [`src/gfx/gfx.js`](../src/gfx/gfx.js). Plan: #642.

Status marks used below and in the header:

- **IMPL**: implemented and exercised by the test page (`gfx/test/`).
- **IMPL-U**: implemented, not yet exercised by the test page.
- **SPEC**: specified only. The decoder knows the op and answers `SG_E_UNSUPPORTED`, so callers can
  be written against it now.

Nothing in the interface or in `core.cpp` assumes a browser. The browser-only code is `core_web.cpp`
(`sg_web_create` / `sg_web_destroy`: making a WebGL 2 context current) and `gfx.js`. The web build links without
Emscripten's `FULL_ES3` emulation (client-side arrays, which Filament never uses; it cost a `getParameter` on every
`glBindVertexArray`: `gfx/build/03_core.sh`); `core_web.cpp` gives the two buffer-mapping calls Filament still names a
no-op (Filament maps no buffer on Emscripten).

## 1. Calls (C ABI)

| Call | Purpose | Status |
|---|---|---|
| `sg_web_create(selector, w, h, flags)` | Web only: makes a WebGL 2 context on the canvas, then `sg_create`. flags: 1 antialias, 2 alpha, 4 preserveDrawingBuffer | IMPL |
| `sg_create(nativeWindow, w, h, flags)` | Creates the engine, swap chain, renderer, scene 1 and view 1 on the current GL context or native window | IMPL (through `sg_web_create`) |
| `sg_submit(packet, bytes)` | Applies a packet. Returns the number of failed records, or a negative `SgError` if the packet was rejected whole | IMPL |
| `sg_tape(at, bytes, count)` | Web only: applies `count` records lying anywhere in the core's memory, as a module that shares it wrote them (`kern/record.h`), without a packet round them (section 3, "One memory") | IMPL |
| `sg_frame(packet, bytes)` | Applies the frame's packet (may be null), then renders one frame | IMPL |
| `sg_frame_ready()` | Whether the next `sg_frame` will draw under FRAME_POLICY, decided now and kept by that `sg_frame` (section 7; G1) | IMPL |
| `sg_stats(out)` | Copies `SgStats` for the last frame (section 7, "Stats") | IMPL (per-layer GPU time SPEC) |
| `sg_events(out, cap)` | Drains pending events (errors, compiles, frame done, context, readbacks, caps) as a record stream. If the first pending event alone is larger than `cap` (a big readback) it copies nothing and returns `0x80000000 \| size`; call again with a buffer that large (`gfx.js` does) | IMPL |
| `sg_last_error()` | Message of the most recent error | IMPL |
| `sg_occ_info(out, cap)` | The last frame's occlusion pass (#642, `OCC_*`): out[0..7] = on, candidates, occluders drawn, corners, pixels, drawables tested, occluded, n; then n words (drawable id, bit 31 = occluded). Returns n. For checks and diagnostics, not per frame | IMPL (`order.html`) |
| `sg_rank_info(out, cap)` | The last drawn frame's ranked near-first order (#642 city order, `DRAW_BOX` cull + near first): out[0..3] = ranked, slots used, ranked past the last slot, n; then n pairs (drawable id, slot), nearest first. Returns n. For checks and diagnostics, not per frame | IMPL (`order.html`) |
| `sg_split_info(out)` | The last drawn frame's near split (#642 near split, `DRAW_PARTS`): out[0..3] = drawables split, parts drawn, their triangles, part renderables made. Returns the drawables split. For checks and diagnostics | IMPL (`order.html`) |
| `sg_warm_info(out, cap)` | The warm-up and the first-draw ledger (#642 D1): out[0..7] = loading phase on, warm draws queued, warm draws drawn, (material, variant) pairs drawn for real, of them first drawn while loading, first drawn after loading with no warm draw (must stay 0), n, warm draws skipped (already drawn); then n triples (material, variant, frame) of those un-warmed first draws. Returns n | IMPL (`prewarm.html?warm=1`) |
| `sg_warm_marks(out, cap)` | The ledger's marks (#642 D1), one byte per material id from 0: bits 0-1 warmed plain / skinned, bits 4-5 drawn plain / skinned. Returns how many were written. For the report of what was warmed and never drawn | IMPL |
| `sg_cull_info(out)` | The last drawn frame's cull pieces and instance blocks (#642 cull2, `DRAW_PARTS` with cull, `INSTANCES_BLOCKS`): out[0..9] = drawables drawn as cull pieces, pieces in view, runs drawn, their triangles, triangles culled by piece; instance sets with blocks drawn, blocks in view, instances drawn of them, instances culled by block, packs uploaded; out[10] (#642 lod-far) triangles of pieces in view left out by their distance level. out holds 11 words. Returns out[0]. For checks and diagnostics | IMPL (`order.html`, `instancing.html`) |
| `sg_city_lod(x, y, z, groups, shadows, force)`, `sg_city_lod_out()` | The city's distance levels for the camera at (x, y, z) (#642, `LOD_*`, section 7), now: the caller's group count and shadow switch (the gate's inputs), force 1 to work them out whatever the gate says. Returns the answer's length in int32 words, the answer at `sg_city_lod_out()` until the next call. Synchronous because the game reads the answer back at once; flush the packet first (gfx.js `cityLod` does) | IMPL (`order.html`) |
| `sg_destroy()` / `sg_web_destroy()` | Full teardown in dependency order, then `Engine::destroy`; the web form also releases the context | IMPL |
| (internal) `sg_platform_*` | `sg_platform.h`: the platform layer tells the core about context loss and gives it a program counter and a GPU timer. Not exported to JS, not part of the game's interface | IMPL (web) |
| `sg_version()` | `SG_VERSION` (1) | IMPL |
| `sg_web_texture_gl(texture)` | Web only (C2): GL name of an `SG_TU_WEB_UPLOAD` texture, for `gfx.uploadImage` | IMPL |

The core has one entry point for data. Creation calls are records too, so a creation stream and a
frame packet are the same kind of bytes and can be recorded, replayed, baked or sent across a bridge.

## 2. Packet format

```
packet  = SgPacketHeader (16 B) record*
header  = u32 magic 'SGP1' (0x31504753) | u16 version (1) | u16 flags (0) | u32 bytes (total) | u32 records
record  = u16 op | u16 flags | u32 size | payload[size]       (size a multiple of 4)
```

- The packet is little-endian and 4-byte aligned. There are no pointers and no host-specific padding.
  The `f64` fields are only 4-byte aligned inside a packet, so the decoder `memcpy`s every payload.
- Framing is checked first: the walk must land exactly on `bytes`, every size must be a multiple of
  4, and the record count must match. A torn packet applies **nothing**.
- After that, records apply **in order**. A bad record is skipped, reported (section 5), and the
  rest still apply.
- **The frame packet.** The game builds one packet per frame: camera, clear, transforms,
  visibility, draw ranges, parameter updates, globals, and any creation records queued since the
  last frame. It sends that packet with `sg_frame`. Loading can send creation streams with
  `sg_submit` at any time.
- **Bounded packets (gfx.js, readiness 3).** A record begun once the packet holds more than `Packet.limit` (4 MiB)
  first sends what is there with `sg_submit` (the same records, in order, applied before the rest of the frame's; no
  event drain until the frame's send), so the packet stays near the limit plus the largest record. Before, a New York start grew both to 64 MiB, kept for the page's life (the wasm heap
  never shrinks). A packet grown past twice the limit for one big record goes back to its start size after
  that send. `Packet.peak` is the largest packet sent.
- **One memory (web).** The packet is written straight into the core's memory, and the game's compiled module lives there
  too (`src/lentK.js`), so nothing is copied on its way to the core:
  - Records the module wrote are applied where they lie (`sg_tape`; what the packet held first goes before them).
  - Bulk data in that memory (1 KiB or more) goes by address: the record has the flag `SG_FAR` (0x8000) and, in place of its
    bytes, their address and count. The core takes its own copy as the record is applied, which `gfx.js` has it do at the record's end, so the
    module may write there again at once.
  - Bulk data from JavaScript or a worker (4 KiB or more) is written once, into a block the core takes over (`SG_FAR`, its count's lowest bit set)
    and frees when Filament has uploaded it.
  - A view of this memory is dropped whenever it grows, which any call into the core can make it do. So a layer never keeps one past a call into
    `gfx`: small tables are copied out (`kernMod.js` `tableOf`), views of the large ones are made as each is sent, and `gfx.js` makes again the one
    it was handed if it must send first (`Packet.sure`). The browser jobs nyc, islands and ultra run with every view dropped after every call.
- Adding an op does not change the version. Changing a record's layout bumps `SG_VERSION`.

### Records

Sizes are payload bytes. `+data` means the bytes follow, padded to 4.

| Op | Record | Payload | Status |
|---|---|---|---|
| 0x0101 | MESH_CREATE | `SgMeshCreate` (40) + `SgAttrib`[n] (12 each): id, vertexCount, indexCount, indexType, primitive, bufferCount, attribCount, object AABB | IMPL |
| 0x0102 | MESH_DATA | `SgMeshData` (16) +data: mesh, buffer index or 0xFF = indices, byteOffset, byteLength. A byte range of a buffer is the in-place update | IMPL (whole buffers, and byte ranges of vertices and indices: `dynamic.html`) |
| 0x0103 | MESH_DESTROY | id | IMPL (`lifecycle.html`: refusal, destroy, 10,000-cycle churn) |
| 0x0110 | TEXTURE_CREATE | `SgTextureCreate` (20): id, w, h, depth (layers), format, kind, levels, usage (1 target, 2 web upload) | IMPL: all `SgTexFormat`, 2D and 2D array (C2); cube / 3D SPEC |
| 0x0111 | TEXTURE_DATA | `SgTextureData` (36) +data: a region of one level (and layers z..z+depth-1). A sub-rectangle is the partial update | IMPL (sub-rectangles and layer ranges exercised) |
| 0x0112 | TEXTURE_DESTROY | id | IMPL (`lifecycle.html`) |
| 0x0113 | TEXTURE_MIPMAPS | id: generate the chain on the GPU (`Texture::generateMipmaps`) | IMPL |
| 0x0114 | SAMPLER_LIMITS | u32 maxAnisotropy (1/2/4/8/16): caps every sampler, re-applied to bound ones | IMPL |
| 0x0120 | MATERIAL_CREATE | id + `.filamat` bytes; record flags = number of pad bytes | IMPL |
| 0x0121 | MATERIAL_PARAM | `SgParamBind` (12) + name: binds a caller param id (< 256) to a declared parameter | IMPL |
| 0x0122 | MATERIAL_COMPILE | `SgMaterialCompile` (8): material, variant bits to include (0 = all); flags bit 0 = high priority. Pre-warm (`Material::compile`), event `SG_EV_COMPILED` (section 6) | IMPL |
| 0x0123 | MATERIAL_DESTROY | id | IMPL (`lifecycle.html`) |
| 0x0124 | MATERIAL_WARM | `SgMaterialWarm` (8) + `SgWarmItem` (8) x count: count, warm draws a drawn frame (0 = 4); per item material, variant bits (`SG_WARM_PLAIN` 1, `SG_WARM_SKINNED` 2; with shadows on, #642 Medium: `SG_WARM_SHADOW` 4, `SG_WARM_CASTER` 8, `SG_WARM_CASTER_SKINNED` 16). The warm-up (#642 D1): section 6 "Warm-up" | IMPL (`prewarm.html?warm=1`, `shadow.html`) |
| 0x0125 | LOAD_PHASE | `SgLoadPhase` (4): loading phase on (1) or off (0); on from create. The first-draw ledger: section 6 "Warm-up" | IMPL (`prewarm.html?warm=1`) |
| 0x0130 | MI_CREATE | id, material | IMPL |
| 0x0131 | MI_PARAM | `SgMiParam` (12) + values: mi, param id, type, count | IMPL (float3/float4 exercised; the other types IMPL-U) |
| 0x0132 | MI_TEXTURE | mi, sampler param id, texture, sampler bits | IMPL (C2: checks 2D vs array sampler, filterability) |
| 0x0133 | MI_STATE | `SgMiState` (28): mask + culling, depth write/test/func, colour write, polygon offset, transparency mode, double-sided, mask threshold (section 6) | IMPL (`state.html`) |
| 0x0134 | MI_DESTROY | id | IMPL (`lifecycle.html`) |
| 0x0140 | DRAWABLE_CREATE | `SgDrawableCreate` (92): id, mesh, mi, scene, index offset/count, layers, order, flags, transform | IMPL |
| 0x0141 | DRAWABLE_DESTROY | id | IMPL (`lifecycle.html`) |
| 0x0142 | DRAWABLE_SET_MI | drawable, mi (damage swaps, LOD materials) | IMPL (`state.html`) |
| 0x0150 | INSTANCES_CREATE | `SgInstancesCreate` (52): id, drawable, capacity, texels per record, recordsPerRow, sampler param id, count, bounds (section 8) | IMPL (`instancing.html`) |
| 0x0151 | INSTANCES_DATA | `SgInstancesData` (12) + f32[4·texels·count]: records first … first+count-1 | IMPL |
| 0x0152 | INSTANCES_COUNT | id, count drawn (0 … capacity; 0 = no draw, out of the scene: section 8) | IMPL |
| 0x0153 | INSTANCES_DESTROY | id | IMPL |
| 0x0154 | INSTANCES_BOUNDS | `SgInstancesBounds` (28): id, box covering every instance (drawable object space) | IMPL |
| 0x0155 | INSTANCES_BLOCKS | `SgInstancesBlocks` (16): id, count, f32 far, reserved; then count x `SgInstanceBlock` (32): first record, count, world box min, max. Blocks of a set's records (in order, not overlapping; replaced; count 0: none), culled by the core every frame (frustum, and past far m horizontally), the blocks in view packed to the front of the table (section 8) | IMPL (`instancing.html`) |
| 0x0160 | SKIN_CREATE | `SgSkinCreate` (8): id, boneCount 1..256 (a Filament `SkinningBuffer`) | IMPL |
| 0x0161 | SKIN_BONES | `SgSkinBones` (12) + f32[16·count]: skin, first, count; object-from-bind matrices (frame packets) | IMPL |
| 0x0162 | SKIN_DESTROY | id (refused while drawables use it) | IMPL |
| 0x0163 | SKIN_ATTACH | `SgSkinAttach` (8): drawable, skin (0 = unskin) | IMPL |
| 0x0170 | TARGET_CREATE | `SgTargetCreate` (24): id, colour texture, depth texture (0 = none), samples, level, layer | IMPL |
| 0x0171 | TARGET_DESTROY | id | IMPL |
| 0x0172 | READBACK | `SgReadback` (24): request id, target (0 = screen), x, y, w, h; answered by `SG_EV_READBACK` | IMPL |
| 0x0180 | VIEW_CREATE | `SgViewCreate` (16): id (2..), scene (1), target (0 = screen overlay), flags (1 every frame, 2 regenerate mips) | IMPL (overlay views IMPL-U) |
| 0x0181 | VIEW_DESTROY | id | IMPL-U (teardown destroys views) |
| 0x0182 | VIEW_RENDER | view, mode (0 once next frame, 1 every frame, 2 stop) | IMPL |
| 0x0190-0x0192 | TILE_BEGIN / _END / _DESTROY | tile blobs (section 9) | SPEC |
| 0x0201 | CAMERA | `SgCamera` (280): view, f64 worldFromCamera[16], f64 projection[16], f64 near, far | IMPL (any live view, C2) |
| 0x0202 | CLEAR | view, flags (1 = clear), f32 rgba written as given | IMPL (per view, C2) |
| 0x0203 | VIEW_LAYERS | view, layer mask the view draws (default all 8) | IMPL (`order.html`, `frame.html`) |
| 0x0204 | VIEWPORT | view, x, y, w, h (resize) | IMPL |
| 0x0210 | XFORM_LIST | u32 n + n × {u32 drawable, f32 m[16]} (68 B each) | IMPL |
| 0x0211 | XFORM_RANGE | u32 first, u32 n + f32 m[16·n]: drawables first … first+n-1 | IMPL |
| 0x0212 | VISIBILITY | u32 n + n × u32 (drawable \| 0x80000000 if visible) | IMPL (also `order.html`) |
| 0x0213 | DRAW_RANGE | drawable, index offset, count (0xFFFFFFFF = to the end) | IMPL (500 per frame: `dynamic.html`) |
| 0x0214 | DRAW_ORDER | drawable, order: bits 0-5 channel·8+priority, bits 16-30 blend order; record flags bit 0 = global blend order (section 7) | IMPL (`order.html`) |
| 0x0215 | DRAW_LAYERS | drawable, layer bits | IMPL (`order.html`) |
| 0x0216 | DRAW_BOX | `SgDrawBox` (32): drawable, flags (1 cull, 2 near first, 4 far, 8 near; 0 = no box), world box min, max; with flag 4 (`SG_BOX_FAR`, needs cull) 36 bytes, + f32 far; with flag 8 (`SG_BOX_NEAR`, needs cull) 40 bytes, + f32 far (0 without flag 4), f32 near. Kept until the next; the core culls by it (and past far m of it, within near m of it, horizontally) and sets the priority from the camera's distance to it every frame (section 7) | IMPL (`order.html`) |
| 0x021C | DRAW_PARTS | `SgDrawParts` (16): drawable, count, f32 near, flags; then count x `SgDrawPart` (32): index offset, count, world box min, max. A ranked drawable's parts (replaced; count 0: none), drawn on their own instead of it while the camera is within `near` m of its box; flags bit 0 (`SG_PARTS_CULL`, #642 cull2): cull pieces instead, any drawable not instanced; bit 1 (`SG_PARTS_FAR`): a ranked drawable's near split within near, cull pieces past it; bit 2 / 3 (`SG_PARTS_WITHIN` / `SG_PARTS_BEYOND`, #642 lod-far, with bit 0 alone): a distance level, each piece drawn only while the camera is within near m of its box / at near m or more; bit 4 (`SG_PARTS_LEVELS`, #642 vehicles rest, with bit 0 or 1, not 2 / 3): an f32 level distance follows the header and each part's count carries its level in its top two bits (0 any distance, 1 within the level distance of its box, 2 beyond it); bits 8-31 the gap in triangles (section 7) | IMPL (`order.html` 5c-5f) |
| 0x0217 | OCC_CONFIG | `SgOccConfig` (48): flags (1 on), max occluders, max corners, reserved, f64 r, tile size, tile grid x0, z0. The occlusion pass's switch and settings (section 7) | IMPL (`order.html`) |
| 0x0218 | OCC_BOXES | u32 drawable, u32 count + `SgOccluder[count]` (152 each: f64 centre, ux, uz, hl, hw, hh, r, a, building box[7]; i32 tile i, j; u32 ord, damage key). The drawable's occluders, replacing any it had; they go when it is destroyed | IMPL (`order.html`) |
| 0x0219 | OCC_DRAW | u32 drawable, u32 count + f64[6 * count]: the world boxes (min, max) it is tested by, replacing any it had (0 boxes: tested, never occluded) | IMPL (`order.html`) |
| 0x021A | OCC_LIVE | u32 count + u32[count] (drawable id, bit 31 = its occluders count). Default: they do not | IMPL (`order.html`) |
| 0x021B | OCC_DEAD | u32 count + u32[count] (damage key, bit 31 = damaged: its occluders do not count); record flags 1: none damaged first | IMPL (`order.html`) |
| 0x0240 | LOD_CONFIG | `SgLodConfig` (88): u32 levels (1..4), flags (1 far sets, 2 reset: every group, cell and furniture forgotten), 2 reserved, f64 levelD[4] (descending), furnD, farD, groupR, furnFar, visMove. The distance levels' settings (section 7) | IMPL (`order.html`) |
| 0x0241 | LOD_GROUP | `SgLodGroup` (48: u32 group, nCells, nFurn, reserved, i32 lv[4], f64 x, z) + u32 cells[nCells] + u32 furn[nFurn]: a tall group, its own far mesh's index count per level, its cells and furniture in its order (replaced) | IMPL (`order.html`) |
| 0x0242 | LOD_CELL | `SgLodCell` (168: u32 cell, flags (1 has far copies), i32 main, all, oE, reserved, f64 box[6], far centre x, z, reach, i32 off[17], pad): a cell (replaced; what it was last answered forgotten) | IMPL (`order.html`) |
| 0x0243 | LOD_FURN | `SgLodFurn` (72: u32 furn, i32 group (-1: a low tile's), f64 box[6] about (cx, 0, cz), cx, cz): a roof furniture kind | IMPL (`order.html`) |
| 0x0244 | LOD_DROP | u32 count + u32 furn[count]: roof furniture gone | IMPL (`order.html`) |
| 0x021D | DRAW_SHADOWS | u32 count + count x { u32 drawable, u32 flags (`SG_D_CAST_SHADOWS` 2, or 0) }: who casts into the sun's shadow map, at run time (#642 Medium; a drawable made with `SG_D_CAST_SHADOWS` casts from the start). Receiving is the material's: section 7 "Shadows" | IMPL (`shadow.html`) |
| 0x0250 | SHADOW_CONFIG | `SgShadowConfig` (48): flags (1 on, 2 stable cascades, 4 no LiSPSM), mapSize (a power of two 8..4096), cascades (1..4), reserved; f32 shadowFar, nearHint, farHint, constantBias, normalBias, splits[3] (a float of 0 keeps Filament's default). The sun's shadow map on / off at run time (#642 Medium): section 7 "Shadows" | IMPL (`shadow.html`) |
| 0x0251 | POST_CONFIG | `SgPostConfig` (48): flags (1 on, 2 FXAA, 4 bloom, 8 bloom threshold, 16 bloom added), bloomResolution (0 or 64..2048), bloomLevels (0..11), lutSize (0 or 16..64); f32 bloomStrength (0..1), saturation, contrast (0..4, 1 = none), warmth (-4..4, 0 = none), vignette (Filament's midPoint, 0 = off), vignetteRoundness, vignetteFeather, reserved. View 1's post-processing on / off at run time (#642 Medium 2): section 7 "Post-processing" | IMPL (`post.html`) |
| 0x0252 | POST_SCREEN | `SgPostScreen` (172): flags (1 occlusion, 2 shafts, 4 shock, 8 shimmer), the five post_* material ids, the occlusion's radius (share of the distance, least, most), reach and strength, the sun (uv, strength, tint), the shock, the shimmer's clock and four capsules. Absolute state; flags 0: view 1 as without the record; screen 0: everything let go. Section 7 "Screen effects" | IMPL (in the page: `post.screen`) |
| 0x0220 | GLOBALS | u32 n + n × {u32 slot, f32 v[4]}; record flags = view (0 = all views) (section 7) | IMPL |
| 0x0230 | STATS_CONFIG | `SgStatsConfig` (4): optional stats; bit 0 = after-culling counts (off by default) | IMPL |
| 0x0231 | FRAME_POLICY | `SgFramePolicy` (16): `mode` 2 (default) draw while fewer than `maxPending` (1..8, default 2) core frame fences are unsignalled or Filament says yes, with a time escape after `escapeMs` (0 = 250; 0..10000) doubling to 4x; 0 Filament's skipper alone; 1 draw every frame; `flags` 1 = test only, no fence seen to signal; kept across destroy/create (G1) | IMPL |

Matrices are column-major (three.js's `elements` order). Transforms are world-from-object `f32`. The
camera is `f64` because Filament takes `f64` camera matrices and the worlds are large. Projection uses
OpenGL clip conventions, as three builds it, and goes to `Camera::setCustomProjection`.

## 3. Handles and lifetime

- **The caller chooses ids**, one id space per type (mesh, texture, material, material instance,
  drawable, and later instances, skin, target, view, tile). 0 means none. Ids should be dense: the
  core indexes tables by id, up to 2^20 per type. `gfx.js` allocates them with a free list.
  Caller-chosen ids mean creation never needs a reply, so a creation stream crosses a bridge with no
  round trips. This is the main reason for the design.
- **Id blocks** (C2, for tile blobs, section 9): `gfx.reserveIds(type, count)` returns the first id of `count`
  contiguous ids of one type that `gfx.js` will never hand out otherwise; give them back one by one with the
  matching destroy as usual. (`createGfx(canvas, { wasm })` takes the core's WebAssembly as bytes or a URL, so the
  game can fetch and cache the file itself.)
- An id is **live** from its CREATE record to its DESTROY record. The same packet may destroy an id
  and create it again, since records apply in order.
- Creating a live id fails with `SG_E_LIVE`. Using a dead id fails with `SG_E_DEAD`.
- **Destroy users first.** The core refuses (`SG_E_IN_USE`) to destroy a mesh or material instance
  that a live drawable uses, a material that has live instances, or a texture bound in a live
  instance, or (C2) a drawable that has an instance set. It never cascades. The test page checks this on
  purpose and gets the error.
- **Data is copied at submit.** After `sg_submit` / `sg_frame` returns, the caller may reuse the
  packet's memory. GPU memory is released when Filament next executes its command stream, which is
  inside the same `sg_frame` on single-threaded wasm.
- `sg_destroy` destroys everything still live, in the order instance sets (C2: they use drawables),
  drawables, material instances, materials, textures, meshes, then view, scene, renderer and swap chain, and then calls `Engine::destroy`. All ids are dead
  afterwards.

## 4. Vertex attributes: the slot convention

Filament has fixed vertex slots. The core uses **Filament's `VertexAttribute` numbering as the slot
number**: it is the shader location, and it is stable across versions.

| Slot | Name | Used for |
|---|---|---|
| 0 | POSITION | object-space position: `f32x3`, or `f16x4` where precision allows |
| 1 | TANGENTS | only for Filament-lit materials, as a tangent-frame quaternion (`i16x4` normalized). Our Low materials do their own lighting and do not use it |
| 2 | COLOR | vertex colour (`u8x4` normalized, or `f32x4`) |
| 3 | UV0 | first texture coordinate (`f32x2` or `f16x2`) |
| 4 | UV1 | second texture coordinate |
| 5, 6 | BONE_INDICES, BONE_WEIGHTS | skinning only (Filament treats these specially) |
| 8-15 | CUSTOM0-7 | everything else: the game's normals and its ~55 custom attribute names |

Rules:

1. **The mapping from the game's attribute names to `customN` belongs to the material family.** Each
   owned `.mat` (`gfx/materials/`, S1) lists it in its header, for example
   `custom0 = normal (i8x4 n), custom1 = aFacade (u8x4)`. The draw side of each module builds its
   layout from that list. The core never sees attribute names. A material can use at most 8 custom
   slots, plus color, uv0 and uv1, so 13 slots in all. A family that needs more packs several values
   into one slot on the build side.
2. **Four-byte alignment.** Every offset and stride must be a multiple of 4, so a tightly packed
   attribute must be 4n bytes. A
   misaligned layout is an error, never silently repacked. The build side (usually a worker) pads:
   `i8x3` normals become `i8x4`, `u8` and `u16x1` values are widened or packed together. Strides must
   be at most 255 bytes (Filament limit).
3. **Supported types**: `f32x1-4`, `f16x1-4`, `i8`, `u8`, `i16`, `u16` (x1-4, optionally normalized),
   and `i32x1` / `u32x1`. Shaders always see floats: integers convert exactly below 2^24. Attributes
   read as integers in the shader (`SG_ATTR_INTEGER`) are SPEC.
4. **Interleaved or separate.** A mesh has 1-8 vertex buffers. Each attribute names its buffer, offset
   and stride. The test page draws one interleaved mesh (`f32x3` position, `i8x4` normalized normal,
   `f16x2` uv) and one mesh with separate buffers (`f32x3` position, `u8x4` normalized colour).
5. **Indices are required** (`u16` or `u32`), because Filament's renderables are indexed. Non-indexed
   geometry sends `0..n-1`. The core checks every index against `vertexCount`, since GL would read out
   of bounds.
6. **Morph targets share CUSTOM0-7** in Filament. Morphing is not planned; if it is ever used, those
   slots are not free.
7. Bounds (the AABB in `MESH_CREATE`) are object space. Filament culls each drawable by its own
   transformed AABB.

## 5. Errors and events

- No call throws or aborts on caller input. The core validates every field before it calls Filament.
  This matters because Filament is built without exceptions, so a failed Filament precondition
  aborts the whole module.
- A failing record is skipped and reported as an **`SG_EV_ERROR` event**: `{code, op, record index,
  first u32 of the payload (usually the id), message}`. `sg_submit` and `sg_frame` return how many
  records failed. A negative return means the packet itself was rejected.
- Error codes: `PACKET` -1, `RECORD` -2 (size wrong for its op), `UNKNOWN_OP` -3, `UNSUPPORTED` -4
  (SPEC op or value), `ID` -5, `LIVE` -6, `DEAD` -7, `IN_USE` -8, `VALUE` -9, `FILAMENT` -10,
  `STATE` -11.
- Events are a record stream from the core to the caller, the same framing as packets. `gfx.js`
  drains them after every submit, keeps the last 1000 in `gfx.errors`, and calls `onError` or
  `console.warn`. The core caps the queue at 4 MB if nobody drains it.
- Other events: `SG_EV_COMPILED` 0x0903 `{material, variants, frame, ms}` (section 6), `SG_EV_FRAME_DONE`
  0x0904 `{frame, latencyMs}` and `SG_EV_CONTEXT` 0x0905 `{state: 1 lost, 0 restored; frame}` (section 7).
  `gfx.js` passes them to `onEvent` and keeps the last 1000 in `gfx.events`. `SG_EV_READBACK` and `SG_EV_CAPS` (C2) are below.
- **What the core checks, per record** (#642 audit; `gfx/test/malformed.html` sends each kind and checks the error
  and that the core keeps drawing): every id against its table (0, >= `SG_MAX_ID`: `ID`; not live: `DEAD`; live
  on a create: `LIVE`); every record's size against its op and counts (`RECORD`); packet framing before any
  record applies (`PACKET`). `MESH_CREATE`: counts > 0, index type, primitive, buffer and attribute counts, each
  attribute's slot, buffer, type, alignment and stride, every buffer used, bounds finite with half extents >= 0.
  `MESH_DATA`: byte range inside the buffer (indices: inside `indexCount`), 4-byte offset, every index below
  `vertexCount`. `DRAWABLE_CREATE` / `DRAW_RANGE`: offset + count inside the index count (64-bit sum), order
  0-63. `XFORM_*`, `VISIBILITY`, `DRAW_ORDER`, `DRAW_LAYERS`, `DRAWABLE_SET_MI`: live drawables, order bits.
  `TEXTURE_CREATE`: size, layers, levels against the device; `TEXTURE_DATA`: level, region inside that level,
  byte length = region x format. `MI_PARAM`: bound parameter, type, count <= declared, size. `MI_TEXTURE`: a
  bound sampler, a live sampleable texture of the sampler's kind, filtering the format allows. `INSTANCES_*`:
  capacity 1-32,767, texels 1-64, rows inside capacity, count <= capacity, finite bounds. `SKIN_*`: bone count
  1-256, bones inside it, finite matrices, bone attributes declared. `CAMERA`: finite matrices, 0 < near < far.
  `VIEWPORT`, `TARGET_*`, `VIEW_*`, `READBACK`, `GLOBALS`: sizes, slots, rectangles inside their target.
  Not checked (harmless to Filament): non-finite drawable or instance transforms, material parameter values.
  Destroys are refused while something uses the object (`IN_USE`), so no Filament object is destroyed while
  another holds it; the one internal exception, an instance set's table, is handled above (section 8).
- **A dead core.** If a fault does get past these checks (a WebAssembly trap or a Filament abort), the call throws
  out of the module into JavaScript and the module cannot be called again. `gfx.js` routes every call into the
  module through one guard: the first throw marks the core dead (`gfx.dead`: `{message, frame, records: the last
  32 records' ops and the layer that wrote each, tag}`), calls `onDead` once, and never calls into the module again
  (sends drop their packet and return -1, `stats()` keeps the last numbers with `dead: true`). In the game
  (`src/gfx/mode.js`, `src/main.js`): `core.dead`, a console error, an analytics event `render_core_dead`
  (message, layer, frame, the last 12 records), and
  the page restarted 4 s later, or stopped with a message after two in a row (src/gfx/STATUS.md).
- **A refused destroy keeps its id.** `gfx.js` frees an id when it writes a destroy record; if the core answers
  that record with an error, `gfx.js` takes the id back, so it is never handed out while still live in the core.
- `SG_EV_READBACK` 0x0902 (C2): `SgEvReadback` {request id, w, h, format (RGBA8 or RGBA32F), frameRequested,
  frameDelivered, byteLength} + the pixels, top row first. `SG_EV_CAPS` 0x0906 (C2): `SgEvCaps`, queued once by
  `sg_create` (flags: float-linear, float colour targets, web upload, anisotropy; max texture size, array layers,
  samples, draw buffers, anisotropy), so limits are known without a query (section 10). `gfx.caps` holds it. A readback resolves the promise of `gfx.readback`; neither goes to `onEvent`.

### Context loss (web)

The platform layer (`core_web.cpp`) listens for `webglcontextlost` / `webglcontextrestored` on the canvas and tells
the core (`sg_platform.h`). While lost, `sg_frame` still applies packets and runs Filament's command stream (GL
calls on a lost context do nothing) but begins no frame; nothing throws and the page is unaffected. The core
reports `SG_EV_CONTEXT` and `stats.contextLost`. **After a restore the old core never renders again**: every GL
object, program and fence it had died with the context, and Filament cannot rebuild them (its frame skipper waits
on a fence that will never signal: `gfx/test/lifecycle.html`, 0 of 30 frames rendered). **Full recovery**: on the
restored event, `destroy()` the core, `createGfx()` on the same canvas, and replay the creation stream (meshes,
textures, materials, instances, drawables, skins), then continue with frame packets. The core keeps no CPU copies
of uploaded data; the game's build side still has its arrays (or the tile blobs) and replays them. Proven on this
Mac (after recovery the frame matches the one before the loss). Having the core replay by itself would mean
keeping every upload in wasm memory, about doubling memory use, so it is not recommended.
- **C2 objects on a lost context.** Views, targets and readbacks are rendered only inside a begun frame, so
  while lost nothing renders and queued readbacks wait (a readback in flight at the loss never arrives; after
  recovery the new core answers new requests). `gfx.uploadImage` does nothing on a lost context and returns
  `'lost'`. A web-upload `TEXTURE_CREATE` on a lost context fails with `SG_E_FILAMENT` (no GL name). The globals
  texture, views and targets are part of the creation stream the game replays after `createGfx()`, like the rest.
  Not exercised by a test.

## 6. Materials and parameters

- Materials are compiled `.filamat` files built with **stock matc 1.82.0** (built by
  `gfx/build/02_filament.sh`), using `-a opengl -p mobile`, the flags Filament's own web samples pass
  (`web/examples/CMakeLists.txt`). Native builds will add `-a vulkan` / `-a metal`. Before calling
  Filament, the core walks the package's chunks and refuses (`SG_E_VALUE`) a package whose material
  version is not this Filament's (82), or that has no OpenGL shaders. Filament itself would abort on
  either. A package corrupted inside a chunk can still abort the module.
- **At most 5 custom `variables`** go from the vertex stage to the pixel stage (stock Filament, not
  raised). Interface data must not depend on more: per-object constants go into data textures (S1's
  pattern), and world position, uv0/uv1 and colour come free from Filament.
- **Parameters are bound by name once, then addressed by number.** `MATERIAL_PARAM` binds a
  caller-chosen param id (0-255, per material) to a declared parameter name. The core checks that the
  name exists and records its declared type and array size. `MI_PARAM` and `MI_TEXTURE` then use the
  id. `gfx.js` does the binding the first time a name is used (`setParam(mi, 'tint', 'float4', …)`).
  The id map is the only per-material JS state.
- **Types** (`SgParamType`): float1-4, int1-4, uint1-4, bool, mat3, mat4, with arrays up to the
  declared size. The type must match the declaration exactly, otherwise `SG_E_VALUE`. `bool` is sent
  as u32, `mat3` as 9 floats. bool2-4 and struct parameters are refused. Samplers take a texture and
  sampler bits: min filter (bits 0-2), mag (3), wrap s/t/r (4-9), log2 anisotropy (10-12).
- **Pre-warm** (`MATERIAL_COMPILE`, `gfx/core/prewarm.inl`) maps to `Material::compile(priority, variants,
  callback)` and reports `SG_EV_COMPILED {material, variants, frame, ms}` from Filament's callback. `variants` are
  Filament's `UserVariantFilterBit`s to include (`gfx.js` `VARIANT`), 0 = all. Depth variants cannot be excluded
  this way, so pre-warming an unlit Low material links 2 programs (colour and depth), where drawing it links 1.
  What it does depends on the GL compile mode Filament picks (`ShaderCompilerService.cpp`). Measured in Chrome on
  an M1 Pro by `gfx/test/prewarm.html` (24 distinct materials, shader sources salted so no cache has seen them):
  - *With `KHR_parallel_shader_compile`* (desktop Chrome): ASYNCHRONOUS. All programs are issued at once (one
    frame of 11-13 ms for 32 links) and `SG_EV_COMPILED` arrives 2-3 frames later, **but that does not mean
    Chrome has finished**: drawing all 16 right after the events took from 0.2 ms to 1,139 ms (blocked in
    `getProgramParameter`) across runs. Waiting 120 frames first gave 1.4 ms. A cold first draw without
    pre-warm costs 15-22 ms per program here.
  - *Without it* (the tablet's Adreno 619 in Chrome): SYNCHRONOUS. Filament's default then makes
    `Material::compile` a no-op (feature flag `backend.disable_amortized_shader_compile` defaults to true, so
    `isParallelShaderCompileSupported()` is false), so the core turns amortized compilation on at create: one
    program is linked every 5-6 frames (`NUM_TICKS_BETWEEN_PROGRAMS`; the driver ticks more than once per
    `sg_frame`), 32 programs in about 3 s at 60 Hz. **Chrome defers the real link work until the program is
    first used**, so the first draw of the 16 pre-warmed materials still blocked 96-131 ms (8 cold ones:
    121-146 ms), even 120 frames later. In this mode only drawing a material pays its full cost.
  - **Recommendation (D1).** Behind the loading screen: (1) `MATERIAL_COMPILE` every material at once (free
    background work on desktop, harmless elsewhere); (2) then *warm-draw* each material once: a tiny drawable
    per material with that material's real vertex layout (ANGLE builds a pipeline per program, layout and
    target), visible for one frame where the loading screen covers it, a few per frame within the loading
    screen's own frame budget, then hidden or destroyed; (3) start the flight once `stats.gpuDoneFrame` has passed
    the last warm frame. On the tablet that is about 75-130 ms per program, serial: 40 programs is about 3-5 s.
    Mid-flight there is no hitch-free compile on the tablet: every program the game can show (damage swaps, LOD
    materials, effects, the skinned variant of skinned materials) belongs in the loading-screen set; anything
    else costs one 75-130 ms hitch, best taken at a menu or transition by warm-drawing it there. The tablet
    itself was not measured.
- **Warm-up** (`MATERIAL_WARM`, `LOAD_PHASE`, `sg_warm_info`; `gfx/core/warm.inl`, #642 D1). What the Recommendation
  above asks, done by the core in one record. A program is one (material, variant): every owned material is unlit and
  the views have no shadows, fog, post-processing or depth prepass, so the only variant bit our draws set is
  skinning (`SG_WARM_PLAIN`, `SG_WARM_SKINNED`); render state, instancing and the vertex layout do not make a new GL
  program. Each item queues one warm draw per variant: on the next drawn frames, `perFrame` at a time, a renderable of
  3 vertices at the origin (no area, no fragment) with every vertex slot declared, on a material instance of the
  core's own with a 1x1 texture in every sampler (2D or 2D array), unculled, layer 1, one identity bone for
  `SG_WARM_SKINNED`; gone after the frame is drawn. A pair already drawn is skipped. `SG_WARM_SKINNED` of a material
  built with `variantFilter: [ skinning ]` is refused (`SG_E_VALUE`): drawing it would be a Filament abort. **The
  ledger:** on every drawn frame each shown drawable whose (material instance, skinned) is new to it is looked at once,
  and its pair's first draw recorded: while `LOAD_PHASE` is on it counts as warmed (behind the loading screen); after,
  a pair with no warm draw before it is counted and listed (`sg_warm_info`). It counts a shown drawable whether or not
  Filament's culling then drops it, so the count does not depend on where the camera looked. A material destroyed and
  made again is new programs: its ledger starts again. Measured by `prewarm.html?warm=1` (salted set, M1 Pro,
  extension hidden as on the tablet): 16 warm draws, 4 a frame, linked 16 programs in 4 frames of 10-13 ms; then the
  16 materials' first real frame (a quad of another vertex layout) took 0.3 ms and linked nothing, against 128-133 ms
  for 8 cold ones.
  **With shadows on** (#642 Medium, `SHADOW_CONFIG`) two more kinds of program exist and the ledger keys them apart: a
  shadow-multiplier material's drawables draw its shadowed program (`SG_WARM_SHADOW`: Filament's directional-light and
  shadow-receiver spec key) instead of its plain one, and a caster's material its depth program in the shadow pass
  (`SG_WARM_CASTER`, `_SKINNED`). Warm draws of these are receiving / casting renderables. An item the core's state
  cannot draw now (a shadow or caster item while shadows are off; a shadow-multiplier material's plain item while they
  are on) is skipped and not marked: the caller warms the other state's programs when it flips the switch
  (`Layers.setShadows`). Off (Low) the ledger is exactly what it was. `sg_warm_marks` keeps its byte layout (plain /
  skinned only).
- **Render state** (`MI_STATE`, C2) maps to `MaterialInstance::setCullingMode / setDepthWrite /
  setDepthCulling / setDepthFunc / setColorWrite / setPolygonOffset / setTransparencyMode / setDoubleSided /
  setMaskThreshold`. Only the fields whose `mask` bit is set apply; the record is validated whole first, so a
  bad record changes nothing. Pixel-checked in `gfx/test/state.html`:
  - **Blending is fixed by the material** (`blending:` in the `.mat`; Filament has no per-instance blend
    state), so each blend mode is its own material: `opaque`, `masked` (alpha test; threshold from the
    `.mat` `maskThreshold`, default 0.4, or per instance through `MI_STATE`), `transparent` (Filament's is
    **premultiplied**: ONE, ONE_MINUS_SRC_ALPHA, so the shader multiplies rgb by alpha), `add` (ONE, ONE),
    and `custom` with `blendFunction : { srcRGB, srcA, dstRGB, dstA }` in the `.mat`. three.js's
    NormalBlending (straight alpha) is `custom` with srcAlpha / oneMinusSrcAlpha. Note that matc ignores
    an unknown key silently (it only warns), so a misspelt `blendFunction` compiles as plain blending.
  - **Culling**: none, back, front (= back faces only), both. **Double-sided** (`gl_FrontFacing` in the
    shader) needs a material compiled with `doubleSided : true`; otherwise the core refuses it (`SG_E_VALUE`)
    and cull none is the substitute.
  - **Depth**: test on/off, write on/off, and a depth function given in the game's GL sense (`SgDepthFunc`,
    LEQUAL default); the core maps it to Filament's reversed Z (near 1, far 0), so LESS becomes G and so on.
    Colour write off makes depth-only occluders.
  - **Polygon offset**: available (`setPolygonOffset(slope, constant)`), in GL / three.js signs: negative
    pulls toward the camera; Filament negates both for reversed Z (`details/MaterialInstance.h`). Checked
    with a decal 0.002 units behind its base (hidden without, drawn with slope -1, constant -400).
    Filament warns it disables early depth on most GPUs: keep it to decals (road markings, airport paint).
  - **Transparency mode** (default, two passes back faces first, two passes one side with a depth prepass)
    is set and validated; it is not pixel-checked.
- **Material swaps** (`DRAWABLE_SET_MI`, C2) replace a drawable's material instance
  (`setMaterialInstanceAt`) and move the reference count, so the old instance can then be destroyed. 200
  swaps per frame cost nothing measurable (`state.html`). An instanced drawable takes its instance table to
  the new instance, which must be unshared and whose material must have a bound sampler of the same name.

## 7. Frame state: camera, order, layers, visibility, globals

- **View setup (Low):** post-processing off, so materials write the final colour (no tone mapping,
  grading, dithering or FXAA). Shadows off. MSAA is the default framebuffer's (`antialias` at
  create). The clear colour is written as given, so the game passes the encoded value it wants on
  screen.
- **Draw order** (C2, `order.html`). Each drawable has `order` 0..63: `channel = order >> 3`,
  `priority = order & 7`. Lower values draw first. Filament's colour-pass sort key
  (`filament/src/RenderPass.h`, "Command key encoding") is, from the most significant bits:
  1. **channel** (3 bits): everything in channel k draws before channel k+1, opaque or not;
  2. **pass**: within a channel, all opaque and masked draws (COLOR) before all blended ones (BLENDED);
  3. opaque: **priority**, then a 10-bit **Z bucket front to back**, then material (state sorting). Two opaque
     draws with the same channel and priority have no fixed order;
  4. blended: **priority**, then **distance back to front** (from the drawable's box), then the 15-bit
     **blend order**, then two-pass bits. With the global blend order flag the distance is cleared, so the
     blend order alone decides (three.js `renderOrder`).
  So a fixed opaque order needs one (channel, priority) per class: 64 slots. The game's sort maps to
  channels, e.g. buildings 1, water 2, ground 3, trees 4; checked by drawing them over one spot with the
  depth test off and reversing them with `DRAW_ORDER`. For blended draws, `DRAW_ORDER` carries the blend
  order in bits 16-30 and `SG_ORDER_GLOBAL_BLEND` in the record flags (`setBlendOrderAt`,
  `setGlobalBlendOrderEnabledAt`); without the flag the blend order only breaks distance ties.
- **The sky and blended draws: put them in the same channel.** The sky (far plane, depth test on, no depth
  write) must draw after the opaque world and before blended things: blended draws write no depth, so a sky
  in a later channel paints over every blended draw of an earlier channel (`order.html` shows that trap).
  Within one channel opaque draws come first, so: opaque world in channels 1-5, sky in channel 6 at priority
  7, and clouds, water surfaces, glass, particles and other blended draws in channel 6 too; channel 7 for
  overlays and the HUD. The sky in `order.html` is a device-domain quad at clip z = 1 (Filament maps it to
  reversed-Z depth 0, which the default GE test passes only where nothing was drawn).
- **Layers.** Filament has 8 layer bits per drawable, and the view draws `drawable.layers &
  view.layers`. They are for coarse classes (world, cockpit, HUD, debug), not visibility. The view draws
  all 8 by default: Filament's own default is layer 1 only (`View::setVisibleLayers`), which the skeleton
  did not change, so layers 2-8 were silently not drawn while the stats counted them; fixed in C2 and
  checked in `order.html` with the per-layer stats.
- **Visibility** is separate from layers. A hidden drawable gets layer mask 0 and **leaves the Filament scene**
  (#642, draw-side CPU: Filament walks every entity of a scene every frame, hidden or not: `FScene::prepare`, the
  culler, the partition; NYC Low holds ~4,500 drawables of which ~470 are drawn, and taking the hidden ones out cut
  `renderMs` by ~20% at 4x CPU throttle). Showing it puts it back with its layers; nothing else about it changes
  (order, range, material, transform are kept). Checked in `order.html` (500 order changes and 500 visibility flips
  per frame: `frame()` CPU p50 0.5 ms).
- **Culling and near-first order by the core** (`DRAW_BOX`, `gfx/core/drawbox.inl`, #642). A layer sends a drawable's
  world box once (and again when it changes); every frame, after the packet and before the stats, the core tests it
  against view 1's frustum (`SG_BOX_CULL`: outside, it is treated exactly as hidden, out of the scene and not counted,
  while its `VISIBILITY` state is kept); with `SG_BOX_FAR` also while the camera's horizontal (x, z) distance to the box is over the record's `far`
  (#642 road structures: a road tile's meshes within roads.js D, its lamp posts within POLE_D, as roads.js update did in
  JavaScript each time the camera moved 20 m); with `SG_BOX_NEAR` also while that distance is under the record's `near`
  (#642 looks rest: a THREE.LOD's levels, each drawn between its distance and the next one's: `src/gfx/layers/sites.js`). `SG_BOX_NEAR_FIRST` with `SG_BOX_CULL` (**ranked**, #642 city order): after the
  occlusion pass every shown such drawable is sorted by the camera's distance to the nearest point of its box (ties: to
  its centre, then the box), equal boxes in one slot (a building record's two halves), and drawn in that order (the first 120 slots in priority 0, interleaved by depth with the channel's other
  drawables, from 10 m): the core sets priority slot / 120 (0-6) and a stand-in Filament box of no size whose depth
  puts it in Z bucket slot % 120 (two buckets an octave from 8 m), with Filament's culling off while ranked (the box test
  does it) and its own box, culling and priority back when the flag goes. Equal boxes then order by material (Filament).
  `sg_rank_info` reads the last frame's order. `SG_BOX_NEAR_FIRST` alone (**rings**): its priority from the camera's
  distance r to the box: 0 inside it (r < 1 m), else min(7, 1 + floor(log2(1 + r / 64))); without the flag the priority
  `DRAWABLE_CREATE` / `DRAW_ORDER` gave. This is what the buildings layer did per drawable in JavaScript each frame
  (`src/gfx/layers/buildings.js`, ~3,900 drawables). Flags 0 take the box away. A tighter box than the mesh's helps:
  Filament culls only by the mesh's own box.
- **Near split** (`DRAW_PARTS`, `gfx/core/drawbox.inl`, #642 near split). A ranked drawable may carry parts: index
  ranges of its mesh (absolute offset, count), each with a world box. While the camera is within `near` m of the
  drawable's box (nearest point) and the drawable is shown (visible, in the frustum, not occluded), the core draws its
  parts instead of it: the drawable out of the scene, each part clipped to the drawable's current draw range, culled
  by its own box and ranked by it like any ranked drawable (equal boxes share a slot: a building record's two halves
  send the same boxes). A part is a Filament renderable of its own over the drawable's buffers with its material
  instance, transform, layers, channel and shadow flags, made the first frame it is drawn and dropped once the camera
  is past 2 x near; a `DRAWABLE_SET_MI` or transform reaches the parts at once, a draw range or layers the next frame.
  Stats count the parts drawn (draws, triangles). `sg_rank_info` names a part as drawable id | (part + 1) << 20;
  `sg_split_info` reads the last frame's split. Refused: an instanced drawable, a part past the mesh's indices, a box
  not finite or min > max, more than 4,094 parts. Why: a tall group's cell is one drawable ~500 m across drawn in its
  list's order, far before near; with the camera in it, 0.4-1.1 screens of facade were shaded and covered
  (`tools/gfx/nearsplit.py`).
- **Cull pieces** (`DRAW_PARTS` with `SG_PARTS_CULL`, `gfx/core/drawbox.inl partsCullFrame`, #642 cull2). For a big
  drawable partly in view (a layout chunk's ground and streets, a road tile's bridges and tunnels, a far city mesh, a far
  set of the city's cells) the GPU ran every vertex and its clipper dropped what was outside (42% of New's triangles at
  NYC Low, `tools/gfx/vertcount.py`). With cull pieces, every frame the drawable is shown (visible, not culled by its own
  box, not occluded) the core tests each piece's box against the frustum (and the drawable's `SG_BOX_FAR` distance, per
  piece) and draws the pieces in view: consecutive visible pieces in the index, and two runs of them with at most `gap`
  culled triangles between, as one **run**, a Filament renderable over the joined index range (so a layer orders its
  pieces in space, neighbours next in the index: `src/gfx/layers/pieces.js`, Z order), with the drawable's material
  instance, transform, layers, channel, priority and shadow flags, Filament's culling off and its own box (the depth
  bucket). The drawable is out of the scene meanwhile; not ranked while it has them (`SG_BOX_NEAR_FIRST` is ignored);
  each piece clipped to the drawable's current draw range; stats count the runs (draws, triangles). Runs are kept made
  (a pool per drawable) and moved with `setGeometryAt`. Pieces are sorted by offset on arrival. `sg_cull_info` reads the
  last frame's counts. Why runs: about half of the core's frame is per visible draw (#707's profile), so pieces must
  not multiply the draws: neighbours join, and the layer picks the piece size at the knee of vertices saved against
  draws added (125 m squares for a fine chunk, 250 m for a block). `SG_PARTS_FAR` on a ranked drawable makes its parts
  both: the near split's (ranked, within `near` m of its box) and cull pieces past it (the drawable not ranked there):
  the city's near cells (250 m) and the towns' chunks, which past the split were drawn whole.
- **Distance levels by piece** (`DRAW_PARTS` with `SG_PARTS_CULL` and `SG_PARTS_WITHIN` or `SG_PARTS_BEYOND`,
  `gfx/core/drawbox.inl cullRuns`, #642 lod-far). Two drawables over two levels of the same triangles (a fine layout
  chunk's pavements and carriageway cut to 6 m for per-vertex light, and the same triangles as built), their pieces sent
  with the same boxes and the same `near`: one `WITHIN` (a piece drawn while the camera is within `near` m of its box,
  nearest point, 3D), one `BEYOND` (at `near` m or more). Every piece's area is drawn exactly once, at one level, and the
  switch is per piece (a ring round the camera), on the same test both sides, so it needs no state and no hysteresis: a
  layer uses it only where the two levels differ by less than a pixel at `near`. Refused: with `SG_PARTS_FAR`, both bits,
  `near` <= 0. `sg_cull_info` out[10] counts the triangles a level left out.
- **Levels by part in one drawable** (`DRAW_PARTS` with `SG_PARTS_LEVELS`, `gfx/core/drawbox.inl` splitRank and cullRuns,
  #642 vehicles rest: the towns' far walls). One drawable's index holds the triangles two levels share (level 0) and each
  level's own (1: within the level distance of the part's box, 2: beyond it), its parts in that order per tile with the
  tile's box over every level, so a tile switches as one. Works with the ranked near split and cull pieces past it
  (`SG_PARTS_FAR`) and with cull pieces alone: a part of the other level is neither split out nor drawn as a run, and no
  run is joined over it (the gap would draw it). No state, no hysteresis, as the per-drawable levels above.
- **Occlusion culling by the core** (`OCC_*`, `gfx/core/occlusion.inl`, #642). `src/occlusion.js`'s conservative CPU
  occlusion (what `src/realCity.js occlude` runs in Classic, from `main.js`, every page frame), moved into the core for
  New mode: a layer sends each drawable's occluders (`OCC_BOXES`: boxes inscribed in its buildings, each with its tile,
  its place in that tile's lists, its building's box and damage key) and the boxes it is tested by (`OCC_DRAW`) once,
  then only what changes: which drawables' occluders count (`OCC_LIVE`, the build side's visibility), damaged buildings
  (`OCC_DEAD`), the switch and settings (`OCC_CONFIG`; the caller's test is "below OCC.h m over the ground", once a
  frame). Every frame after `DRAW_BOX`'s frustum test the core draws the nearest occluders (tiles within r, in front,
  the camera not inside their building, sorted by a / max(d^2, 1), ties in the tile-by-tile order the JavaScript
  visits them in; at most 2 max tried, max drawn, `corners` corner depths) into a 128 x 64 depth buffer and occludes
  every tested drawable shown and inside the frustum whose every box is behind them at every pixel it covers: treated
  exactly as culled (out of the scene, not counted), its `VISIBILITY` kept. The arithmetic is occlusion.js's in the
  same precision (f64, with the depth buffer, corner depths and rays in f32 as its Float32Arrays), the view matrix
  three's `Matrix4.invert` of the `CAMERA` model matrix: the same frames give the same occluded set, counts and
  pixels (`tools/test/occlusion_parity.py`). `sg_occ_info` (gfx.js `occInfo`) reads the last pass back for checks
  (counts, each tested drawable and whether it was occluded); nothing reads it per frame.
- **The city's distance levels by the core** (`LOD_*`, `gfx/core/citylod.inl`, #642). Not used by the game since
  `kern/town.h` chooses them; to go when the core is next built. `src/realCity.js levels` (what
  Classic runs: once the camera has moved `visMove` m, or the group count or the shadows changed, or a far copy came
  in) moved into the core for New mode: per tall group its height level (its own far mesh's count: `lv[k]` past
  `levelD[levels - 1 - k]` from its centre less `groupR`, none while near), whether it is near (within the last level),
  per cell whether it is far (its far copies made and its box more than `farD` from the camera), drawn near (with its
  furniture indices, `all`, within `furnD`, else `main`), far on its own (its facing sectors only: realCity.js
  `farRange`'s rule on its 16 sector starts) or in the group's far set (two or more far cells, with the far-sets flag),
  the furniture's visibility (near, within `furnD`) and far level (more than `furnFar` from its box), the far city's
  class (1 near, then 2-4 by level). The caller sends the groups, cells and furniture once (and a group again when its
  far copies arrive), then calls `sg_city_lod` once a page frame with the camera: on a frame the gate keeps shut the
  answer is one word; on a move it is every group's answer (the caller writes the skyline's levels and the far city's
  classes from it and makes a far set whose cells changed) and only the cells and furniture whose answer changed. No
  drawable is touched: the caller writes the answer into its records (buildings.js then sends only records that
  changed). Arithmetic as realCity.js's in doubles (V8's `Math.hypot` reproduced; `atan2`, `asin`, `fmod` fdlibm's in
  both): `tools/test/lod_parity.py` runs the JavaScript decision beside it on every frame and compares every field.
- **Globals** (C2, IMPL; `gfx/core/core_globals.inc`). Stock Filament 1.82 has no user-defined global uniform
  block for custom materials. It has four float4 **material globals per view** (`View::setMaterialGlobal`, read in
  a material with `getMaterialGlobal0..3()`, `shaders/src/common_getters.glsl`), carried in the per-view uniform
  block Filament uploads every frame anyway. So the core keeps **32 float4 slots**, set by `GLOBALS` records, and
  delivers them two ways:
  - **slots 0-3: per view.** They go to every view's material globals: free per frame and per instance. A `GLOBALS`
    record whose flags name a view sets slots 0-3 on that view only (the impostor capture's per-pass switch, a
    thumbnail's own sun); a later all-views record overwrites that view's value too. What changes every frame or
    depends on the camera belongs here (the camera's height-fog term `fogLE0` is slot 2's w, the crowd's clock, slot 7 x, travels
    in slot 1's w: `include/globals.glsl` reads both back where the materials expect them).
  - **slots 4-31: frame-wide**, by the route the material declares (`gfx/materials/CONVENTIONS.md` "Global slots"):
    - **uniform route (the default)**: a material parameter `float4[N] gGlobals` (N <= 28, precision high), element
      i = slot 4 + i; shaders read `materialParams.gGlobals[k - 4]` (`sgGlobal(k)` in `include/globals.glsl`). No
      texture read. Filament keeps each material instance's parameters in its own uniform buffer; setting an array
      compares element by element and marks the buffer dirty only for a real change, and `FEngine::prepare` uploads
      a dirty buffer once (one `glBufferSubData` of the whole buffer) when it commits the instance. So the core
      **fans out only on a frame where a slot 4-31 changed** (its f32 value: a slot re-sent with the same bits is
      no change): every live instance of such a material is given the array once (`MaterialInstance::setParameter`
      with a count). An instance created later gets the current values at `MI_CREATE`. A frame with no change, or
      where only slots 0-3 change, touches no instance. The array costs each instance 16 N bytes of uniform buffer
      (448 for 28) and nothing at draw time (the buffer is bound per draw anyway).
    - **texture route** (kept for comparison: the globals bench): `sampler2d gGlobals`; the core's RGBA32F 32x1
      texture (texel k = slot k, all 32), uploaded once per frame and only if a slot changed (512 bytes), bound at
      `MI_CREATE`. Shaders read slot k with `texelFetch(materialParams_gGlobals, ivec2(k, 0), 0)`: a texture read per
      use, per pixel when used in the fragment stage.
    - `SgStats.globalsFanout` is the number of instances given new values last frame and `globalsMs` the core's CPU
      time for it (the uploads are Filament's, inside `renderMs` / `executeMs`).
  - **Measured.** Fan-out (`gfx/test/c2.html`, M1 Pro, load about 15, median over 40 frames, `gfx.frame()` wall time
    with every lighting slot 4-26 changed against none): 100 instances +0.1 ms, 500 +0.4 ms, 2,000 +1.6 ms per
    change (the core's own loop 0.0, 0.1, 0.2 ms; the rest is Filament's commits and buffer uploads). Frames with no
    change and frames where only the per-view slots change: no instance given values, no extra GL buffer upload, the
    same frame time as nothing at all (counted with the page's GL call counter). In New-mode flight at NYC the game
    changes no slot 4-31 for 20 s of normal play (fogLE0, the only per-frame value, is per view); with the time of day
    running at 0.6 h a second, every frame fans out to about 350 instances at 0.09 ms of core CPU. Per pixel: the
    texture route cost the owned materials 5-9 fragment and up to 22 vertex texture reads (`gfx/materials/CONVENTIONS.md`
    "Global slots"); the tablet bench (`gfx/test/bench_globals.html`) measures what that was worth on the GPU.
    History: the per-instance alternative measured before (one `MI_PARAM` to each of 1,000 instances every frame)
    cost +0.6 ms per frame per value; the uniform route pays that order of cost only on a change, once for all values.
  - **Slot names are PROVISIONAL.** S1's shared fog and lighting code sets the final ones: rename them here, in
    `skygfx.h` (`SgGlobalId`) and in `gfx.js` (`GLOBAL`) only. **#642 P1 assigned the slots the owned materials read:
    the table in `gfx/materials/CONVENTIONS.md` "Global slots" is the authority** (written by
    `src/gfx/layers/frameGlobals.js`); it differs from the provisional names below at slots 2 (ambient, w fogLE0), 4
    (hemisphere direction) and 10-26 (fog, envLite, lean sky). `skygfx.h` and `gfx.js` still carry the provisional
    names (the core does not interpret slots; `gfx/test/c2.html` uses them).

    | Slot | Name | Read with | Content (provisional) |
    |---|---|---|---|
    | 0 | `gSunDir` | `getMaterialGlobal0()` | xyz towards the sun (world), w spare |
    | 1 | `gSunColor` | `getMaterialGlobal1()` | rgb sun colour x intensity |
    | 2 | `gFogColor` | `getMaterialGlobal2()` | rgb fog colour, a density |
    | 3 | `gViewParams` | `getMaterialGlobal3()` | per view: x pass index (0 colour, 1 normals, ...), yzw spare |
    | 4 | `gFogParams` | `sgGlobal(4)` | fog start, height falloff, ... |
    | 5, 6 | `gAmbientSky`, `gAmbientGround` | `sgGlobal(5)`, `sgGlobal(6)` | rgb ambient from above / below |
    | 7 | `gTime` | `sgGlobal(7)` | x seconds of game time |
    | 8 | `gWeather` | `sgGlobal(8)` | rain, snow, wetness, wind |
    | 9 | `gCameraOrigin` | `sgGlobal(9)` | xyz camera-relative origin |
    | 10-31 | free | `sgGlobal(k)` | room for S1's frame-wide fog and light blocks |

  - **Convention for material authors:** read slots 0-3 with `getMaterialGlobalN()` (or the `G_*` macros), slots
    4-31 with `sgGlobal(k)` (`include/globals.glsl`). A material that reads a slot above 3 puts `${SG_GLOBALS_PARAM}`
    in its parameter list (`gfx/build/materials.py` fills it; a material declaring `gGlobals` itself is refused by
    the bake) and never sets or binds it (the core does). Slots are written as given (no colour conversion). A value
    that changes every frame goes in a per-view slot, not in 4-31, or it makes every frame a fan-out.
- **Stats** (`SgStats`; `gfx/core/frame_stats.inl`; proven by `gfx/test/frame.html`):
  - `draws` and `triangles` are the core's own count of what it submitted (visible drawables whose layers the
    view draws, using each drawable's current draw range), before Filament's frustum culling, with counts per
    layer bit. Filament does not report what it culled, so with `STATS_CONFIG` bit 0 the core repeats the test
    (world AABB against the camera frustum) and fills `visible`, `visibleTriangles` and `layerVisible[8]`. They
    equalled the draws and triangles WebGL received on every frame tested. The test costs about 0.1 µs per
    submitted drawable on an M1 Pro (0.46 ms at 5,000), so it is off by default (the fields then read
    0xFFFFFFFF). Everything else costs 0.005-0.01 ms per frame, and `sg_stats` about 1 µs.
  - Time: `cpuMs` (all of `sg_frame`) = `applyMs` (the packet) + `renderMs` (Filament's beginFrame, render and
    endFrame; on single-threaded wasm the GL calls happen here) + `executeMs` (`Engine::execute`, about 0 on
    wasm) + `statsMs`. Browser timers are coarsened to 0.1 ms without cross-origin isolation: use means over
    frames, not single values.
  - GPU time: Filament's GL backend looks for `GL_EXT_disjoint_timer_query`, which WebGL 2 calls
    `EXT_disjoint_timer_query_webgl2`, so `Renderer::getFrameInfoHistory` never has GPU times on the web. The web
    layer brackets each frame's GL work with that extension itself (`gpuMs`, a frame or more old). The tablet has
    no timer query: there `gpuMs` is -1 and the signals are `skipped` and the frame fence below.
  - Memory: `meshBytes` and `textureBytes` (the core's bookkeeping of what it asked Filament for, mip chains
    included), `skinBytes`, and `filament[8]`: Filament's live vertex buffers, index buffers, textures,
    materials, skinning buffers, buffer objects, render targets and views. WebGL does not expose GPU memory.
    `programs` counts GL programs linked (the web layer counts `linkProgram` on the core's context).
  - Per-layer GPU time stays SPEC: stock Filament has no per-renderable timer queries. T1 measures it by toggling
    layers (`VIEW_LAYERS`), which `frame.html` shows removes exactly that layer's draws. Filament's view draws
    only layer 1 by default; the core now sets all 8 at create, as `viewLayers` always said.
- **Frame pacing and GPU progress.** The context belongs to the core, so the core provides what the game's own
  `fenceSync` per frame gave it. After every rendered frame it creates a Filament `Fence` (on WebGL a `fenceSync`
  that Filament's driver polls), and each `sg_frame` polls the outstanding ones with a zero timeout (a non-zero
  timeout aborts without threads, `Fence.cpp`). Finished frames are reported in order as `SG_EV_FRAME_DONE
  {frame, latencyMs}` and in `stats.gpuDoneFrame` (frame N is finished on the GPU when `gpuDoneFrame >= N`),
  `gpuPending` and `gpuLatencyMs`. WebGL signals a fence only between tasks, so the latency is quantised to the
  frame interval (16.7 ms here at light load). **Filament also paces by itself**: `beginFrame` returns false while
  the frame two back is unfinished (`FrameSkipper`, latency 2), so the backlog never exceeds 2. A GPU-bound frame
  shows as `stats.rendered == 0` and in the running count `stats.skipped` (at an 18.7 ms GPU frame, 33 of 100
  frames were skipped, backlog 1). For the game: one `sg_frame` per animation frame (a second call in the same
  task is usually skipped), and `skipped` rising is the GPU-overload signal.
  **FRAME_POLICY (G1)** decides whether a frame is drawn; Filament allows drawing after `beginFrame` returned false
  (its deferred begin work runs in `endFrame`). `beginFrame` is always called (its driver tick is what updates every
  fence). Mode 2, **the default since G1's tablet run** (14.5 drawn frames per second with Filament's skipper, 34.1
  drawing every frame, 33.1 at depth 2, the backlog never above 1 frame): draw when Filament says yes or while the
  core's own unsignalled frame fences number fewer than `maxPending` (2); when neither holds and no frame has been
  drawn for the escape interval (`escapeMs`, 250 ms), draw one anyway (`stats.escaped`), the interval doubling with
  each escape in a row up to 4x and back at the next ordinary draw: fences that stop signalling still give a picture
  (4, 2, then 1 frame per second) and a GPU slower than the interval cannot build a queue (frame.html). Mode 0:
  Filament's decision alone (no escape); mode 1: every frame (no bound: diagnostics). `stats.declined` counts
  Filament's refusals, `stats.skipped` the frames not drawn, `stats.framePolicy` the mode in force. Filament's fence
  state is what its last driver tick saw (the previous `sg_frame`'s execute), so its view of the GPU is at least one
  page frame old on WebGL. **`sg_frame_ready()`** gives the decision before the frame is prepared (it uses only that
  state, `Renderer::shouldRenderFrame` and the clock) and the next `sg_frame` keeps to it, so the caller can leave out
  work that only feeds the drawing (coreLoop.js skips the layers' update hooks). If the kept answer is no while
  `beginFrame` said yes (only with the test flag), the frame is ended with nothing rendered. After a context restore
  under a live core nothing is drawn (its GL objects died with the context) until it is destroyed and created again.
- **Shadows** (`SHADOW_CONFIG`, `DRAW_SHADOWS`; `gfx/core/shadows.inl`, #642 Medium). Stock Filament's directional shadow
  map, a run-time switch. On: one Filament directional light (the sun) in scene 1 with `castShadows`, its
  `ShadowOptions` from the record, view 1's shadowing on and PCF; its direction is global slot 0's (towards the sun,
  negated), set before each frame only when it changed. Off (the default; Low never turns it on): the light leaves the
  scene, view 1's shadowing goes off, nothing runs per frame but one test. **Receiving is the material's:** a drawable
  whose material is unlit with `shadowMultiplier : true` (the `_sh` outputs, gfx/materials/CONVENTIONS.md "Shadows above
  Low") always receives (the core sets `receiveShadows` at DRAWABLE_CREATE and DRAWABLE_SET_MI); every other material
  ignores the light and the flag (Filament filters both out of an unlit program's key), so turning shadows on changes
  no other program. Such a material writes its lit colour as emissive and (shadowed - lit) as its base colour, which
  Filament multiplies by (1 - visibility): sunlit = lit, in shadow = shadowed, shadows off = lit exactly. **Casting is
  the caller's** (`SG_D_CAST_SHADOWS` at create, `DRAW_SHADOWS` later; a near-split drawable's parts keep what it had
  when they were made). Stats (appended to `SgStats`): `shadowOn`, `shadowMapBytes` (texels x 2 bytes x cascades: an
  estimate of Filament's DEPTH16 maps), `shadowCasters`, `shadowCasterTriangles` (shown casters last frame, before
  Filament's shadow culling). `shadow.html` checks it on pixels (off = lit; on = shade x lit under a caster, sunlit and
  a plain unlit material untouched; the shadow follows slot 0; `DRAW_SHADOWS` off and on; off again = the lit picture;
  the warm-up and ledger; refused records). Measured there (M1 Pro): `frame()` CPU p50 0.3 ms off, 0.5 ms on with 400
  casters; the core 8.4 KB larger (wasm 1,460,461 -> 1,468,862 bytes: Filament's shadow code was already linked).
  Filament refuses an empty bounding box on a caster or a receiver, culled or not (RenderableManager build): a
  drawable made with an empty box whose material receives (or that casts) gets a unit box round its origin until its
  instances give it one (#642 Medium 2; the near split's parts likewise).
- **Post-processing** (`POST_CONFIG`; `gfx/core/post.inl`, #642 Medium 2). View 1's stock Filament post chain, a run-time
  switch. Off (the default; Low never turns it on): view 1 draws straight to the canvas, the owned materials' colour
  is the final one. On: Filament draws view 1 into its own RGBA16F buffer and runs bloom, its colour grading pass (the
  vignette in it) and FXAA. **The materials do not change:** they still write display colour, and the chain is set
  up to pass it through: the tone mapper is the core's (a plain scale, x 0.75: Filament's grading LUT is 3D and
  indexed by LogC, and an identity clamped at 1.0 loses up to 13 / 255 of white in the cell over the clamp), the
  output colour space Rec709-Linear-D65 (no OETF), the LUT 64 cells, and a custom LUT ("applied after the OETF")
  undoes the scale and applies the record's grade in display space, Classic's post.js grade: saturation round the
  luminance, contrast round 0.5, the warm shift. The LUT is built again only when the grade changes. Bloom is
  Filament's on that display colour: its threshold blooms what is over 1.0 (nothing the owned outputs write today);
  without it the whole picture blooms (Filament keeps 1 - strength / levels of the original). FXAA replaces the
  canvas's MSAA for view 1 while on (Filament draws it offscreen). Screen overlays (section 7, views without a
  target after view 1) are not post-processed. Stats (appended): `postOn`, `postTargetBytes` (the colour buffer, 8
  bytes a pixel, and the bloom pyramid when on: an estimate), `postLutBuilds`. `post.html` checks it on pixels
  (pass-through within 5 / 255 of off, the grade within 5 / 255 of post.js's, no LUT rebuilt for the same grade,
  the vignette, bloom with and without the threshold, FXAA leaves flat colour, off again = the picture exactly,
  refused records). Filament's post materials are compiled the first frame each is used (they are not owned
  materials: not in the warm-up or the ledger). The core grew 3.8 KB (1,469,237 -> 1,473,045 bytes): Filament's post
  chain and colour grading were linked already.
- **Screen effects** (`POST_SCREEN`; `gfx/core/post.inl`, whose header has the options weighed; #642 Ultra post).
  Ambient occlusion, sun shafts, the crash's chromatic shock, heat shimmer. While one is wanted, view 1 draws into the
  core's own RGBA16F colour and DEPTH32F depth with its post chain off, and `post_screen` (a triangle in a view and scene
  of its own) puts that picture on the screen with the effects in it; the Post-processing chain above runs on that view.
  None wanted: no pass, view 1 as before; the targets are freed 120 drawn frames after the last use. Passes while on: 1
  (post_screen), + 2 for the occlusion (half resolution, 8 samples and a blur), + 2 for the shafts (quarter resolution).
  Drawables of draw order 56 and up (cockpit HUD, sun flare) move to post_screen's scene and are drawn after it. The
  record: `kern/screen.h` (`src/gfx/layers/screen.js`), which effects at which tier in `QUALITY.screen`. Filament pads a view it
  post-processes to multiples of 16 pixels, so a material drawn in one must take its uv from gl_FragCoord, not from
  uv0. Stats (appended): `screenPasses` (last frame), `screenBytes` (targets held).
  Measured in New York at Ultra, 1920x1080 (M1 Pro, median of alternating on / off blocks, GPU): post_screen alone 1.1 ms
  (shock or shimmer), with the occlusion 1.45 ms, with the shafts 1.2 ms, all four 1.9 ms; 24.9 to 30.1 MB of targets.

## 8. Instancing, textures, targets, skinning, points and lines (C2)

- **Instancing** (C2, IMPL, `instancing.html`). Filament's limits, verified in the 1.82.0 source:
  - `InstanceBuffer` (per-instance transforms supplied to Filament) is capped at `CONFIG_MAX_INSTANCES`:
    **8 under `__EMSCRIPTEN__`**, 64 elsewhere (`libs/filabridge/include/private/filament/EngineEnums.h`,
    a workaround for slow Chrome shader compiles). `InstanceBuffer::Builder::build`,
    `RenderableManager::Builder::build` and `setInstanceCount` enforce it with preconditions, which abort
    our no-exceptions build (`filament/src/details/InstanceBuffer.cpp`,
    `filament/src/components/RenderableManager.cpp`).
  - **Manual instancing** (`setInstanceCount` without an `InstanceBuffer`) allows up to
    `MAX_INSTANCE_COUNT = 32767` per renderable (`RenderableManager.cpp`), one `glDrawElementsInstanced`.
    Every instance sees the renderable's own object uniforms (`initObjectUniforms`, index 0 when the
    material is instanced: `shaders/src/surface_instancing.glsl`); an `instanced: true` material gets
    `getInstanceIndex()`.
  - Filament has **no per-instance vertex attributes**.
  So the core's path: `INSTANCES_CREATE` turns a live drawable into an instanced one (`setInstanceCount`)
  and creates a core-owned **RGBA32F instance table**, laid out as gfx/materials' record tables
  (`CONVENTIONS.md` "Data textures", `include/datatex.glsl`): a record of `texels` float4 per instance,
  `recordsPerRow` records per texture row (0 = 256), texel c of record i at
  `((i % recordsPerRow) * texels + c, i / recordsPerRow)`, `recordsPerRow · texels <= 2048`. The core
  never interprets a record: its layout belongs to the material family (transform as 3 affine rows or 4
  columns, colour, size, atlas cell, wind phase, ...). The core binds the table, NEAREST, to the drawable's
  material instance under the sampler the caller names, so **an instanced drawable needs its own material
  instance**: `INSTANCES_CREATE` refuses one used by another drawable, and while it holds the table no other
  drawable may use it and that sampler cannot be rebound (`SG_E_IN_USE`). `INSTANCES_DATA` writes records
  `first … first+count-1` (a contiguous run: at most three sub-rectangle uploads). `INSTANCES_COUNT` sets the
  instances drawn (0 = no draw call; since #642 vertex cost the drawable is also out of the scene while it has none, as a hidden
  one, `INSTANCES_CREATE` with count 0 likewise) without recreating anything. A drawable with an instanced material
  and no set at all is drawn once, from the blank record: give it its set at once, count 0 (`src/gfx/layers/threeKit.js
  Inst`, `kern/pen.h Many`: every car model never in view was drawn so, 143 draws and 205k degenerate triangles a frame at street level). `INSTANCES_DESTROY` returns the drawable to
  one copy with the mesh's bounds; `DRAWABLE_DESTROY` is refused while it has instances. The material instance a
  set leaves (destroyed, or moved by `DRAWABLE_SET_MI`) gets a core-owned blank texel in that sampler, never the
  destroyed table: Filament resolves every sampler of an instance it draws with, and a freed texture there is a
  failed postcondition that aborts the module (#642, the canyon crash: a set destroyed, its bigger replacement
  refused, the drawable drawn on). That one copy reads a zero record, so it draws nothing. Skinned drawables are
  not instanced: `INSTANCES_CREATE` on a skinned drawable and `SKIN_ATTACH` on an instanced one are refused
  (`SG_E_UNSUPPORTED`). At most 32,767 instances per set (`gfx.js MAX_INSTANCES`): a layer with more must
  split them over drawables or draw fewer, not send a capacity the core refuses.
  - **Culling**: one box per instanced drawable, given by the caller in `INSTANCES_CREATE` and updated with
    `INSTANCES_BOUNDS`, in the drawable's object space; it replaces the mesh's box (Filament culls a
    renderable by one box). Moving it off screen makes Filament drop the draw (checked). There is no
    per-instance culling: split big fields into tiles, each its own drawable and box, or give the set blocks (below).
  - **Instance blocks** (`INSTANCES_BLOCKS`, `gfx/core/instancing.inl instBlocksFrame`, #642 cull2): a set's records in
    blocks (first, count: in order, not overlapping) with world boxes. Every frame the set's drawable is visible and not
    culled by its own box, the core tests each block (frustum; far > 0: the camera's horizontal distance to the box) and
    draws only the blocks in view: their records packed to the front of the table (one upload, only on a frame where
    the blocks in view or the records changed) and the instance count set to them, still one draw (0: out of the
    scene, as `INSTANCES_COUNT` 0). The core keeps a copy of the records from the first `INSTANCES_BLOCKS` on, so send
    it before `INSTANCES_DATA` (records written before it are not kept); while blocks are set `INSTANCES_DATA` writes
    that copy and `INSTANCES_COUNT` says how many records exist (a block past it is cut). Count 0 takes the blocks
    away: the copy uploaded whole, the caller's count drawn. Used by a road tile's lamp posts (by 125 m square, far
    POLE_D), roof furniture (64 m), the tree impostor chunks (64 records in Flora's own order).
  - **Reading records**: `gfx/materials/include/sg_instances.glsl` (`sgInstanceTexel`, `sgInstanceMat4`,
    `sgInstanceAffine`, `sgInstanceWorldPosition`, `sgInstanceWorldDirection`), or `recordFetch` from
    `datatex.glsl` with the same layout. `test_inst.mat` is the worked example.
  - Measured on the M1 Pro (Chrome, ANGLE Metal): 20,000 cubes in one draw; a 4,096-record slice
    (256 KB packet) or all 20,000 records (1.28 MB) rewritten every frame, `frame()` CPU p50 0.2 / 0.3 ms;
    32,767 instances likewise. Upload cost on the tablet's GPU is not measured here.
- **Textures** (C2, IMPL; `gfx/core/core_textures.inc`).
  - Formats: RGBA8, SRGB8_A8, R8, RG8, R16F, RG16F, RGBA16F, R32F, RGBA32F, RGBA32UI, and DEPTH24 / DEPTH32F for
    render-target depth. Kinds: 2D and **2D array** (`depth` = layers; `TEXTURE_DATA` z / depth pick layers).
    Cube and 3D are SPEC. Rows are tightly packed (alignment 1); half floats are sent as raw `u16`. The test page
    uploads every format in three pieces (one 4x2 and two 2x2 sub-rectangles) and reads each back exactly.
  - **Orientation.** `TEXTURE_DATA` row 0 is the image's top. Filament materials flip v by default (matc
    `flipUV: true`), so a mesh with three.js UVs (v = 1 at the top) shows uploaded images upright with no flip on
    upload. **Render-target textures come out the other way up**: their row 0 is the bottom of the render (GL), so
    a material sampling a target with three.js UVs uses `1 - v` (the test page checks both). Readback rows are top
    first (Filament flips them).
  - **What WebGL 2 through Filament does not allow, and how the core reports it** (checked before Filament is
    called; `SG_EV_ERROR`):
    - linear filtering of 32F textures needs `OES_texture_float_linear` (`SG_CAP_FLOAT_LINEAR`). Without it,
      Filament silently falls back to nearest (`GLDescriptorSet.cpp`, `fp32TextureNotFilterable`). The core refuses
      the `MI_TEXTURE` with `SG_E_UNSUPPORTED` instead, so the game picks nearest knowingly. 16F always filters;
    - 16F / 32F render targets and **mipmap generation of float formats** need `EXT_color_buffer_float`
      (`SG_CAP_COLOR_FLOAT`). GenerateMipmap also needs a filterable format. Filament's own check
      (`OpenGLDriver::isTextureFormatMipmappable`) tests only renderability and would let a 32F chain fail inside GL,
      so the core also requires float-linear for 32F mipmaps. Refused with `SG_E_UNSUPPORTED`;
    - integer textures (RGBA32UI) need a `usampler`. Binding is refused (`SG_E_UNSUPPORTED`) until a material
      uses one: the public `Material::ParameterInfo` does not give a sampler's format, so the core cannot check it;
    - depth textures are attachment-only (not sampleable). A 2D-array texture on a 2D sampler, or the reverse, is
      `SG_E_VALUE` (Filament asserts on it). Texture swizzle does not exist on WebGL (a Filament precondition).
  - **Mipmaps**: `levels > 1` and a mipmappable format make the texture `GEN_MIPMAPPABLE`; `TEXTURE_MIPMAPS`
    generates the chain on the GPU (tested: a 1-texel checker averages to 0.5 at level 6, RGBA8 and RGBA16F).
  - **Samplers**: min / mag filter, wrap s/t/r and log2 anisotropy in the sampler bits (section 6).
    `SAMPLER_LIMITS` caps every sampler's anisotropy (the game's Low: 2) and re-applies the cap to every bound
    sampler. The test watches the GL calls go from 16 to 2. Filament clamps to the device maximum itself.
  - **Fast upload from canvases and images (web only, `SG_TU_WEB_UPLOAD`).** The core makes the GL texture itself
    (`sg_platform_texture_make` in `core_web.cpp`: `glTexStorage2D`, the binding restored) and imports it into
    Filament (`Texture::Builder::import`, stock). `gfx.uploadImage(tex, source, rect)` then calls `texSubImage2D`
    with the canvas / ImageBitmap / image straight on the core's context through Emscripten's GL table
    (`Module.sgGL`), with `UNPACK_SKIP_PIXELS/ROWS` for a sub-rectangle. Filament's GL state cache stays true
    because the wrapper restores the texture bound on the active unit and `UNPACK_ROW_LENGTH`, and Filament never
    sets the skip values or binds an unpack buffer (`OpenGLDriver.cpp`). Tested: uploads exact on both paths, no GL
    error, Filament draws exactly afterwards. Filament never deletes an imported name, so the core frees it after
    the next `execute()`. A JS upload is immediate, while `TEXTURE_DATA` applies with the next packet, so do not
    mix both on the same region between two frames.
  - **How game code chooses**: always call `gfx.uploadImage`. It takes the GL path when the texture was created
    with `webUpload` and the core runs in the page (`gfx.caps.webUpload`). Otherwise it takes the portable bytes
    path (`getImageData` -> `TEXTURE_DATA`), which is also what a native bridge build uses: the page has no GL
    texture there. Data textures always use `textureData`.
  - **Measured** (M1 Pro, Chrome, main-thread ms p50 / p90 over 60 uploads, the canvas repainted before each, load
    11-22): 1024x1024 canvas, upload call: GL 1.6 / 1.7, bytes 1.6 / 1.8; upload + frame + GPU sync (1-pixel
    read): GL 4.2 / 4.8, bytes 4.4 / 4.8 (the frame alone with sync: 2.1 / 2.3). 256x128 sub-rectangle: GL
    0.3 / 0.4, bytes 0.1 / 0.2; with frame and sync 2.3 / 2.5 vs 2.3 / 2.4. 1024x1024 ImageBitmap: GL 1.4 / 1.7,
    bytes 2.5 / 2.7. **On this desktop the fast path is a small win for full canvases and images, and none for
    small rectangles** (Chrome rasterises the canvas's pending drawing on both paths). The tablet, where
    `getImageData` reads back from the GPU, is not measured yet.
- **Offscreen targets and extra views** (C2, IMPL; `gfx/core/core_views.inc`).
  - `TARGET_CREATE` pairs one colour texture (`SG_TU_TARGET`; RGBA8 / sRGB / R8 / RG8 / 16F / 32F where
    renderable) at a mip level / array layer with an optional DEPTH24 texture, and optional MSAA (2/4/8 samples,
    resolved into the colour texture at the end of the pass; `RenderTarget::Builder::samples`). Tested: a 4x
    target has 204 blended edge pixels, a 1x target none.
  - **No multiple colour attachments.** Stock Filament 1.82 surface materials can declare only one custom output
    (`libs/filamat/src/MaterialBuilder.cpp`: "surface materials only support a maximum of 1 custom output"). Only
    post-process materials write several, and they cannot draw the scene's drawables. So the tree impostor
    capture's albedo + normals is **two views into two targets in the same frame**, with the same camera and
    drawables, and the material switching on the per-view global slot 3 (tested: albedo (255,128,64), normal
    (128,128,255)). The cost is drawing the capture twice. It is a bake-once pass, so that is acceptable. If it
    ever matters: pack both into one RGBA16F / RGBA32UI output.
  - `VIEW_CREATE` makes a view of the main scene (layers pick what it draws) into a target, with its own camera,
    clear, viewport (the target's size by default) and per-view globals. `VIEW_RENDER` renders it once next
    frame, every frame, or stops it. `SG_VIEW_CONTINUOUS` starts it every frame. `SG_VIEW_MIPMAPS` regenerates the
    colour texture's chain after each render (tested: level 7 = the mean of level 0). Tested: a one-shot view keeps
    its image while the scene changes, until asked again.
  - **Frame order**: offscreen views in ascending id, then view 1, then screen overlay views (target 0), then the
    frame's readbacks. A target rendered by view k can be sampled in the same frame by view 1 or any later view
    (tested: a colour change shows on screen in the same frame). A view must not sample its own target.
  - Filament's clear colour belongs to the renderer, so the core sets each view's `CLEAR` before rendering it. The
    first view into a target clears it; overlay views keep view 1's colour.
- **Readback** (C2, IMPL). `READBACK` queues `Renderer::readPixels` after the frame's views (target 0 = the
  screen). 8-bit targets come back as RGBA8 and float targets as RGBA32F (HDR kept: 3.5, -2, 100 from an RGBA16F
  target), top row first, in `SG_EV_READBACK`. **Latency** (41 readbacks in the test): the pixels are read in the
  frame that applies the request and arrive during the next `sg_frame` (`frameDelivered - frameRequested` = 1 every
  time); `gfx.readback` resolves after the second `gfx.frame()` counted from the request. On WebGL Filament reads
  into a pixel-pack buffer and fetches it with `getBufferSubData` after a fence (`OpenGLDriver::readPixels`), so
  the main thread does not wait on the GPU. MSAA targets read their resolved image.
- **Canvas** (C2). `gfx.resize(cssW, cssH, { dpr, scale })` sets the canvas to CSS size x device pixel ratio x
  resolution scale and sends view 1's `VIEWPORT`. Filament's WebGL swap chain follows the canvas (tested at scale
  0.75: 960x540, readback limits follow). The screen's MSAA is chosen at creation (`antialias`; Low's 4x); the
  test page runs with it on and off (`?aa=0`). **Dynamic resolution** (`View::setDynamicResolutionOptions`) works
  only with post-processing on: Filament renders into an intermediate buffer and upscales. With post-processing
  off, `FRenderer` forces the scale to 1 (`Renderer.cpp`, "disable all effects that are part of
  post-processing"), so it does not apply to the Low view. Not implemented.
- **Skinning** (`gfx/core/skin.inl`; proven by `gfx/test/skin.html`). A skin is one bone palette, a Filament
  `SkinningBuffer` of 1..256 bones, shared by every drawable of one skeleton. The game's crew are an 18-bone rig
  per person (`kern/folk/rig.h`), merged into one opaque draw plus glass per person (`kern/folk/show.h`), 58k
  triangles at full detail and 17k / 9k / 3.8k / 1.7k at their LODs (`kern/folk/folk.h`). `SKIN_BONES` writes a range
  of the palette in the frame packet: f32 column-major **object-from-bind** transforms in the drawable's object
  space (three.js: `bindMatrixInverse · boneMatrixWorld · boneInverse`). `SKIN_ATTACH {drawable, skin}` skins a
  drawable (skin 0 unskins). It rebuilds the drawable's renderable, because Filament turns skinning on only when
  a renderable is built; the rebuild reads back and keeps all the renderable's state, so it can come before or
  after the other per-drawable records. Skinned drawables are single, not instanced. Rules:
  - The mesh needs `BONE_INDICES` (slot 5: `u8x4` or `u16x4`, not normalized: Filament reads it as integers) and
    `BONE_WEIGHTS` (slot 6: `f32x4`, `f16x4`, or `u8x4` / `u16x4` normalized), up to 4 bones per vertex, weights
    summing to 1. Bounds stay the caller's: send an AABB that covers the poses (Filament does not recompute it).
  - A material needs nothing to be skinnable: matc compiles the skinning variant (SKN) for every material unless
    its `variantFilter` lists `skinning` (materials that are never skinned should list it, to halve their
    variants). Filament skins the position and its own tangent frame. A Low material that carries its normal in a
    custom attribute must skin it itself in `materialVertex`, with `skinNormal(n, mesh_bone_indices,
    mesh_bone_weights)` under `#if defined(VARIANT_HAS_SKINNING_OR_MORPHING)` and the
    `FILAMENT_OBJECT_SKINNING_ENABLED_BIT` test (`gfx/test/materials/test_skin.mat`). Those are Filament's internal
    names (`surface_getters.vs`): re-check them on an upgrade. The test's negative control catches a material
    that forgets.
  - Filament limits (1.82.0): 256 bones per renderable (`CONFIG_MAX_BONE_COUNT`, `EngineEnums.h`; more is a failed
    precondition, so the core refuses it). On GL / WebGL 2 the bones are a **uniform buffer**
    (`PerRenderableBoneUib`, `UibStructs.h`: per bone a 3×4 transform and a normal cofactor, 64 bytes) bound per
    draw. Every skin is a **16 KiB** buffer whatever its bone count (`SkinningBuffer.cpp` rounds to 256 bones: a GL
    uniform block must be fully backed). `SKIN_BONES` costs a CPU transpose and cofactor per bone
    (`FSkinningBuffer::makeBone`) and one `bufferSubData` of 64 bytes per bone. A skinned drawable is one draw like
    any other, with no extra pass.
  - Measured (`skin.html`, M1 Pro, Chrome): 32 figures × 18 bones × 9,360 triangles (64 drawables, 32 skins):
    applying the bone records takes about 0.02 ms per frame, with 33 `bufferSubData` per frame; `sg_frame` CPU is
    within 0.05 ms of the same scene with still figures (0.4 ms p50). Not measured on the tablet.

- **Points and lines** (C2, `prims.html`). Stock Filament draws `POINTS`, `LINES` and `LINE_STRIP` (indexed,
  like everything else) on WebGL 2. A material may write `gl_PointSize` in `materialVertex()` (matc treats it
  as a position write, `libs/filamat/src/sca/GLSLTools.cpp`) and read `gl_PointCoord` in the fragment, so
  **point lamps with a per-point size and a round falloff work**: checked with sizes 2-48 px, additive. The
  size is clamped to `ALIASED_POINT_SIZE_RANGE` (1-511 on the M1 Pro; the GLES minimum is 1) and points are
  culled by their centre, so a lamp half off screen pops. **Lines are always 1 px**: Filament has no line
  width and WebGL 2 browsers report `ALIASED_LINE_WIDTH_RANGE` [1, 1]. Rain as 1 px `LINES` works (20,000
  segments rewritten per frame, checked). Anything wider (bridge cables, thick rain, lamp glows beyond the
  point size limit or that must not pop at the screen edge) is the substitute: **camera-facing quads**,
  instanced from an instance table (two end points and a width per record, expanded in the vertex stage),
  not implemented here.

## 9. Tile blobs (first format, SPEC)

A streamed tile is a byte stream of ordinary creation records (`MESH_CREATE`, `MESH_DATA`,
`TEXTURE_*`, `MI_*`, `DRAWABLE_CREATE`, `INSTANCES_*`) wrapped in `TILE_BEGIN` … `TILE_END`. A worker or the bake
produces it without knowing the game's free ids:

- Ids inside a tile blob are **local**, starting at 1 per type.
- `TILE_BEGIN {tile, meshBase, textureBase, miBase, drawableBase, instancesBase}` makes the core add
  each base to the local ids until `TILE_END`. The game allocates a contiguous id block per type for
  the tile. The blob's own header (the bake's format, outside this interface) states how many of each
  it needs.
- Materials are never created by tiles. Tiles reference materials by global id, which the game passes
  in the bases record. A tile's instances use the game's material instances, or create their own
  under `miBase`.
- `TILE_DESTROY {tile}` destroys everything the tile created, in dependency order. The core keeps the
  per-tile lists. This is the only cascading destroy.
- The bake can therefore emit a blob that the game passes to `sg_submit` unchanged, from a worker
  transfer to the core with no JS objects.

## 10. Across a native bridge (N0, N1, N2)

On Android and iOS the game stays JavaScript in a web view, and the core runs natively beneath it. What
changes:

- **Nothing in the packet.** It is position-independent bytes with caller-chosen ids. The page
  posts the same `Uint8Array` that `gfx.js` builds today: as a transferred `ArrayBuffer`, through a
  `WebMessagePort` on Android or a script message handler on iOS. Encoding cost is the copy across
  the bridge. At 1,200 moving drawables the frame packet is about 80 KB; at 5,000 it is about
  330 KB. N0 measures whether that fits the frame budget.
- **Calls become messages.** `sg_submit` and `sg_frame` become "packet for frame k". `sg_stats` and
  `sg_events` become a return stream, the same record framing, that the native side posts back once
  per frame. `sg_last_error` is not available across the bridge (use events).
- **Frame sync.** The native side renders at its own vsync with the newest complete packet. Per-frame
  records are absolute state (transforms, visibility, camera), never deltas, so a dropped or merged
  packet is harmless. Creation records are ordered and must never be dropped: the bridge queues them.
  If the page sends two frame packets inside one native frame, the native side applies both in order
  and renders once.
- **Threading.** Native Filament runs its own driver thread (`UTILS_HAS_THREADING`). `sg_frame`
  then does not call `Engine::execute()` (already compiled in). Packet decoding stays on the thread
  that owns the Engine.
- **Context.** `sg_create(nativeWindow, …)` takes the `ANativeWindow*` or `CAMetalLayer*`. The web
  glue (`core_web.cpp`) is not built there.
- **Materials** are compiled for the native backends as well (`-a vulkan` / `-a metal` / `-a opengl`).
  The interface is unchanged.
- **What not to add.** No call may return an id or require an answer before the next record can be
  written. Any query (sizes, capabilities) is either known in advance or delivered as an event.

## 11. Decisions later workstreams must follow

1. All game-to-core traffic is packets of records (section 2). No new entry points per feature: add an
   op instead.
2. The caller allocates ids, one space per type, dense. No call returns a handle.
3. Validate in the core and report through events. Filament is built without exceptions, and an
   unvalidated precondition aborts the module.
4. Vertex slots use Filament numbering. Game attribute names map to `custom0-7` per material family,
   declared in the material source. 4-byte alignment and padding happen on the build side, never in
   the core.
5. Parameters are bound by name once (`MATERIAL_PARAM`), then set by id.
6. Draw order is `channel·8 + priority`. Visibility uses mask 0, separate from layers.
   One `sg_frame` per animation frame: Filament skips frames when the GPU is 2 behind. `stats.skipped` is the
   overload signal; `SG_EV_FRAME_DONE` and `gpuDoneFrame` are the per-frame GPU completion (C2h).
   A skin belongs to one skeleton and is shared by its drawables; bone matrices are object-from-bind (C2g).
7. Instancing is the data-texture path (InstanceBuffer allows only 8 instances on WebGL): records in a
   record table read by `getInstanceIndex()`, one unshared material instance per instanced drawable, one
   caller-given box per instanced drawable, at most 32767 instances per drawable.
13. Blending is per material, render state per material instance (`MI_STATE`). The sky shares the blended
   draws' channel (section 7). Lines are 1 px and points at most `ALIASED_POINT_SIZE_RANGE`: anything wider
   is instanced quads (section 8).
8. Per-frame records carry absolute state (bridge-safe). Creation records are ordered and reliable.
9. Matrices are column-major. Transforms are f32, the camera f64. Projections are built by the game.
10. Low view: no post-processing, no shadows, the canvas's own MSAA, and materials write final colour. Above Low
   (#642 Medium) the sun's shadow map is a run-time switch (`SHADOW_CONFIG`), received by unlit shadow-multiplier
   materials that still write final colour (section 7 "Shadows"); post-processing (`POST_CONFIG`, #642 Medium 2) is a
   run-time switch too, set up to take that final colour as it is (section 7 "Post-processing").
11. Materials compile with stock matc 1.82.0 `-a opengl -p mobile` for the web, at most 5 variables.
12. `gfx.js` keeps no per-object state beyond id allocation and the param-name map.
