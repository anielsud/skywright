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
  lighting variants. matc still emits the depth and picking variants, which cannot be filtered. Above Low a `_sh`
  output keeps shadowReceiver and adds `shadowMultiplier : true` (the `${SH_HDR}` template: "Shadows above Low").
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

## Global slots (frame-wide values)

Fog, sun, sky light, exposure, envLite and the lean sky fill are the same for every material in a frame, so they are the
core's **global slots** (INTERFACE.md section 7), written by the game (`src/gfx/layers/frameGlobals.js`, only the slots
that changed), not per-instance parameters. The shared includes read them through `include/globals.glsl`, chosen at
compile time:

- `#define SG_GLOBALS 1` at the top of **both** blocks, before the first `#include`: the global slots. The material then
  puts **`${SG_GLOBALS_PARAM}`** in its parameter list (never its own `gGlobals` declaration: `gfx/build/materials.py`
  refuses one) and none of the per-instance fog, light or env parameters. The core delivers `gGlobals`; never set or
  bind it. terrain_low, street_low, farfield_low, building_low (all variants; its lean-sky values `leanK` / `leanSky`
  are slots 25-26 too), road_low* and path_low (#642 P3), far_city_low (#642 P2b), vehicle_low (all its outputs) and
  vehicle_lamp_low (#642 P6b), crew_low and crowd_low (#642 P7), inst_std_low and lamp_pts_low (#642 P8), fx_low, cavity_low and
  landing_low (#642 P9) do this (sonic_low reads no frame-wide value: Classic's sonic programs take no fog).
- no define (`SG_GLOBALS` 0): the per-instance parameters of `params/fog.params`, `light.params`, `standard.params`, as
  S1's first materials declared them. P5b's water, cloud, deck, precipitation, stream and fall
  materials (fed by `kern/skies.h` and `kern/waters.h`, `HAZE_OF`; moving them is a follow-up).

Where the values come from in the shader:

- **Slots 0-3** are Filament's per-view material globals (`getMaterialGlobal0..3()`: no sampler, no fetch, nothing per
  instance). What changes every frame belongs here: the camera's height-fog term `fogLE0` is slot 2's w.
- **Slots 4-31**, `sgGlobal(k)`, by one of two routes, picked per output by the define `SG_GLOBALS_TEX` (materials.json;
  `materials.py` gives `SG_GLOBALS_PARAM` the matching text, so header and GLSL always agree):
  - `SG_GLOBALS_TEX` 0, **the default**: a uniform array, `float4[28] gGlobals` (`params/globals.params`), element i = slot
    4 + i. **No texture read.** The core gives every instance new values only on a frame where a slot 4-31 changed (about
    every 1.4 s in play, every frame while the time of day runs) and new instances at creation.
  - `SG_GLOBALS_TEX` 1: the core's 32x1 RGBA32F globals texture (`params/globals_tex.params`), one `texelFetch` per read:
    the old route, kept for comparison (`terrain_low_gtex` and `building_low_gtex`, for the globals bench only).

What the texture route cost, and what the uniform route removed (`gfx/test/materials/tools/shader_size.py --owned
--vertex`: SPIR-V instructions after spirv-opt and texture operations, static counts, colour-pass shaders):

| Output | Fragment instructions | Fragment texture reads | Vertex instructions | Vertex texture reads |
|---|---|---|---|---|
| building_low (and _dd) | 1554 -> 1542 (1844 -> 1832) | 14 -> 5 (17 -> 8) | 386 -> 348 | 24 -> 2 |
| building_low_f (and _fdd) | 1554 -> 1542 (1844 -> 1832) | 14 -> 5 (17 -> 8) | 627 -> 589 | 31 -> 9 |
| far_city_low | 107 -> 101 | 5 -> 0 | 279 -> 241 | 22 -> 0 |
| terrain_low (rot, detail, layout) | 972 -> 966 | 16 -> 11 (layout 18 -> 13, detail 17 -> 12) | 310 -> 272 | 22 -> 0 |
| farfield_low | 267 -> 259 | 7 -> 0 | 346 -> 308 | 23 -> 1 |
| street_low_tarmac / walk / walkfade | 1174 -> 1166 / 544 -> 536 / 710 -> 702 | 10 -> 3 / 9 -> 2 / 12 -> 5 | 301 -> 263 | 22 -> 0 |
| road_low / _fade / _marks | 301 -> 293 / 557 -> 549 / 1805 -> 1797 | 8 -> 1 / 12 -> 5 / 28 -> 21 | 289 -> 251 (marks 576 -> 538) | 22 -> 0 (marks 34 -> 12) |
| path_low_fade | 756 -> 748 | 13 -> 6 | 301 -> 263 | 22 -> 0 |
| vehicle_low (blend, clip, a) | 17103 -> 17095 | 183 -> 176 | 500 -> 462 | 26 -> 4 |
| vehicle_low_l0 / _l8 / _blend_l0 / _clip_l0 (livery buckets, #642: no livery / 1-8 layers) | 2970 / 7703 / 3098 / 2983 | 8 / 64 / 9 / 8 | 462 | 4 |
| crew_low (and _glass) | 1410 -> 1402 (1574 -> 1566) | 10 -> 3 | 1008 -> 970 | 25 -> 3 |
| crowd_low | 251 -> 243 | 7 -> 0 | 489 -> 449 | 31 -> 8 |
| inst_std_low (mask, blend) | 406 -> 398 (423 -> 415, 407 -> 399) | 10 -> 3 | 391 -> 353 | 26 -> 4 |
| lamp_pts_low | 57 -> 57 | 1 -> 1 | 329 -> 291 | 22 -> 0 |

`sgGlobal(k)` is for slots 4-31 (slots 0-3: `getMaterialGlobalN()` or the `G_*` macros). Values are written as given (no
colour conversion). They are the same values, from the same game state, that Classic's programs take as uniforms.

| Slot | Content | Game source (three's uniform) |
|---|---|---|
| 0 | xyz sun direction (world, towards the sun), w exposure | World.sun: light position - target position (`directionalLights[0].direction`); `renderer.toneMappingExposure` |
| 1 | rgb sun colour x intensity, w the crowd's clock (per view: slot 7 x travels here, every frame) | World.sun.color x intensity (`directionalLights[0].color`), 0 when the light is hidden; crowd.js `U.uCrT` (frameGlobals.js) |
| 2 | the film grade at the tiers without post-processing (#874, `include/output.glsl filmGrade`): x contrast, y saturation, z warmth, 0 none; w fogLE0 (per view: the camera's height term, every frame in flight) | kern/air.h film; shaders.js FOG.fogLE0 |
| 3 | per view: x pass index (impostor capture), y a stock picture's ambient light (`G_AMBIENT`), zw spare; never written for all views | trees.h; pictures.js |
| 4 | xyz hemisphere direction (world) | World.hemi position, normalized (`hemisphereLights[0].direction`) |
| 5 | rgb hemisphere sky colour x intensity | World.hemi.color (`hemisphereLights[0].skyColor`) |
| 6 | rgb hemisphere ground colour x intensity | World.hemi.groundColor (`hemisphereLights[0].groundColor`) |
| 7 | x the crowd's clock (crowd.js `uCrT`: the World's time mod 4096). It changes every frame, so nothing writes slot 7 itself: it travels in slot 1's w and `sgGlobal(7)` reads it there | crowd.js `U.uCrT`, sent by `frameGlobals.js` |
| 8, 9 | reserved (weather, camera origin: INTERFACE.md section 7) | |
| 10 | fogLin: rgb fog colour, a fogNear (< 0: the lite fog) | scene.fog color / near (`fogColor`, `fogNear`) |
| 11 | fogMode: x fogFar, y fogLite, z 0 (fogLE0 is slot 2 w; `G_FOGMODE` puts it back in z), w the metres the haze builds over (0: at full strength from the eye) | scene.fog far; shaders.js FOG.fogLite |
| 12 | fogSun: xyz sun direction (world) | FOG.fogSunDir |
| 13-19 | fogLA, fogLB, fogLC, fogLP, fogLZ, fogLExt, fogLGlow (xyz) | FOG.* (setLiteFog's per-frame sums) |
| 20 | fogLSF: xy fogLSunH, zw fogLF | FOG.fogLSunH, FOG.fogLF |
| 21 | fogLH | FOG.fogLH |
| 22 | envLite: rgb horizon, a strength K | FOG.envLiteHz, envLiteK (World.updateEnv) |
| 23, 24 | envZen, envGnd (rgb) | FOG.envLiteZen, envLiteGnd |
| 25 | leanSky (rgb) | shaders.js LEAN_U.uLeanSky |
| 26 | leanK | LEAN_U.uLeanK |
| 27 | hdr (#642 Medium 3): x the glow twins' gain (0 while post-processing or bloom is off), y Classic's bloom threshold (4 by day, 2.5 at night) | quality.js HDR, set by Layers.applyPost from Classic's post.look; written only once a view above Low has set it |
| 28 | shFill (#642 Medium 3): x the share of the lean sky fill a shadow keeps (Medium 0, High and Ultra 0.5) | quality.js SHADOWS fillKeep through SHADE; written only once a view with shadows has set it |
| 29 | look (#642 low sun, above Low): x the facades' sky light from the environment's colours (1) or the lean sky fill (0), y its strength, z the panes' reflection by their reflected ray (1) or the lean sky (0), w the share of the sun a wall gives back off its surface (0 with x off). Read only by the LEAN_ENV outputs (`include/lean_env.glsl`, which defines `G_LOOK`: no Low program includes it) | quality.js LOOK through Layers (LOOKS by tier); written only once a view above Low has set it |
| 30 | the buildings' shade (#874, `include/shade_in.glsl`): x the texture's id (0 none), which the core binds to every material with `${SG_SHADE_PARAM}`, y how much of it counts. Sent where no shadows are cast | kern/sheets.h shades |
| 31 | how much the lamps burn (0 by day and in the hangar): x in the streets, on the vehicles and people there and on the grass mown beside the race circuit (`veg_low`); y where the player's vehicle is, less the higher it flies, in eighths (`include/lamp_light.glsl`) | kern/sheets.h, kern/round.h |

Renaming or moving a slot touches `include/globals.glsl`, this table and `frameGlobals.js` only. A new value that
changes every frame should go in a per-view slot's spare component, not in 4-31 (each change of 4-31 is a fan-out).

## Shared code (`include/`)

matc 1.82 resolves `#include "path"` inside `vertex` / `fragment` blocks itself, relative to the .mat file, with
`#line` directives. It also resolves includes inside `#if` blocks.

| File | Contents |
|---|---|
| `globals.glsl` | where the frame-wide values come from (`G_*` accessors, `sgGlobal(k)`: global slots with `SG_GLOBALS`, by the uniform array or, with `SG_GLOBALS_TEX`, the globals texture; else parameters) |
| `fog_vertex.glsl` | the game's FOG_LITE (`fogLiteV`) and linear fog, per vertex |
| `output.glsl` | ACES filmic, sRGB encode, fog apply: `finishColor()` |
| `light_lambert.glsl` | three's Lambert at Low (sun, hemisphere, ambient), world space |
| `light_standard.glsl` | three's standard (GGX + multi-scattering) with the game's **envLite** sky stand-in |
| `datatex.glsl` | record tables, 16-bit packing |
| `layout_cut.glsl` | the layout window discard (`layBits`: the 16 words as 16-bit halves in an 8x1 RGBA32F texture; the core cannot bind integer textures yet) |
| `ground_real.glsl` | the "real ground" satellite colouring (`realGround`, `rockBands`) |

**matc traps found here:** a template reference (dollar, brace, name, brace) anywhere in a source or an INCLUDED file,
comments too, that the output was not given makes matc substitute no template at all, and the header then fails to
parse ("unable to parse pair"). Includes name templates in words only. Also:  a `/*` inside a `//` comment makes matc's include scanner treat the rest of the file as a
comment, and every later `#include` stays unresolved. The bake script refuses such lines. A template given as the
empty string fails the same way (found adding a parameter to candidates only, #642 pixel cost): to declare a parameter
in some outputs of a source only, give a template that holds an existing parameter line for every output plus the new
one for those (`building_low`'s `BLDG_INST_PARAMS`, `terrain_low`'s `TERRAIN_LAYWIN_PARAMS`), so the others' header
text, and so their programs, stay as they were. A `/* */` comment
**before** `material {` is a parse error, so file headers are `//` lines. A material name like `t` parses as the
boolean `true`. **No one-letter parameter names** (#642 P9): matc's minifier renamed a `mat3` parameter called `m` and
wrote `eat3` for its type in the uniform block; matc reported nothing, the driver refused the fragment shader and
Filament aborted the module at the first draw (`hud_low`'s `hudM`). A new output's generated GLSL can be compiled in a
page with plain WebGL (`materials.py --glsl DIR`, then `gl.compileShader`) to see the driver's log.

## Precision

Filament's mobile fragment shaders default to **mediump**. The game's programs are highp throughout, and hashes like
`fract(sin(x) * 43758.5)` and world coordinates in the tens of kilometres need it. So every owned fragment block
starts with `precision highp float; precision highp int;`. Trimming to mediump where it is safe is a measured
per-pixel optimisation for later (Adreno runs mediump at twice the rate). It is not done here.

What reaches the driver (checked on matc 1.82's `--print`, #642 pixel cost): matc drops the block's `precision` lines,
starts the shader with `precision mediump float`, and writes `highp` on every value the source computed at highp (278
qualifiers in `building_low`, none mediump). So the owned programs ARE highp throughout, as Classic's; a mediump trial
means writing `mediump` on chosen locals (colour maths: `finishColor`, the Lambert sums), never on a variable (the
earlier failure was a 16-bit varying) or anything fed by world positions or hashes. Not tried yet (tablet-pending).

## Loops

**Write short loops out by hand.** `road_low`'s markings had the game's two lane-line loops (`for (int k = 1; k < 4;
k++) { if (float(k) >= per) break; ... }`); with them the program cost 7x the game's own on the Mac (0.21 against
0.023 ms per full-screen copy of the road layer), even with the loop's branch made unreachable, and 0.030 written
out as `if (1.0 < per) ...; if (2.0 < per) ...`. The game's program has the same loops and does not pay this, so it
is something in how the Filament-generated shader reaches the driver (not found). Likewise index vectors with
constant components (`U.x`, a macro per component), not `U[i]` in a loop.

Measured again on the pixel-cost bench (#642, Mac, full-screen copies of real surfaces against Classic's own program):
**any loop left in an owned program costs about 10x on the Mac, whatever the loop does and whether it runs at all.**
`terrain_low_rot` (the layout ground: the 24 tubes' loop, which never runs where there are no tunnels, and the 9 rock
bands' loop, which returns early in New York) 13x Classic; without the tube test at all (a diagnostic, rock-band loop
kept) still 14.6x; the rock-band loop alone written out no better; both written out 2.6x. `street_low_tarmac`'s
3-step lane-line loop 12x; written out 1.6x (now the default: the same lines in the same order, an exact rewrite).
Classic's programs, the same GLSL loops through three, pay nothing. matc's output writes some loops in a form with the
increment inside the body (`for (int i = 1; i < 10; )`), but the tube loop comes out canonical and costs the same, so
the form alone does not explain it. **On the Adreno 619 (the target) loops are free** (#642 pixel bench): the layout
ground and terrain level with Classic with their loops, 1.6x written out; the marked road's lane-line loops cost 4 ms
a screen in form d's large program and saved 0.4 in the small `_vlp`. The Mac is not a proxy: decide by the tablet.

## Program size on the Adreno 619: keep fragment programs small

**A texel-fetch branch no pixel takes still costs.** Form d of the marked road (`road_low_marks`) reads its records
only in a branch that the triangles carrying everything in variables never take, yet it cost 26.5-30.3 ms a full
screen on the tablet; the same picture from the variables-only program (`road_low_marks_vlp`: no record path in its
fragment) cost 11.1-11.2, Classic 16.6-17.1 (#642 "Road markings, tablet bench"). So: put a rarely taken path in
another output and draw only the triangles that need it with it (more draws are fine; measured cost is what counts),
rather than one program with a dormant branch. Count instructions and reads with `shader_size.py`, never rank by Mac
GPU timings.

**The facade (`building_low`), where its 1265 instructions go** (#642 facade cost; `shader_size.py`, fragment SPIR-V
instructions / texture reads (unconditional) / branches; tablet-pending: `serve.py --bench facade`):

| Output | What is compiled out or moved | Instr | Reads | Branches |
|---|---|---|---|---|
| `building_low` (the game's) | - | 1265 | 5 (5) | 69 |
| `_day` | the night terms (lit rooms, warm rooms, flood and base lights): exact while uDark <= 0.08 | 956 | 5 (5) | 49 |
| `_pl` | the composed-facade path (plain codes < 64 only); the per-code constants from the vertex stage | 737 | 1 (1) | 24 |
| `_pl_day` | both | 473 | 1 (1) | 7 |
| `_floor` (diagnostic) | everything but the base atlas read and the lighting | 126 | 1 (1) | 0 |
| `building_low_dd` (the game's) | - | 1533 | 8 (6) | 75, 1 loop |
| `_dd_nc` | the damage carving (its loop, 4 `tDmg` reads): the alpha test only | 1270 | 6 (6) | 70 |
| `_dd_nc_day` | and the night terms | 961 | 6 (6) | 50 |

So the composed path is ~530 instructions, the night block ~310, the damage carving ~260; all three are dormant on
most pixels (a plain-coded wall, the day, an undamaged cut-out wall). Every candidate draws the same picture as its
reference on the bench (the same MAD against Classic; `_pl` 1 pixel off by 1/255), except `_floor`.

**Tablet** (#642 "Facade bench and comparison run, tablet", ms a full screen): composed facade by day `building_low` 18.3,
`_day` 11.8; a plain code by day 15.6, `_pl` 8.6, `_pl_day` 8.3; night 23.0; the cut-out twin by day 21.9, `_dd_nc` 20.7,
`_dd_nc_day` 11.9. Packing the per-code reads (`_pk`) did not help (19.5, `_pk_day` 12.0, `_dd_nc_pk_day` 12.3): removed.
**Adopted** (#642 facade adopt, `src/gfx/layers/buildings.js` FACADE): the buildings layer draws each record's plain-coded
triangles (code < 64 at all three corners) in a range of their own with `_pl` / `_pl_day` and the composed ones with
`building_low` / `_day`; the day's outputs while uDark stays under 0.06 (back from the full ones under 0.03), every
output warm-drawn at create; an undamaged cut-out geo with `_dd_nc` / `_dd_nc_day`, a damaged one with `building_low_dd`.
At night the plain walls' `_pl` (737 instructions against 1265) is the only exact saving there is (and past uDark 0.97 `_pl_dk`, 711, back to `_pl` under 0.94: #642 facade cut); what the night block
itself spends (the ~310 instructions `_day` removes): the lit-rooms model of a window (four hashes for the room, its unit
width and its switch-on darkness, the occupancy mix by kind and the profile, three lamp-colour palettes, the room
albedo palette, the far blend), the church glow, the flood and base lights of the wall.

**Night candidates** (#642 facade night, tablet-pending: `serve.py --bench night`, the game's own facade uniforms at 22 h,
`gfx/test/materials/measured/night_22h.json`: uDark 1, uDay 0.05, emissive 1.6). There is no night mirror of `_day`:
uDay never falls under 0.05 (`src/buildings.js` updateBuildingLights), so the day terms (the sky in the glass) stay at
night; what folds is uDark. Exact = no pixel differs from the game's output on the bench (Mac); "near" = 1/255 on a few:

| Output | What it tests | Instr | Reads | Branches | Picture |
|---|---|---|---|---|---|
| `_dk` | full dark (BLDG_DARK): every uDark term 1, exact while uDark >= 0.93 | 1236 | 5 | 68 | exact |
| `_dk_pt` | and the palettes as constant tables, not select chains (BLDG_NIGHT_PAL) | 1210 | 5 | 59 | near (8 px at 1/255: matc writes the tables mediump) |
| `_dk_br` | and the near / far lit-rooms parts behind branches on the far blend (BLDG_NIGHT_BR) | 1250 | 5 | 70 | exact |
| `_dk_nt` | VISUAL TRADE: the lit rooms' ten sin hashes from four texels of a noise table (BLDG_NIGHT_TEX) | 1233 | 9 | 68 | another window pattern |
| `_dk_hh` | VISUAL TRADE: the lit rooms' hashes without sin, multiply-adds only (BLDG_NIGHT_HASH) | 1326 | 5 | 68 | another window pattern |
| `_pl_dk` | a plain code at full dark | 711 | 1 | 23 | exact |
| `_pl_dk_pt` | and the palette tables | 685 | 1 | 14 | near |
| `_dd_nc_dk` | an undamaged cut-out wall at full dark | 1241 | 6 | 69 | exact |

The static counts move little (SPIR-V counts a `sin` as one instruction, whatever the GPU spends on it at highp):
the bench decides whether `sin` (the `_nt` / `_hh` rows) or the selects (`_pt`) are what the Adreno pays for. Not tried:
the per-building hashes in the vertex stage (no free variable, and packing them into another one is not exact); a
per-triangle split of lit windows from dark wall (windows are texels of the atlas, not triangles); `mediump` locals
(matc drops a `mediump` written on a local: none reach the driver).

**Composed walls by day** (#642 facade composed, tablet-pending: `serve.py --bench composed`). What a composed code (>= 64,
`src/facades.js` Facades) does per pixel: from the four words (vertex stage, `tFacU`) it picks a sub-code by the pixel's height
over the floor (ly) and bay: the ground floor (`ly < gH`, its v rescaled to the storey, a door in bay 0 or every `every` bays, a
shop's colours and awning by three-bay group: three `sin` hashes), the band (`gH <= ly < gH + band`, its own tint), the top
line (`v >= atl.w`, the parapet code; with a cornice its profile, and a shade under it), else the upper floors; then everything
a plain code does, with the sub-code's four constants read per pixel (`codes`, `tAvg`). On screen (`tools/gfx/facade_codes.py`:
an ID render of the merged walls in Classic at the diagnostics' poses A, B and route times 6 s, 45 s, 1920 x 934), the merged
walls are 71-88% of the screen and composed codes 82-96% of them (48 distinct codes); by class of program, glass towers' lobby
49% of the walls, rusticated base 14%, shopfront 13%, plain codes 10%, programs equal to their upper code (no ground floor,
band, door or other top: rear walls) 9%, ground floor + door 3%, upper + top line 2%. **97-99% of the composed pixels take the
upper-floor sub-path**: the code a plain wall would draw, through the composed program (ground floors, bands, parapets and
cornices are the remaining 1-3%: all walls are seen from the air). The candidates (exact = the same picture as `building_low`
on the bench, Mac; "near" = 1/255 on a few pixels):

| Output / row | What it tests | Instr | Reads | Branches | Layer / build side to adopt |
|---|---|---|---|---|---|
| `building_low_day` (the game's) | - | 956 | 5 | 49 | - |
| `_day_ns` | per class: no shop colours / awning (BLDG_COMP_NOSHOP), exact for every non-shop code | 773 | 5 | 29 | the composed range split by class (shop / not): one more draw per record |
| `_day_ns_nc` | and no cornice (BLDG_COMP_NOCORN): the glass towers' class | 685 | 5 | 24 | a range per class |
| `_day_top` | a top line only (BLDG_COMP_TOP): rear walls with a parapet | 539 | 5 | 11 | a range per class |
| `_pl_day_cut` (bench row: `building_low_pl_day` on pieces) | the build side cuts each composed quad at gH + band and the top line and writes the floors over them (and a plain parapet, a band) as plain codes: drawn with the game's `_pl_day` (473); ground floors, shops, cornices stay composed | 473 / 956 | 1 / 5 | 7 / 49 | the cut (merged walls' builder or the layer's record split), no new program |
| `_pc_day` | the same cut with every piece but shops and cornices plain: the piece program (BLDG_PIECE: the ground floor's v rescale and shade from vAtl.w) | 522 | 1 | 12 | the cut and a piece program range |
| `_floor` (diagnostic) | the headroom | 126 | 1 | 0 | - |

Pictures (bench, Mac, against `building_low`): the per-class outputs and a single-piece cut are near (11-17 pixels at 1/255,
as `_day` itself). **The cut is not exact** wherever it adds corners (facade_g72, facade_t69: 230-265 k of 772 k pixels
differ, nearly all by 1-2/255, MAD 0.15-0.20; a few hundred pixels on the cut lines by up to 163-200, where a pixel takes the
other side's sub-code). The same counts with the ground floor drawn composed (`_pl_day_cut`) as with the piece program
(`_pc_day`): the cut itself, not the programs, moves them; the cause (per-vertex values such as the fog evaluated at the new
corners, or the corners' rounding) is not isolated. The cut's growth (`facade_codes.py`, counted only on the merged walls whose
arrays the page still holds: 10-42 of 86-99 at the four poses): composed triangles x3.2-3.5 at the bands and top lines, x3.6-4.9
with bay 0's door lines; all merged-wall triangles x2.1-2.3. Free and exact on its own: a program equal to its upper code
(9% of the walls; codes 75, 76 on screen, not floodlit) written as that plain code by the build side: no cut, no new program,
those walls move from `_day` to `_pl_day`.

**Adopted (#642 facade cut): the walls cut into pieces in the game.** Why the bench's cut moved pixels: (1) the cut line sat
exactly on the composed path's own line (`ly = gH + band`, `v = atl.w`), so the pixels next to it took the other side's
sub-code (the 163-200/255 ones); (2) the new corners got new values: the vertex stage evaluated the fog afresh there (per-vertex
fog is not linear in position: its height integral, the sky colour by direction), and the build side rounded v (a half
float), the height (a byte) and the position (int16): the third of pixels at 1-2/255. What New mode's writers do now
(`src/cityBuild.js MeshW.cutWall`; Classic's walls unchanged):

- each composed quad is cut along its height: a **strip** with the composed code (4 vertices of its own: its code differs, so
  it cannot share the neighbour's) over the ground floor, band and a doorUp door, another over the top line and a cornice's
  shade, each ending **one position unit (6 cm) past the line**, so the composed program itself decides every pixel near
  it (cause 1 gone); the quad between them is the **upper piece**, written with the upper code: drawn by `_pl*`;
- every new or moved corner sits on the quad's upright edges (x, z the corners', y on the int16 grid: in the plane, and
  the pieces share their edges' positions: no gap, no overlap) and carries the edge in CUSTOM3 `xs` (yB, yT, the top's v as
  half bits, the top's height byte; its own v and height the bottom's): the vertex stage mixes the corners' v, height
  **and fog** at t = (y - yB) / (yT - yB), what the quad interpolated there (cause 2 gone, but for the fog's crease along
  the quad's diagonal: a tone of 1-2/255 on a few pixels);
- not cut: floodlit programs (lit all over at night) and quads with under 1 m of upper floor; a program equal to its upper
  code (75, 76) is written over and not cut. The far skyline's copies take the pieces with their values baked in (rounded:
  no `xs` there), the far copies (`farRun`) are not cut.
- Tried and dropped: **laying the strips over the whole quad** (the quad unchanged, so the upper floors exact to the bit):
  two triangle sets in one plane need a depth margin. A fixed half stack rank (2e-6 of the distance) lost on slanted walls
  at street level (the brick showed through the shopfront band in a dither); a polygon offset on the composed outputs
  won everywhere but, slope-scaled, pulled every composed wall over its neighbours' silhouettes; a slant-aware nudge in the
  vertex stage worked but shaded the strips' pixels twice (+0.7% of the screen's fragments) and needs the nudge against
  its own quad in every program that draws the pieces.

**How to build a wall so a cheap program can draw it (the rule):**
1. One pixel, one path: the program a triangle draws with should hold only the paths its pixels take. A per-pixel branch
   that a whole region never takes still costs on the Adreno ("Program size" above); split such regions into their own
   triangles, index range and output instead of branching.
2. Boundaries that split a surface into regions of different programs (upper floors / ground floor, band, parapet) go into
   geometry, a little **past** the line on the expensive side, so the program that knows the line decides the pixels near it.
3. New corners on a quantised layout go on the grid along existing edges and carry the edge's ends of every interpolated
   value the program needs (here v, the height byte, the fog); the vertex stage mixes them. Otherwise the new corner
   rounds them and re-evaluates per-vertex terms.
4. A per-triangle constant that selects the program (the code) must be equal at all three corners of a triangle:
   duplicate vertices rather than share them across a code change.
5. Cost, not a goal: on NYC Low the cut's walls hold 1.9x the triangles and vertices (counts: src/gfx/STATUS.md "Composed
   walls drawn by the plain program"); triangles are cheap on the tablet against the pixels.
6. For `facade_lean` (#642 facade lean adopt, "Adopted" below) the cut is the program's: pieces where the class changes (ground
   floor, band, upper floors), per-pixel selects where only the layer does (the top line, doors by bay, shop groups), no
   strips past the line (each piece is drawn by a program that knows nothing of the others), the values baked at the rows.

## Cheap ground programs on the Adreno 619 (#642 ground lean)

The five ground surfaces (terrain, layout ground, pavement, plain road, marked road) cost 6.7-11 ms per full tablet
screen (1920 x 1021) against 0.3 for a constant colour; from the air they are most of the screen, at street level a
third or more. What they spend it on, by feature (`shader_size.py`, fragment SPIR-V instructions and texture reads, each
feature taken out alone from the game's output; the switches are in the sources' headers):

| Surface (game's output) | Whole | What one feature costs (instructions / reads) | Dormant on most pixels |
|---|---|---|---|
| terrain (`terrain_low`) | 865 / 11, 2 loops | rock bands 365 / 4 (a loop); tube test 100 / 2 (a loop); city paving 88 / 1; far-imagery edge 46 / 1; shadow read 19 / 1; the lighting (Lambert + lift) and realGround's normal terms about 110 (`_x` 334 -> `_lean` 222) | rock bands (none in NYC: rockK.w 0), tubes (outside tubeBox), shadow (shadowOn 0), the far edge (inside satHi) |
| layout ground (`terrain_low_rot`) | 878 / 11, 2 loops | the same, plus the paving rotation's cos / sin per pixel | the same |
| pavement (`street_low_walkfade`) | 668 / 5, 1 loop | ground fade 270 / 4, of which 171 / 3 the fade's rock bands (dead code: see below); standard lighting 207 (`_x` 366 -> `_lean` 159); slabs, joints, kerb, junction cut 100; lamp pools 32 | the fade (uGF 1 on every fully faded-in copy), the lamps (rLamp 0 by day) |
| plain road (`road_low`) | 288 / 1 | standard lighting 212; grain read 31 / 1 | - |
| marked road (`road_low_marks_vlp`) | 908 / 5, 3 loops | ground fade 242 / 4 (171 / 3 its dead rock bands); lighting 206; the markings (scoring two lines, dashes, zebra, gore) about 385 (`_vlp_nf_vl` 460 against the plain lean road's 76) | the fade |

Rules that follow (the tablet decides each: `serve.py --bench ground`; static counts are a guide, never a ranking):

- **Compile out what the instance's state makes dormant, and let the layer pick the output.** A branch on a uniform
  still costs where no pixel takes it (the texel path 15-19 ms, the facade's night block 6.5-9 ms by day). The layer
  knows the state: rock bands (`rockK.w`), tunnels (the tile against `tubeBox`), the terrain shadow (`shadowOn`), the
  far-imagery edge (the tile inside satHi's rect), the city cover (the tile against `coverR`), the fade (`uGF` per fade
  copy), the lamps (`rLamp`, day). Each specialisation is exact where it is drawn: `terrain_low_x` (334 / 3, no loop)
  draws the same picture as `terrain_low` (865 / 11) on every tile without those features.
- **Look for dead code the compiler keeps.** The ground fade calls `realGround(c, up, 0, 0)`: at height 0 `rockBands`
  returns at once, yet its 171 instructions and 3 texel fetches stay in the program (spirv-opt does not fold it).
  `GROUND_NO_RB` removes them with no picture change anywhere (`street_low_walkfade_nrb`, `road_low_marks_vlp_nrb`):
  check what a fetch-bearing path can ever see before assuming the compiler drops it.
- **Light in the vertex stage.** With metalness 0 the Low lighting splits exactly into `lit = albedo * A + S`, A and S
  independent of the albedo (`include/light_vertex.glsl`): about 210 instructions of GGX, the DFG fit and envLite become
  one multiply-add. Exact for Lambert on a planar triangle (it depends on the normal only); for the standard model the
  view-dependent terms are interpolated (Gouraud). Costs 6 floats (A, S); where the variables are full, S as s * A with s
  packed beside a small integer (`road_low_marks_vlp_nf_vl`: S's hue taken as A's, within 9/255 on the bench). Triangles
  are cheap: tessellate where interpolation shows.
- **Move normal-only and per-piece terms to the vertex too.** realGround's deshade k and cliff weight (normal against
  satSun), the cliff tint's hash of the normal's cell (now interpolated between vertices: cells become blends), cos / sin
  of a per-piece angle (exact: constant over the piece). Drop what folds to a constant: the terrain's snow factor is
  1 within 1e-4.
- **Keep per pixel**: the texture reads that carry the detail (satellite colour, grain, the tile's shade in albedo.a),
  the pattern and paint maths (ALU in a small program), tone mapping, sRGB encoding and fog (nonlinear: fog stays per
  vertex as before, applied per pixel after encoding).
- **Split by area when a feature covers few pixels.** The markings are about 385 instructions on every tarmac pixel,
  though paint covers a small share of the carriageway: a build side that cuts the carriageway into paint strips (each
  line's width plus its anti-aliasing) and plain tarmac between them draws most of the road with the 76-instruction
  plain program. Not built here (the roads rebuild owns the build side; the owner's direction is baked markings).
- **Put a floor row in every ladder** (one texture read, the lighting, fog: 45-85 instructions here; the facade's floor
  was 3.1 ms a screen): it says how much any candidate can still win.

The ladders (bench rows; static counts fragment instructions / reads, vertex instructions; picture against the game's
output on the bench, Mac):

| Surface | Row | What it is | Instr / reads | Vertex | Picture against today |
|---|---|---|---|---|---|
| terrain | `terrain_low` | today | 865 / 11 | 259 | - |
| | `terrain_low_x` | EXACT where drawn: no tubes, rock bands, shadow, far edge | 334 / 3 | 249 | identical |
| | `terrain_low_lean` | LEAN: `_x` + lighting and normal terms per vertex | 222 / 3 | 326 | max 1/255 |
| | `terrain_low_lean_nc` | LEAN, a tile outside the city cover (exact there) | 147 / 2 | 326 | max 1/255 (the sample has no paving) |
| | `terrain_low_fl` | FLOOR (satHi colour, gain, vertex light, fog) | 85 / 1 | 326 | no grading, no shade, no paving |
| layout ground | `terrain_low_rot` | today | 878 / 11 | 261 | - |
| | `terrain_low_rot_x` | EXACT where drawn | 348 / 3 | 251 | identical |
| | `terrain_low_rot_lean` | LEAN | 236 / 3 | 331 | MAD 0.07, max 10/255 (the paving's flattened normal dropped) |
| | `terrain_low_rot_fl` | FLOOR | 85 / 1 | 331 | no paving pattern |
| pavement | `street_low_walkfade` | today | 668 / 5 | 250 | - |
| | `street_low_walkfade_nrb` | EXACT EVERYWHERE: the fade's dead rock bands out | 497 / 2 | 250 | identical |
| | `street_low_walk_x` | EXACT for uGF 1 by day: no fade, no lamps | 366 / 1 | 250 | max 1/255 |
| | `street_low_walk_lean` | LEAN: `_x` + lighting per vertex | 159 / 1 | 421 | MAD 0.22, max 2/255 |
| | `street_low_walk_fl` | FLOOR (the grain only) | 59 / 1 | 411 | no slabs, joints or kerb |
| plain road | `road_low` | today | 288 / 1 | 238 | - |
| | `road_low_vl` | LEAN: lighting per vertex | 76 / 1 | 414 | MAD 0.60, max 3/255 |
| | `road_low_vl_nd` | FLOOR: no grain read | 45 / 0 | 414 | no grain |
| marked road | `road_low_marks_vlp` | today (the variables-only triangles) | 908 / 5 | 549 | - |
| | `road_low_marks_vlp_nrb` | EXACT EVERYWHERE: the fade's dead rock bands out | 737 / 2 | 549 | identical |
| | `road_low_marks_vlp_nf` | EXACT for uGF 1: no fade | 666 / 1 | 549 | identical |
| | `road_low_marks_vlp_nf_vl` | LEAN: `_nf` + lighting per vertex, S = s * A | 460 / 1 | 723 | MAD 1.37, max 9/255 |
| | (`road_low_vl` on it) | FLOOR: no markings | 76 / 1 | 414 | no markings |

Tablet: pending (`serve.py --bench ground`, about 6 minutes). Adoption, per candidate: the exact ones need the layer to
pick the output from state it already has (`kern/land.h` per tile, place and fade step
and by day, as `buildings.js` swaps `_day`), every output warm-drawn at create; the `_nrb` ones need nothing but the
define on the game's outputs (`street_low_walkfade`, `road_low_fade`, `road_low_marks`, `road_low_marks_vlp`,
`path_low_fade`). The lean ones need no new attribute or parameter (the same lists; 5 variables at most), only the
output swap, and a look at the in-game pictures at Gouraud's worst (long road triangles near the camera, low sun).

Adopted (#642 ground adopt): New's ground layers draw the lean set, picked per drawable from state they have
(`kern/land.h` LADDERS / outOf; `src/landK.js` LADDER; `src/gfx/layers/notes/ground.md`). The features
the bench's lean outputs dropped came back as lean variants, never the old program: per family `_nc` / `_lean` / `_m`
(far-imagery edge, tunnel mouths) / `_s` (+ terrain shadow) / `_f` (+ rock bands: canyon, Lauterbrunnen, islands),
the normal and lighting per pixel where shadow or rock bands need it, and always for `terrain_low_layout` (the tile
normal maps are twice the mesh's resolution); `street_low_walk_lean_lamp` (night) and `_lean_fade`; `road_low_vl_fade`;
`road_low_marks_vl` (form d, vertex-lit, so the split has no seam) and `road_low_marks_vlp_vl` (fade kept: no swap on
the tarmac). `GROUND_NO_RB` on `path_low_fade`. Looked at: per-vertex light on the long pavement triangles at a low sun
lost the sheen near the camera (NYC street at dawn: the pavement 10-26/255 darker): the fine chunks' pavements and
carriageway are cut to 6 m edges on the draw side (`layout.js` SPLIT). The marked road's S = s * A took the diffuse
light's hue, cooler than the sun's glint at dawn (3-8/255): with a low sun it takes the sun's hue now (all `_vl` marks
outputs, the bench candidate too). Not benched on the tablet: the `_m`, `_s`, `_f`, `_lamp`, `_fade` variants and the
layout family's per-pixel-normal lean (the diagnostics' "A / B old ground" rows measure the whole set against before).

## Building a cheap surface program on the Adreno 619 (#642 facade lean)

What the facade benches taught (rows above; the lean ladder below), as rules for writing a new Low program rather than
converting one. The screen is pixel-bound and a full-screen layer costs: constant colour 0.3 ms, one atlas read + lighting
(126 instructions) 3.1-3.9, the converted facade 18.3 by day / 23.3 at night.

**Budget per pixel: one unconditional texture read, no branch, no dormant path.** What costs on this GPU is structure and
reads, not instruction count: a branch no pixel takes still costs (road form d 26.5 against 11.2 without its record path;
the facade's night block 6.5-9 ms by day), 956 -> 685 instructions inside the same structure changed nothing, the plain
facade (473 instructions, 1 read) is half the composed one (956, 5). Loops cost nothing; `sin` hashes cost nothing
measurable; uniform arrays and data tables are within 5% of each other.

**Where each thing goes:**

| Kind of value | Where | Why |
|---|---|---|
| anything constant over a face: a code's constants, which kind of window, the building's hash and brightness, the lighting of a flat wall (Lambert of a constant normal is one colour), the Fresnel / sky term of glass (smooth over a wall), the lit-room share and lamp strength at night, the far averages of masks | **vertex stage**, into variables (5 vec4, fog takes 2: pack flags and [0,1) values as `int + 0.005 + 0.99 x`) | free per pixel; a table fetch per vertex costs nothing on screen |
| anything that is per texel but fixed per code: a wall's darkening, the dark room behind a window, the glass colour, a sub-texture's profile (a cornice's mouldings, an awning's stripes) | **the atlas**, baked per code (a richer atlas: more layers are cheap, its memory is nothing beside its pixels) | it is read anyway; a baked texel costs no ALU |
| the sub-structure of a composed wall (ground floor, band, door bays, shop groups, parapet, the shade under a band) | **geometry**: the build side cuts the wall into pieces and writes each piece's code, tint, v and shade as vertex data | triangles and draws are cheap; a per-pixel choice of sub-code is the 530-instruction composed path |
| what varies inside a face at window scale: the masks, the tint, which window is lit, a pane's brightness, the foot of the wall | **per pixel**, from the one read, the interpolated uv and height, and a hash of floor(uv) | nothing else can |
| tone mapping, sRGB encode, fog apply | per pixel (fog's T and I per vertex) | non-linear in the pixel's colour |

**The atlas layout matters for the read.** A 2D array with one code per layer, REPEAT wrap and mips is read with
`texture()` and the hardware's derivatives: no `fract()` cell mapping, no padding, no `textureGrad`, no gradient clamp, and
the mips replace the per-code average colours (`tAvg`) of the far blend. Its one trap: mips average the packed alpha, so a
window texel next to a tinted one averages to "neither"; blend the masks to the code's averages (per vertex) where a bay is
under about 2 pixels, as the converted program blends to `tAvg` (`facade_lean_grad` measures the old layout with the same
texels).

**Day and night in one program** when the night terms are a few multiply-adds driven by per-vertex values that are 0 by
day (the lit share, the lamp strength): no `if (uDark > ...)` block to be dormant. A per-vertex value that is 0 by day costs
the multiply only. Keep the day / night output swap only where the night needs a structure the day does not.

**The lean facade's ladder** (`facade_lean.mat`; `shader_size.py`, fragment instructions / texture reads (unconditional) /
branches, vertex instructions; tablet: `serve.py --bench lean`, pending):

| Output | Adds | Frag instr | Reads | Branches | Vertex instr |
|---|---|---|---|---|---|
| `building_low` / `_day` / `_pl_day` (the game's) | - | 1265 / 956 / 473 | 5 / 5 / 1 | 69 / 49 / 7 | 349 / 349 / 370 |
| `building_low_floor` (diagnostic) | the old read + lighting per pixel | 126 | 1 | 0 | 349 |
| `facade_lean_floor` | the array read, the tint, lighting from the vertex stage | 62 | 1 | 0 | 420 |
| `facade_lean_win` | + windows: masks, glass, the panes' radiance (vertex), the far blend | 90 | 1 | 0 | 420 |
| `facade_lean_day` | + a pane's hash, the building's brightness, the grime: every day feature | 114 | 1 | 0 | 421 |
| **`facade_lean`** | + night: lit flats (per-flat hash, office floors), lamp colours, far fade, the street-lamp glow | **186** | **1** | **0** | 477 |
| `facade_lean_grad` (diagnostic) | `facade_lean` on the old 8 x 8 layout with `textureGrad` | 201 | 1 | 0 | 477 |
| `facade_lean_px` (diagnostic) | `facade_lean` with the Lambert term per pixel | 224 | 1 | 0 | 477 |

What the lean program changes in the picture (bench pictures against the game's output for the same wall, mean absolute
difference 5-14 / 255 by day, 7-19 at night): no awning stripes and no cornice mouldings yet (both would be atlas layers on
pieces of their own); a shop group's colour is another pick of the same palette; the glass's Fresnel is per vertex (finer
walls follow it closer); lit windows go by flats (2-3 bays, an office floor's units 3-8) as before, but one lamp colour per
kind of building with a per-flat shade in place of the room-colour palette, so offices read a little whiter; distant lit
windows fade to the building's share earlier (a bay under about 2 pixels, against about 4). The mullions are a little softer
(no gradient clamp). Damage carving is not in it: a damaged wall keeps `building_low_dd`.

**Adopted (#642 facade lean adopt): `facade_lean` draws the game's walls in New, day and night.** The ladder above is the
bench's first version; the game's outputs since (fragment instructions / reads / branches, `shader_size.py`):

| Output | What | Frag instr | Reads | Branches |
|---|---|---|---|---|
| `facade_lean` | every undamaged solid wall piece, roof and other plain-coded triangle, day and night; + the top line per pixel, the window's Fresnel per pixel | 272 (273 before #642 facade detail) | 1 | 0 |
| `facade_lean_gf` | the cut's ground-floor pieces (their composed code): doors by bay, a shop's colours and its awning by three-bay group per pixel (selects) | 319 (311) | 1 | 0 |
| `facade_lean_cut` | the plain half of an undamaged geo with cut-out cells (frames, railings): `facade_lean` + the alpha test | 285 (286) | 1 | 2 |
| `facade_lean_fu` (#642 lod-far) | a far cell's far list (past FAR.d): every triangle of it, plain or a cut wall's quad, one draw a run; a composed code (the quad's foot) taken as its program's upper code in the vertex stage (one fetch more a vertex, 583 SPIR-V instructions against `_p`'s 563) | 272 | 1 | 0 |
| `facade_lean_vf` (bench candidate) | `facade_lean` with the Fresnel per vertex, as the bench's: what the per-pixel Fresnel costs | 217 | 1 | 0 |
| `facade_lean_floor` (ladder) | now with the top-line select | 89 | 1 | 0 |
| `facade_lean` / `_p` / `_gf` / `_cut` / `_vf` since #642 night city | the lamps' colour ramp per kind (the spread k in uv1 x's integer part), lights averaged only past 1.2 bays a pixel (`pfo`, the game's far) | 284 / 284 / 331 / 297 / 228 (+12 each) | 1 | 0 / 0 / 0 / 2 / 0 |

**Night (#642 night city).** What the lean walls had wrong at night against Classic, measured by `tools/gfx/nightlook.py`
(both renderers at the same poses and clocks, a wall mask from Classic's ID render, lit windows as the frame against its
lamps-out twin) and fixed in the lighting terms only (no atlas change, no new per-pixel path): the lit windows were averaged
into an even glow from a third of a bay a pixel (the masks' far blend `pf`), so a far tower's whole window grid glowed at the
lit share: the skyline from the harbour read light and beige, every far shopfront looked lit. The lamps' per-unit on / off
now holds to 1.2 bays a pixel and averages by 4 (`pfo`, Classic's `far`); the masks keep their own blend. The lamps were one
two-colour mix per kind, offices nearly white grey: now a ramp 2700 K (1, 0.62, 0.34), warm white (1, 0.92, 0.72) at 0.6,
fluorescent (0.88, 0.94, 1) at 1, a kind's place on it per vertex (homes 0, offices 0.3, shops 0.5; a village's all warm,
uProf.y) and three steps a unit along it (55 / 30 / 15 %, Classic's `ct` picks; k = 0.6, 0 for shops), so homes are 2700-3500 K
and offices mostly warm white with some fluorescent, as Classic's lamp colours times its rooms' colours. Strengths as the
game's: a room 0.22 (home, shop) or 0.3 (office) times a room's 0.7 .. 1, coated glass 0.6 of it; a glass lobby (SHOP3_N)
lit 0.95 all night.

How it is built, and what moved where (the rule below):

- **The atlas pass** (`src/gfx/layers/leanAtlas.js` and `kern/atlas.cpp`, called by `wallPics.js` at create and whenever the packed atlas
  repaints): Classic's packed atlas baked per code into the 112 x 112 sRGB array (64 code layers, then the detail layers:
  69) with mips and `lcodes`, the bench's `leanAtlas` (the reference) byte for byte but for the sRGB tables' rounding and
  the mips; the cut-out cells (40, 46, 47) carry the colour atlas's cut-out in alpha (0 cut away, >= 128 kept). Classic's
  painter is untouched. Above Low the packed atlas has bigger cells (192, 256, 384 texels: the same 8 x 8 layout and a
  sixteenth's gutter); the pass reads the cell size from the atlas's width and box-averages the content texels under each
  layer texel, so every tier's layers are the same design at 112 x 112 (Low's read texel for texel, unchanged).
- **The detail layers** (#642 facade detail, `src/facades.js LEAN_VAR`): what Classic's composed path drew per pixel and the
  first lean program had no place for, baked as layers past the 64 codes (a code's texels with the sub-texture in them):
  `corn` a moulded cornice (LIME: dentils, the brackets' shadowed sides, the corona's shadow, over the first 0.23 of a floor
  past the top line), `band` a moulded string course (LIME, METAL, PLAIN: the bed mould dark, the wash light, over a band
  piece whose v runs 0..1 across the band; the code's texels read over 0.15 of a floor), `awn` a shop's striped awning
  (SHOPFRONT: seven stripes a bay over the transom, the shop's colour (tinted white) and cream, the shade on the window
  under it). **The code numbering:** the 8-bit code (CUSTOM1 x, < 64 plain, >= 64 a facade program) is unchanged; a piece
  names a detail layer by its piece byte (CUSTOM0 w: 1 + the layer, read at v >= atl.w; a band piece or a town piece writes
  atl.w 0, so all of it), the 7 bits giving layers up to 125; the city's ground floors find their code's awning layer in
  `lcodes` (row 1 w), and `facade_lean_gf` puts it on some three-bay groups (`fract(7.31 x` the group's colour hash`) <
  0.45`, as Classic's 45%). The program reads one layer as before: the parapet select `tc = ti - 1` (one subtraction fewer:
  the cornice's shade is now "a layer from 64"); the awning select costs `_gf` 7. Memory: 4.3 -> 4.6 MB (decimal) an atlas; the bake about 107 ms on the Mac
  (95 before).
- **Mullions** (#642 facade detail): the dark edge round a room (`LEAN_RIM0`, 2 -> 1 texel at level 0; glass keeps 2) is
  never drawn on a bar between window texels (a wall texel with a window 3 texels or fewer on both sides across or both up
  and down; 2 at the mips): Classic's light window crosses and frames are back at every level a bar survives the mips'
  window test (to about a bay of 28 texels). The read has a LOD bias of -0.5 (half a level finer: +1 instruction): mid-distance
  windows keep their rectangles and mullions instead of the next level's rounder dots; the far blend's `pf` is unchanged.
- **The lit share** (#642 facade detail, vertex stage only): as the game's per kind: an APT / WIN_TALL tower is an office half
  the time in a city (`uProf.x`), and the dusk ramp is linear in uDark (0.08 .. 0.93) as the game's per-unit switch-on, not a
  smoothstep (a Monte Carlo of both programs' rules: the same share per kind within 1-2 points at dusk, 22 h and 1.5 h in every
  light profile, where the apartment towers had been 9 points under at dusk and 9 over at 22 h).
- **The cut** (`src/cityBuild.js MeshW.cutWall`, New mode's writers): each composed quad is replaced by pieces from the foot
  up, each with its own code and the values the quad interpolated at its rows (v, the height byte; rounded as the writer
  rounds them: no CUSTOM3 any more): the **ground floor** (ly < gH, or a doorUp door's v < 1) keeps its composed code and is
  drawn by `facade_lean_gf`, whose vertex stage reads that program's words (a `tFacU` fetch a vertex: free on screen) for
  the ground code, the doors, the shop flag, the ground colour, the storey's v and the shade under the band (per vertex: a
  row at gH - 0.35); the **band** with its code and colour; the **upper floors** with the upper code; the **top line** is not
  cut but drawn per pixel by the upper piece (the parapet's layer + 1 in the piece byte, CUSTOM0 w, a moulded cornice's detail
  layer with one; the line's v is atl.w: `v >= atl.w` picks the parapet's layer, a layer from 64 casts the cornice's shade
  under the line, a smoothstep), but for a parapet with the
  band's colour (flag 8), which keeps a top piece of its own. Floodlit programs are cut too (their pieces carry the flood
  bit: the glow per vertex from the top line). Any other composed code a writer meets (v(): roofs, crowns) is written as its
  upper code; the far copies' writers (`farRun`, `FACADE_CUT.lean`) write their composed walls as the upper code.
- **Cut-out walls**: `facade_lean_cut`; at NYC Low no city geo has a cut-out cell today (0 of 575 geos in the run), so it is
  built, warm-drawn and benched but draws nothing there. A damaged geo (a dmg slot on
  any vertex) draws both halves with `building_low_dd`, the pieces as plain codes (the gf pieces through its composed path).
- **What differs** (before / after pictures in the PRs): the awning's colour is the shop's (Classic picks another colour of
  the same palette) and which groups have one is another hash; the mouldings are a fixed shading baked for a sun from above
  (Classic's follow the light through the normal); a damaged building (`building_low_dd`) shows its band squeezed (its v runs
  0..1) and no awning; a shop's colour is the game's own pick (the same hash, `shopPal`); the red / coloured shop frames come
  from the shop's tint over the shopfront cell's tinted texels, as the game's do.

**How to build a wall cheaply (the rule, #642 facade lean adopt):**

| Decide it by | Where | Example |
|---|---|---|
| a region that needs another texture layer *and* other per-code constants (glass or not, the far averages, a self-lit code) | **geometry**: a piece of its own, its code at its corners (duplicate the corners, never share across a code change) | ground floor / band / upper floors |
| a region that needs only another layer of the same class, along a line known per vertex (a v or a height) | **a per-pixel select of the layer** (step + mix, no branch), the line and the code in the vertex data | the top line (parapet), doors by bay, a shop group's colour |
| anything per texel but fixed per code | **the atlas**, baked per code | the dark room behind a window, glass, a wall's darkening, cut-out alpha |
| anything constant or linear over a face | **the vertex stage** (5 variables, fog takes 2; integers in the integer parts, < 2^16) | the lighting, lit-room share, lamp strength, the band's shade, the flood glow |
| what is not linear over a big face | **per pixel**, a few ALU | the glass's Fresnel (a wall's corners interpolated read light at street level) |

Pieces cost triangles and, more, index-list copies (a tall group's levels and cells list every triangle about 2.5 times):
prefer a per-pixel select over a piece wherever the class constants do not change. **The vertex layout of a city geo**
(`kern/walls.h` CITY_AT): POSITION i16x4 (8 B), TANGENTS i8x4 normalised (4: the int8 normal's quaternion),
UV0 f16x2 (4), CUSTOM0 u8x4 normalised (4: the tint, w the piece byte: flood bit + the top line's layer), CUSTOM1
u8x4 (4: code, seed, height, the top line's v), CUSTOM2 u8x4 (4: the damage slot, the stack rank): 28 B a vertex, the
skyline's too (its positions int16 about the block's middle, the scale in its matrix: #642 facade lean finish). A far cell's
index holds its sectors once (no second run: a range round past S15 draws all of it). Next for memory, not done: the band
drawn per pixel by `facade_lean_gf` (-4 vertices a banded wall); CUSTOM2 cannot fold into POSITION w (its damage bytes are
rewritten alone, and the positions are not kept to rewrite with them).

**The far walls (#642 lod-far, `src/cityBuild.js FAR_WALLS`).** Past FAR.d (1 km) a tall group's cells draw a far list in
which each cut wall is its quad before the cut, two triangles, written with the upper code from the foot to the top (as
Classic's far copies write a composed wall; the top line still per pixel; a band-coloured parapet's top piece kept): the
band, top line strips and ground-floor pieces (a few pixels tall there) and the shade row go. **No vertex of its own:** the
quad's top corners are the upper piece's top row, its foot the ground piece's bottom row (its composed code, which
`facade_lean_fu` reads as the upper code) or, with no ground piece, the upper piece's own foot. For that the ground piece
carries the upper piece's piece byte (its top-line layer), which its pixels can never select: written only where the
ground piece's v (as `_gf` rescales it, at most 1, or gH / 3 for a metal shopfront) stays 0.15 under the line. Of NYC's
376 k cut walls 72 need two vertices of their own (+144 vertices); the far lists' indices are the memory: 4.1 M (8 MB).
Rule: **a far level of the cut shares the cut's vertices**; put a value a far level needs where the near program
ignores it (here the ground piece's top-line byte), never add a vertex layout.

**The lean atlas's mips** (`src/gfx/layers/leanAtlas.js`, #642 facade lean finish): made on the page, never by
`generateMipmaps`. Classic's alpha packs the window and tint masks in one channel, so a box filter cancels them (0.5 where a
window meets a wall: no window, no tint) and averages the dark room into the wall: from a few hundred metres the towers went
pale and their walls untinted. Each level's texel is decided from the level-0 texels it covers (window when its window share
is >= 0.4, else the wall texels' own colour and tint), with the program before's dark edges a texel wide at every level (the
glass pane's rim, a room's edge with a quarter of its light); the last level is the plain average, so trilinear filtering
into it is the far blend's ramp. A texture's content is free on the tablet: fix a picture there before the program.

## A cheap vehicle program on the Adreno 619 (#642 vehicle lean)

The player's vehicle is always on screen (chase camera) and fills it in the hangar, the tunnel and the cockpit. On the
tablet, hiding it saved 6.3-7.6 ms of a 45-50 ms frame. Its opaque program at Low, `vehicle_low_l8`, is 6,308 SPIR-V
fragment instructions with 64 texture reads, **none unconditional**: every read sits behind a feature flag or a livery
layer test, so on this GPU the cost is the structure, not the work a pixel does.

**`vehicle_low_l8` taken apart** (`gfx/test/materials/tools/vehicle_takeapart.py`: each block compiled out alone, the
difference against the whole output; fragment instructions / reads / branches). Usage: `tools/gfx/vehicle_census.py` over
the 22 stock vehicles in the hangar (Classic, every mesh by itself):

| Block | Instr | Reads | Branches | Who uses it (22 stock vehicles) |
|---|---|---|---|---|
| the livery, 8 written-out layers (= `_l0` against `_l8`) | 3,569 | 56 | 289 | 17 vehicles with 4-8 layers; but a skin's mask holds 1-6 of them (2-3 on aircraft, 4 and 6 on the bikes' one merged skin), and the layers whose edge crosses a skin's triangles are 0-3 (0 on a third of the liveried skins) |
| one layer (8 -> 7) | 442 | 7 | 36 | each layer: 6 `texelFetch` of its row + 1 `textureGrad` of the art |
| of the 8 layers: stripes / bands | 304 | 0 | 16 | every livery (50 of the 99 stock layers) |
| checkers | 296 | 0 | 24 | 6 liveries, 9 layers (Tempest, Twin Pod, Centipede, Dragonfly, Hornet, Rocket) |
| flames | 776 | 0 | 32 | 2 (Firecracker, Dune Buggy) |
| decals (names, numbers, art) | 1,531 | 8 | 160 | 16 liveries, 38 layers; the art atlas is 1024 x 256-1024 |
| the relief (cockpit tub, seats, boats' deck, vinyl, carpet) | 1,485 | 0 | 16 | cockpit and boat interior parts only, never a skin |
| grime and dust (the skin's noise, world space) | 252 | 0 | 1 | every skin (uGrime 0.32, ground vehicles 0.75) |
| envLite (the sky in the paint) | 155 | 0 | 4 | every lit part |
| clearcoat | 94 | 0 | 1 | skins and most paint (52 of the Kestrel's 199 meshes) |
| heat glow (sonic) | 91 | 0 | 2 | flight only, past Mach 1 |
| nav lights' own colour | 87 | 0 | 4 | their own blended batch |
| sheen | 79 | 0 | 4 | upholstery (5 Kestrel meshes) |
| roughness + metalness maps | 70 | 2 | 6 | skins (the panel map), instruments |
| bump map | 69 | 3 | 3 | skins: the panel map again (three reads it 3 times for the slope) |
| AO (the skin's panel map) | 55 | 1 | 4 | skins |
| cabin light | 47 | 0 | 4 | interiors |
| base map / emissive map + display tint | 43 / 43 | 1 / 1 | 4 / 4 | instrument panels, a few decals |
| sun GGX / geometry roughness | 33 / 32 | 0 | 0 | every lit part |
| the rest: lighting core, fog, tone map, flags | ~100 | 0 | - | - |

The skin's AO, roughness and bump maps are **one texture** (the 1024 x 1024 panel map), read five times. What follows:
57% of the program and 56 of its 64 reads are the livery, and every opaque batch of a liveried vehicle drew with it,
the plain wings and the interior included. **Adopted in #642 vehicle lean** (`src/gfx/layers/vehicle.js` makeInstance): an
opaque batch with no livery draws with `vehicle_low_l0` (2,739 / 8), whatever the vehicle's bucket: the same pixels (the
22-vehicle sweep, New before / after, no view's difference to Classic up by more than 0.8 / 255 mean: animation noise).

**The lean family** (`gfx/materials/vehicle_lean.mat`, `include/vehicle_lean.glsl`; in the game since #642 vehicle lean adopt, below).
The lighting is three's physical model at Low with the albedo factored out, `lit = albedo * A + S`, exact at any metalness
(the specular colour `mix(0.04, albedo, metal)` is linear in the albedo), so it runs per vertex or per pixel unchanged:

| Output | What it is | Frag instr | Reads (uncond.) | Branches | Vertex |
|---|---|---|---|---|---|
| `vehicle_low_l8` (the game's, liveried) | - | 6,308 | 64 (0) | 346 | 429 |
| `vehicle_low_l0` (the game's, no livery) | - | 2,739 | 8 (0) | 57 | 429 |
| `vehicle_low_l1` / `_l2` / `_l4` | today's program holding 1 / 2 / 4 layers | 3,214 / 3,656 / 4,540 | 15 / 22 / 36 | 94 / 130 / 202 | 429 |
| `vehicle_lean_floor` | FLOOR: paint and light per vertex | 49 | 0 | 0 | 482 |
| `vehicle_lean_vl` | + clearcoat, all per vertex | 49 | 0 | 0 | 543 |
| `vehicle_lean_px` | paint per vertex, light per pixel | 239 | 0 | 1 | 337 |
| `vehicle_lean_cc` | + clearcoat per pixel | 300 | 0 | 1 | 337 |
| `vehicle_lean_skin` | + the panel map: one read, and the bump's two taps (adopt: the one-read bump drew dashed seams) | 370 | 3 (3) | 1 | 337 |
| `vehicle_lean_grime` | + grime and dust: every plain-skin feature | 602 | 3 (3) | 1 | 337 |
| `vehicle_lean_atlas` | `_cc` with the paint from ONE baked atlas read (livery, decals, panel tint, grime; height in alpha) | 341 | 1 (1) | 1 | 337 |
| `vehicle_lean_e1` / `_e2` / `_e3` | `_grime` + 1 / 2 / 3 livery slots (the layer rows per vertex): the edge triangles | 1,058 / 1,500 / 1,941 | 10 / 17 / 24 | 35 / 69 / 103 | 337 |
| `vehicle_lean_glass` | canopy glass: Fresnel alpha, light and lacquer per pixel (against `vehicle_low_blend_l0`: 2,843 / 9) | 307 | 0 | 1 | 337 |
| `vehicle_lean_skin_w` / `_grime_w` / `_e1_w`-`_e3_w` | (#642 vehicles rest) + an airliner skin's window map, one read more (its own uv) | 379 / 611 / 1,067-1,950 | 4 / 4 / 11-25 | 1 | 337 |
| `vehicle_lean_skin_r` | `_skin` with the roughness from a map of its own (world.js M.paint: boats, helicopter, struts) | 377 | 4 | 1 | 337 |
| `vehicle_lean_rmap` | `_px` + one roughness-map read (brushed metal) | 247 | 1 | 1 | 337 |
| `vehicle_lean_decal` | a decal mesh, blended: `_px` with one read of its map or alpha map | 265 | 1 | 1 | 337 |
| `vehicle_lean_unlit` | an unlit blended part (the prop and rotor discs): colour per vertex, opacity a parameter (against `vehicle_low_blend_l0`: 2,843 / 9) | 48 | 0 | 0 | 337 |
| `vehicle_lean_heat` | the heat glow as its own blended pass over a batch's lean triangles, past Mach 1 only | 128 | 0 | 1 | 337 |

(#642 vehicles rest) Every vehicle draws with this family now where it can: the parked planes, the traffic's aircraft and
boats, the sites' vehicles (marina boats, the rocket), the bikes' liveried skins (their satin paint's sheen has a black
colour: three adds nothing for it), tyres, brushed metal, decals, the windows of airliners, palette materials (the parked
planes' kit strip, baked per vertex), the discs; and the heat glow is its own pass, so no batch switches back past Mach 1.
Left on today's programs, each needing its own design: relief (cockpit tubs, boats' decks: the bump noise per pixel, a
`_relief` output with the relief kinds), sheen with a colour (upholstery, the boats' vinyl: a sheen term in
vehicleLight under a define, with relief), the instrument panels' atlas (map + emissive + roughness maps: an atlas read
and its emissive in one), unlit maps (dials) and nav lights (their own blinking shader).

**Where the paint goes: per vertex, not an atlas.** A livery layer is a function of the vehicle-space position
(`livPos`), so a triangle no layer edge crosses is one paint colour all over and its corners carry it exactly (CUSTOM0's
vertex colour, which exists already). Only the triangles a stripe's edge, a decal, a checker or a flame crosses ("edge
triangles") need the livery per pixel, and only the layers that reach that part. Census (conservative: a triangle called
plain is one colour for sure): edge triangles are 10-75% of the liveried skins' area (median about 37%: big flat
triangles under a checker or a decal count whole). A per-vehicle paint atlas (`_atlas`) is the other way to one read, but
it needs unique surface uvs on every part (the parts have none: lathes, boxes, mirrored copies), a re-bake of every texel
on each repaint, and its bump-from-alpha showed dashed seams at the bench's 1024 texels; at hangar close-up crispness
(the Kestrel's name decal is 600 art pixels over 1.5 m: 2.5 mm a pixel; the hangar's close-up is about 4 mm a screen
pixel) the player's vehicle needs about 2 M texels (2048 x 1024 RGBA8: 8 MB, 11 MB with mips), an AI or another player's
aircraft 256-512 squared (0.35-1.4 MB). The vertex split costs nothing in memory (the livery's tables and art are already
uploaded), and a repaint is a CPU pass over the skin's vertices (layers x vertices: well under the 0.9 s "paint until it
shows" of #703; to measure).

**The rule for a vehicle (and any part with a painted pattern):**
1. Compose what is constant over a triangle on the build side (the paint colour of a livery region, the vertex colour,
   the part's colour) and pass it per vertex; draw those triangles with a program holding no pattern code.
2. Put the triangles a pattern edge crosses in their own index range, drawn by a program with only as many pattern
   slots as that part's layers (`_e1`-`_e3`), the layer rows per vertex (one float: 5-bit rows), never a dormant loop.
3. Read a texture once: the skin's panel map holds AO, roughness and the height; the bump's slope from `dFdx` / `dFdy`
   of the one read, not three taps.
4. Keep the specular per pixel where a curved surface fills the screen (the hangar, the cockpit); per vertex (`_vl`,
   49 instructions) where the triangles are a pixel or less (the chase camera: #707's LOD) - the bench's one-triangle
   method extends four corners over the screen, so its `_floor` / `_vl` pictures are not what those programs draw on
   real triangles.
5. Keep the rare features (relief, cabin light, sheen, heat, emissive maps) on the parts that have them, in their own
   outputs (today `vehicle_low_l0`): one pixel, one path.

Pictures on the bench (this Mac; against the game's output for the same sample, mean absolute difference / 255): `_e3`
1.2 (the whole livery of the sample: the number decal is its third mask layer), `_e2` 4.4 and `_e1` 8.0 (the layers left
out), `_atlas` 5.7 (the bake's 1024 texels: the panel seams' bump from the baked height's derivatives shows dashed; the grime is
frozen into the paint, where today's swims through world space as the vehicle moves), `_cc` / `_grime` on an unliveried skin, a
plain or a metal part 0 (the same picture; `_cc` without the panel map 15), `_glass` 0.07; `vehicle_low_l1` / `_l2` 6.9 / 3.2
(today's program holding the first k layers: a part's own layers need a per-part remap of the rows to use them). `_floor` and
`_vl` light the four screen corners and interpolate (Gouraud over the whole screen): their pictures are not what they draw on
real triangles. Classic's samples are its hangar program (PMREM envMap, the sun's shadow map: the hangar draws them at every
tier), so Classic's pictures and timings here are the hangar's, not flight's.

Tablet (#642, "Vehicle bench, tablet"; ms per full-screen layer): liveried skin `_l8` 151 against `_e2` / `_e3` 43; plain
and metal parts 17-20 against `_cc` 5.0; unliveried skin 30-37 against `_skin` / `_cc` 13-15; glass 22 against `_glass`
7.5. `_grime` is unmeasured (its K=1 rows were noise on a 127 ms baseline): `serve.py --bench vehicle_grime` times it at
`?scale=0.5`.

**Adopted (#642 vehicle lean adopt; `src/gfx/layers/vehicle.js` leanKind / leanBuild, the bake `vehicleLean.js`).** What
the bench's one-triangle samples left open, found in the game's pictures and fixed in the family:
- the bump of `_skin` / `_grime` / `_e*` from the height's own screen derivatives drew every panel seam as bright dashes a
  2 x 2 quad long in the hangar's close-up (the SR-71's top): back to three's two taps along the uv's screen steps (+2
  reads, +25 instructions);
- the clearcoat and the grime read the bumped normal, which lit the seams' edges: they read the normal before the bump,
  as three does (its clearcoat normal; planeMaterials.js's grime);
- the canopies are lacquered (clearcoat 1): `_glass` has the clearcoat now (+61 instructions);
- the edge programs multiply the vertex colour and the hangar's light after the livery, as `vehicle_low` does
  (`livery(diffuse) x vCol`): its grey rides in CUSTOM2.w (rows + 32768 x grey x 128), read into vFogB.w.
Edge share of the liveried skins' area (`vehicleLean.js` classification over the hangar's batches; without -> with two
levels of subdivision of the edge triangles' edges longer than 6 cm): Kite 26.7 -> 10.2%, Kestrel 25.4 -> 9.7%, Jumbo
50.5 -> 31.4%, Centipede 75.7 -> 50.9% (its checkers: cells smaller than the triangles stay edge whatever the split).


## Variants

Compile-time only. A source's `#if FLAG` switches are listed per output in `materials.json`. The bake script passes
every flag a source uses, 0 when an output does not set it, so no `#if` sees an undefined name (`road_low`'s
`MARKS_FORM` takes 1, 2, 4, 5). An output with a `candidate` note is a measured alternative kept for a device run, not a
program replacement (its `programs` list is empty). Per-output templates may set header text such as the variable
list (`${ROAD_VARS}`), so each variant declares only the variables it uses. Do not replace a game program split with a
run-time branch: two programs in the game means two outputs here. Fold near-copies of the same shading into one
source with flags, and keep genuinely different shading in different sources.

## The facades' light above Low (#642 low sun)

**Decision: above Low the lean facade takes its sky light and its panes' reflections from the environment's colours, not
from Low's lean sky fill.** New's World gives every tier Low's shading inputs (`src/world.js` leanLook), and Low lights a
wall with the lean sky fill: `uLeanK.x` (2) times the hemisphere light's sky colour, the same on every face, and its windows
show that sky whichever way they face. That is Low's stand-in for Classic's reflection environment, matched to Classic Low.
Classic above Low lights the same walls with a PMREM of the sky dome and a ground disc: a wall gets half the low sky (its
horizon, warm at low sun) and half the dark ground, a roof the high sky, and a pane reflects what its reflected ray meets
(Classic's coated glass also the towers round it). Measured with `tools/gfx/lowsun.py` (STATUS.md "Low sun"): the fill made
New's walls at 17.2 h pink-blue (wall hue 314-11 degrees against Classic's 24-41), its glass a saturated light blue (0.43-0.56
against 0.23-0.37 from the air) and flattened the sunlit:away ratio.

- **Per vertex** (`include/lean_env.glsl` leanEnvFill, in facade_lean's vertex stage, the E it already passes): the
  cosine-weighted environment by the face's normal from the global slots every tier already gets (22 envLite: horizon and
  the environment's strength; 23 zenith; 24 the ground disc's colour), times `LOOK.k`. No new variable.
- **Per pixel, a few instructions:** the sun's faint sheen on a rough wall (`LOOK.sheen` of its Lambert term, any colour,
  not on the panes: what three's MeshStandard gives back off a dielectric), the shadow's share with the environment's light
  kept whole (three's shadow takes the sun only), the panes' reflection by the reflected ray (`leanEnvRefl`: the sky by its
  height, the ground below, and for coated glass in a city Classic's stepped skyline of towers by the ray's bearing).
- **Where:** `LEAN_ENV` in facade_lean's `_r` outputs, `facade_lean_fu_r` (a far cell's far lists) and `far_city_low_r`
  (the far city's boxes), above Low in their bases' place. Low's outputs do not include `lean_env.glsl`; their text is
  unchanged.
- **Switches:** global slot 29 (quality.js `LOOK`, `Layers.setLook`): each part 0 gives the lean one exactly.

## Shadows above Low (#642 Medium)

**Decision: the programs stay unlit and lean; the sun's shadow is Filament's own shadow map, received through stock
Filament's shadow multiplier.** `shadowMultiplier : true` on an unlit material makes Filament multiply the base colour
by (1 - the sun's visibility) and then add the emissive (`shaders/src/surface_shading_unlit.fs`, v1.82). So a `_sh`
output finishes its colour as at Low and writes it twice (`include/shadow_out.glsl`, `SG_FINISH(lit, fogT, fogI)`):

- `emissive` = the lit colour, finished (tone map, encode, fog) exactly as the Low output does;
- `baseColor` = (shadowed - lit), the shadowed colour finished the same way. For the ground the shadowed light is the
  lit one x `sgShadeKeep()`, per colour channel: what an upward surface keeps without the sun of the light the lean
  programs give it, (ambient + hemisphere sky) / (sun x its height + ambient + hemisphere sky + the lean sky fill).
  The lean sky fill (the Low look's stand-in for Classic's reflection environment) is not kept in shadow: Classic's
  Medium shadow takes the sun away and leaves the hemisphere's sky, so it is dark and blue. Measured on the chase pose
  at low sun (#642 Medium 2): Classic's shadow keeps 0.12 / 0.36 / 0.61 of the lit runway's display colour (r, g,
  b); #713's first rule (a grey scalar share that kept the fill) kept 0.75 of it, a faint grey shadow; this rule
  draws it as dark and as blue as Classic's (the contact sheets). An output that knows its own light better says so
  with `SG_FINISH_S(lit, shadowed, fogT, fogI)`: walls and the vehicle use `sgShadeKeepN(normal, fill)` (the sun on
  their own normal), the trees drop their direct and through-the-leaves terms exactly, the facade keeps its windows'
  sky and lit rooms, the vehicle its lamps and glowing livery.

**#642 Medium 3, two changes to the shadowed light:**

- **The lamps' light is kept in shadow.** The ground's outputs (street, path, road, terrain) finish with `SG_FINISH_E(lit,
  emitted, fogT, fogI)`: the shadowed light is (lit - emitted) x `sgShadeKeep()` + emitted. Before, all of `lit` was
  scaled, the street lamps' pools and the city's night light with it, so at night a moon shadow took them off the
  street (at High the buildings cast, and a whole street went black under its lamps).
- **A share of the fill is kept, by tier** (global slot 28, quality.js `SHADOWS` `fillKeep`): `sgShadeKeepN` keeps
  `G_SHFILL` x the fill. Medium 0 (the runway measure above). High and Ultra 0.5: there the city's buildings cast, and
  a street in their shadow in Classic High keeps more light than open ground under the plane does (Classic's street
  materials keep their reflection environment's light, which the fill stands in for). Chosen by looking at
  nyc_street and nyc_glass at 7.6 h against Classic High with its shadow box on the street (0.3 too dark on the walls
  and pavements, 1.0 too light on the plaza).

Sunlit pixels get `lit`, shadowed ones `shadowed`, PCF edges a mix of the two; with the sun's shadow map off (no light
in the scene) Filament drops the base colour and the output is the Low picture exactly. The lighting itself (per vertex
in the lean outputs) is untouched. The shadowed colour is exact for flat ground (the sun's term and the fill removed),
approximate on slopes (the ground's keep is for an upward normal).

**How a `_sh` output is made:** the source gets `${SH_HDR}` in place of its `variantFilter` line (the global template
`params/sh_hdr.params` gives every output the old line; a `_sh` output's own template gives `shadowMultiplier : true,
variantFilter : [ skinning, vsm, fog, ssr, stereo ]`: shadowReceiver kept), `#if SG_SHADOW #include
"include/shadow_out.glsl"` after `output.glsl`, and `SG_FINISH` under `#if SG_SHADOW` at each `material.baseColor =
finishColor(...)`. **The twin is made, not written (#642 Medium 2):** the original's entry in materials.json says
`"shadowTwin": true`, and `gfx/build/materials.py` `outputs()` (and `warm_manifest.mjs` the same way) makes
`<original>_sh` from it: the same source, defines and templates plus `SG_SHADOW: 1`, the `SH_HDR` template above and
`"shadowOf": "<original>"`. A change to the original's entry (a define, a template) reaches its twin by itself, and a
change to the source's shading reaches it through the source; only the finishing line under `#if SG_SHADOW` is the
twin's own (keep it next to the original's `finishColor`). `warm_manifest.mjs` writes the pairs into warm.json (`shadow`), and `src/gfx/layers.js`
hands a layer the twin in place of the original on a flight whose tier has shadows (`twin()`, `src/gfx/quality.js`):
no layer code changes. Done for the ground (terrain, layout ground, detail, rotated layout: every lean ladder output),
the streets and roads (`road_low_*_vl`, `street_low_*` lean, the ribbons' tarmac, shoulders and pavements, paths),
`inst_std_low` (the airport's ground, traffic, signals; its basic tone-mapped things, the white markings among them,
lose the sun as the ground does, the not-tone-mapped lamps and glows keep their colour), and since #642 Medium 2 the
facade (`facade_lean`, `_cut`, `_gf`), the vehicle (`vehicle_lean_px`, `_cc`, `_skin`, `_grime`, `_e1`-`_e3`: the paint
bake and the edge programs unchanged, only their finish; the wings' shadow on the fuselage and other things' on the
vehicle) and the trees' near models (`veg_low`, `veg_low_rock`). Not the vehicle's glass (blended: Filament's multiplier
scales the emissive by alpha) or the per-vertex bench outputs. The Low outputs' shaders are unchanged: their `.filamat`
files differ only in matc's recorded command line (`-D SG_SHADOW=0 -T SH_HDR=...`); checked by comparing matc's GLSL
(`materials.py --glsl`) of HEAD and the branch for every non-twin output whose sources changed: 92 the same up to matc's
own numbering of temporaries and the order it writes variants in (it compiles them in parallel; #642 Medium 2).

**An empty bounding box:** Filament refuses one on a caster or a receiver, culled or not (RenderableManager build:
"AABB can't be empty"). A twin's drawable always receives, so the core gives a drawable made with an empty box (an
instanced one before its instances' bounds, the near split's parts) a unit box round its origin (INTERFACE.md
"Shadows"). Found when the facade, vehicle and tree twins first drew in NYC: the core died on the first flight.

**The night (#642 Medium 2):** the shadow pass is off while the sun's (at night the moon's: world.js) light is too weak
to leave a visible shadow: its irradiance on an upward surface (luminance x intensity x height) under 0.05 (noon about
2.7; a bright moon 0.2-0.4, a new moon 0.015; src/gfx/quality.js NIGHT_SUN, with hysteresis). The twins then draw their
plain programs (the Low picture), as with the switch off. A bright moon still casts, as Classic's Medium moonlight
does. The rule is absolute, not the sun's share of the light: at night the sky is darker still, so a share keeps the
pass on, and the ground's lit colour then includes the street lamps' light, which a twin's shadowed colour (lit x
keep) would take away under the shadow: a known approximation while a bright moon casts.

**Programs and warm-up:** a `_sh` output has two programs the game can draw: its shadowed one (Filament's DIR | SRE spec
key, `SG_WARM_SHADOW`) while the switch is on and its plain one while off. A caster's material draws its depth program
in the shadow pass (`SG_WARM_CASTER`, `_SKINNED`), from the same `.filamat` (depth variants cannot be filtered). Low:
no twin is loaded, nothing is warmed for shadows, the ledger keys are the same. Medium, NYC noon (measured): warm-up 85
programs (76 outputs) against 75 (75) on main: the twins replace their originals one for one, `octimp_low` is drawn
above Low now, and the casters' outputs add 9 depth programs; GL programs linked in the flight 111-116 against 89. With #642 Medium 2's receivers (facade, vehicle, trees) and the airport shell casting: 100 programs (83 outputs) at
NYC, 84 (66) at the islands; GL programs linked 142-143; Low unchanged.

**Options weighed (with what was tried):**

| Option | Programs / warm-up | Per pixel | Per-vertex lighting | Run-time switch | Verdict |
|---|---|---|---|---|---|
| A. Unlit + Filament's shadow multiplier (chosen) | +1 output per receiving output (33), one program each while on; casters +1 depth program each | one PCF lookup (Filament's) + one more finish (~40 instructions) + two global reads | kept | `SHADOW_CONFIG` on / off; no material swap | `gfx/test/shadow.html` 13 checks pass on stock 1.82; in the game at NYC (contact sheets) |
| B. Our own shadow lookup in our programs | +1 parameter and texture read in every receiving program; our own sun pass (an offscreen view) and cascade fitting | our read + our filtering | kept | ours | Filament declares the shadow map sampler only in its own shadowing variants: an unlit material cannot call `shadow()` outside them, so this means re-implementing the shadow pass. Not tried |
| C. Filament lit materials with a custom lighting function (`customSurfaceShading`) for the big surfaces | DIR, DYN, SRE and fog spec keys per output; Filament's lit preamble | Filament's per-pixel lighting loop | lost (lighting per pixel) | Filament's | lit output is linear HDR meant for Filament's tone mapping in post-processing, against our in-material Low pipeline; more cost for the same picture. Read in the source, not tried |
| D. Hybrid (ground, roads, vehicle receive; walls baked) | as A on the receivers | as A | kept | as A | what A is at Medium: walls do not receive (Classic's Medium buildings cast nothing either) |

**Not yet:** the crew receives nothing (`crew_low`, its own source); the impostor trees (`octimp_low*`) receive nothing
(far beyond the 160 m cascade at Medium); High's building shadows read too dark in a street fully in shadow against
Classic's High at the same pose (src/gfx/STATUS.md "Medium and above"), so the fill's share kept in shadow wants
looking at for High before its casters ship.

## Post-processing above Low (#642 Medium 2)

**Decision: no twins.** The owned programs finish their colour themselves (tone map, sRGB, fog: `include/output.glsl`)
and keep doing so with post-processing on; Filament's stock chain (bloom, colour grading with the vignette, FXAA) is set
up to take that display colour as it is (gfx/core/post.inl, INTERFACE.md "Post-processing"): a plain scale as the tone
mapper, a linear output, a 64-cell LUT and a custom LUT that undoes the scale and applies the game's grade in display
space (Classic's post.js grade: saturation, contrast, warmth; the numbers main.js's post.look sets by the time of day).
Within 5 / 255 of the materials' own colour with no grade (`gfx/test/post.html`). So turning post on adds no program, no
variant and no warm-up entry; Low has it off and sends nothing.

**Options weighed:**

| Option | Programs / warm-up | Look | Verdict |
|---|---|---|---|
| A. Display colour through a pass-through chain (chosen) | none | Classic's grade, vignette and FXAA exactly in kind (all of them are display-space effects in Classic); bloom cannot threshold (no value over 1) | done |
| B. `_hdr` twins ending in linear radiance, Filament's ACES | +1 output per output (every owned output: about 80 at Medium), the fog applied after encoding has no linear equivalent (it would need ACES inverted per pixel, or a different fog look) | Filament's ACES is not three's fit: the picture changes | rejected |
| C. A per-tier define (`SG_POST`) writing linear | programs differ by tier: Medium's warm-up would not be Low's, a run-time switch impossible (the materials would be the tier's) | as B | rejected |
| D. HDR only for the glowing outputs (sun disk, lamps, glows): a twin writing their highlights over 1 | +1 output for each of the few (7), drawn above Low | Classic's bloom (it blooms what is over 4 before its tone mapping) | **done** (#642 Medium 3, below) |

**Bloom (#642 Medium 3): the glow twins.** An output with `"hdrTwin": true` in `materials.json` also bakes
`<name>_hdr` (its entry plus `SG_HDR` 1; `gfx/build/materials.py outputs()`, `warm_manifest.mjs`: warm.json `"hdr"`),
drawn in its place in a view whose tier's post-processing has bloom (`src/gfx/layers.js hdrTwin()`; Low never). The
seven: `sky_low` (the sun's disc), `lamp_pts_low`, `glow_quad_low`, `vehicle_lamp_low`, `landing_beam_low`,
`fx_fire_low`, `vehicle_low_add_l0` (the engines' flames). Each adds `sgHdr(L, D)` (`include/output.glsl`) to its
display colour D: its radiance L (before ACES) times the gain (global slot 27 x), where L's luminance is over Classic's
threshold (slot 27 y) and D is already white (its brightest channel over 0.92). So only those pixels write over 1,
Filament's bloom runs with its threshold (over 1) and ADD (colour + strength x the blur, at Classic's strength by the
hour: main.js post.look 0.5 / 0.65 at night), and the rest of the picture is not lifted (`post.html`: a patch at 4
blooms round itself, the picture away from it is the pass-through's). The white gate: the grade's LUT clamps at 1, so a
highlight added where D is under 1 (a lamp sprite's soft halo, a nav light's) showed as a flat white blob; added only
where D is about 1 it shows as it was. The sky (per-instance parameters, no slot 27) has a fixed gain (`SG_HDR_GAIN0`
0.5, Classic's day threshold). Gain 0 (post or bloom off) writes the base's colour exactly; the base outputs' GLSL is
unchanged (190 of 190).

**The sun's flare (#642 Medium 3)** is not Filament's lens flare (tried: its ghosts and halo are the bloom input mirrored
through the screen's centre, a blue streak across the sky, not Classic's halo round the sun). It is Classic's own
analytic flare (post.js: a halo, a ring at 0.32, five ghosts on the sun-centre axis) in `flare_low.mat`, one additive
full-screen triangle (layer `post.flare`, `src/gfx/layers/flare.js`) shown while post-processing is on and the sun is on
screen and seen (main.js post.flare's numbers, which the game works out in both renderers). One output, warmed above
Low only (OUTPUTS tiers). **Grain** (Classic's 0.025 of noise a pixel every frame) is not in Filament's stock chain
(its dithering is a 1/255 noise, not the grain) and not done: a full-screen pass every frame for it was not judged worth
its cost.

**Bloom before #642 Medium 3:** Filament's threshold (over 1.0) blooms nothing the owned outputs write; without the threshold it
blooms the whole picture and lifts it (it weighs the original by 1 - strength / levels and adds strength x the blur:
`post.html`): so it is off at every tier for now.

**FXAA, not MSAA:** with post on, Filament draws view 1 into its own buffer, which the canvas's MSAA (Smooth edges)
does not reach: FXAA (Filament's) with Smooth edges on, as Classic's Medium has FXAA-lite. Filament's own MSAA on its
buffer (View multisampling) is the High option, not tried.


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
| terrain + layout ground (3) | 4 / 5 | **done** (`terrain_low`): 2-3 variables; `tubeA/B`, `rockBand` -> `gTables`, `layBits` -> float halves; `terrain_low_detail` (LAYOUT_CUT: the close-up detail mesh, clipped) added in #642 P1 |
| far terrain (1) | 3 | **done** (`farfield_low`, #642 P1): 3 variables (fog, normal, vertex colour in the `.w`s), the cell mask in the vertex stage |
| tarmac (1) | 5 / 6 | **done at Low** (`street_low_tarmac`): 4 variables. Medium+ needs 6: check before porting. The road tiles' ribbons (#642 world rest) draw the lean `street_low_tarmac_vl` (day: STREET_NO_LAMP) / `_vl_lamp` (night): the light per vertex in a 5th variable, the markings per pixel; the shoulders `street_low_shoulder_vl` (STREET_SHOULDER) |
| sidewalk / path (2 sidewalk programs) | 3-4 | **done** (`street_low_walk`, `_walkfade`); the road tiles' pavements `street_low_walk_lean_cut` / `_lamp_cut`, their paths and plazas `path_low_vl` (LAYOUT_CUT + PATH_VLIGHT, #642 world rest) |
| layoutRoad (roads, 3) | 12 / 13 | **done at Low** (`road_low`, `_fade`, `_marks` with `_marks_vlp`): 2 / 2 / 5 variables + uv0/uv1 (normal, record id). The markings read a record table; the road layer's build side must emit it ("Roads" below). Candidates `_marks_cand_a/b`, `_marks_v` kept for the tablet bench |
| road structures (bridges, tubes, lamp posts, the layout's walls and railways) | 1 / - | **done at Low, written lean** (`struct_low` and its `_inst`, `_vcol`, `_tex`, `_det`, `_unlit`, `_line` outputs, #642 road structures): Classic's plain standard / basic / line materials, the whole colour per vertex (1 variable, no read, no branch: the bench's constant-colour floor); the walls and ballast one read with the light per vertex (4 variables: the ground lean ladders' floor rows) |
| tree impostors | lean 4 / full 7 | lean fits; full needs per-instance values in an instance table |
| vegetation | 3 / 4 | fits |
| crew | 6 / 7, 3 flat vec4 | **done at Low** (`crew_low`, `crew_low_glass`, `crew_low_clear`, `crew_low_gold`, #642 P7): 4 variables + uv0/uv1 (the rest position); the 3 flat vec4 are a per-slot table (`kinds`) read by a smooth slot index: 3 fetches a pixel (2 for glass and the helmet: no sheen). Not in the vertex stage: the table's 10 used numbers need 10 floats, and only 6 are free (the fifth variable, uv1.y, the slot index's own vFogB.w); packing two per float would quantise them. Crowd (`crowd_low`): 4 |
| burnt cavities | 5 / 6 | at the limit with fog at Low; count before porting |
| clouds | 6 | **done at Low** (`cloud_low`, #642 P5b): 4 variables + uv0 / uv1 (vUv, vRot) + world position (vWP), vNear in vFT.w: no per-pixel cost. Decks (`deck_low`): none (per-pixel fog, as the game) |
| particles | 3 | fits |
| plane skin chain | up to about 8 | **done at Low** (`vehicle_low`, #642 P6 / P6b): 5 variables + uv0 / uv1, the parts' poses in a part table; sheen, the boats' relief and the gear struts' clip plane (`vehicle_low_clip`, only the clipped struts) in P6b. Lean family benched (`vehicle_lean`, #642 vehicle lean: "A cheap vehicle program" above) |
| water | 1 | **done at Low** (`water_low` and its shore / vdepth / reef outputs, #642 P5b): 1 variable (the unlifted world position + depth); fog per pixel, as the game's Low water. Rain, snow (`precip_low`), streams (`stream_low`), waterfalls (`fall_low`): 2-3 |
| sky (Low dome, table bake) | 2 / - | **done at Low** (`sky_low`: 2 variables; `sky_lut`: none); the view from space (#642 world rest): `sky_low_space` (SKY_SPACE: the planet below the horizon, 6 reads, swapped in above 5 km only) and the sea of cloud `cloudsea_low` (4 reads, the light and fog per vertex). Medium+ dome not ported; the table's ground-map rows not baked |

## Pixel cost at street level (#642): what is cheap and what is not

Measured with the pixel-cost bench (`gfx/test/bench_globals.html`, its default suite; `gfx/test/README.md`): per
surface, one real triangle of the street-level snapshot extended over the screen, Classic's real program (its GLSL,
uniform values and textures) against the owned outputs on the core. Static counts: `shader_size.py` (SPIR-V after
spirv-opt; texture reads all / outside every branch; `gfx/test/materials/measured/pixel_static.json`). Mac numbers
(M1 Pro, 1300x913) understate or distort the tablet's; the tablet run decides (`serve.py --bench pixels`).

| Surface | Classic program: frag instr, tex reads (unconditional), loops | Owned default: the same | Mac, owned / Classic per copy |
|---|---|---|---|
| floor (a constant colour) | - | - | 0.95-2.5 over four runs (0.0035-0.0086 ms a copy: inconclusive at this size; at most about 0.005 ms) |
| facade (`building_low`) | 1184, 3 (3), 0 | 1265, 5 (5), 0 | 1.45-1.52 |
| facade cut-out / damage (`building_low_dd`, Classic rebuilt) | 1438, 6 (4), 1 | 1533, 8 (6), 1 | 1.04 (both about 18x the solid facade on the Mac: its loop) |
| tarmac with markings (`road_low_marks`, form d) | 1118, 2 (1), 3 | 1554, 21 (1), 1 | 1.31-1.33 (form c 1.32-1.39) |
| tarmac, no markings (`road_low`) | 280, 1 (1), 0 | 288, 1 (1), 0 | 1.62-1.72 |
| pavement (`street_low_walkfade`) | 659, 2 (1), 1 | 668, 5 (1), 1 | 1.26-1.33 |
| layout ground (`terrain_low_rot`) | 852, 5 (1), 2 | 878, 11 (1), 2 | **13-15** (both loops written out: 2.6-2.8) |
| terrain (`terrain_low`) | 839, 5 (1), 2 | 865, 11 (1), 2 | **13-15** (written out: 2.7-2.9) |
| town tarmac (`street_low_tarmac`) | 960, 2 (1), 1 | 1023 -> 1072, 3 (1), 1 -> 0 | **12-13 -> 1.57-1.60** (lane loop written out, now the default) |

Owned programs read more textures than Classic's because Classic's uniform arrays became data tables (`codes`,
`gTables`, `layBits`, `roadRec`); almost all the extra reads sit inside branches. Precision is highp in both (see
"Precision"). Vertex stage: Classic 150-190 instructions, owned 240-490 (fog per vertex in both; the owned ones also
fetch the road records, 12 reads, or the facade words, 2): no per-pixel cost.

- **Loops: by far the largest per-pixel cost on the Mac** ("Loops" above). Tablet-pending.
- **Texture tables against uniform arrays: small.** `building_low_cu` (uRect / uCP from a uniform array, 2 reads a pixel
  fewer) and the terrain's `_gl` / `_gu` (tubes and rock bands from a uniform array) change nothing on the Mac. On the
  tablet the globals bench saw about 0.1 ms per full-screen copy per read; these rows decide it there.
- **Anisotropy: the cut walls drew at 8x in New** (`src/gfx/layers/buildings.js`), Classic at Low clamps every texture
  to 2x (`src/aniso.js`). Now 2x at Low, as Classic: the picture moves towards Classic's (the bench's MAD 0.33 -> 0.09).
  On the Mac no faster (the slant of the bench view is mild); at street level on the tablet the cut walls are seen at
  grazing angles, where 8x is up to 4x the lookups. Every owned sampler at Low should be capped the same (the core's
  `samplerLimits` exists; nothing calls it): the sky's moon (4x) is the one other over 2x.
- **Marked roads on the tablet: d costs 1.56x / 1.84x Classic** (road_d / road_x), while plain tarmac is level. road_d's
  pixels read no texel, so the reads are not the gap: the dormant record path is ("Program size on the Adreno 619").
  Tablet, ms a full screen (road_d / road_x): Classic 17.1 / 16.6, d 26.5 / 30.3, `_lp` (d with the game's lane loops)
  30.9 / 33.7, `_e` (form e: a one-line triangle whose nearest mouth changes carries its 4 mouths in variables) 29.8 /
  28.7, `_elp` 33.6 / 31.3, `_v` (variables only, no texel path: 1000 instructions) 11.6 / 11.2, **`_vlp`** (`_v` with
  the loops: 908 instructions against Classic's 1118) **11.2 / 11.1, the game's now** for every triangle whose values
  fit in variables; d draws the rest. `_lp`, `_e`, `_elp` and form c were removed; `_v` and forms a, b stay as bench
  candidates. Classic's 40 floats a vertex cannot reach the pixel as they are: 5 variables, fog takes 2.
- **What is left on loop-free surfaces (facade, roads, pavement: 1.3-1.7x on the Mac) is not explained.** Hardly the
  pipeline (the floor row: at most about 0.005 ms of the 0.009-0.01 ms gap a copy), not texture reads (the uniform-array rows), not CPU (under 1 microsecond a copy). The
  candidates: matc's code generation (the same maths, re-expressed by spirv-opt / spirv-cross: more instructions on
  the facade, 1265 against 1184), interpolated values (owned: every value highp, Filament's built-ins too), or the
  Mac's driver. A mediump trial (colour maths only, never a variable) is the next experiment; tablet-pending.

## Roads: what a road layer's build side emits (`road_low`)

The game's carriageway passes 40 floats per vertex (`aM0..aM9`, `src/layout/mesh.js` rib.mark): for each of up to 4
street lines u (along), v (across), dj0..dj3 (signed distance past each of 4 junction mouths), hw, lane bits, and the
line's stretch lo, hi. The first 24 are straight-line functions of world x, z (checked on the snapshot: every corner
within 1 mm of one shared function per line, `gfx/test/materials/tools/road_records.py`), the other 16 are constant
per triangle. The owned material takes instead:

- **per vertex**: position, normal (CUSTOM0, FLOAT3), **record id** (CUSTOM1, FLOAT; below 65536 per mesh: it is
  passed through a smooth float and rounded). The id is constant over a triangle.
- **welding rule**: weld two corners only if position, normal and record id are all equal. Corners shared by
  triangles with different records are split (the snapshot's carriageway: +22-43% vertices).
- **record table** `roadRec`: RGBA32F, 20 texels a record, 102 records a row (2040 texels wide), per mesh. Line
  slots i = 0..3, live lines first, in the game's order (the shader takes the first of equal scores):

  | texel | contents |
  |---|---|
  | `i` | K_i = (hw, lane bits, lo, hi). hw 0: no line (and no later line). lane + 512: "one mouth" |
  | `4 + i` | L_i = (cu, cv, dx, dz): u = cu + dx x + dz z, v = cv - dz x + dx z (world x, z; (dx, dz) unit) |
  | `8 + 3i`, `9 + 3i`, `10 + 3i` | line i's 4 mouths (gx, gz, c), dj = c + gx x + gz z, 12 floats packed in order; (0, 0, 99): no mouth |

- **exact reductions the build side applies per triangle** (they change no pixel):
  - a line whose nearest mouth (smallest |dj|) is the same mouth over the whole triangle keeps only that mouth (slot
    0) and gets lane + 512. Exact when, for that mouth j and every other k, (dj_k - dj_j) and (dj_k + dj_j) each
    have one sign at all three corners (both are linear, so then |dj_j| <= |dj_k| everywhere in it). It is not exact,
    and is not applied, when the nearest mouth changes inside the triangle (a triangle spanning the middle between
    two junctions, or across a junction's circle): 4-21% of the snapshot's lines (8.5% over all).
  - a line that can never win anywhere in the triangle is dropped (its score's lower bound over the triangle above
    the winner's maximum: mScore's distance is convex, so its maximum is at a corner). Rare in practice (5 of
    8,764 triangles): two lines in one triangle are usually one street's two segments at a bend.
  - a stretch the whole triangle lies inside (lo <= u <= hi at the corners) becomes (-1e9, 1e9).
- **records per mesh** on the snapshot: 23-1,311 (the densest NYC chunk: 2,658 triangles, 1,311 records,
  2040 x 13 texels, 424 KB).

With these the vertex stage computes u, v of the 4 lines and dj of every one-mouth line (3 variables); a triangle
with at most 2 live lines, all one-mouth, or 1 line (its 4 mouths' dj in the spare slots, form e), also carries its
constants in spare components: its pixels read no texel, and the road layer draws it with the variables-only program
(`road_low_marks_vlp`); the rest (3-4 live lines, or 2 where one's nearest mouth changes) with form d, which reads one
texel per live line plus three per line whose nearest mouth changes (3-8, at most 16). The build side orders each
mesh's index buffer form d first, the variables-only triangles from `vAt` on, one drawable each.

- **The split** (`roadRecords.js`, #642): a triangle that does not fit in variables is cut into four at its edges'
  midpoints and its pieces reduced again (smaller pieces drop more lines and keep one mouth more often), up to 2
  rounds, no piece under 1 m2 cut; a neighbour sharing a cut edge is cut at the same midpoint (into two or three), so
  no corner lies on another triangle's edge. Exact: every value is a straight-line function of x, z, the same on any
  piece (checked against main's unsplit records at about 310k sample points in the chunks nearest nine NYC poses: 3
  differ, by about 1 mm in u or v). The drop is general too: every line some other line beats everywhere in the triangle goes, not only all but a
  sole winner. Share of the marked road on screen drawn variables-only, nine NYC street-level poses: 94.3% before the
  split (63.5-99.8% a pose; the junction pose's remainder was 3+ lines), 99.85% after (99.5-99.98%). World area over
  the 3 chunks nearest each pose: about 73% (no split) to 96% (the bench snapshot's 64-81% is this measure). Cost:
  in those chunks the tarmac's triangles 2-4.6x and vertices 2.4-3.9x (on screen 1.3-2.8x the triangles), its record
  stage in the worker 1.1-1.6x; 4 rounds down to 0.05 m2 gained under 1% more area for 17-30x the triangles. Not yet
  timed on the tablet: the vertex side of the extra triangles (form e's vertex stage reads up to 15 record texels).

## Roads in the game (#642 P3)

- `road_low*` read the global slots (`SG_GLOBALS 1`, as terrain and street), with `rough` (float2) and `gGlobals` in place of
  the per-instance fog, light and standard blocks; re-baked. `gfx/test/materials/bind.js` still feeds them per instance (not run).
- The record conversion lives in the worker, after draw.js: `src/layout/roadRecords.js` (called from `layoutWork.js` when the
  job asks for it, New mode only), so no MESH_CODE file changes. It fits each line and mouth from the corners, shares fits
  between triangles by prediction, refits them by least squares, then applies the exact reductions above. Record 0 is
  the empty record (the alleys runtime.js adds to the tarmac read it).
- Two outputs draw the markings (#642 tablet bench): `road_low_marks_vlp` the triangles whose values fit in variables
  (`vAt` on in a part's index), `road_low_marks` (form d) the rest; `src/gfx/layers/layout.js` makes a drawable for each
  range, both instances given the same parameters and record table.
- `path_low` (gone after 1.509.0, with the old layout; the squares' tracks are in squares_low.mat): the game's `path3` program (gravel tracks and paving), as the layout draws its tracks (`path_low_fade`).
