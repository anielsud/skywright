# Filament spike (#640)

One exported slice of NYC at Low (buildings + ground, a street pose and a cruise pose) drawn two ways with the
same geometry, camera path and canvas, and measured:

- **A**: the game's own shader programs in three r170: the final GLSL each program had in the game, replayed
  with `RawShaderMaterial` and the uniform values each draw had, on the game's own vertex buffers.
- **B**: Filament 1.82.0 (web build, WebAssembly + WebGL 2) with those same programs translated mechanically
  into unlit Filament materials (`build_materials.py`).

Nothing here is used by the game: no `src/` change; `sw.js` precaches only its fixed `FILES` list and the launch
download covers `assets/` and `tex/` only (`tools/manifest.py` `DIRS`).

## Run it

```sh
sh spikes/filament/fetch_filament.sh            # filament.js/.wasm -> vendor/, matc -> .bin/ (gitignored)
python3 spikes/filament/export_slice.py          # starts the game headless once, NYC Low, both poses -> snapshot/ (~38 MB, gitignored)
python3 spikes/filament/build_materials.py       # snapshot programs -> materials/*.mat -> build/*.filamat
python3 spikes/filament/serve.py --bind 0.0.0.0  # then open http://<this Mac>:8900/spikes/filament/ on the tablet
```

The page needs no input: it runs street then cruise, each A, B, A (480 frames each, unpaced rAF, 30 warm-up
frames left out of the stats), shows a table, the screenshots next to the game's own frame and a DONE banner, and
POSTs everything to `serve.py`, which writes `results/<time>_<device>.json` plus PNGs. For debugging:
`?pose=street&runs=B&frames=60`. `tools/run_page.py` drives it in system Chrome from this machine.

`export_slice.py` and `build_materials.py` must be rerun together: the materials are keyed by the exact
program text in the snapshot.

## What it measures, per run

time to first presented frame (from before the context is made), compile (three: `renderer.compile()` + the
first `render()`; Filament: `createMaterial()` for each `.filamat` + the first `render()`: the JS API has no
`Material.compile()`), frame interval p50/p90/max, CPU time inside `render()` p50/p90, GL draw calls and triangles
of frame 0 and programs linked (counted by wrapping the same GL calls on both contexts), canvas size, DPR, the
WebGL renderer string, and a screenshot of frame 0 (the exported pose). Each run gets a fresh WebGL context;
the browser's shader cache is not: A2 reuses what A1 compiled.

## Where Filament's material model did not fit

Listed per material at the top of each `materials/*.mat` and in `materials/report.json`. In short:

- **Varyings**: every program has 7-15 vec4 of varyings; Filament allows 4 custom `variables`. View position,
  world position and fog were moved to the fragment (from Filament's interpolated world position: fog becomes
  per pixel), flat facade data is re-fetched per pixel. The road programs (`layoutRoad*`) pass 10 vec4 of
  per-vertex road data (`aM0`-`aM9`, varying within triangles) and cannot be expressed: in B `vM3`-`vM9` are 0.
- **No flat / integer variables**: flat floats are interpolated (exact only where the 3 vertices agree).
- **JS API parameters**: only bool, float1-4, mat3, mat4 and textures. Uniform arrays (`uRect[64]`, `uCP[64]`,
  `layBits[16]`, `tubeA/B[24]`, `rockBand[10]`) become data textures read with `texelFetch`; int/uint uniforms
  become floats.
- **Instancing**: no per-instance attributes and no `InstanceBuffer` in the JS API: instance matrices and
  per-instance attributes come from a data texture indexed by `getInstanceIndex()`; those renderables are not
  culled (in A too, for parity).
- **Vertex attributes**: fixed slots (position, custom0-7, color, uv0, uv1); 4-byte alignment per vertex, so
  BYTE3/SHORT3/UBYTE attributes are copied out padded; disabled (constant) attributes are expanded per vertex.
- **Colour pipeline**: post-processing off (no tone mapping, grading, dithering, FXAA); the programs' own
  tone mapping, sRGB encoding and fog are kept and written as the unlit `baseColor`. MSAA is the canvas's own (4x)
  in both. The clear colour is sRGB-encoded by hand (three does it for `gl.clearColor`).
- **Precision**: every parameter and variable declared `highp` (the game's programs are highp throughout).
