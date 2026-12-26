# Writing a layer for the render core

Plan: #642. The core and its packet format are described in [`gfx/INTERFACE.md`](../../gfx/INTERFACE.md). This
page covers the game's side: how one layer of the game is drawn. ("Classic" here and in the layers' comments is the three.js
renderer the game had until 2026-12-21; [`STATUS.md`](STATUS.md).)

## How it runs

- **At load**, `core.init` ([`mode.js`](mode.js)) takes the canvas's one WebGL 2 context. Then it dynamically imports
  [`coreLoop.js`](coreLoop.js), which loads [`gfx.js`](gfx.js) and `vendor/gfx/skygfx.wasm`.
- **Each drawn frame.** `core.frame(camera, globals)` runs
  (in the hangar, a flight and the wind tunnel). `coreLoop.js` writes these into the frame's single packet:
  - viewport (on resize);
  - camera (three's `matrixWorld` and `projectionMatrix`, with the camera's own near and far);
  - clear colour (the scene's background, else its fog colour, sRGB-encoded);
  - then every live layer's per-frame records.
  
  Then it sends the packet (`sg_frame`) and keeps the core's stats.
- **The registry** is [`layers.js`](layers.js). Each layer is one module under [`layers/`](layers/) that calls
  `registerLayer`, plus one import line in [`layers/index.js`](layers/index.js).

## A layer drawn by C++ (the pen)

Every layer goes this way ([`game/ARCHITECTURE.md`](../../game/ARCHITECTURE.md), "Joining the game to the renderer"). The trees are the example:
[`kern/trees.h`](../../kern/trees.h), [`kern/canopy.h`](../../kern/canopy.h), [`layers/flora.js`](layers/flora.js).

The layer is a struct in C++ that is a `Kit` ([`kern/pen.h`](../../kern/pen.h)). It decides what is drawn, makes and drops the meshes, instances,
drawables and sets, and writes their records itself, on one tape a frame. The page keeps only what a browser must do:
fetch the materials, upload pictures, hand in the camera and the few numbers still kept in JavaScript, and send the tape on.

How to move one:

1. **Move the whole layer.** Its tables of ids, its keys for "has this changed", its lists: all in C++, and the JavaScript for them deleted in
   the same change, with the exports and the `*K.js` methods nobody calls any more. No list goes to the page to come back as calls.
2. **The struct**: `struct Trees : Kit`. An `xxNew`, a `frame` (`drawLine` calls it) that calls `begin()`, does the frame and calls `end()`, an `xxFree`.
   Everything goes through the Kit's own calls (`mesh`, `texture`, `mi`, `draw`, `set`, `show`, `drop`): what was made is on its lists, so hiding it
   between flights, dropping it all and starting again on a new renderer need no code of the layer's.
3. **Materials**: `mat[mat::veg_low]`, parameters `par::veg_low::x` (`kern/mats.h`, written by `gfx/build/warm_manifest.mjs`: run it after a material changes).
4. **The page's side**: `new Pen(ctx, E, p)` ([`pen.js`](pen.js)), `pen.mats({ name: id })`, then `ctx.line = show().line(DRAWN.kind, E, p, pen, ctx.def)`
   ([`showK.js`](../showK.js), [`kern/show.h`](../../kern/show.h)): its place in the list of what a frame draws, by the layers' order. Its `update` calls nothing: it writes
   what changed of its numbers (`line.v`) and says it is up (`line.go(on)`). Then one call, `showFrame`, writes every line's records on one tape. A new kind is a name in
   `DRAWN` and in `Drawn` (the same order) and a case in `drawLine`. `line.done` is what the page does after the frame with what came out of it (`line.out`); `line.end()` in `dispose`.
   What isn't a frame's (a mesh made, a picture come, a block gone) goes between `penBegin` and `pen.send()` as it happens, ahead of that tape.
   `layers.js` does the rest: held, taken back, dropped.
5. **What the layer reads** that already lives in the `game` module (the flight, the traffic, the ground, the light) is read there, not passed.

Traps:

- `begin()` resets the arena. Data given by address must lie still until the tape has gone: the list keeps what each line used (`Held`), and
  arguments the page put in the arena are copied before `begin()`.
- A drawable starts hidden: `show(d, true)`. Send only what changes: keep the last value and compare.
- The pen is dropped before the layer's `dispose`, and `dispose` frees the struct. If something other than the layer owns the struct, it must
  outlive the layer (`farCanopy.js` `hold`, `let`; with meshes that outlive the layer too, and a World's module, `src/lastingK.js`).
- A mesh whose data comes later or in pieces is a `shell` that `fill` writes into; it isn't on the Kit's lists, so its layer drops it (`scrap`).
- A set holds at most 32,767 instances (`MOST`).

Tests: a Node suite that runs the C++ against [`tools/test/tapecore.js`](../../tools/test/tapecore.js) `TapeCore`, which applies the tape as the real core does and lists what
the core would refuse in `.bad`. Check that `.bad` is empty, that what is shown is what the old layer showed, that a second frame with nothing
changed writes nothing, and that `.left()` is empty after a drop. Then pictures before and after, at Low and at Ultra.

## A layer module

```js
import { registerLayer, ORDER, BITS } from '../layers.js';
registerLayer({
  id: 'world.terrain',            // the owner's name (see "Names" below)
  views: ['flight'],              // or 'hangar', 'tunnel'
  order: ORDER.ground,            // default draw order for its drawables
  bits: BITS.world,               // default layer bits
  life: 'world',                  // static scenery: kept for the World's life, not the flight's ("World-lived layers" below)
  async create(ctx) {             // once per flight ('world': once per World); may await
    const mat = await ctx.material('terrain_low');        // <materialDir>/terrain_low.filamat, shared
    const mi = ctx.instance(mat); ctx.gfx.setParam(mi, 'tint', 'float4', [1, 1, 1, 1]);
    const mesh = ctx.mesh({ ...layout, buffers, indices, aabb });   // arrays from the build side
    ctx.drawable({ mesh, mi, transform });
  },
  update(ctx, { camera, globals, n }) { /* per-frame records: ctx.gfx.xformList / visibility / drawRange / setParam.
                                           Drawn frames only (G1): not run on a page frame the core will not draw, so
                                           catch up from the game's state, never count on seeing every page frame */ },
  // stream(ctx, frame) { ... }   optional: every page frame, drawn or not, before update: uploads on a budget a frame
  //                              (buildings.js), so they keep their pace while the GPU is behind
  // resume(ctx) { ... }          optional, 'world' only: taken back by the next flight on its World (ctx.flight is that flight)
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
  and the tunnel there is no `F`, so they are made per scene instead (in the hangar `globals.hangar`, `ctx.hangar`, is
  main.js's Hangar; it draws on demand, so its layers update only on the frames it draws). When the flight ends or the scene changes,
  the layers are disposed, except a World-lived layer whose World is kept (below). A layer whose `create` throws is marked
  `failed`, logged as a console error, and skipped. `Layers.report()` lists every layer's state.
- **World-lived layers (`life: 'world'`, #642 keep meshes).** A flight restarts many times on one World (Fly again, a
  respawn, a vehicle switch: main.js `kept`); the World (terrain, city, roads, layout, sites, flora, sky) stays, the
  flight is built again. A layer that draws only the World's static scenery declares `life: 'world'`, and `Layers` then
  keeps it whole, everything it made in the core included, for the World's life:
  - at the flight's end (the World kept) it is **held** in the World's holder (`Layers.held`, by layer id): its
    drawables hidden, nothing of it run (no `update`, no `stream`), between the flights (the hangar's frames of a restart);
  - the next flight on that World **takes it back**: `ctx.flight` and `ctx.scene` swapped, the drawables it wants shown
    shown again, `resume(ctx)` called if it has one (sites.js: the flight's scene looked in again). No `create`: nothing
    is uploaded again, no drawable made again, and its streaming carries on from where it was (tiles, layout chunks,
    city cells already in the core stay);
  - it is **disposed** when the World is (back in the hangar, another place, `World.disposed`), or when another World's
    flight starts.

  What makes this one mechanism and not a pattern per layer is `ctx.gfx`: each layer's own view of the core's API
  (`Layers.gxOf`, kept for the page), which remembers the visibility the layer last asked for each drawable and which
  drawables it has. Held, a visibility it sends is only noted and a drawable it makes starts hidden; taken back, what it
  wants shown is shown. The layer's own record of what it sent stays true, so a layer that sends only changes needs no
  reset. The view also counts what each layer sent (`Layers.sentReport()`: bytes of mesh and texture data, meshes,
  textures, drawables made, how often made and taken back): the hangar job's restart guard reads it. Hand `ctx.gfx` on as
  it is; a kit takes its `.raw` (groundKit.js: one kit per World, shared by its flights' layers).

  Only for a layer that reads the World alone. One that reads the flight (`F.ac`, `F.traffic`, the effects, the crew,
  peers, the HUD) stays per flight, as does `frame.globals` (its record of the global slots it sent: the hangar's frames
  write the same slots) and `post.flare`. A layer that captures the flight at create must take the new one in `resume`.
- **Letting go of the build side's arrays** (#642 keep meshes). A layer that has sent a geometry and keeps what it made
  for as long as that geometry lives (a World-lived layer, or a flight's layer for a geometry of that flight's own) calls
  `ctx.letGo(geometry)`: what the build side marked as nobody reads it again after upload (gpuFree.js `freeOnUpload`,
  or `freeOnUpload` in its userData) lets go of its arrays then (`coreSent`, bounds first), as three's upload does in Classic.
  A layer still being made when its flight ends is made again by the next flight from those arrays, so `letGo` waits
  until the layer is up. Today: the road tiles' ribbons, kerbs, bridges and tubes (roads.js, roadStructures.js), the
  moored boats and the stunt and water parks (sites.js), the rail chunks' positions and normals (towns.js; the index is
  kept for the layout clip), the parked planes' batches (airportArea.js), the street traffic's batch (traffic.js).
- **Send only what the core takes.** A record the core refuses is an error event and the object is not made, so a
  layer that sends one goes on without it (and every record on that id is refused after). Keep within the limits in
  `gfx/INTERFACE.md` section 5, e.g. at most `MAX_INSTANCES` (gfx.js, 32,767) instances per set: split more over
  drawables or draw fewer. If the core ever dies (a trap or a Filament abort), the record trail in its report
  (`core.dead.records`) names the layer that wrote each of the last 32 records (Layers tags them).
- **Order.** `ORDER` maps the game's draw order (`src/drawOrder.js`) to core channels
  (`channel * 8 + priority`, lower draws first):

  | Group | Value | Covers |
  |---|---|---|
  | `world` | 8 | the opaque world (renderOrder 0: buildings, trees, vehicles) |
  | `water` | 16 | `WATER_ORDER` |
  | `ground` | 24 | `LATE`: terrain, roads, layout surfaces |
  | `ordered` | 32..39 | anything with its own renderOrder |
  | `transparent` | 40 | |
  | `sky` | 47 | renderOrder 1e4: the last opaque draw of channel 5, which blended draws share (see "The sky" below) |
  | `overlay` | 63 | |

  `orderOf3(renderOrder)` converts a three `renderOrder`.
- **Bits.** `BITS` are the drawable's layer bits (8 in Filament: the view draws `drawable.layers & view.layers`). They
  are not used for visibility: `Layers.show(id, on)` hides or shows all of a layer's drawables, using the core's
  visibility. Who uses which (checked by the #642 sweep, `src/gfx/STATUS.md`): 2 and 4 have no drawable today; no two
  uses collide:

  | Bit | Name | Use |
  |---|---|---|
  | 1 | `world` | every drawn layer |
  | 2, 4 | `cockpit`, `hud` | free: no layer uses them (the HUD port's when it comes) |
  | 8 | `debug` | `dev.grid` only |
  | 16 | `ground` | stats class: the ground's layers (terrain, patch, detail, tiles, far field, the layout) |
  | 32 | `city` | stats class: the buildings; also the tree impostor capture's offscreen views at load, 5 km down (layers/notes/flora.md) |
  | 64, 128 | `offscreenHigh`, `offscreen` | offscreen bake passes only; view 1 (the screen) never draws them (coreLoop.js). `offscreen` also carries the hangar's and tunnel's pictures (`pictures`, layers/notes/hangar.md), never alongside the sky's bake (flight only) |

  A stats class sits on top of `world`: the core counts draws and triangles per bit (`stats.layerDraws` /
  `layerTriangles`; `gfx.statsConfig({ culled: true })` adds the after-culling counts), so a port's figures can be
  read per family. A later port shares a stats bit, or takes one over for a measurement; it never reuses an
  offscreen bit (view 1 would not draw it).

- **Big draws: give the core pieces, not more drawables** (#642 cull2). A drawable is drawn whole if its box touches the
  frustum: 42% of New's triangles at NYC Low were outside it (`tools/gfx/vertcount.py`). A mesh drawn as one big draw
  (a chunk, a tile, a group) sends its pieces once: `gfx.drawParts(id, parts, 0, { cull: true, gap })` (index ranges
  with world boxes, `src/gfx/layers/pieces.js`: `pieces()` reorders a range's triangles by ground square in Z order,
  `runs()` cuts an index whose order means something (draw ranges by class or facing) without moving it). An instanced
  set sends blocks of its records: `gfx.instanceBlocks(set, blocks, far)` before its `instanceData`. The core culls them
  every frame and joins neighbours (INTERFACE.md "Cull pieces", "Instance blocks"): no per-frame JavaScript. Piece size
  from the counts, at the knee of vertices saved against draws added (about half of the core's frame is per visible
  draw): 125 m squares a fine layout chunk, 250 m a block or a road tile, 64 m roof furniture.

## A layer set up in C++ (`drawn`)

What a layer needs before it can draw is asked for, kept and given back in C++ (`kern/stage.h`: the design is at its top), the same on the website
and in the app. The sky, the clouds, the weather, the flare, the effects, the flash, the screen's passes, the soft shadow, the HUD, the landing
lights, the far land, the far canopy and the trees are made there altogether (the trees' photos and their baked shadow are still handed over by the page); the other layers ask it for their materials (`ctx.material`). To set a layer up there:

1. its struct (a `Kit`, `kern/pen.h`) makes its own meshes, textures and instances in its first frame, and is a line of the frame (`kern/show.h`);
2. `kern/setup.h`: a line in `PLANS`, what it takes at this quality in `takes`, how it is made in `layerNew`, what it allocated itself in `layerEnd`;
3. on the page `drawn(id, { of, feed })` (`src/gfx/stageK.js`) in place of `registerLayer`: `of` says what it is of (addresses), `feed` writes a frame's
   numbers. A picture is a line in `stage.h` `PICT`; one the page paints itself has no place there.

## Warm-up: declare every output (OUTPUTS)

Under Chrome a GL program is linked only at its first real draw, and `Material::compile` does not prevent that (on
the tablet the stall is 75-130 ms a program). So every output a layer can ever draw is declared up front and drawn
once behind the loading screen (#642 D1). **A new layer adds one constant next to its `registerLayer` call:**

```js
export const OUTPUTS = {
  'world.thing': ['struct_low', 'lamp_pts_low'],                         // outputs it can draw (unskinned)
  'F.figures': [{ output: 'crew_low', variants: ['plain', 'skinned'] }], // skinned drawables too
  'world.place': [{ output: 'road_low', maps: ['nyc'] }],                // only on these maps (tiers: [...] the same)
  'world.water': [{ output: 'water_low_reef', needs: ['reef'] }],         // only when the flight's facts hold ('!x': not x)
};
```

then runs `node gfx/build/warm_manifest.mjs` and `kern/build.sh game`, and commits what they write (`warm.json`, `kern/outputs.h`, `kern/quality.h`, the module).
The same after a change to the tables of `src/gfx/quality.js`. That is all.

- **Static data.** The constant is read from the source text, never by running the module: plain strings, arrays and
  objects only. List every output any state can switch to (day and night, damage, fades, lamps, each vehicle), not just
  what one flight uses. `variants` are what makes a distinct program in the core: `plain`, and `skinned` for a drawable
  with a skin (only for outputs whose `.mat` keeps the skinning variant, e.g. `crew_low`; the tool refuses the rest).
  Blending, culling, depth state, instancing and the vertex layout make no new program. `warm: false` declares an
  output the layer obtains but only a diagnostic switch draws: allowed, not warmed.
- **The manifest.** `gfx/build/warm_manifest.mjs` reads every module's `OUTPUTS` with `gfx/materials/materials.json`
  and writes `warm.json`, which the tools and suites read, and the same as C++ (`kern/outputs.h`), which the game goes by. The Node suite `warmmanifest` fails if the file is stale, a declared output is not baked or a
  `skinned` output has no skinning variant, and lists baked outputs no layer declares (dead) and layer modules with no
  `OUTPUTS`.
- **Only what this flight can draw.** An entry's `maps`, `tiers` and `needs` say when it can be drawn; an output whose
  entry does not hold is not warmed, even when the layer obtains it (it stays declared: `ctx.material` allows every
  declared output). `needs` names facts of the flight, known when its layers are made (`layers.js` `warmFacts`: time
  of day and weather are fixed per World, the vehicle is built): the world's (`city`, `rock` bands, `reef`, `shore`,
  `falls`, `streams`, `rockveg`, `crowd`, `lamps` / `unlit` (the street lamps), `lights` (the night lights), `navnight`, `cover`, `rain`, `snow`) and the ones a layer
  module adds with `registerFacts((globals, add) => ...)`: vehicleShow.js `air`, `hud`, `streaks`, `boatfx`, `beams`,
  `spot` and `veh:<output>` (what the vehicle's own materials are drawn with, by show.h's choice), people.js
  `crew:<output>` (the pilot's outfit). A fact nobody states holds, so a mistyped need warms rather than skips. Decide
  a need from the code that picks the output, never from what one session drew; the session in the PR that adds a
  need must show the ledger at 0 on every map it changes. The hangar and the tunnel show any design: no vehicle needs
  there.
- **At the loading screen.** When a view's layers are made, the Stage (`kern/stage.h` `view`) loads every output their entries list that can
  be drawn here, keeps it for the page's life, and sends the core one `MATERIAL_WARM` (gfx/core/warm.inl: a zero-area
  triangle per (output, variant), 4 a drawn frame). The flight's loading screen waits on it ("Getting the paint ready…
  (n of N)"), the boot splash for the hangar, and the tunnel's "Opening the wind tunnel…" screen for the tunnel's (main.js
  `openTunnel`: `settle`). A vehicle switch is a restart of the flight: its loading screen warms what the new vehicle
  adds.
- **Enforced.** `ctx.material` refuses an output its layer did not declare: on localhost it throws (the layer fails,
  which the jobs report); elsewhere it logs an error and warm-draws it on the spot.
- **Checked.** The core keeps a first-draw ledger: every (material, variant) a shown drawable is first drawn with is
  recorded once; first drawn while the loading phase is on (`gfxCore.loading`) it counts as warmed, after it with no
  warm draw before it is counted (`gfx.warmInfo().unwarmed`, named by `Layers.warmReport()`). The hangar job's New
  step fails unless that count is 0 after the hangar, a flight with its effects and the hangar again, and no layer
  took the compatibility path below.
- **Compatibility.** A layer module with no `OUTPUTS` still works: whatever it obtains is warm-drawn (unskinned) as it
  arrives. Obtained during loading, nothing stalls; obtained later, the ledger shows it. The hangar job lists it and
  fails until it declares.
- Do not warm-draw in a layer (degenerate triangles, drawables shown for a few frames): the warm-up does it once.
- **Above Low (#642 Medium):** nothing to declare for shadows. On a flight whose tier has the sun's shadow map
  (`src/gfx/quality.js`), `ctx.material(name)` hands the layer `name`'s shadow twin (`<name>_sh`, warm.json `shadow`) where
  one is baked, and Layers warms the twin's shadowed program instead; the drawables of a caster layer (quality.js
  `CASTERS`, or `ctx.drawable({ cast: true })`) cast, and Layers warms their outputs' depth programs too. Low: none of it.

## Names

A layer's `id` is the name of the object it draws: the scene's or the World group's top-level object, as `src/ownerLabels.js`
names it:

- `world.<key>` for a World property (`world.terrain`, `world.roadGroup`, `world.layout.group`, `world.water`,
  `world.sky`, ...);
- `F.<key>` for a flight property (`F.ac.root`, `F.traffic.group`, ...);
- else the object's `.name`.

`python3 tools/gfx/readiness.py` lists the drawn objects no layer covers (`uncovered`). Unnamed owners show as `misc_<type>`:
give such an object a `.name` (or hold it in a World property) before drawing it.

## Splitting a module

1. **Build side.** This is the data: positions, attributes, indices, instance lists, per-object constants. It is
   plain arrays, often from a worker, and has no three objects and no core calls.
   Where a builder uses three as a maths and geometry toolkit (vehicle parts, cockpits, props:
   #642 principle 4), it may keep `BufferGeometry` and the maths classes. The draw side reads the arrays out of
   them.
2. **Draw side.** This is the layer module, which hands the build side's arrays to the core. Lay out the
   vertex slots the material family declares (INTERFACE.md section 4: 4-byte alignment and padding happen on the
   build side). At most 5 values may pass from vertex to pixel stage. Per-object constants go in data textures.

Where three objects may remain:

- the CPU-side objects the game logic reads, such as the vehicle's part tree, collision, picking and LOD
  bookkeeping;
- matrices it updates (`core.frame` still updates the scene's world matrices first, as three's render did).

Do not mirror a scene graph into the core. Submit the transforms that change, from the module that owns them.

## What a layer reads: looks and plain things

The game holds no shader text and no renderer state. It says what to draw in two ways:

- **A material states its look** ([`src/matLook.js`](../matLook.js)). `setLook(material, key, U, traits)`: `key` names the
  look (two materials with one key can share a draw), `U` holds its live numbers (`{ name: { value } }`), and the traits
  say what kind it is: `skin`, `livery`, `heat`, `cabin`, `relief`, `nav`, `tint` and so on. A layer picks its core
  material from `lookOf(material)` and reads the numbers with `lookU(material)`. three's `material.clone()` does not copy
  a look: use `copyLook(to, from)`.
- **A flight's scene is a `Stage`** (`src/place.js`): lists of things in world coordinates. What is added with `add` has its
  matrix made once; what moves after that is added with `addMoving`, or it stays where it was drawn first.
- **What moves as one thing is plain numbers**, not an object in three's scene: the sky, the clouds and decks, rain and
  snow, the cloud sea, the sonic effects, a wake, the streaks, the landing beams and spot, the sun's and the sky's light
  (`world.sun`, `world.hemi`). Each has `visible` and its few values; if it writes arrays, `ver` counts the writes. New
  things of this kind should be the same: don't make a `THREE.Mesh` that nothing in three draws.

## What three used to do in a draw

- **`onBeforeRender` hooks and `LOD.update`.** Nothing runs them. A layer calls that work (nav lights, plane FX, bridge detail,
  `farLod`, `DetailLOD`) from its `update`.
- **The sky.** Ported (P5a, `world.sky`, [notes](layers/notes/sky.md)): the fog, clear and envLite colours are the
  real ones. Up high (space.js, from 5 km) the planet is in the dome.
- **Globals** (sun, fog, sky light, exposure, envLite) are global slots, written once per frame by
  [`layers/frameGlobals.js`](layers/frameGlobals.js) (`frame.globals`, a layer with no drawables). A material reads them
  with `SG_GLOBALS` (`gfx/materials/CONVENTIONS.md` "Global slots"); do not pass frame-wide values per instance.
- **Compiling ahead** is the core's own warm-up: "Warm-up" above.
- **GPU time and pacing fences.** These are not reported yet. `core.gpuMs` and `core.fence` in `mode.js` are the
  marked hook. `flight_perf`'s `calls_p50` / `tris_k_p50` come from the core's own counts: what it submitted,
  before Filament's frustum culling. `render_p50` is the time `core.frame` takes.

## Testing a layer

```sh
python3 tools/gfx/readiness.py --out DIR --tier ultra          # every state a player can reach: a picture, core errors, cold first draws
```

What [`tools/test/parity_layers/`](../../tools/test/parity_layers/) says of a layer (its README) is how `readiness.py` knows which
objects it covers. Look at the pictures; time it (tools/gfx/budget.py).

The hangar browser job (`tools/test/jobs.py hangar`) ends with a short run of its own. It boots, waits for the core,
flies 3 s and fails on any uncaught error, console error or core error event. Run it after touching anything here.

## The demonstration layer

[`layers/devGrid.js`](layers/devGrid.js) (`dev.grid`) is a 400 m grid with axes at the flight's start, drawn with
the core's test material. It is a development aid, off in play (#642 looks rest: it showed in every New flight): made and drawn
only once something shows it (`Layers.show('dev.grid', true)`). It is the smallest example of all of the above.

Where the core stands as a whole (the open faults, per-frame costs): [`STATUS.md`](STATUS.md).

## Port notes: one file per layer

What each port learned, and what it left undone, is in [`layers/notes/`](layers/notes/), one file per port:

- [`sky.md`](layers/notes/sky.md): `world.sky` (P5a): offscreen bake passes, device-domain geometry, draw order of
  blended draws, render-target rows, the atmosphere colours in New mode.
- [`ground.md`](layers/notes/ground.md): `world.terrain`, `world.patch`, `world.detail`, `world.tiles.group`,
  `farfield` (P1): uniform values from Classic's own objects, build-side state mutated in place, streamed records,
  textures, the global slots.
- [`buildings.md`](layers/notes/buildings.md): `world.towns.city` (P2, part): records instead of three objects, part
  of a Classic owner, shared vertices, vertex layout on the build side; and (P2b) `world.towns.city.far`, `.sky`,
  `.furn` and `farCity`: far cells in reserved index room, puts, the skyline, instanced roof furniture, the far city.

- [`water-clouds.md`](layers/notes/water-clouds.md): `world.water`, `world.clouds.mesh`, `world.deck`, `world.rain`,
  `world.snow`, `world.streams.group`, `world.falls.group` (P5b): blend order of blended layers, streamed layout water,
  a second copy of the sky table, testing animated layers.
- [`people.md`](layers/notes/people.md): `F.ac.crew`, `walker`, `world.crowd.group`, `world.crowd.fallers` (P7):
  skinned figures and their levels, flat values as a slot table, a tiled instanced crowd posed from a half-float
  texture, parity set-ups that pin real-time state (an exit, a crowd worked out mid-stream, crew springs).

- [`layout.md`](layers/notes/layout.md): `world.layout.group` (P3): a build side that streams and merges by itself (the
  sink), uniforms set in an `onBeforeCompile` hook, fades by instance swap, the road records in the worker, two
  programs per mesh picked per triangle on the build side (a dormant texel branch costs on the Adreno 619).
- [`vehicle.md`](layers/notes/vehicle.md): `F.ac.root` and every other vehicle built in the works: drawn by them (`kern/build/show.h`), and why its
  programs, levels and livery rules are what they are.

- [`traffic-airports.md`](layers/notes/traffic-airports.md): `traffic.cars`, `traffic.signals`, `airport.ground`,
  `airport.lights`, `world.papi`, `world.rabbit` (P8): a BatchedMesh as one instanced drawable per geometry, moving
  things pinned for a shot, unnamed Classic owners named by the parity prep, textures painted with `Math.random`. Drawn by C++ (`kern/things.h`).
- [`airport-area.md`](layers/notes/airport-area.md): `world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`,
  `world.airfield.signs`, `airport.nameBoard`, `airport.fence`, `traffic.birds`, `traffic.boats`,
  `traffic.pattern`, `traffic.heli` (P8b), drawn by C++ (`kern/things.h`, `src/thingsK.js`): how a layer says what it is made of, paint baked
  by the vehicles' code, what is drawn from a World's module let go before the module.

- [`road-structures.md`](layers/notes/road-structures.md): `world.roadGroup.structures`, `world.towns.bridges`,
  `world.layout.structures` (P3, road structures): a streamed build side's pieces uploaded once, draw distances by the
  core (`DRAW_BOX` far), instanced posts with 1-texel records, lamps as points, the layout's meshes by three's
  the layout's Place telling it (`src/place.js`), programs worked out per vertex.
- [`world-rest.md`](layers/notes/world-rest.md): `world.roadGroup.ribbons`, `airport.road`, `stuntPark`, `waterPark`,
  `evelJump`, `evelJump-chute`, `world.pad.group`, `world.marina.group`, `world.helipads.group`, `world.towns.landmarks`, `world.space.sheet` and
  the planet in `world.sky` (#642 world rest): a streamed build side's ribbons by material, a pavement's two draw
  distances over one mesh, a generic site layer picking an output per mesh from its three material, a LOD at its
  nearest level, an output swapped in only while its state needs it (the space view).
- [`towns.md`](layers/notes/towns.md): `world.towns.chunks`, `world.towns.rails`, `world.towns.river` (#642 towns): the towns' buildings outside a
  city through the city's lean facade (composed walls cut into plain pieces on the build side, `kern/village.h` Mesh::cut), a
  chunk's mesh in 16-bit pieces with the city's vertex layout, meshes kept with the World, the railways' layout clip per
  triangle instead of per pixel.
- [`flora.md`](layers/notes/flora.md): `world.flora.group`, `canopy` (P4), drawn by C++: a build side writing into plain stand-ins,
  an offscreen capture (two views, the per-view global slot 3), `uploadImage` after a flush, testing streamed layers.

- [`hangar.md`](layers/notes/hangar.md): `env.root`, `hangar.props`, `hangar.designGroup`, `hangar.stand`, `hangar.crew` (H1), the room and what stands in it set up and drawn by C++
  (`kern/rooms.h`, `kern/shed.h`, `kern/props.h`): layers in the `hangar` view (`ctx.hangar`), drawn on demand, a held part as part-table rows, lean
  programs written for the hangar (light per vertex, a CPU-made floor composite), the inventory against Classic; the wind
  tunnel (`tunnel-set`, `tunnel.model`: its smoke traced by `kern/flow.h`, ribbons widened and animated in the vertex stage)
  and `pictures` (an offscreen view and readback for the Vehicles window and the part palette: one renderer per session).
- [`effects.md`](layers/notes/effects.md): `fx`, `world.destruct.group`, `F.nav`, `F.hud`, (P9): the
  inventory of Classic's transient effects, particles from one spawn record moved in the vertex stage, debris records from the
  simulation, break-up pieces drawn from the batch's own mesh, warm draws of programs used only in a crash, straight alpha
  over 1 clamped before premultiplying.

- [`medium-content.md`](layers/notes/medium-content.md): the content above Low (#642 Medium content): the buildings' relief
  (the tier's atlas cells, the normal atlas's light and the rooms baked into the lean layers; relief.js's geometry as core
  records), `world.towns.signs` (kern/signs.h's meshes through inst_std_low), `world.flora.cover` (the ground cover through
  veg_low), material instances destroyed by a layer forgotten by the kit.

- `net.peers` ([`layers/peers.js`](layers/peers.js), #642 readiness): the other players' vehicles, the player's vehicle
  drawing on a child context per peer; `F.mission.group` (the Ring Race's rings, `sites.js`); `net.crew` and `net.sonic`
  (`people.js`, `fx.js`: the peers' crew and supersonic effects). Their notes: [`STATUS.md`](STATUS.md) "Default-readiness".

A new port adds its own notes file and one line here. A lesson every port needs goes in this guide instead.

Rules the ports found that apply to every layer:

- **Frame-wide values are global slots**, written once per frame by `layers/frameGlobals.js`; a material reads them
  with `SG_GLOBALS 1` (`gfx/materials/CONVENTIONS.md` "Global slots"). Never feed fog, sun, sky light, exposure,
  envLite or the lean sky fill per material instance. A layer's own per-instance values go only when they change.
- **The core binds no integer texture** (`MI_TEXTURE` refuses RGBA32UI): integer tables go as 16-bit halves in RGBA32F
  (`layBits`, `tFacU`). **It binds no dummy** to a sampler never set: bind every sampler a material declares.
- **Per-frame records are absolute state**; a layer that sets visibility itself sends it every frame or tracks what it
  sent. `Layers.show` acts only on a change of a layer's shown state (#642 sweep: before, every `Layers.only` showed all of
  a layer's drawables again, and a layer that tracks what it sent never hid them again: the decks in clear weather, the
  rain); a layer that tracks must still send everything again when it goes from hidden to shown (its `wasOn`).
- **A material instance a layer destroys is forgotten by the kit** (`groundKit.js` `kit.forget(mi)`): ids are handed out
  again, and the kit's record of what it sent would leave the next instance under that id without its values (#642 Medium
  content: every sign drew black).
- **Never cut away what is drawn before its replacement is drawable** (#642 readiness 2: the city's ground holes). A build
  side that hides one thing as it shows another (the layout's mask over today's ground) hands the hiding to the draw
  side in New, which does it once its own drawing is in: every drawable's program and textures bound, the merge made
  (`kern/land.h` `hold` and `marks`, `kern/chunks.h` `mark`). A drawing being replaced stays until then.
- **Blended draws go in channel 5** (`ORDER.transparent`), never with `orderOf3`'s channel 4: the sky (`ORDER.sky`,
  47) is the last opaque draw of channel 5 and paints over a blended draw in an earlier channel.
