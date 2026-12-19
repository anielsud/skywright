# Porting a layer to the render core

Plan: #642. The core and its packet format are described in [`gfx/INTERFACE.md`](../../gfx/INTERFACE.md). This
page covers the game's side: how one layer's drawing moves from three to the core while Classic keeps working.

## How it runs

- **Settings > Developer > Renderer** picks Classic or New. The choice is read once, at load ([`mode.js`](mode.js)).
- **New mode.** `core.init` takes the canvas's one WebGL 2 context. Then it dynamically imports
  [`coreLoop.js`](coreLoop.js), which loads [`gfx.js`](gfx.js) and `vendor/gfx/skygfx.wasm`. Classic never
  fetches these: the hangar browser job checks it (`renderer Classic: fetched no render core`).
- **Each drawn frame.** `core.frame(camera, globals)` runs where Classic calls `renderer.render` / `post.render`
  (in the hangar, a flight and the wind tunnel). `coreLoop.js` writes these into the frame's single packet:
  - viewport (on resize);
  - camera (three's `matrixWorld` and `projectionMatrix`, with the camera's own near and far);
  - clear colour (the scene's background, else its fog colour, sRGB-encoded);
  - then every live layer's per-frame records.
  
  Then it sends the packet (`sg_frame`) and keeps the core's stats.
- **The registry** is [`layers.js`](layers.js). Each layer is one module under [`layers/`](layers/) that calls
  `registerLayer`, plus one import line in [`layers/index.js`](layers/index.js).

## A layer module

```js
import { registerLayer, ORDER, BITS } from '../layers.js';
registerLayer({
  id: 'world.terrain',            // the Classic owner name (see "Names" below)
  views: ['flight'],              // or 'hangar', 'tunnel'
  order: ORDER.ground,            // default draw order for its drawables
  bits: BITS.world,               // default layer bits
  async create(ctx) {             // once per flight; may await
    const mat = await ctx.material('terrain_low');        // <materialDir>/terrain_low.filamat, shared
    const mi = ctx.instance(mat); ctx.gfx.setParam(mi, 'tint', 'float4', [1, 1, 1, 1]);
    const mesh = ctx.mesh({ ...layout, buffers, indices, aabb });   // arrays from the build side
    ctx.drawable({ mesh, mi, transform });
  },
  update(ctx, { camera, globals, n }) { /* per-frame records: ctx.gfx.xformList / visibility / drawRange / setParam */ },
  dispose(ctx) { /* only what it did not make through ctx: ctx's meshes, instances, textures and drawables are destroyed for it, users first */ },
});
```

- **Ids.** The core needs caller-chosen dense ids, one space per type. `gfx.js` hands them out from a free list,
  and every layer allocates through it (`ctx.mesh`, `ctx.instance`, `ctx.texture`, `ctx.drawable`, `ctx.instances`). That keeps the
  ids dense across layers and records what each layer owns. Never invent ids yourself. Contiguous blocks for tile
  blobs (INTERFACE.md section 9) are not in `gfx.js` yet.
- **Materials.** `ctx.material(name, dir?)` fetches `<dir>/<name>.filamat` once and shares it between layers. It
  is destroyed when its last user goes. The directories are set in `layers.js`:
  - the default, `Layers`' `materialDir` (`MATERIAL_DIR`), is the owned materials (`gfx/materials/*.mat`, baked
    into `assets/gfx/materials/`, #642 S1);
  - `TEST_MATERIAL_DIR` is the core's test materials (`gfx/test/materials/`), for development aids only.
  
  `gfx/` is not in the Android shell's bundled copy (`native/scripts/sync-www.mjs` copies `src`, `vendor`, `tex`
  and `assets`), so a layer on a test material draws nothing in the offline fallback app.
- **The packet.** Everything a layer sends goes through `ctx.gfx` and is appended to the one frame packet:
  - Creation records written in `create` (even after an `await`) go out with the next frame.
  - Per-frame records belong in `update`, which runs after the camera and clear records and before the send.
  - Per-frame records are absolute state (transforms, visibility, draw ranges), never deltas. That is INTERFACE.md
    section 11's rule for the native bridge.
- **Lifecycle.** Layers are made when a flight starts, from `globals.flight`, which is main.js's `F`. In the hangar
  and the tunnel there is no `F`, so they are made per scene instead. When the flight ends or the scene changes,
  the layers are disposed. A layer whose `create` throws is marked `failed`, logged as a console error, and skipped.
  `Layers.report()` lists every layer's state.
- **Order.** `ORDER` maps the game's draw order (`src/drawOrder.js`, main.js `setOpaqueSort`) to core channels
  (`channel * 8 + priority`, lower draws first):

  | Group | Value | Covers |
  |---|---|---|
  | `world` | 8 | the opaque world (renderOrder 0: buildings, trees, vehicles) |
  | `water` | 16 | `WATER_ORDER` |
  | `ground` | 24 | `LATE`: terrain, roads, layout surfaces |
  | `ordered` | 32..39 | anything with its own renderOrder |
  | `transparent` | 40 | |
  | `sky` | 56 | renderOrder 1e4 |
  | `overlay` | 63 | |

  `orderOf3(renderOrder)` converts a three `renderOrder`.
- **Bits.** `BITS` (world, cockpit, hud, debug) are coarse classes for the view's layer mask. They are not used for
  visibility. `Layers.show(id, on)` hides or shows all of a layer's drawables, using the core's visibility.

## Names

A layer's `id` is the name Classic's tools already use for the same objects. That is the scene's or the World
group's top-level object, named the way Settings > Measure graphics speed names it (`gpuBench.js` `ownerLabels`):

- `world.<key>` for a World property (`world.terrain`, `world.roadGroup`, `world.layout.group`, `world.water`,
  `world.sky`, ...);
- `F.<key>` for a flight property (`F.ac.root`, `F.traffic.group`, ...);
- else the object's `.name`.

`parity.py` lists every Classic owner name in its summary (`owners`). Unnamed owners show as `misc_<type>`, and
several can share that name. Give such an object a `.name` (or hold it in a World property) before porting it, so
the port has a name to match.

## Splitting a module

1. **Build side.** This is the data: positions, attributes, indices, instance lists, per-object constants. It is
   plain arrays, often from a worker, and has no three objects and no core calls. It stays shared by both modes.
   Where a builder uses three as a maths and geometry toolkit (vehicle parts, cockpits, props:
   #642 principle 4), it may keep `BufferGeometry` and the maths classes. The draw side reads the arrays out of
   them.
2. **Classic draw side.** This is today's three objects, unchanged, and still what Classic draws.
3. **New draw side.** This is the layer module, which hands the build side's arrays to the core. Lay out the
   vertex slots the material family declares (INTERFACE.md section 4: 4-byte alignment and padding happen on the
   build side). At most 5 values may pass from vertex to pixel stage. Per-object constants go in data textures.

Where three objects may remain in New mode:

- the CPU-side objects the game logic reads, such as the vehicle's part tree, collision, picking and LOD
  bookkeeping;
- matrices it updates (`core.frame` still updates the scene's world matrices first, as three's render did).

Do not mirror a scene graph into the core. Submit the transforms that change, from the module that owns them.

## What New mode currently skips or stubs

PR #643 has the full inventory. What a port is likely to meet:

- **`onBeforeRender` hooks and `LOD.update`.** three ran these during a draw, and in New mode nothing runs them.
  Examples: nav lights, plane FX, bridge detail, cloud camera, far-field cull, `farLod`, `DetailLOD`. The port calls
  that work from its `update` instead.
- **The sky.** The sky table (sky.js) is not baked: its bake draws nothing and its read-back throws. So the fog,
  clear and hemisphere colours are a fixed day estimate with no change over the day. That stays until P5.
- **Globals** (sun, fog, sky light, exposure, envLite) are global slots, written once per frame by
  [`layers/frameGlobals.js`](layers/frameGlobals.js) (`frame.globals`, a layer with no drawables). A material reads them
  with `SG_GLOBALS` (`gfx/materials/CONVENTIONS.md` "Global slots"); do not pass frame-wide values per instance.
- **Shader warm-up, the program pool, `compileAsync`.** These are skipped. Material pre-warm (`MATERIAL_COMPILE`)
  is SPEC (D1).
- **GPU time and pacing fences.** These are not reported yet. `core.gpuMs` and `core.fence` in `mode.js` are the
  marked hook. `flight_perf`'s `calls_p50` / `tris_k_p50` come from the core's own counts: what it submitted,
  before Filament's frustum culling. `render_p50` is the time `core.frame` takes.
- **Thumbnails** keep their own three renderer (X1).

## Testing a port

```sh
python3 tools/test/parity.py poses.json --layers world.terrain --out /tmp/parity-terrain
```

- **Poses** use `goto.py`'s format (default tier here: Low).
- **The two shots.** Each pose is shot twice, once in Classic and once in New, with only the named layers shown,
  at the same canvas size, time and weather.
- **The sky** is pinned to one colour in both modes (`--sky`), so the fixed stand-in does not fail a port.
- **Output:** both pictures, a difference picture, the mean absolute difference and the share of pixels more than
  8/255 apart. It passes or fails against `--max-mad` / `--max-over`.
- **Noise floor.** Run `--b classic` to compare Classic against Classic. Streaming and moving objects make some
  layers noisy, so set the thresholds above that floor.
- **New-only layer** (a development aid). Export `classic(THREE, F)` from its module and list it in `parity.py`'s
  `CLASSIC_SIDES`, as `dev.grid` does. Its Classic stand-in is then added for the comparison.

The hangar browser job (`tools/test/jobs.py hangar`) ends with a short New-mode run. It boots, waits for the core,
flies 3 s and fails on any uncaught error, console error or core error event. Run it after touching anything here.

## The demonstration layer

[`layers/devGrid.js`](layers/devGrid.js) (`dev.grid`) is a 400 m grid with axes at the flight's start, drawn with
the core's test material. It is a development aid: New mode draws it in every flight, and Classic only inside
`parity.py`. It is the smallest example of all of the above.

## Lessons from the ground port (#642 P1)

The ground layers ([`terrain.js`](layers/terrain.js): `world.terrain`, `world.patch`, `world.detail`;
[`tiles.js`](layers/tiles.js): `world.tiles.group`; [`farfield.js`](layers/farfield.js): `farfield`) and their shared
[`groundKit.js`](layers/groundKit.js). Patterns that worked:

- **Uniform values from the same objects Classic reads.** A three material's `userData.U`, `shaders.js` `FOG` / `TUBES` /
  `LEAN_U`, `Layout.U`: the draw side reads them each frame and sends a parameter only when its value changed
  (`kit.set`). Both modes then see the same values with no copy to keep in step. `gfx/test/materials/bind.js` has the
  uniform-to-parameter names per family.
- **Build-side state the game mutates in place** (World's core chunks, patch and detail: `updatePatch` rewrites their
  arrays; the layout's `trimCore` rewrites a chunk's index and draw range; `cover` sets `layers.mask = 0`): keep the
  World's own `BufferGeometry` as the data, upload an attribute again when its `version` moved (`needsUpdate`), mirror
  `drawRange` with `DRAW_RANGE` and `visible` / `layers.mask` with `VISIBILITY`. These objects are World-owned and few;
  never walk a scene graph for this.
- **Streamed things in New mode make no three objects** (`tiles.js`, `farfield.js` check `CLASSIC` from `mode.js`): the
  build side leaves its arrays on its record (`tile.draw`, `far.draw`), the draw side uploads them and sets the field to
  null, so nothing keeps a CPU copy for drawing. Subscribe to the build side's own notes (`TerrainTiles.onTile`) and
  check for replacements it does not note (a tile rebuilt at another detail replaces the old one silently).
- **`onBeforeRender` work** is called from `update` (the far field's `cull(camera, part)` -> `DRAW_RANGE`); the layout's
  `cover` of a mesh that is no longer a three object is the same test (`Layout.drawnOver`) when `maskVer` moves.
- **Textures from three objects**: `kit.tex(t)` uploads a `DataTexture`'s array or an `ImageBitmap` (web upload) once,
  and again when `t.version` moves; three's filters, wrap and anisotropy become sampler bits (`samplerOf`). Low caps
  anisotropy at `aniso.js` `LOW_ANISO`, as main.js caps three's (the null renderer reports 1, so don't read
  `anisoMax()` in New mode). A texture shared by several layers is the kit's, destroyed a task after the last layer
  goes (its users, the material instances, are destroyed after the layer's `dispose`).
- **Per-frame records are absolute state.** `Layers.show` writes visibility for the drawables made through
  `ctx.drawable`; a layer that also sets visibility itself must send it every frame (one `VISIBILITY` record for all its
  drawables), not only on change, or a cached "unchanged" hides a `show` behind it.
- **Stats per sub-layer**: `BITS.ground` / `tiles` / `far` / `layout` (16..128) are stats classes on top of `world`; the
  core counts draws and triangles per bit (`stats.layerDraws`), and `gfx.statsConfig({ culled: true })` gives the
  after-culling counts (`layerVisible`), which is what Classic's `renderer.info` counts.

Traps:

- **Integer textures cannot be bound** (`MI_TEXTURE` refuses RGBA32UI): bit masks go as 16-bit halves in RGBA32F
  (`layout_cut.glsl`'s `layBits`).
- **The core binds no dummy** to a sampler that was never set: bind every sampler a material declares (a 1x1 white
  `DataTexture` will do).
- **parity.py and the sky table**: New mode has no sky table, so everything derived from it differs: the lite fog's ring
  (`FOG_RING`) and envLite's horizon and zenith (`World.atmo`), not only the fog colour. parity.py now pins them all to
  `--sky` in both modes. It also no longer forces a kept owner visible (the game hides the detail patch from high up).
- **NYC's ground at Low is mostly the layout's**: inside drawn layout chunks the core terrain, patch and detail are cut or
  hidden, so poses in Manhattan show little of them; a pose high and far shows the core, the tiles and the far field.
