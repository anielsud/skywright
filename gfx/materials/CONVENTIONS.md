# Owned Filament materials: conventions

Rules for the hand-owned material sources in `gfx/materials/` (plan #642, workstream S1). Each shader family is
converted once from the final GLSL three.js compiled for the game, then maintained here by hand. The first owned
families are buildings, terrain and street surfaces at Low; the table at the end lists the rest.

## Toolchain and target

- Stock Filament **v1.82.0**, no engine patches. `sh gfx/build/fetch_filament.sh` puts that release's `matc` in
  `gfx/.cache/bin/` and its web build in `gfx/.cache/web/` (both gitignored).
- Bake: `python3 gfx/build/materials.py` compiles every output in `materials.json` to
  `assets/gfx/materials/<output>.filamat` (committed, 21-38 KiB each) and records a content hash per output in
  `assets/gfx/materials/bake.json`. The bake is deterministic: baking the same sources again gives the same bytes.
- Check: `python3 gfx/build/materials.py --check` needs no `matc`. It fails when a source, an include, a parameter
  file, a define or a template changed since the last bake, or when an output is missing.
- Target: the web build. matc flags `-a opengl -p mobile`, the same as Filament's own web examples
  (`web/examples/CMakeLists.txt` at v1.82.0). That gives OpenGL ES 3.0 / WebGL 2 shaders.
- Native targets later (N1, N2) add `-a vulkan` / `-a metal` to the same sources. Recompile all materials when
  Filament is upgraded.

## Material shape

- `shadingModel : unlit`. Our own lighting and fog write the final display value into `material.baseColor`.
  Filament's post-processing is off at Low, so `include/output.glsl` does what three does at the end of a Low
  program: ACES filmic tone mapping (`exposure`), linear to sRGB encoding, then fog (`c * T + I`).
- `variantFilter : [ skinning, shadowReceiver, vsm, fog, ssr, stereo ]` on every Low material. These are the only
  names matc 1.82 accepts. `dynamicLighting` and `directionalLighting` are rejected or ignored, and unlit has no
  lighting variants. matc still emits the depth and picking variants, which cannot be filtered.
- `flipUV : false` on every material. Filament's default flips V **before** `materialVertex` runs; the game's UVs
  are not flipped.
- Culling, polygon offset and depth state are set per material instance by the core from the game's material
  (side, polygonOffset). The source sets a default of `culling : back`.

## Variables: the budget

Filament allows **5 custom `variables` (vec4 each), or 4 when the material requires the `color` attribute**,
because `vertex_color` uses the 5th slot. Use the free built-ins first:

| Built-in | What it carries | Precision | Cost |
|---|---|---|---|
| world position (`getWorldPosition()`, `getUserWorldPosition()`) | replaces three's `vViewPosition`, `vWP`, `vTW`, `vLayXZ`, `vGF` | highp | free |
| world normal (`vertex_worldNormal`, needs `requires: [tangents]`) | replaces `vNormal` | **mediump** | free, but the mesh needs a TANGENTS quaternion |
| `uv0`, `uv1` (one highp vec4 `vertex_uv01`) | write `material.uv0` / `material.uv1` in `materialVertex` to carry any 2 + 2 floats | highp | free (requires `uv0`/`uv1`; the mesh need not provide UV1, the attribute array is then disabled) |
| `color` (`material.color`) | 4 floats | mediump | counts as the 5th variable |

**Fog stays per vertex at Low.** It is 6 floats (transmittance T rgb, in-scatter I rgb): the rgb of two variables
(`vFogA`, `vFogB`). Their `.w` components carry other values. `include/fog_vertex.glsl` is the game's FOG_LITE
code unchanged. Never move it to the fragment to save a slot. If a material cannot fit with per-vertex fog, stop
and count (see "When it does not fit").

Interpolation: there are **no flat or integer variables**. The material-wide `interpolation : flat` makes every
variable flat, and the built-in world normal with them (verified in matc 1.82 output). Use it only when every
variable is a per-face constant. Otherwise:

- **Integers below 2^16 go through smooth float variables**, rounded with `floor(x + 0.5)` in the fragment. A value
  that is equal at the three vertices interpolates to within a few ULPs (about 0.02 at 65535, against the 0.5 that
  rounding allows). **32-bit words are split into 16-bit halves** (`u16pack` / `u16bytes` in
  `include/datatex.glsl`). Never pass a 24- or 32-bit integer in one float.
- **A small integer and a [0,1) value can share one float**: `slot + 0.005 + 0.99 * h`, then `floor()` and
  `fract()`. Used for building damage slot + hash.

Name variables after the game's varyings where they are the same value (`vAtl`, `vJ`). Name packed ones after their
contents (`vFogA`, `vTintSk`). Every variable is `precision : high`.

## World normal: built-in or variable

- If the budget is tight, use the built-in world normal. The game's normal becomes a TANGENTS quaternion: the
  shortest arc from +Z (`q = normalize(-n.y, n.x, 0, 1 + n.z)`, `(1,0,0,0)` for n = -Z). That is what Filament's
  `toTangentFrame()` decodes. The core converts it once per mesh (SHORT4 normalised: 8 bytes, smaller than the
  game's FLOAT3). `materialVertex` can still change `material.worldNormal`, and `toTangentFrame(mesh_tangents, n)`
  gives the object-space normal (the instanced facades rotate it).
- If the budget allows, pass it highp in a variable from the game's `normal` in a CUSTOM slot. Do this when the
  normal feeds `floor()`, hashes or thresholds, where mediump could flip cells (terrain's `realGround`).
- buildings use the built-in; terrain and street surfaces use a variable.

## Vertex attributes

| Slot | Use |
|---|---|
| POSITION | the game's `position` as it is (quantised SHORT3 included; dequantisation stays in the model matrix) |
| TANGENTS | normal as quaternion (see above), only for materials that use the built-in normal |
| UV0, UV1 | texture coordinates (and anything 2-wide that should be highp and free) |
| CUSTOM0-7 | every other game attribute, in the order the material header lists them |
| COLOR | avoid: requiring it costs the 5th variable |

Filament wants every attribute 4-byte aligned per vertex: BYTE3, UBYTE, SHORT3 are padded by the core. Integer
attributes without the normalised flag read as floats 0..255 (GL conversion), as the game's do. A constant
(disabled) game attribute is not bound when the material does not read it. Otherwise the core provides it.
**Instancing:** Filament has no per-instance attributes, so the instance matrix and per-instance values come from an
instance table (next section), indexed by `getInstanceIndex()`, in the vertex shader.

## Data textures for per-object constants

Uniform arrays and per-object or per-instance constants become **RGBA32F (or RGBA32UI) textures read with
`texelFetch`**, NEAREST, no mips:

- **Record tables** (`include/datatex.glsl`): fixed-size records of `texels` texels, `RECORDS_PER_ROW = 256` per
  row. Field c of record i is at `((i % 256) * texels + c, i / 256)`. A 7-texel record fits 256 per row in 1792
  texels, under the GLES 3.0 minimum texture width of 2048. Used for instance tables, e.g. the facade instance
  record: 4 matrix columns, fi, (fcA, fl), (fcB, dmg).
- **Small per-material-instance tables**, one row per former uniform array. `codes` (64x2: uRect, uCP),
  `gTables` (24x3: tubeA, tubeB, rockBand), `layBits` (4x1 RGBA32UI: 16 words).
- Read the table where the value is needed. A fetch per pixel is fine when the game indexed a uniform array per
  pixel, which is also a memory load. Do not move a per-vertex fetch to the pixel: carry the fetched value through
  variables (16-bit halves) instead.

## Parameters

- One `float`/`float2-4`/`mat3` per value, or values packed into a `float4` where the header documents the
  packing (`bld = (uDay, uDark, alphaTest, opacity)`). There are no int parameters: integers go as floats. There
  are no array parameters: arrays go into data textures. The C++ core could set arrays, but tables keep the JS
  test page and the core the same.
- **Shared parameter blocks** are matc templates. `${FOG_PARAMS}`, `${LIGHT_PARAMS}`, `${STD_PARAMS}` and
  `${GROUND_PARAMS}` in the header are replaced from `params/*.params` (`-T` options, passed by the bake script).
  `#include` cannot reach the header.
- **All directions are world space** (`sunDir`, `hemiDir`, `fogSun`). three's view-space light directions are
  converted by the core. Camera position: `getWorldCameraPosition()`; user (game) world:
  `getUserWorldFromWorldMatrix()` / `getUserWorldPosition()`.
- Every variant of a source declares the same parameter list. The core binds a 1x1 dummy to the samplers a variant
  does not read.

## Shared code (`include/`)

matc 1.82 resolves `#include "path"` inside `vertex` / `fragment` blocks itself, relative to the .mat file, with
`#line` directives. It also resolves includes inside `#if` blocks.

| File | Contents |
|---|---|
| `fog_vertex.glsl` | the game's FOG_LITE (`fogLiteV`) and linear fog, per vertex |
| `output.glsl` | ACES filmic, sRGB encode, fog apply: `finishColor()` |
| `light_lambert.glsl` | three's Lambert at Low (sun, hemisphere, ambient), world space |
| `light_standard.glsl` | three's standard (GGX + multi-scattering) with the game's **envLite** sky stand-in |
| `datatex.glsl` | record tables, 16-bit packing |
| `layout_cut.glsl` | the layout window discard (`layBits`) |
| `ground_real.glsl` | the "real ground" satellite colouring (`realGround`, `rockBands`) |

**matc traps found here:** a `/*` inside a `//` comment makes matc's include scanner treat the rest of the file as a
comment, and every later `#include` stays unresolved. The bake script refuses such lines. A `/* */` comment
**before** `material {` is a parse error, so file headers are `//` lines. A material name like `t` parses as the
boolean `true`.

## Precision

Filament's mobile fragment shaders default to **mediump**. The game's programs are highp throughout, and hashes like
`fract(sin(x) * 43758.5)` and world coordinates in the tens of kilometres need it. So every owned fragment block
starts with `precision highp float; precision highp int;`. Trimming to mediump where it is safe is a measured
per-pixel optimisation for later (Adreno runs mediump at twice the rate). It is not done here.

## Variants

Compile-time only. A source's `#if FLAG` switches are listed per output in `materials.json`. The bake script passes
every flag a source uses as 0 or 1, so no `#if` sees an undefined name. Do not replace a game program split with a
run-time branch: two programs in the game means two outputs here. Fold near-copies of the same shading into one
source with flags, and keep genuinely different shading in different sources.

## Converting a family

1. **Capture**: the trial's exporter (`gfx/test/materials/export_slice.py`) saves the final GLSL of each program
   the pose draws. Preprocess it (`clang -E -P`) to read it with three's `#define`s resolved.
2. **Count distinct shadings**: diff the programs of the family. Programs differing only by `#ifdef`s become one
   source with flags.
3. **Keep** the game's own code (the patched parts): copy it, renaming uniforms to `materialParams.*` and samplers
   to `materialParams_*`. Drop three's boilerplate (packing helpers, unused light types, tone mappers not used).
   Drop code that is dead at the tier, and list what was dropped in the header (the terrain's `terrainDetail()`
   is never called at Low).
4. **Restructure** the I/O: varyings to built-ins first, then to variables with fog per vertex. View-space maths
   becomes world space. Uniform arrays become tables. Flat integers become 16-bit halves.
5. **Header**: the programs it replaces, the variants, every attribute (game name -> slot), every variable and what
   it carries, every parameter. Copy the shape of `building_low.mat`.
6. **Bind and compare**: add the family to `gfx/test/materials/bind.js` and run the page against A (three, the
   game's programs). The target is the trial's numbers or better. Look at the difference image of anything over
   8/255 before calling it noise.
7. Bake, check, commit the `.filamat` files and `bake.json` with the source.

## When it does not fit

If a material cannot meet the budget with per-vertex fog, stop on that material and count. Write down the floats
needed, the free built-ins, and the options with their per-pixel cost. The usual options: recompute a value per
pixel from what is already interpolated (state the ALU), fetch it per pixel from a table (one texture fetch),
pack two values into one float (state the precision), or split into a base pass plus a second pass (measured
first). Do not quietly fall back to per-pixel fog.

## Remaining families

Custom values in vec4 slots at Low / Medium+ (survey for #642). Problem notes are for Low unless stated.

| Family | Low / Med+ | Status / known problem |
|---|---|---|
| buildings (Low, 3 programs) | 4 / 5 | **done** (`building_low`): 5 variables + uv1; flat `vFU` as 16-bit halves; `uRect`/`uCP` -> `codes` |
| terrain + layout ground (3) | 4 / 5 | **done** (`terrain_low`): 2-3 variables; `tubeA/B`, `rockBand` -> `gTables`, `layBits` -> RGBA32UI |
| tarmac (1) | 5 / 6 | **done at Low** (`street_low_tarmac`): 4 variables. Medium+ needs 6: check before porting |
| sidewalk / path (2 sidewalk programs) | 3-4 | **done** (`street_low_walk`, `_walkfade`); path programs not in the snapshot |
| layoutRoad (roads) | 12 / 13 | not owned. 10 per-vertex vec4 `aM0-aM9` cannot fit. R0 decides: per-segment table by index, or base surface + markings pass |
| tree impostors | lean 4 / full 7 | lean fits; full needs per-instance values in an instance table |
| vegetation | 3 / 4 | fits |
| crew | 6 / 7, 3 flat vec4 | the flat values are per-instance constants: instance table, then about 3 vec4 left |
| burnt cavities | 5 / 6 | at the limit with fog at Low; count before porting |
| clouds | 6 | over by one: needs a recompute or pack |
| particles | 3 | fits |
| plane skin chain | up to about 8 | grime, livery, heat glow and cabin light stack up: needs restructuring (per-part table, recompute from uv/world position) |
| water | 1 | fits |
| sky | 1-2 | fits |
