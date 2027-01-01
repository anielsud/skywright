# Render core test page

`index.html` draws N separately transformed meshes (default 1,200: an interleaved cube and an octahedron
with separate buffers; two materials, five material instances, two RGBA8 textures), animated through one
packet per frame. It prints the core's draw and triangle counts, the GL draw calls Chrome actually received
(counted by wrapping the WebGL context), and the CPU time of `gfx.frame()` (p50/p90 over 300 frames after
30 warm-up). It also checks the error path (a refused `MESH_DESTROY`) and visibility (100 hidden, then
shown again). `window.__teardown()` destroys the core.

Serve the repo root (any static server that sends `.wasm` as `application/wasm`):

```sh
python3 -m http.server 8910 --bind 127.0.0.1      # from the repo root
open http://127.0.0.1:8910/gfx/test/              # or: ?n=5000&frames=300&warm=30
python3 gfx/test/run.py --shot /tmp/gfx.png       # system Chrome (headless, real GPU), numbers + teardown
```

`?core=<url of a skygfx.js>` loads another build of the core, for example the debug build
(`FIL_BUILD_TYPE=Debug gfx/build/03_core.sh`, copied somewhere under the served root).

`materials/*.mat` are the page's own materials. `gfx/build/04_test_materials.sh` compiles them into the
committed `.filamat` files.

## Drawing-feature pages (C2)

Each prints pass/fail checks (mostly pixel probes read back from the canvas), `frame()` CPU p50/p90 and the
frame packet size, and shares `lib.js`. Run one with `--page`:

| Page | What it proves |
|---|---|
| `instancing.html` | `INSTANCES_*`: 20,000 cubes in one draw from the instance table (`test_inst.mat`, `gfx/materials/include/sg_instances.glsl`), records crossing a texture row, single-record updates, 4,096-record slices and all records per frame, live count, bounds culling, errors. `?n=32767` |
| `state.html` | `MI_STATE` and blending by material (opaque, masked, transparent, add, custom), culling incl. back faces only and double-sided, depth test/write/func, colour write, polygon offset decals; `DRAWABLE_SET_MI` |
| `order.html` | `DRAW_ORDER` (opaque channels, priorities, blend order and global blend order), the far-plane sky, `DRAW_LAYERS`, `VIEW_LAYERS`, `VISIBILITY`, per-layer stats, `DRAW_BOX` (culling, near-first priority), `DRAW_PARTS` (the near split: a ranked drawable drawn as its parts near the camera, ranked by their boxes, clipped by its draw range, its material swap, hidden, far, taken away, destroyed, a refused part), `OCC_*` (occlusion culling: an occluder hides a quad as `src/occlusion.js` does, `OCC_LIVE`, `OCC_DEAD`, the switch, the owner destroyed, a refused `OCC_CONFIG`) |
| `prims.html` | points with a per-point size and round sprites (`test_points.mat`), 1 px lines and line strips, GL point/line limits |
| `shade.html` | slot 30's texture dropped and its id given to one that can't be read: the core lets go of it (Filament stopped the game there) |
| `dynamic.html` | byte-range `MESH_DATA` on a 200,000-vertex mesh (4,096-vertex slices) and on indices, 500 `DRAW_RANGE` changes per frame |

```sh
python3 gfx/test/run.py --port 8950 --page instancing.html --profile /tmp/one-profile --shot /tmp/inst.png
```

`--profile` reuses one Chrome profile directory across runs (the caller deletes it); without it each run
makes and deletes its own.
## C2 pages (skinning, pre-warm, stats, lifecycle)

Each prints PASS/FAIL checks and its numbers, sets `window.__result`, and is run the same way with `--page`:

```sh
python3 gfx/test/run.py --port 8970 --page skin.html      --shot /tmp/skin.png       # SKIN_*: 15 checks, ?n=32 figures x 18 bones
python3 gfx/test/run.py --port 8970 --page shadow.html                                # SHADOW_CONFIG, DRAW_SHADOWS, shadow-multiplier receiving, shadow warm-up (#642 Medium), what is see-through or sorted by its box (#1070): 24 checks, ?n=400 casters
python3 gfx/test/run.py --port 8970 --page post.html                                  # POST_CONFIG: pass-through, Classic's grade, vignette, bloom, FXAA, off again, refusals (#642 Medium 2): 10 checks
python3 gfx/test/run.py --port 8970 --page prewarm.html   --query mode=sync          # MATERIAL_COMPILE: ?mode=async|sync, ?wait=N, ?dir=
python3 gfx/test/run.py --port 8970 --page prewarm.html   --query warm=1             # MATERIAL_WARM + the first-draw ledger (#642 D1): 12 checks
python3 gfx/test/run.py --port 8970 --page frame.html                                 # SgStats, fences, GPU time, frame policy + escape (G1): ?n=1200, ?work=1500
python3 gfx/test/run.py --port 8970 --page lifecycle.html                             # destroys, ?cycles=10000 churn, context loss
```

`run.py --profile DIR` reuses one Chrome profile (delete it yourself afterwards); the runner disables the HTTP cache
so a reused profile never serves a stale page or core. `--chrome-arg=...` passes extra Chrome switches.
`common.js` holds the shared helpers (WebGL call counter, pixel reads through a 2D canvas, the report).

Cold shader compiles: Apple's Metal shader cache outlives Chrome profiles, so `prewarm.html` measures cold costs
only with materials no cache has seen: `SALT=$RANDOM OUT_DIR=$PWD/.cache/gfx/s1 gfx/build/05_prewarm_materials.sh`,
then `--query 'mode=sync&dir=../../.cache/gfx/s1'`. The committed set (`materials/prewarm/`) is unsalted.
`?warm=1` (#642 D1) warms B's 16 with `MATERIAL_WARM` (the core's warm draws) instead, with the extension hidden as on
the tablet, and checks the first-draw ledger (A's 8 cold first draws counted as un-warmed after `LOAD_PHASE` off, B's
16 not; a drawn pair skipped; a skinned warm of a material with no skinning variant refused, the core alive). It
prints the warmed and cold first frames' times; they are not checked (a cache may have seen the set).

## C2: textures, targets, views, readback, globals (`c2.html`)

`c2.html` checks, by reading pixels back and comparing numbers: every texture format with partial uploads, 2D
arrays, GPU mipmaps, samplers and the anisotropy cap; the web fast upload path (canvas / ImageBitmap straight into
the GL texture) against the bytes path, with timings; offscreen views (two-pass albedo + normals capture, MSAA,
half-float, mipmapped and one-shot targets, same-frame use); readback latency; globals: both routes reach the shader
(the texture route, `materials/c2_globals.mat`, and the uniform route through the game's own include,
`materials/c2_globals_u.mat`), the per-view override, change-only fan-out (GL buffer uploads counted: none on a frame
with nothing new or with only per-view slots changing, one per instance on a change), an instance made after a change,
and the fan-out's cost with 100, 500 and 2,000 instances; canvas resize. It prints one line per check and the timings. `?aa=0` creates the canvas
without MSAA, `?iter=N` sets the upload sample count.

```sh
python3 gfx/test/run.py --page c2.html --shot /tmp/c2.png       # (--port, --profile <dir> to reuse a Chrome profile)
```

## Malformed records and a dead core (`malformed.html`, #642)

Sends the core one malformed record of each kind that carries an offset, a count, a range, an index or an id (53
cases: meshes, mesh data, drawables, ranges, transforms, visibility, textures, parameters, instance sets, skins,
camera, packet framing) and checks each is refused with the expected error code while the core stays alive and a
reference quad keeps drawing. Two of the cases are the canyon crash's: an instance set destroyed, its bigger
replacement refused, the drawable drawn on; and a set moved to another material instance, destroyed, the old
instance drawn again (both aborted the pre-fix core: Filament's "use-after-free of Handle ... FTexture"). Last, a
forced trap (`sg_frame` handed a pointer past the module's memory: a real out-of-bounds read inside it) must leave
`gfx.dead` set, `onDead` called once, and no further call into the module. `INTERFACE.md` section 5 lists what the
core checks per record.

```sh
python3 gfx/test/run.py --port 8970 --page malformed.html
python3 gfx/test/run.py --port 8970 --page malformed.html --query core=../../.cache/gfx/prefix/skygfx.js   # another build
```

A debug core for tracing a fault to its source: `FIL_BUILD_TYPE=Debug gfx/build/03_core.sh` (Filament's debug tree,
`-O0 -g`, `-sASSERTIONS=2 -sSAFE_HEAP=1`; output in `.cache/gfx/core-debug/`, vendor/ untouched; `LINK_FLAGS=` sets
other Emscripten link settings). Load it with `?core=` on a test page, or copy it over `vendor/gfx/` for a game run
(and back: `git checkout vendor/gfx`). Its wasm has function names, so a Filament panic prints a named stack.

## Owned materials page (`materials/`): what is stale

The page runs the owned materials on stock Filament's web build, not on the core, and its bindings
(`materials/bind.js`) date from S1. Since then the materials changed under it, so **only the road materials
(`road_low*`) are still bound correctly**. Stale, not yet updated (#642):

- **Global slots.** `terrain_low*`, `street_low*`, `farfield_low` and `building_low*` read the frame-wide fog, sun,
  sky light, exposure, envLite and lean-sky values from the core's global slots (`SG_GLOBALS 1`,
  `gfx/materials/CONVENTIONS.md` "Global slots"): Filament's per-view material globals 0-2 plus the `gGlobals` array
  (slots 4-31), which the core sets. `bind.js` still sets them as per-instance parameters (`fogParams`, `lightParams`,
  `leanK` / `leanSky`), which these materials no longer declare, and binds no `gGlobals`.
- **Float halves for integer tables.** `layBits` (terrain, street) and `tFacU` (buildings) are now RGBA32F tables of
  16-bit halves (the core binds no RGBA32UI texture). `bind.js` still uploads them as RGBA32UI from the snapshot.
- **Not covered at all:** `building_low_dd`, `terrain_low_detail`, `farfield_low`, `sky_low`, `sky_lut`.

For those materials the check that counts is the game's own: `tools/test/parity.py` (src/gfx/LAYERS.md
"Testing a port").

## Owned materials check: roads (`materials/`, #642)

The street shader's markings (`layoutRoad|true`) are drawn by `road_low_marks` from a record table instead of the
game's ten per-vertex vec4. The page makes them from the exported snapshot's own data:

```sh
python3 gfx/test/materials/export_slice.py --port 8990          # snapshot (street, cruise, junction poses), about 60 s
python3 gfx/test/materials/tools/road_records.py                # records: snapshot/roads_<pose>.json + .bin.gz, 5 s
python3 gfx/test/materials/serve.py --port 8990                 # (--bind 0.0.0.0 for the tablet)
python3 gfx/test/materials/tools/road_parity.py                 # forms a, b, d against the game's programs, roads only and whole scene
python3 gfx/test/materials/tools/run_page.py --port 8990 --query bench=roads    # the cost bench on this machine
python3 gfx/test/materials/tools/shader_size.py --owned --only 'road_|layoutRoad' --vertex --game gfx/test/materials/snapshot/junction.json
```

Page switches: `?roads=a|b|d` adds the road draws (B: owned, markings in that form), `?layer=roads` draws only them,
`?bench=roads` is the cost mode (road layer only, top-down, K copies a frame with depth off, unpaced; the cost of one
copy is the slope between K and 2K). On the tablet the bench is one link,
`http://<this Mac's IP>:8990/gfx/test/materials/?bench=roads`; it shows DONE and POSTs its results to serve.py
(`gfx/test/materials/results/`).

## Globals bench (`bench_globals.html`, #642): what the texture route cost per pixel

A full-screen ground surface (`terrain_low`) and a full-screen building facade (`building_low`) drawn K times a frame,
depth test and write off, with (a) the texture route (`*_gtex`: slots 4-31 by `texelFetch`) and (b) the uniform route
(the game's outputs), the same source otherwise. K doubles until a frame takes 4 display periods (or `?kmax=`); each
measurement is N frames at K and N at 2K, N chosen for about `?secs=4` seconds; `?rounds=6` rounds alternate a and b.
Reported: ms per extra copy (median and min-max over rounds) per route and surface, the pictures of the two routes
compared (they should be identical). Hands-off: DONE screen, results POSTed to the server
(`gfx/test/materials/results/`).

```sh
python3 gfx/test/materials/serve.py --bench globals      # LAN, port 8080 (else 9000); prints the address to type
```

On the tablet type only `http://<this Mac's IP>:8080` (the root URL redirects to the bench). On this Mac:
`python3 gfx/test/materials/serve.py --bench globals --bind 127.0.0.1`, then open `http://127.0.0.1:8080`.


## Pixel-cost bench, Classic against New per surface (`bench_globals.html`, its default suite; #642)

The same page and method as the globals bench (`?suite=globals` runs that one). For each surface that fills the screen
at street level (facade, its cut-out / damage twin, tarmac with markings in two kinds of triangle, tarmac without,
pavement, layout ground, terrain, a town street's tarmac) one real triangle of the game's vertex data is extended over
the whole canvas and drawn K times a frame, depth and culling off, with (i) Classic's real program (the game's final
GLSL from the street-level snapshot, its captured uniform values and real textures, raw WebGL 2 on a second canvas as
three binds it, anisotropy capped at Low's 2) and (ii) each owned variant on the render core, rounds alternating.
Reported per row: ms per extra full-screen copy (median, min-max), against Classic, the picture against Classic (mean
absolute difference, share over 8/255), against the surface's own game output (`vsRef`: mean absolute difference,
largest, pixels differing: a candidate's exactness), coverage (pixels not discarded), the static counts
(`materials/measured/pixel_static.json`) and bytes per vertex (the bench's own layout: plain floats). Device state:
a fixed load (Classic's facade at a fixed K) runs first until its frame time is stable and at least `?warm=` seconds
(default 120: the tablet halves its speed after 90-120 s of load) have passed; it is measured again before and after
every surface, and each row says `cool` or `hot` (slower than 1.25x the first reading). Candidate rows (binding
options, other outputs): `materials/measured/pixel_variants.json`. `?only=`, `?variants=`, `?rounds=3`, `?secs=1`,
`?kmax=256`, `?warm=120`, `?scale=1` (canvas resolution against the device's pixels).

```sh
python3 gfx/test/materials/export_slice.py --port 9250 --poses eye     # the street-level snapshot (Classic, NYC Low), 30 s
python3 gfx/test/materials/tools/road_records.py                       # road records, 2 s
python3 gfx/test/materials/tools/bench_surfaces.py                     # snapshot/bench_eye.json: the triangles, 3 s
python3 gfx/test/materials/serve.py --bench pixels                     # LAN, port 8080 (else 9000): type http://<this Mac's IP>:8080/
python3 gfx/test/materials/serve.py --bench marks                      # the same, the two marked-road surfaces and their candidates only (about 4-5 min)
python3 gfx/test/materials/serve.py --bench facade                     # the facade and its cut-out twin with their candidates, plus the same wall with a plain code (facade_p) and at night (facade_n) (about 5 min)
python3 gfx/test/materials/serve.py --bench night                      # the facade at night: composed (facade_n), plain code (facade_pn), cut-out twin (facade_ddn); Classic, the game's outputs, the night candidates (about 4-5 min)
python3 gfx/test/materials/serve.py --bench composed                   # composed walls by day: code 85's upper floors (facade_u), code 72's base (facade_g72), code 69's parapet line (facade_t69), a plain code (facade_p); per-class outputs and the build-side cut into pieces (about 5 min)
python3 gfx/test/materials/serve.py --bench ground                     # the ground lean ladders (#642 ground lean): floor, terrain, layout ground, pavement, plain road, marked road; Classic, the game's output, then each surface's floor, lean and exact rows (materials/measured/pixel_lean.json, ?set=lean; baseline load: Classic's terrain, ?base=terrain) (about 6 min)
python3 gfx/test/materials/serve.py --bench lean                       # the lean facade (gfx/materials/facade_lean.mat): day and night samples of a glass-lobby wall (lean_g85), a rusticated base (lean_g72), a shopfront (lean_g66) and a plain wall (lean_p); Classic, the game's output for that wall, the lean ladder; about 6 min (3.6 on this Mac). Composed walls are drawn as the build side's cut into plain pieces, one mesh; the baked array atlas is made on the page from the game's atlas (?leangrid=N: also cut every N bays / floors)
python3 gfx/test/materials/export_slice.py --hangar --port 9260         # the hangar's snapshot (#642 hangar pixel cost: Classic at Low, no flight, the empty hangar from (14, 7, 16) on (0, 3, -6); env_floor and env_clad), 30 s
python3 gfx/test/materials/tools/bench_surfaces.py --pose hangar       # snapshot/bench_hangar.json: hangar_floor, hangar_wall (gitignored, like every snapshot: made on this Mac before the tablet run)
python3 gfx/test/materials/serve.py --bench hangar                     # the hangar's floor and wall cladding (?pose=hangar): the constant-colour floor, Classic's Low programs, hangar_low_floor / hangar_low; baseline load Classic's wall; warm capped at 90 s (?warmmax=90): under 4 min (2 on this Mac)
python3 gfx/test/materials/export_slice.py --vehicle Kestrel --port 9262    # the player's vehicle (#642 vehicle lean): the hangar, that design, every mesh drawn by itself (Classic, Low), 40 s
python3 gfx/test/materials/tools/bench_surfaces.py --pose vehicle      # snapshot/bench_vehicle.json: a liveried skin (number + stripes), a plain part, an unliveried skin, the canopy, a metal part; each by day (_d: the street snapshot's lights) and in the hangar's
python3 gfx/test/materials/serve.py --bench vehicle                    # (?pose=vehicle&set=vehicle, materials/measured/pixel_vehicle.json) Classic, the game's output, today's program per layer count (vehicle_low_l1/_l2/_l4), gfx/materials/vehicle_lean.mat's ladder; the paint atlas row's bake made on the page (bench_pixels.js vehAtlas); about 6 min
python3 gfx/test/materials/tools/vehicle_takeapart.py                  # vehicle_low_l8's blocks compiled out one at a time: what each costs statically
python3 tools/gfx/facade_codes.py --out DIR                            # which facade codes the merged walls show at the diagnostics' poses, the composed path's classes, the cut's triangle growth (Classic, deterministic)
python3 gfx/test/materials/export_slice.py --port 9261 --poses eye --hour 22 --out snapshot_night   # (the night uniforms, then:)
python3 gfx/test/materials/tools/night_uniforms.py                     # materials/measured/night_22h.json: the game's facade uniforms at 22 h, laid over the day sample by the night samples
python3 gfx/test/materials/tools/run_page.py --port 9250 --path gfx/test/bench_globals.html --query warm=10   # on this Mac (serve.py --port 9250)
python3 gfx/test/materials/tools/shader_size.py --owned --vertex --bench gfx/test/materials/snapshot/bench_eye.json   # the static counts
```
