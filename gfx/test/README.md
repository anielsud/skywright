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
