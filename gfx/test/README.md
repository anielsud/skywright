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
| `order.html` | `DRAW_ORDER` (opaque channels, priorities, blend order and global blend order), the far-plane sky, `DRAW_LAYERS`, `VIEW_LAYERS`, `VISIBILITY`, per-layer stats |
| `prims.html` | points with a per-point size and round sprites (`test_points.mat`), 1 px lines and line strips, GL point/line limits |
| `dynamic.html` | byte-range `MESH_DATA` on a 200,000-vertex mesh (4,096-vertex slices) and on indices, 500 `DRAW_RANGE` changes per frame |

```sh
python3 gfx/test/run.py --port 8950 --page instancing.html --profile /tmp/one-profile --shot /tmp/inst.png
```

`--profile` reuses one Chrome profile directory across runs (the caller deletes it); without it each run
makes and deletes its own.
