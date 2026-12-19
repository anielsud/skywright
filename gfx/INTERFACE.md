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
(`sg_web_create` / `sg_web_destroy`: making a WebGL 2 context current) and `gfx.js`.

## 1. Calls (C ABI)

| Call | Purpose | Status |
|---|---|---|
| `sg_web_create(selector, w, h, flags)` | Web only: makes a WebGL 2 context on the canvas, then `sg_create`. flags: 1 antialias, 2 alpha, 4 preserveDrawingBuffer | IMPL |
| `sg_create(nativeWindow, w, h, flags)` | Creates the engine, swap chain, renderer, scene 1 and view 1 on the current GL context or native window | IMPL (through `sg_web_create`) |
| `sg_submit(packet, bytes)` | Applies a packet. Returns the number of failed records, or a negative `SgError` if the packet was rejected whole | IMPL |
| `sg_frame(packet, bytes)` | Applies the frame's packet (may be null), then renders one frame | IMPL |
| `sg_stats(out)` | Copies `SgStats` for the last frame | IMPL (counts and `cpuMs`; GPU times SPEC) |
| `sg_events(out, cap)` | Drains pending events (errors now; readbacks and compiles later) as a record stream | IMPL |
| `sg_last_error()` | Message of the most recent error | IMPL |
| `sg_destroy()` / `sg_web_destroy()` | Full teardown in dependency order, then `Engine::destroy`; the web form also releases the context | IMPL |
| `sg_version()` | `SG_VERSION` (1) | IMPL |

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
- Adding an op does not change the version. Changing a record's layout bumps `SG_VERSION`.

### Records

Sizes are payload bytes. `+data` means the bytes follow, padded to 4.

| Op | Record | Payload | Status |
|---|---|---|---|
| 0x0101 | MESH_CREATE | `SgMeshCreate` (40) + `SgAttrib`[n] (12 each): id, vertexCount, indexCount, indexType, primitive, bufferCount, attribCount, object AABB | IMPL |
| 0x0102 | MESH_DATA | `SgMeshData` (16) +data: mesh, buffer index or 0xFF = indices, byteOffset, byteLength. A byte range of a buffer is the in-place update | IMPL (whole buffers, and byte ranges of vertices and indices: `dynamic.html`) |
| 0x0103 | MESH_DESTROY | id | IMPL-U (the refusal while drawables use it is exercised) |
| 0x0110 | TEXTURE_CREATE | `SgTextureCreate` (20): id, w, h, depth, format, kind, levels, usage | IMPL for RGBA8 / SRGB8_A8 2D; other formats and kinds SPEC |
| 0x0111 | TEXTURE_DATA | `SgTextureData` (36) +data: a region of one level. A sub-rectangle is the partial update | IMPL (full level); sub-rect IMPL-U |
| 0x0112 | TEXTURE_DESTROY | id | IMPL-U |
| 0x0113 | TEXTURE_MIPMAPS | id: generate the chain on the GPU (`Texture::generateMipmaps`) | SPEC |
| 0x0120 | MATERIAL_CREATE | id + `.filamat` bytes; record flags = number of pad bytes | IMPL |
| 0x0121 | MATERIAL_PARAM | `SgParamBind` (12) + name: binds a caller param id (< 256) to a declared parameter | IMPL |
| 0x0122 | MATERIAL_COMPILE | material, variant mask: pre-warm (`Material::compile`), event `SG_EV_COMPILED` | SPEC |
| 0x0123 | MATERIAL_DESTROY | id | IMPL-U |
| 0x0130 | MI_CREATE | id, material | IMPL |
| 0x0131 | MI_PARAM | `SgMiParam` (12) + values: mi, param id, type, count | IMPL (float3/float4 exercised; the other types IMPL-U) |
| 0x0132 | MI_TEXTURE | mi, sampler param id, texture, sampler bits | IMPL |
| 0x0133 | MI_STATE | `SgMiState` (28): mask + culling, depth write/test/func, colour write, polygon offset, transparency mode, double-sided, mask threshold (section 6) | IMPL (`state.html`) |
| 0x0134 | MI_DESTROY | id | IMPL-U |
| 0x0140 | DRAWABLE_CREATE | `SgDrawableCreate` (92): id, mesh, mi, scene, index offset/count, layers, order, flags, transform | IMPL |
| 0x0141 | DRAWABLE_DESTROY | id | IMPL-U (teardown runs the same code path directly) |
| 0x0142 | DRAWABLE_SET_MI | drawable, mi (damage swaps, LOD materials) | IMPL (`state.html`) |
| 0x0150 | INSTANCES_CREATE | `SgInstancesCreate` (52): id, drawable, capacity, texels per record, recordsPerRow, sampler param id, count, bounds (section 8) | IMPL (`instancing.html`) |
| 0x0151 | INSTANCES_DATA | `SgInstancesData` (12) + f32[4·texels·count]: records first … first+count-1 | IMPL |
| 0x0152 | INSTANCES_COUNT | id, count drawn (0 … capacity; 0 = no draw) | IMPL |
| 0x0153 | INSTANCES_DESTROY | id | IMPL |
| 0x0154 | INSTANCES_BOUNDS | `SgInstancesBounds` (28): id, box covering every instance (drawable object space) | IMPL |
| 0x0160-0x0162 | SKIN_CREATE / _BONES / _DESTROY | bone palettes (`SkinningBuffer`, at most 256 bones per renderable) | SPEC |
| 0x0170-0x0172 | TARGET_CREATE / _DESTROY, READBACK | offscreen targets; asynchronous readback, event `SG_EV_READBACK` | SPEC |
| 0x0180-0x0181 | VIEW_CREATE / _DESTROY | extra views (impostor atlas, thumbnails, cockpit screens). View 1 and scene 1 are implicit | SPEC |
| 0x0190-0x0192 | TILE_BEGIN / _END / _DESTROY | tile blobs (section 9) | SPEC |
| 0x0201 | CAMERA | `SgCamera` (280): view, f64 worldFromCamera[16], f64 projection[16], f64 near, far | IMPL |
| 0x0202 | CLEAR | view, flags (1 = clear), f32 rgba written as given | IMPL |
| 0x0203 | VIEW_LAYERS | view, layer mask the view draws (default all 8) | IMPL (`order.html`) |
| 0x0204 | VIEWPORT | view, x, y, w, h (resize) | IMPL-U |
| 0x0210 | XFORM_LIST | u32 n + n × {u32 drawable, f32 m[16]} (68 B each) | IMPL |
| 0x0211 | XFORM_RANGE | u32 first, u32 n + f32 m[16·n]: drawables first … first+n-1 | IMPL |
| 0x0212 | VISIBILITY | u32 n + n × u32 (drawable \| 0x80000000 if visible) | IMPL (also `order.html`) |
| 0x0213 | DRAW_RANGE | drawable, index offset, count (0xFFFFFFFF = to the end) | IMPL (500 per frame: `dynamic.html`) |
| 0x0214 | DRAW_ORDER | drawable, order: bits 0-5 channel·8+priority, bits 16-30 blend order; record flags bit 0 = global blend order (section 7) | IMPL (`order.html`) |
| 0x0215 | DRAW_LAYERS | drawable, layer bits | IMPL (`order.html`) |
| 0x0220 | GLOBALS | u32 n + n × {u32 id, f32 v[4]} (section 7) | SPEC |

Matrices are column-major (three.js's `elements` order). Transforms are world-from-object `f32`. The
camera is `f64` because Filament takes `f64` camera matrices and the worlds are large. Projection uses
OpenGL clip conventions, as three builds it, and goes to `Camera::setCustomProjection`.

## 3. Handles and lifetime

- **The caller chooses ids**, one id space per type (mesh, texture, material, material instance,
  drawable, and later instances, skin, target, view, tile). 0 means none. Ids should be dense: the
  core indexes tables by id, up to 2^20 per type. `gfx.js` allocates them with a free list.
  Caller-chosen ids mean creation never needs a reply, so a creation stream crosses a bridge with no
  round trips. This is the main reason for the design.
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
- Later events, already specified: `SG_EV_READBACK` (request id, w, h, bytes) and `SG_EV_COMPILED`
  (material).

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
- **Pre-warm** (`MATERIAL_COMPILE`, SPEC) maps to `Material::compile(priority, variants, callback)`
  and reports `SG_EV_COMPILED`. Start-up (D1) issues it for every material before the first frame.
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
- **Visibility** is separate from layers. A hidden drawable gets layer mask 0, which is cheap: no
  scene change, and Filament culls it before frustum tests. Showing it restores its layers. Checked in
  `order.html` (500 order changes and 500 visibility flips per frame: `frame()` CPU p50 0.5 ms).
- **Globals** (SPEC): `SG_G_SUN_DIR`, `SUN_COLOR`, `AMBIENT`, `FOG_COLOR`, `FOG_PARAMS`, `TIME`,
  `WEATHER` and `CAMERA_ORIGIN`, each a float4. When a global changes, the core writes it into every
  live material instance whose material declares the matching parameter. Provisional names:
  `gSunDir`, `gSunColor`, `gAmbient`, `gFogColor`, `gFogParams`, `gTime`, `gWeather`,
  `gCameraOrigin`. **S1's shared fog and lighting code sets the final names. Rename these here when
  S1 lands, not there.** Globals are applied only on change, per material instance, never per
  drawable.
- **Stats** (`SgStats`): `draws` and `triangles` are the core's own count of what it submitted
  (visible drawables whose layers the view draws, using each drawable's current draw range), before
  Filament's frustum culling. Counts per layer bit are included. `cpuMs` is the time inside
  `sg_frame`. GPU time (`Renderer::getFrameInfoHistory`, when the timer-query extension exists) and
  time per layer are SPEC. Per-layer GPU time needs a view per layer or timer queries, which stock
  Filament does not expose per renderable. The plan (T1) is to measure it by toggling layers.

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
  instances drawn (0 = no draw call) without recreating anything. `INSTANCES_DESTROY` returns the drawable to
  one copy with the mesh's bounds; `DRAWABLE_DESTROY` is refused while it has instances.
  - **Culling**: one box per instanced drawable, given by the caller in `INSTANCES_CREATE` and updated with
    `INSTANCES_BOUNDS`, in the drawable's object space; it replaces the mesh's box (Filament culls a
    renderable by one box). Moving it off screen makes Filament drop the draw (checked). There is no
    per-instance culling: split big fields into tiles, each its own drawable and box, or turn culling off.
  - **Reading records**: `gfx/materials/include/sg_instances.glsl` (`sgInstanceTexel`, `sgInstanceMat4`,
    `sgInstanceAffine`, `sgInstanceWorldPosition`, `sgInstanceWorldDirection`), or `recordFetch` from
    `datatex.glsl` with the same layout. `test_inst.mat` is the worked example.
  - Measured on the M1 Pro (Chrome, ANGLE Metal): 20,000 cubes in one draw; a 4,096-record slice
    (256 KB packet) or all 20,000 records (1.28 MB) rewritten every frame, `frame()` CPU p50 0.2 / 0.3 ms;
    32,767 instances likewise. Upload cost on the tablet's GPU is not measured here.
- **Textures.** Formats in `SgTexFormat` cover RGBA8, sRGB, half-float and float data, and single
  and dual channels. 2D arrays, cubes and 3D are SPEC. Data always arrives as bytes in
  `TEXTURE_DATA`. On the web, images go through `createImageBitmap` → `OffscreenCanvas` →
  `getImageData` (the spike's path, one CPU copy), and canvases are read the same way per update with
  a sub-rectangle. A later web-only fast path (`usage` bit 1) imports a GL texture that JS owns
  (`Texture::Builder::import`, stock), so canvases can be uploaded with `texSubImage2D` directly. It
  is invisible to the packet format. Half-float data is sent as raw `u16`.
- **Offscreen targets and readback.** `TARGET_CREATE` pairs colour and depth textures (usage bit 0)
  into a `RenderTarget`. `VIEW_CREATE` renders a scene into it. `READBACK` maps to
  `Renderer::readPixels` and answers with `SG_EV_READBACK` frames later. The caller matches the
  request id and never blocks.
- **Skinning.** `SKIN_CREATE` makes a `SkinningBuffer` (at most 256 bones per renderable).
  `SKIN_BONES` updates its matrices in the frame packet. Drawables reference a skin at creation
  through a later `DRAWABLE_CREATE` flag and field (version bump), or through a separate attach record.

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
7. Instancing is the data-texture path (InstanceBuffer allows only 8 instances on WebGL): records in a
   record table read by `getInstanceIndex()`, one unshared material instance per instanced drawable, one
   caller-given box per instanced drawable, at most 32767 instances per drawable.
13. Blending is per material, render state per material instance (`MI_STATE`). The sky shares the blended
   draws' channel (section 7). Lines are 1 px and points at most `ALIASED_POINT_SIZE_RANGE`: anything wider
   is instanced quads (section 8).
8. Per-frame records carry absolute state (bridge-safe). Creation records are ordered and reliable.
9. Matrices are column-major. Transforms are f32, the camera f64. Projections are built by the game.
10. Low view: no post-processing, no shadows, the canvas's own MSAA, and materials write final colour.
11. Materials compile with stock matc 1.82.0 `-a opengl -p mobile` for the web, at most 5 variables.
12. `gfx.js` keeps no per-object state beyond id allocation and the param-name map.
