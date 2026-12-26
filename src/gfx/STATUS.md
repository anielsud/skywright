# The render core: where it stands (#642)

What state it is in, newest first; below that, the record of the port at Low (measured against Classic, 2026-12-19): what
matches, what does not and why, what the JavaScript round the core costs per frame, and the faults. Port notes per layer: [`layers/notes/`](layers/notes/); the guide:
[`LAYERS.md`](LAYERS.md).

## Medium is made for the tablet (#642 tiers, 2026-12-21)

The owner's rule: Medium is playable on the tablet (25 frames a second or better). It was 13-15 there; Low is 27-39 (dmxy5bpg2:
Adreno 619, 1442x901, New York; A 150 m up / B street level). What Ultra's features cost on it, ms a frame: shadows 75 / 49
(Medium's cheap ones about 25-40), rooftop tanks and units 36 / 9, bloom, grade and FXAA 23 / 18, wall relief 20 / 12, trees 6 / 15, paving
and the walls' sky light 0 / 4-6 (within the noise: neighbouring views differed by up to 8%, the city still loading).

Medium now is Low plus what is nearly free:

- **Out**: the shadow map, all post-processing (edges are the canvas's MSAA, as at Low), shock and shimmer.
- **In**: the lots' paving (High too). Kept: the walls' sky light and glass, the roofs' trim, signs, grass, more trees.
- **Streets as Low has them**: past the baked layout's reach the ground picture shows them, no far ribbons (225k triangles).
- **On the tablet** (dmxy7qgse, 1.414.0, 1442x871, city loaded; A / B, ms a frame): Low 24.8 / 25.0, Medium 41.8 / 38.9 (was 77 / 67). In it:
  half the pixels 6.3 / 6.9, trees and grass 3.4 / 1.8, rooftop tanks 3.0, relief 1.4, cars 0.5, paving and wall light 0. The rooftops'
  and relief's reaches were shortened after it.
- **Far trees were the wrong trees above Low** (fixed): octimp_low read the atlas as 4 x 4 views, Medium's is 6 x 6 and High and Ultra's
  8 x 8, so each stand-in showed a piece of another variant. The grid is a parameter now (`views`). High and Ultra also keep the
  alpha-tested stand-in at every distance, and their full models reach 500 / 700 m (270 / 380 before), fewer where a forest has more
  trees than `models` (flora.js modelReach), only those in view drawn (vegBlocks).
- **Auto** (`src/autoQuality.js`, Node suite `autoquality`): the governor's idea of slow follows the frame pacing (Steady 30 on touch had read
  as slow for ever), its last step turns the shadow map off, and the next flight's quality follows how the last one ran.
- **Shorter reaches**: low buildings 1,100 m, relief 250 m, rooftops 1,300 m with plainer tanks, detailed trees 50 m, cars' full models 38 m.
- **A painted shadow** under the vehicle, at Low too (`layers/softShadow.js`, `kern/softShadow.h`): its own blurred outline on a small patch of ground, placed by the
  sun and the vehicle's attitude. One draw, 128 triangles, near the ground only.

Triangles in view, New York: A 1.87 M -> 1.35 M (Low 0.91), B 1.74 M -> 1.50 M (Low 0.99); before those, the shadow pass's own. **Not
measured on the tablet yet.** No shadow under the vehicle at Low or Medium: a painted one is to come.

The diagnostics fly only Low and Medium on a tablet, with Medium's own prices.

## What each feature costs (#642, 2026-12-21; the numbers Medium and High are to be made from)

Settings > Developer > **Renderer diagnostics** (`src/gfxDiag.js`; about 8 minutes) now flies every quality in turn at one picture
size, then changes one Ultra feature at a time. Read it: `python3 tools/analytics/gfx_diag.py --device <id>`; run it here:
`python3 tools/test/gfxdiag.py --out r.json`, then `--file r.json`.

MacBook, M1 Pro, 1512x860, New York at noon, the city loaded; GPU timer, ms a frame. Two runs; A: 150 m up, B: street level.

| Ultra, one thing changed | A saves | B saves |
|---|---|---|
| (the whole frame) | 17.5 | 15.6 |
| no shadows | 5.4 | 2.4-3.3 |
| High's shadows instead | 1.6-1.7 | 0.6-1.0 |
| Medium's shadows instead | 2.6 | 1.6 |
| no trees or grass | 3.8 | 3.0-3.6 |
| no bloom, grade, FXAA | 2.6 | 2.9-3.1 |
| no rooftop tanks and units | 1.6-1.7 | 0.8-0.9 |
| no wall relief | 0.9 | 0.8-1.4 |
| no occlusion | 0.9 | 0.6-0.7 |
| sun shafts (added) | 0.4-0.5 | 0.4 |
| no paving; no sky light on walls | 0 | 0-0.1 |

Half the pixels saves about 2.3-2.9 ms: 25-37% of the frame is pixels, the rest geometry and passes. High is about 14.4 / 12.0, Medium
10.0 / 9.1 and Low 4.8 / 4.1, upper limits: with time to spare this GPU slows its clock. The tablet has no GPU timer and is read by its
drawn frames; not run there yet.

## Ultra has what it was missing (#642, 2026-12-21)

Everything Ultra had in Classic, and the holes at High, is drawn by the core now:

- **Street furniture** (High, Ultra), the bridges' string of lights and cables, the lots' paving, the airfields' grass.
- **The planet from high up**, every quality: from 14 km the land melts into one sheet (`sky_low_melt`, `layers/sky.js` `melt`):
  no jagged sea, no square plate.
- **The hangar** (High, Ultra; `kern/shed.h`): the floor's reflection (blurred and muted, as polished concrete), light
  shafts, dust. An explosion's flash.
- **Screen effects** (layer `post.screen`, `core/post.inl`): ambient occlusion, sun shafts, a crash's shock wave, heat shimmer.
  Auto sheds the first two before anything else. Their targets (25-30 MB) are freed while none is on.

| 1080p, M1 Pro, NYC, Ultra | ms |
|---|---|
| ambient occlusion | 1.45 (barely visible: the first to question when High is defined) |
| sun shafts | 1.2 |
| shock wave | 1.1 |
| heat shimmer | 1.1 |
| all four | 1.9 |

**Decided against**: terrain casting shadows (the mountains' shadow is baked). **Not checked**: any of it on the tablet, an NVIDIA or
an integrated GPU; Auto's shedding of the effects in a real slow flight; the shock from a real crash (started by hand).
**Next**: price each feature on the tablet and both desktops, then define Medium and High from the prices.

## Classic is gone (#642, 2026-12-21)

The render core is the only renderer: every quality, every device. **"Classic" in these notes and in the layers' comments is the
three.js renderer the game had until then** (its programs, `post.js`, `cascades.js`, the program pool, the stand-ins, "Measure
graphics speed", the renderer comparison and the parity tools: in the history up to 1.411.0). three stays as the scene graph and
the maths; `renderer` in the game is a stand-in that draws nothing (`nullRenderer.js`). What the look needs from the old
post-processing is `src/look.js`. The city's three meshes are still made for the bakes only (`CityScenery.bake`).

**When the core can't draw** (`mode.js`, main.js `gfxCore.onDead`; `python3 tools/gfx/fallback.py --out DIR` runs every case): a core
that dies or does not start is counted (`localStorage` `skywright.gfxFails`, per version), reported (`render_core_dead`: message, layer,
frame, fails, stopped, gpu), and the page starts again after 4 s; at `FAIL_LIMIT` (2) in a row, or with no WebGL 2 at all, the page says so
in full (`#gfx-stopped`, with Try again). A context lost and restored, or not back within 5 s, starts the page again too. The browser
jobs check it (`graphics_stopped`).

**What the browser jobs check of the core** (`tools/test/jobs/harness.js`): in every step, nothing drawn for the first time in play
without a warm draw (the ledger: a stall a player would feel); at the end of every job, the core up, no error, no failed layer, no
undeclared material.

## Before that: the default at every quality (1.411.0)

**Checked above Low before the switch** (`tools/gfx/readiness.py`, New only now): 27 New York states at High, 41 at Ultra on all
four maps and in the hangar: no core error, failed layer, first draw in play or dead core. Open above Low: the street furniture
(High, Ultra) and the bridges' string of lights (Ultra) have no layer; the rocket's view from space at Ultra (a jagged sea under
a white slab); the table under "What remains" (rows 9-12); GPU time not measured on any desktop. Filament's handle arena is
16 MiB now (4 overflowed at High, row 9b).

**The jobs.** Every job's body still reads three's renderer, so it boots with Classic saved (`smoke.py` `save_classic`; the
Node tier the same, `node/setup.mjs`) until those checks move to New. The hangar job's New part saves Low and nothing for the
renderer: it tests the default.

## Default-readiness (#642 readiness audit, 2026-12-21)

Can New become the default at Low? Everything a player can reach was listed from the code: main.js, missions.js, cameras.js,
vehicleKind.js, startChoice.js, world.js `LOCATIONS` / `WEATHER`, walker.js, net.js / remote.js, the Settings modal, and
every Classic draw call and every `CLASSIC` branch in `src/`. Each item was then checked in both renderers. The PR has
the full inventory and every picture pair.

### How it was checked

- **`tools/gfx/readiness.py`**: two headless Chromes, one warm game per renderer, the same steps in both. About 60 states
  at Low (hangar, flight, maps, vehicles, cameras, modes, weather and time, screens, resize, resolution, hide and show).
  Subsets were run at Medium and High. At each state the tool saves a Classic | New picture pair and the page's console
  errors. From the New page it also records the core's error events, failed layers, first draws in play (the warm-up
  ledger) and the stand-in renderer's misses. It also lists every Classic owner with drawn meshes that no New layer
  covers (`ownerdump.py`'s rule).
- **`tools/gfx/fallback.py`**: the ways out. The core killed mid-flight and in the hangar, the wasm blocked, no WebGL 2,
  the context lost, and lost then restored. `--root` runs main's copy for the before.
- **`tools/gfx/longsession.py`**: 10 minutes in New across NYC with crashes, restarts and vehicle switches, sampled every
  10 s after a forced GC.
- A multiplayer peer was made without the network: the game's own receive path (`net.addPlayer` and `net.onData`
  snapshots, `readiness.py` `R.peer`). Two real pages were not connected. PeerJS uses its cloud broker (`net.js`
  `new Peer` without a host), and the brief rules out outside services. A local broker (`npx peer`) plus a host option
  in net.js would make a two-page test possible.

**What every state showed (Low, after the fixes):**
- No core errors, failed layers, first draws in play or renderer misses in any state.
- The only page errors were 404s for `favicon.ico`, plus two request timeouts while the Mac was under load 20+.
- Every Classic owner is drawn by a New layer. The last two, the Ring Race's rings and the peers' vehicles, were added
  here. The owner dump's remaining `misc_Group` is the player's own vehicle root (its name is `F.ac.root`'s, not
  labelled by `ownerLabels`). `world.deck2` is drawn by `world.deck`.

### Checked and the same as Classic (Low)

- **Hangar:**
  - boot and the "What's new" modal;
  - a part selected, the parts palette, symmetry and Mirror;
  - the Jumbo;
  - the Vehicles window's pictures;
  - the wind tunnel with smoke, and closing it.
- **Screens and the camera:**
  - the loading screen;
  - chase, cockpit, orbit, tower and flyby cameras;
  - the pause menu and the crash end screen;
  - the bug report's picture: New's is not blank (mean 155 of 255, standard deviation 29; Classic's 150, 34);
  - tab hidden and shown (pauses with the menu; the core draws again after);
  - portrait resize and back;
  - Resolution 0.5.
- **Flying:**
  - air start, take-off and the landing challenge;
  - a crash into a building and the end screen;
  - the SR-71 at Mach 0.7.
- **Every vehicle kind:**
  - on foot and the ragdoll;
  - the Dragonfly on its pad and climbing;
  - the Rocket on its pad, launching, and at 60 km;
  - the Dune Buggy and the Dirt Bike at the stunt park;
  - the Speedboat;
  - the Albatross from the water;
  - the Jet Ski at the water park;
  - the Dirt Bike at Evel's jump.
- **Weather and time:**
  - NYC at dusk, at night (runway and city), in a storm and in fog;
  - Lauterbrunnen in snow and the falls from the air;
  - the islands in rain;
  - the canyon at sunrise and on a full-moon night.

**Medium and High** (subsets: the hangar, the tunnel, flights by day, dusk and night, a peer, the rings, a crash, the
walker, the boat, the trees after a restart):
- The same as Classic, apart from items 1, 8, 9b and 10-12 below and the bridges (fixed).
- One Medium run showed a white world with only trees after a restart. That run had request timeouts while the machine
  ran at load 20+. Re-run on its own (bridge_after/57), it is right.

The pictures are in the session's scratchpad (not kept). Each one's name is in the PR:
- `readiness/low`, `low2` and `low3` (Low);
- `medium` and `high`;
- `bridge_before` and `bridge_after`;
- `patches` and `layout`;
- `fallback_before`, `fallback_after` and `fallback_classic`;
- `memory` and `memory_classic`.

### Fixed here

| Gap | Before | Cause | Fix |
|---|---|---|---|
| **Far trees gone after every restart in the same World**: Fly again after a crash, a vehicle switch, Respawn | only the near tree models drew; every impostor (every tree past ~150 m) was missing (low/24, 27, 21: Classic's tree belts, none in New) | the impostor atlas belongs to the flora layer (destroyed with it), but its "captured" flag is the World's Flora's. The next flight's layer found the flag set and never captured, so it drew no impostors | `layers/flora.js` create: `fl.captured = false` (each flight's layer captures again behind its loading screen). After: low3/57 |
| **Other players invisible in multiplayer** (only their name tags and smoke showed) | low/15 | no layer drew `remote.js` RemotePlane roots | new layer `net.peers` (`layers/peers.js`): each peer drawn by the player's vehicle drawing (`drawVehicle`, lean family) on a child context of its own, with its own nav lamps. No change to vehicle.js. `main.js` sets `F.net`; `remote.js` names each root `net.peers`. An online flight warms every vehicle output (fact `online`). After: low2/15, medium/15 |
| **Ring Race rings invisible** (the race playable by the minimap only) | low/18 (uncovered owner `F.mission.group`, 12 meshes) | no layer | `layers/sites.js` `siteLayer('F.mission.group', ..., live)`: struct_low, the pulse every frame. A passed ring stays opaque green, as Classic's (readiness 2: looked at). After: low2/19 |
| **NYC's landmark bridges missing above Low** (Brooklyn, Manhattan, Williamsburg, George Washington: only their decks) | bridge_before/60, 61 (Medium, main) | above Low realLandmarks.js makes the traced bridges (`bridge:<name>`, bridgeDetail.js) and their cables instead of the `bridgeLow:` meshes, and the layer took `bridgeLow:` only. The owner dump showed it as `world.towns.group` uncovered at Medium and High | `layers/landmarkBridges.js`: the traced meshes (building_low_ddn, their detail levels as draw ranges each frame) and `bridgeCables` (now struct_low_cable: widened to a pixel and faded by coverage). After: bridge_after/60, 61 |
| **No core (wasm failed to load, no WebGL 2): the hangar and every flight a blank canvas, forever, with no message** | fallback_before/wasm_* (canvas flat) | `core.failed` was set and nothing acted on it | `gfx/mode.js`: a core that never started counts as dead, so `onDead` switches to Classic, shows the message and reloads. After: Classic hangar in 4-6 s (fallback_after/wasm_*) |
| **WebGL context lost and restored: black, forever** (a GPU reset; the tablet after a long time in the background) | fallback_before/ctx_restored_* (mean 0) | Filament cannot draw on a restored context (INTERFACE.md "Context loss"), and nobody listened | `mode.js` listens for `webglcontextrestored`; `main.js` shows "The graphics were reset: restarting" and reloads, staying in New. After: New hangar in 4.5 s (fallback_after/ctx_restored_*). The flight is lost; Classic keeps flying (three restores itself) |

### Readiness 2: the Low blockers closed (#642, 2026-12-21)

| Gap (table row before) | Cause, measured | Fix | Proof |
|---|---|---|---|
| **The landing light's "hard white wedge"** (1) | not the beam: the **pool**. Its decal was a square of side ~2 x 45 m centred between where the cone's lower edge and its axis meet the ground. From a low lamp the cone's upper half runs on down the runway for ~300 m, so the square's far edge and sides cut the light in straight lines. The beams themselves match Classic (BEAM_VS / BEAM_FS, the same terms) | `layers/lights.js` `footprint`: the decal is a rectangle along the spot's heading over the whole lit ground, from the cone's nearest ground to where the pool's own falloff (POOL_ALBEDO / pi x I x h / d^(decay+1)) is under 1/255 after the tone curve, the rim met by 12 rays. No material change: the soft edges are the fragment's existing cone and distance terms | `readiness2/beam/`: before `before_chase_wedge_low3_59.png`, after `after_chase.png`, `after_front.png`, `after_side.png`, `after_cockpit.png` (Classic and New both show no pool from the cockpit: the nose hides it) |
| **One night runway start in three without the pool** (4) | two causes, both in the decal's height, none in the layer's state: across 20 starts (`readiness2/pool_before/starts.json`, a fresh World and a restart in turn, Kestrel and Albatross) the layer was ready, the decal shown, its uniforms right and the lamps on in every start. (a) On a runway the decal lay at heightAt + 0.05 m, exactly the markings' height (airportGround.js's decals, polygon offset -1, -4, the same as the pool's): the depth test was a tie, won or lost by pixel rounding, so where the vehicle had settled decided it. (b) On the water (the Albatross) heightAt is the sea bed: the pool was 12 m under the bay. 6 starts of 20 had no pool (5 of 10 restarts), all of them one of the two | (a) the pool's polygon offset -2, -8; (b) the decal at World.groundAt's height (the water's top, a deck, the layout's ground) | after: 20 starts of 20, every one lit (the least gain 9.2 against 0-1.7 for the six without; `readiness2/pool_after/starts.json`) |
| **City ground holes at a distance, the water through them** (8) | not a slower merge: in the scripted flight the runtime's waiting merges (`blocksDirty`) were 0-2 in both renderers at the frames with holes. The cause is the order: a chunk's first drawing cut today's ground away at once (mask, cover, trimCore: runtime.js show), while New's drawing of it came later: its block's merge, then the drawables shown only once every program and texture was in (layout.js `okOf`). Classic's merged mesh draws the frame it is made | the hold rule, New only: runtime.js hands a chunk's first drawing in flight to the core's draw side (`Sink.hold`), which marks it drawn (`markDrawn`: the mask, cover and skirts, the same code as before) only once what it draws there is drawable. A fine chunk turning coarse keeps its fine drawing, and a block merged again its old drawing, until the replacement is drawable. Classic runs the same lines in the same order (markDrawn at once). `HOLD.on` switches it for the before | `tools/gfx/holes.py` (new): New's frames with today's ground cut and nothing drawable there, counted every frame over the same 25 s flight, two runs each: hold off 340 and 266 of ~1,460 frames (1,132 and 1,136 chunk-frames, up to 26 chunks at once); hold on 0 and 1 (2 chunk-frames). The pictures (magenta = nothing drawn, sky and water off): New's holes 3-6 s into the path with the hold off (`readiness2/holes_off/`, the sheet `holes_off_sheet.png`), none after 0.3 s with it on (`readiness2/holes_on/`; the first samples are the jump to the path). Classic's river water still drew in its pictures (the tool's hiding missed that mesh), so its count is a floor; the frame counter is the proof. Earlier runs of the same code while developing (load 25-40): 0-1 frames in five, one of 169 (not explained: row 7 below) |
| **The hangar keeps ~150 MB of mesh memory after a flight** (9c) | the city's and the towns' meshes (buildings.js, towns.js HELD): kept for a next flight on the same World (a restart), but kept also when the World was disposed (back to the hangar), until the next flight's create. Not a cache that could serve: that World is gone | world.js `dispose` sets `disposed`; the two layers' dispose free the meshes when it is set (after their drawables: a microtask). A restart keeps them, as before. No cost on the next flight: a new World uploaded them anyway. Also (#727's heap finding) `people.js` kept the crew layer's figure set in the module-level `PEOPLE_STATS` (`set: ctx.set`), and through it the last flight's World in New's hangar: dropped | the hangar's core meshes after each of four flights (NYC, islands, NYC, canyon): 33.2 MB every time, 33.5 at boot (before: 180-197); 0 core errors. JS heap in the hangar after NYC then the islands, with #727's patch applied locally: New 905 / 606 MB, Classic 1,016 / 533; a WeakRef to the last World still resolved in both renderers (a holder #727 does not reach, common to both: not New's) |
| **Peers' crew and supersonic effects** (5) | no layer drew a RemotePlane's crew or its SonicFX | `people.js` `net.crew` (a figure set per peer, its detail levels by distance), `sonic.js` `net.sonic` (a set of items per peer, made when it appears, destroyed when it goes); warmed on an online flight (`online`) | crew: 7 drawables for a peer Kestrel, `readiness2/pics/peer_crew_after.png`. Sonic: the layer runs with no errors; a supersonic peer was not made in the page (unverified) |
| **A failed material download fails the layer for the flight** (9) | `layers.js material()`: one fetch; its rejection kept in the cache for the page's life | a network failure is fetched again, 0.5 s to 15 s apart, about a minute in all, the layer's create waiting (made late, not failed); a final failure is forgotten (the next flight fetches again). A layer is not made again after a failed create: one that keeps ids on its build side (the bridges, the traffic) then wrote to the first attempt's (tried: 1,000 core errors) | every city material blocked for the first 20 s of a NYC flight: the city drawn, 0 failed layers, 0 core errors, 0 first draws (`readiness2/pics/material_outage_20s_new_after.png`). It also happened unprovoked under load (deck_low timed out once: no layer failed) |
| **Settings > Frame pacing partly inert in New** (16) | the Pacer waits on the game's own fences; in New the context is the core's (no game fences), and the core keeps at most 2 frames queued by itself (INTERFACE.md "Frame pacing") | in New, Smooth is greyed (Off already behaves as it) and treated as Off; Steady 30 (its interval) works in both. What each does: Classic Off free-running, Smooth at most 1 unfinished frame, Steady 30 Smooth at 30 a second; New Off and Smooth the core's depth 2, Steady 30 depth 2 at 30 a second | by code; the Settings text in Classic unchanged |
| **Passed Ring Race rings solid green where Classic's are see-through** (from #725's note) | looked at: Classic's passed ring is solid too. missions.js sets `transparent` and opacity 0.3 on a material three compiled opaque (no needsUpdate: the OPAQUE define writes alpha 1); the ring's pixels are the ring's colour, none of the sky through them | none: New's opaque ring is Classic's picture. A blended New ring was tried and was plainly different (`readiness2/rings_blend_tried.png`) | pixel values in the pair |

Guards: `fragcount.py` A 1.517, B 1.239 (main 1.517 / 1.238-1.239); `vertcount.py` A / B 1,048 / 997 M vertex instructions (main at #726 1,050 / 998); `occlusion_parity.py`
IDENTICAL; `lod_parity.py` IDENTICAL; `run.py --changed --tier node` PASS (1,069 checks); `bakekeys` PASS; `--ci hangar` (18, its Medium step included), `nyc`
(24), `islands` (11), `canyon-lauterbrunnen` (23) PASS, one at a time (the hangar's New step failed once at load 40 and
passed on its own); warm.json regenerated (`net.crew`, `net.sonic`), the first-draw counter 0 in every
state. Not on the tablet.

### Readiness 3: what the hangar holds, New's own memory, the rest of Low (#642, 2026-12-21)

**1. The World in the hangar: none, in either renderer.** `tools/gfx/hangarheap.py` (new): one renderer at Low, NYC then
the islands (45 s each, NYC over three route legs), back to the hangar after each; then a forced collection in the page
and in every worker (CDP `HeapProfiler.collectGarbage`, as `heapsession.py`), the live Worlds counted with
`Runtime.queryObjects` (it collects first: what is reachable, not a WeakRef, which a collection or two can leave
resolving) and a heap snapshot streamed into the analyser (`snapdiff`, never written to disk) for the retaining path of
any World, Aircraft, Traffic, Vehicles, CityScenery or RealData. On main (#728):

| hangar after | Classic JS / ArrayBuffers MB | workers JS / AB | New JS / AB | workers | New core meshes / textures / wasm heap MB | Worlds alive (count, snapshot path) |
|---|---|---|---|---|---|---|
| boot | 35.5 / 50.1 | 0 / 0 | 24.4 / 86.3 | 0 / 0 | 34.5 / 103.8 / 67.1 | 0 / 0 |
| NYC | 77.2 / 243.7 | 17.6 / 4.4 | 71.3 / 324.0 | 18.5 / 4.4 | 34.5 / 103.8 / 169.4 | 0, no path (both) |
| NYC, then the islands | 79.3 / 317.8 | 18.2 / 4.3 | 73.9 / 396.1 | 19.2 / 4.3 | 34.5 / 103.7 / 169.4 | 0, no path (both); WeakRef made in flight: gone (both) |

- **What the hangar holds** (the snapshots' dominator trees, both renderers): `realworld.js`'s per-place cache, one
  `RealData` per place visited: NYC 175.2 MB (city.bin 35.9, net bytes 21.8, setback tapes 20.5, hi / far pixels 16.8
  each, cover 16.8, hi heights 16.8, fine blocks 11.4, roadnet 10.6) and the islands 85.1 MB; path `Window.skywrightBack`
  -> its module -> `loadReal`'s closure -> `cache` (Map) -> `RealData`. A deliberate cache (bake-keyed file, not edited);
  it holds no World (#727 cleared the hooks from the caller side). Then the cache's `GeoStream` tiles 15 MB, the traffic
  models 11, the stream pool's bake cache 9.8, the parked and boat statics 6-7. **New adds** its wasm memory (169.4 MB: it
  never shrinks), the packet's buffer (67.1 MB: fixed below) and the hangar floor (23.7 MB, the hangar layer's).
- **The two findings settled.** #727's holder (`people.js` `PEOPLE_STATS`) is gone since #728: no path. #728's "a WeakRef
  to the last World still resolved in both renderers" is not reproduced with a forced collection in page and workers: 0
  by count, no path, the WeakRef gone. Its readings were taken in `readiness.py` pages, whose helpers keep flight objects:
  `R.uncovered` kept the flight in `R.namedF` (New; shown here: holding F that way gives the snapshot path
  `Window.__rd.namedF.world -> World`, the count 1 and the WeakRef resolving). Now a WeakRef. (In Classic `R.uncovered`
  returns before it sets `namedF`: what #728's Classic reading saw is not known; it is not reproduced here.)
- **The guard, extended to New** (the hangar job's New step, the islands flight it already makes): `hangar_new.js`
  `restarts(2)` (restart.js's counts in New: one World over two Fly agains, its layout's subscribers, the scene's
  children and the core's layers flat, no failed layer, no core error), then back in the hangar "the hangar holds no
  World": not kept, no stream pool or flora hold (`worldHolds`), and **0 Worlds alive after a forced collection**
  (`Runtime.queryObjects` from jobs.py, the World's prototype kept from the flight). Negative test: a test reference
  to the flight kept on `window` gave 1. Counts only.
- **What the guard found at once: a World held for 15 s after a flight, by the flight's own timers** (New; shared code).
  Its first run failed with 1 World alive in the hangar. The snapshot's path: a pending `DOMTimer` -> its closure ->
  that closure's scope `.warm` -> `F.warm.skip` (the scene's kept children) -> ... `.w` -> World. The timers: `main.js`
  `compileWith`'s 15 s safety net (`finish('timeout')`, set at the flight's first frame) and buildFlight's own (the 15 s
  `compiled('timeout')`, the 4 s attribution toast, the 1.5-3.8 s hints): each callback shares its function's closure
  scope, which holds `warm`, the scene or `world`, so a flight ended within 15 s of its start (a quick crash and back, a
  Fly again then the hangar) kept that World whole in the hangar, and into the next flight's build, until the timer
  fired. **Fix (main.js, both renderers, no picture change):** these timers are made with `flightLater` and cleared in
  `endFlight` (what they did after the flight was nothing, each checking its flight, or a stale hint over the hangar).
  After: 0 Worlds right after the job's sequence (effects, two Fly agains, the hangar 3 s later), no timer over 500 ms
  pending (a `setTimeout` spy). The same sequence in Classic on main showed 0 Worlds (not reproduced there; the fix
  applies to both).

**2. New's own memory over a long session** (`heapsession.py`, New, Low, 22.5 min: the NYC route, crashes and Fly again,
switches to Viper, Dune Buggy, Speedboat, Kestrel, the hangar and a new flight twice; samples after collection in page
and workers; `long_new/heap.json`):
- **In flight it levels off**: JS heap 362-434 MB from the first sample to the last; ArrayBuffers 550-725 MB (where the
  vehicle is); the workers' 148 MB; the core's meshes 344-439 MB and textures 384-442 MB; drawables 7.7-8.5k; the
  layers' own ids flat (drawables 551-731, meshes 302-469, instances 507-630, textures 167-185; a crash adds its pieces,
  the next restart takes them back). 0 core errors.
- **Back in the hangar** (three times): JS 72.6 / 79.3 / 84.2 MB, ArrayBuffers 280-300, workers 4.4; core meshes 40.6 /
  40.1 / 34.5 MB, textures 94.8 / 71 / 103.7 (boot 34.5 / 105.5); 0 Worlds. No layer leak found: everything a layer
  makes is destroyed with it (the ids above).
- **The wasm heap** grows to its high-water mark and stays: 67 MB at boot, 80.5 then 116 MB within the first second of
  the first NYC flight (its uploads: the start's packets), 139 MB after the first minutes over the city, 167 MB at the
  first vehicle switch (241 s), then flat for the remaining 18 minutes, the hangar trips included.
- **What set part of it, fixed: the packet.** `gfx.js` `Packet` doubled to fit a frame and never shrank, and its copy in
  the wasm heap (`toHeap`'s stage) the same: a New York start grew both to 64 MiB (a 36 MB frame), kept for the page's
  life (67.1 MB in the hangar's snapshot). Now a record begun past 4 MiB first sends what is there (`sg_submit`, the
  same records in order; INTERFACE.md "Bounded packets"), and a buffer grown past 8 MiB for one big record goes back
  after its send. Measured once each, a fresh page, NYC and three jumps: wasm high-water 149.3 -> 139.2 MB, largest
  packet 36.4 -> 17.4 MB (one 13 MB record), the JS buffer 67.1 -> 8.4 MB. The rest of the high-water is Filament's own
  (its copies of a frame's uploads until the frame executes, its pools), not reduced here.

**3. The rest of Low:**

| Row (before) | Found | Fix | Proof |
|---|---|---|---|
| **2. The white patch in the space view** | not the sky: **the streamed terrain tiles were gone**. `tiles.js` drops each tile's arrays once uploaded, so the next flight's layer in the same World (every Fly again, every vehicle switch) had nothing to upload and drew none of the tiles already built until each was built again: after the readiness sequence (NYC, 20 switches) 0 of 40 tiles drawn, Classic 38; the far field leaves the tiles' ring to them, so from 200 km the local square showed the dome through it. Also seen at the islands (6 tiles, 0 after a switch) | `layers/tiles.js` `HELD` (as `towns.js`): the tiles' meshes and maps outlive a flight while its World does; only drawables and instances are made per flight; held through WeakRefs (no World kept); freed with the World | after a switch and a Fly again 38 of 42 tiles drawn (as a fresh flight), 0 core errors; the space view after the same switches has no patch (`r3/pics/space_after_n.png`); the hangar's meshes still 34.5 MB |
| **3. A peer joining mid-flight: a first-draw hitch** | measured, not met: a peer of each kind (Viper, SR-71, Speedboat, Dune Buggy, Rocket, Jumbo, Hornet) appearing in a flight begun in a room drew nothing first (`warmReport().unwarmed` 0), nor four kinds in a flight begun alone (the readiness tool's case: in play a flight begun alone has no room, so no peer). The one window: a host hand-off (`net.js` `hostLost`) has no role for up to 45 s, and a Fly again then warmed no peer outputs | `layers/peers.js`: the `online` fact is also true while `net.migrating` | the counts above |
| **4. A peer's livery: New's, not Classic's white** | the protocol carries it (`encodeDesign` `l`, `decodeDesign` keeps a known livery). New is right. **Classic draws no livery in flight at all**, the player's own Kestrel included, at Low and at High (the hangar's is right): its merged batch (`acBatch`, `livmask-pv`) has the livery mask (`livMaskA`, every vertex) but not the `livPos` attribute the livery shader reads | none in New. Classic is left as it is (its picture): for the vehicles owner, `materialMerge.js` livery mode / `acBatch.js` | `r3/pics/me_crop.png` (own plane, Classic left), `peer_crop.png`, `liv_check.png` (Classic hangar and High flight) |
| **5. A peer's smoke** | not a peer difference: the player's own airshow smoke is the same in each renderer (Classic: faint thin streaks; New: round puffs, effects.trail's 1.2 to 9 m, alpha 0.75); the same particles (`F.effects.smoke`, 142-162 live) in both | none (which look is meant: the effect's own sizes say puffs; Classic's streaks not traced) | `r3/pics/smoke_pair.png` (peer), `smoke_me_pair.png` (own) |
| **6. A peer's supersonic effects** | a state added to `readiness.py` (`nyc_peer_sonic`: an SR-71 peer whose snapshots carry the player's velocity, set to Mach 1.25): the peer at Mach 1.14 (Classic page) and 1.25 (New page), no core error, no failed layer, no first draw; its vapour cone (a band round Mach 1) shown in the Classic page at 1.14 and off in the New page at 1.25, so the pair does not show the cone in both | none | `r3/readiness_sonic/23_nyc_peer_sonic.png`; the cone itself still not seen in New |
| **7. The ground hold's residue** | reproduced under load: 5-6 of 10 `holes.py` runs, 63-179 frames, up to 24 chunks, all 1.5-6 s after the jump to the path. Each a coarse chunk cut away by `runtime.js` at once with no drawing in the core: show() holds only when `eager()` is false, and eager lasts until the start's first view is drawn or 10 s after `begin()`; the loading screen can lift first (a jump away from the start; on a slow machine, the loading's give-up), and every chunk shown then was cut at once. Also: the tool counted chunks still drawn by their block's earlier merge (`Sink.retired`) as cut: 1,588 chunk-frames in one run that were no holes | `runtime.js` show(): in New also hold while the flight shows (`Sink.inFlight`: its loading screen gone). New's branch only; Classic's line unchanged. `holes.py` counts the retired merges apart and names each cut chunk's state | after: 0 in 9 runs, 1 chunk-frame in one (`holes10e`; 4x CPU throttle after a switch and a jump: 42 chunks, 220-371 chunk-frames before, 0 after) |
| **8. After a 10 km jump New's ground 1-3 s late** | under heavy load only (machine load 30-67): the first 0.5-3 s after the jump in 2 of 10 runs (60% of the ground, the city's buildings too), the rest equal to Classic (New's hole share over 303 samples 0.0066 mean against Classic's 0.0001, all of it those first samples). With the tiles held (row 2) and the hold in flight (row 7), the same switch and jump in a quiet page, and at 4x CPU throttle, show no hole; every layer is made within 140 ms of a Fly again at 4x | the two above | not pinned under that load; rare in play (the jump is a tool's) |

Guards: `fragcount.py` A 1.512, B 1.238 (main 1.517 / 1.238-1.239); `vertcount.py` (A / B, M vertex instructions)
branch 528.0 / 503.8, main the same day 514.7 / 499.6: the difference is in layers not changed here (the city's
buildings, flora, cars: streaming state, the layers changed equal); `occlusion_parity.py` IDENTICAL; `lod_parity.py` IDENTICAL; warm.json current (`--check`: no
OUTPUTS changed); `run.py --changed --tier node` PASS (2,356 checks); `bakekeys` PASS (17/17); `--ci hangar` (20: the two New checks added), `nyc` (24), `islands` (11),
`canyon-lauterbrunnen` (23) PASS, one at a time. No C++ or material change. Not on
the tablet.

### Low finish: the glass sheen retired, smoke and peers' sonic checked, the ground hole after a jump found and closed (#642, 2026-12-21)

**1. The glass sheen retired** (the owner's decision). Removed: the `facade_lean_sheen` and `facade_lean_sheen_r` outputs
(`materials.json`, the layer's `OUTPUTS`), the `LEAN_SHEEN` define and its `#if` block in `facade_lean.mat`, `buildings.js`
`SHEEN` and its lazy instance, key term and plain-half choice. Rebaked (`python3 gfx/build/materials.py`, then `--check`:
up to date, 274 outputs) and `warm.json` regenerated by the manifest tool (`warm_manifest.mjs`; its `--check` clean). Every
other facade output is 16 bytes smaller (the `LEAN_SHEEN 0` define line in its embedded source); its program is the same
(`#if LEAN_SHEEN` was 0 for it). `LEAN_SHEEN_GLSL` in `shaders.js` is Classic's own and stays.

**2. The airshow smoke: not a New fault.** Same particles, same laws in both renderers (360 spawns in 6 s of game time in
each, the same positions; `fx_low.mat` evaluates `Pool.update` in closed form). The "faint streaks" in the pairs came from
the tool, not from Classic's smoke: `billboard.js` takes its camera-facing axes (`camRight`, `camUp`) from the camera at the
last `updateCamera`, which `effects.update` does every frame in play but not in a held flight. `readiness.py` holds the
flight, then moves the camera (`R.look`, the side view): Classic's billboards then stay turned to the old camera, edge-on,
thin streaks. With the axes refreshed after `R.look` (now done in the helper, Classic only) Classic draws the same round
puffs as New, from the chase camera and from the side, and in real time unheld (`smoke_play_*`) they were the same. Nothing to
change in New; making it streaks would make it unlike Classic as played. Pictures: before `smoke_before/60_smoke_chase.png`,
`61_smoke_side.png` (Classic stale: streaks or nothing at all), after `smoke_after/60_smoke_chase.png`, `61_smoke_side.png`.

**3. Other players' supersonic effects: they draw.** New state pair in `readiness.py`: `peer_sonic_cone` / `peer_sonic_side`
(`R.peerM`: a peer through the game's own receive path, its snapshots carrying a velocity at Mach 0.9 for 1.5 s, which arms
`SonicFX`, then 1.03). The peer reaches Mach 1.03 in both pages: the "Pip broke the sound barrier!" toast, its boom's two
shock rings, and its vapour cone (`net.sonic`: `sonic_shell_low`, `sonic_ring_low`) are drawn in New as in Classic, the cone
from the side as a white shell round the nose, no error, no failed layer, no first draw. (Readiness 3's state set the peer
supersonic from the first snapshot: a peer that appears already supersonic arms nothing, `sonic.js`, and the cone's band is
Mach 0.86 to 1.16, so it missed both.) Nothing to fix. `sonic/62_peer_sonic_cone.png`, `sonic/63_peer_sonic_side.png`.

**4. The ground hole after a jump: reproduced, found, closed.** `holes.py --throttle 4` (CPU throttle on both pages) with 12
busy processes beside it (machine load 30-60): New had no ground (hole share 0.60-0.66 of the picture below the horizon,
Classic 0.00-0.01) for 1.5 to 8 s in 6 of 10 runs, 3 of 6 and 2 of 8 in three series (a quiet machine: 0 of 6). The
hold rule's counters were 0 in those runs (no chunk cut with nothing drawn): not the loading and hold rule after a jump.
`holes.py` now also prints each layer's state at a hole: `world.terrain`, `world.patch`, `world.detail`, `world.tiles.group`
and `world.layout.group` were **NOTREADY**: the flight was already shown (its loading screen lifted) while those layers
were still being created (a layer's `create` awaits its materials' download and compile; under load that is seconds), so
the whole ground was missing, not late. `gfxCore.warming` (`mode.js`, what the loading screen's 'paint' step waits on) counted
only material downloads and warm draws, not layers still being made. Fix: `warming` is also true while any layer of the
current view is neither ready nor failed (a layer whose materials never arrive is the loading screen's give-up's, as before). After, at 4x and
12 busy processes: 0 of 10 runs with the 0.6 hole (the largest New hole 0.14 at the first sample, 0.2 s after the jump, as
Classic's 0.06 there: both renderers' streaming). Not on the tablet; the cost is a loading screen that waits for the last
layer, which it did not wait for before (an unloaded Mac: no change measured, not timed). `holes_load*/out.txt`,
`holes_fixed/out.txt`.

**5. `readiness.py` at Low** (81 states, `readiness_low/`: the 77 of readiness 3 and four new): no core error, failed layer,
first draw in play (`unwarmed`) or dead core in any state; the page problems were `favicon.ico` and request timeouts (layout
chunks, materials, two images) with the Mac at load 30-50, absorbed by the retries; every Classic owner covered but the
player's vehicle root (`misc_Group`, as before), `world.deck2` (drawn by `world.deck`), the loading screen's one-triangle
`world.roadGroup` and, in the two peer-sonic states, the peer's boom ring mesh (`misc_Mesh`, drawn: it is in the pictures).
The tool's own `renderer.isObject3D` count in the core's misses (4 a state) is `R.uncovered`'s scan of the page's objects
(`gpuBench.js` `ownerLabels` reading a property of the stand-in renderer), not the game.

### What remains, ranked (the table that decides the default at Low) (updated by low finish)

### Keep meshes: the World's layers kept over a restart (#642, 2026-12-21)

A restart (Fly again, a respawn, a vehicle switch) keeps the World; in New every layer was disposed and made again, so
each restart sent the core the whole static world again from the build side's arrays (which therefore had to stay in
JS). Now the static layers are `life: 'world'` (LAYERS.md "World-lived layers"): held between the flights, taken back
by the next one, disposed with the World. 53 layers at NYC: the ground (terrain, patch, detail, tiles, far field), the
layout and its structures, roads and road structures, the city and its sub-layers, towns, rails, river, signs, landmark
bridges, flora, canopy and cover, water, streams, falls, sky, clouds, decks, rain, snow, space sheet, destruction, the
crowd, the airport and its area, the parked planes, the sites. Per flight still: the vehicle, crew, walker, traffic,
effects, sonic, HUD, nav lights, peers, the rings, `frame.globals`, `post.flare`, `dev.grid`. Kits (groundKit.js) are
per World. What the build side marked free-on-upload is let go once sent (`ctx.letGo`, gpuFree.js `coreSent`): road
tiles, moored boats, stunt and water parks, rail chunks (positions, normals), parked planes, the traffic batch; a read
log over a session (damage, Fly again, Dune Buggy and back) saw no read of them.

Restart cost (meas: the core's API counted from the call to 30 drawn frames after the new flight is up; 4x CPU throttle):

| | sent to the core (mesh / texture MB) | drawables made | ready (ms) | longest frame (ms) |
|---|---|---|---|---|
| NYC Fly again, before | 196 / 316 | 7,962 | 8,600 | 2,390 |
| NYC Fly again, after | 34-49 / 41-42 (the vehicle, traffic, crew; static: 3-8 / 0.1, streaming) | 273-316 | 4,400 | 1,940-2,090 |
| NYC vehicle switch, before | 189 / 315 | 7,940 | 12,200 | 2,460 |
| NYC vehicle switch, after | 40 / 41 | 284 | 8,600 | 2,050 |
| Lauterbrunnen Fly again, before | 115-121 / 437 | 1,185-1,244 | 5,600-6,400 | 1,970-2,290 |
| Lauterbrunnen Fly again, after | 28-31 / 40 | 239-286 | 3,600-4,100 | 1,210-1,490 |

The longest frame left is the flight's own: the vehicle's lean bake in one frame (vehicle.js `leanBuild` ->
vehicleLean.js `bakeSteps`, ~470 ms at 4x) and `buildFlight`'s Aircraft (~460 ms). Five Fly agains at NYC: core meshes
410.7 MB, textures 432.5 MB, wasm 139.2 MB, 1,177 vertex buffers, the same after each (main: flat bytes, +1 vertex
buffer a restart). Lauterbrunnen's first restart on main left the core's textures at 598 MB (from 332) and the wasm heap
at 116 MB (from 80); after: 332 and 80.5.

Verification pass (a second agent, machine at load average ~55 from other sessions, so ms are indicative only; bytes and
counts are not). Sent to the core over a restart, main -> branch (mesh MB / texture MB written / drawables made / ready ms /
longest frame ms, 4x): NYC Fly again 230-260 / 700-780 / 8,270-8,280 / 8,200-8,400 / 2,450-3,030 -> 33-49 / 41-42 / 273-316 /
4,400-4,450 / 1,940-2,090; NYC vehicle switch 205 / 696 / 8,195 / 9,900 / 2,480 -> 40 / 41 / 284 / 8,600 / 2,050;
Lauterbrunnen Fly again 107 / 436 / 851 / 5,900-6,450 / 1,930-2,290 -> 27 / 41 / 242-247 / 2,840-3,440 / 920-1,150; its
switch 112 / 437 / 867 / 10,760 / 2,270 -> 32 / 41 / 257 / 7,650 / 1,590. Five Fly agains at NYC (core mesh MB, vertex buffers,
wasm MB after each): main 388.7, 1,105, 139 -> 400.8, 1,149, 167 -> ... -> 1,152, 167 (a vertex buffer a restart, the wasm heap up 51
MB); branch 390.1, 1,101, 116 -> 402.4, 1,148, 116 -> the same after restarts 3 to 5, flat. `heapsession.py` 16 min, main /
branch: JS + ArrayBuffers in flight median 922 / 848 MB, max 1,022 / 983; geometry arrays 218 / 135 MB; wasm high-water 167 /
139 MB; core meshes and textures level off in both; the hangar at the end: 0 Worlds. `hangarheap.py`: the hangar after NYC and
after the islands holds 0 Worlds, 34.5 MB meshes, 103.7 MB textures.

`heapsession.py` (New, Low, 25 min, restarts, switches, hangar trips), before / after: first flight ArrayBuffers 562 /
518 MB; geometry arrays in flight (median) 219 / 148 MB; JS + ArrayBuffers in flight median 967 / 961, max 1,162 / 1,079 MB
(the ArrayBuffer total swings with what streams); wasm high-water 167 / 139 MB; core meshes and textures level off as
before; the hangar at the end 34.5 MB meshes, 103.7 MB textures, no World, in both.

Guard (the hangar job's New step, counts): over two Fly agains none of the World's layers is made again and each is taken
back once a restart; a Fly again from a streamed start makes 0 drawables, meshes and textures in them (the first, from the
crash, also 0 at the islands). Negative test: with holding off the step fails (106 creates). Medium: a Fly again keeps the
44 casters and the ground cover. Checked: readiness.py at Low (77 states, no core error, failed layer, first draw in play
or dead core), New-vs-New shots before and after restarts (trees, tiles, roads, sites, parked planes), occlusion_parity
and lod_parity IDENTICAL, fragments per pixel at poses A/B 1.518 / 1.238 (main 1.518 / 1.239), vertex work A 2,778 / B 2,451
M instructions (main 2,819 / 2,448: the stream state; 377 / 436 draws, main 377 / 437). Not on the tablet.

### What remains, ranked (the table that decides the default at Low) (updated by readiness 3)

How often: how many of a child's sessions meet it (every / most / some / few / rare). How bad: missing (something is not
there), broken (wrong or stuck), worse (there but plainly poorer), cosmetic. Size: small (an hour or two), medium (a day),
large (several days).

| # | Gap | Tier | How often | How bad | Size | What it needs | Owner |
|---|---|---|---|---|---|---|---|
| 1 | **The helicopter's rotor disc** (Classic's blurred grey disc) is not drawn; only the thin blades show (low sheet2, heli_up) | all | every Dragonfly flight | worse | small to medium | the disc mesh is probably a transparent or ShaderMaterial part that `drawVehicle`'s solo path skips | vehicles (parallel agent) |
| 4 | **Classic draws no livery in flight** (any vehicle, the player's own and peers', Low and High; the hangar's is right): New draws the design's livery, as the hangar does and as the peer protocol carries it (readiness 3). Not a New gap: Classic's merged batch lacks the `livPos` attribute its livery shader reads | all | every flight with a livery, Classic | Classic plainly wrong | small | `acBatch.js` / `materialMerge.js` livery mode: carry `livPos` | vehicles (Classic) |
| 9 | **NYC's landmark bridges' cables above Low** are drawn solid at their own radius (struct_low_vcol), where Classic widens them to a pixel and fades them; lines in the core are 1 px | Medium+ | NYC flights near a bridge | worse (thin cables alias or vanish at a distance) | small to medium | a ribbon program widened in the vertex stage to a pixel, its alpha from the true width | gfx |
| 9b | **Filament's handle arena full at High** ("HandleAllocator arena is full, using slower system heap") | High, Ultra | every High NYC flight | slower (no visible fault) | small (`FILAMENT_OPENGL_HANDLE_ARENA_SIZE_IN_MB`, rebuild per gfx/build/) | the arena sized for High | gfx |
| 10 | Post effects above Low: grain, SMAA (New: FXAA), CAS; Ultra's film split-tone (the shock, the shimmer, Ultra's occlusion and shafts: done, layer `post.screen`) | Medium+ | always | missing (cosmetic) | medium each | custom post materials, or decided against | gfx |
| 11 | The explosion's flash light at Medium+ (`effects.js` PointLight) | Medium+ | every crash at Medium+ | missing | medium | a glow quad at the blast | gfx |
| 12 | Reflections: the hangar's room reflections (its floor, shafts and dust: done); glass and paint envLite (decided) | Medium+ | every desktop session | worse | large | M2 | gfx |
| 13 | AI and parked aircraft and boats on the old heavy vehicle programs; bikes' painted skins | all | every flight (cost) | worse (cost) | medium | the lean family for them | vehicles (parallel agent) |
| 14 | Town levels | all | | | | | towns (parallel agent) |
| 15 | Known before: no cabin night lamps; the pool does not light walls (a trade); the fighter HUD's strokes thinner; damaged buildings past 1 km | all | few | worse | small each | effects.md, vehicle.md | gfx |
| 16 | A dead core costs the flight (Classic in the hangar after 4 s); a context lost and never restored is blank, as in Classic | all | rare | recovered / same | none | | |

Closed by readiness 2 (above): the landing light's wedge (was 1), the missing night pool (4), the ground holes (8), the
hangar's mesh memory (9c), the peers' crew (5; their sonic effects drawn, unverified: row 6), a failed material
download (9), Frame pacing (16). The passed rings (from #725's note) need nothing: Classic's are solid as well.

Closed by low finish (above): the airshow smoke (5: the same in both renderers; Classic's streaks were the tool's stale billboard
axes), a peer's supersonic effects (6: the cone, the glow and the boom ring drawn in New, seen), the ground after a jump under
load (8: the flight was shown with the ground's layers still being made; the loading screen now waits for them), the glass
sheen (retired).

Closed by readiness 3 (above): the space view's patch (was 2: the streamed tiles lost at every Fly again and vehicle
switch), a peer's first draws (3: none met; the hand-off window closed), a peer's livery (4: New is right; Classic's
fault is row 4 now), a peer's smoke (5: not a peer difference; row 5 now), the ground hold's residue (7: the loading
screen lifting while the layout's start rule still cut at once). The World in the hangar: none in either renderer once
the flight's timers are cleared at its end (main.js `flightLater`; before, up to 15 s after a flight's start); the
packet's 64 MiB high-water (gfx.js, now bounded).

**Verdict for Low: yes** (low finish), on this Mac: nothing most sessions meet is missing or visibly worse in New at Low.
Evidence: `tools/gfx/readiness.py` re-run at Low after these changes (81 states, `low-finish/readiness_low/`): no core
error, failed layer, first draw in play or dead core in any state; every Classic owner covered but the player's own vehicle
root (`misc_Group`, as before); the ground hole under load closed (4x throttle, 12 busy processes: 0 of 10 runs, before 2 to 6
of 10). The helicopter's rotor disc (row 1, every Dragonfly flight, was the one reason against a yes): the dark disc above
the cabin and on the runway is drawn in both renderers in the pair `nyc_heli_up` (`31_nyc_heli_up.png`, crop
`heli_crop.png`); not examined in flight at a distance or at speed, so it stays listed until the vehicles session confirms.
Row 4 (no livery in flight) is Classic's, not New's. The rest is online-only, above Low, or rare. Not run on the tablet.

### Fallback safety (after this PR)

| Case | New before (main) | New after | Classic |
|---|---|---|---|
| core killed mid-flight (the next call throws, as a trap) | (already handled) | last frame held 4 s with "The New renderer stopped working: restarting with Classic", reload, Classic hangar at 6 s with the notice | n/a |
| core killed in the hangar | (already handled) | the same | n/a |
| wasm request blocked | 3D view blank forever, no message | message, Classic hangar at 5-6 s | n/a |
| no WebGL 2 | blank | message, reload; Classic then fails too (it needs WebGL 2): the same as Classic on that device | three throws: "Error creating WebGL context" |
| context lost, not restored | blank (flat 23 of 255) | the same | the same (blank) |
| context lost and restored | black forever | "The graphics were reset: restarting", New hangar at 4.5 s | keeps flying (three restores itself) |

### Memory over a long session (New, Low, NYC)

`tools/gfx/longsession.py`, 10 minutes, the same script in both renderers:
- route: NYC at Low, the vehicle put at the next of six points across the city every 30 s;
- events: a crash, a vehicle switch and a restart, in turn, every 60 s;
- samples: every 10 s, after `gc()`.

New: `memory/memory.json`; Classic: `memory_classic/memory.json`.

| s | event | New JS heap MB | Classic JS heap MB | New core meshes MB | New core textures MB | wasm heap MB | core drawables | layers' ids (drawables) |
|---|---|---|---|---|---|---|---|---|
| 0 | hangar | 106 | 79 | 33 | 104 | 67 | 121 | 121 |
| 10 | flying | 1072 | 1110 | 369 | 427 | 193 | 7692 | 514 |
| 70 | crash | 1049 | 1080 | 369 | 428 | 193 | 8067 | 721 |
| 130 | switch to Viper | 1330 | 1308 | 486 | 432 | 193 | 8254 | 611 |
| 190 | restart | 1325 | 1353 | 436 | 429 | 231 | 8182 | 632 |
| 310 | switch to Dune Buggy | 1304 | 1514 | 399 | 395 | 231 | 8065 | 600 |
| 430 | crash | 1359 | 1371 | 374 | 395 | 231 | 8166 | 701 |
| 490 | switch to Speedboat | 1688 | 1684 | 474 | 388 | 231 | 8320 | 591 |
| 550 | restart | 1635 | 1635 | 440 | 388 | 231 | 8278 | 609 |
| 600 | hangar again | 1656 | 1628 | 261 | 66 | 231 | 105 | 102 |

- **GPU memory levels off.** The core's meshes stay at 370-490 MB and its textures at 390-430 MB. They follow where the
  vehicle is and which vehicle it is, not the session's length. No error event in 600 s.
- **The layers' ids level off.** Drawables stay at 600-750; meshes, material instances, textures and instance sets stay
  flat too. A crash adds ~120 drawables (the break-up pieces), and the next restart or switch takes them back. The
  core's live drawables stay at 8.0-8.4k.
- **The wasm heap grew once**, 193 to 231 MB at the first restart, and stayed there (wasm memory does not shrink).
- **The JS heap** grows from ~1.07 GB to ~1.65 GB over the session. It is the same in Classic at every sample (within
  ~10%, the Dune Buggy's 1.3 against 1.5 GB aside). It is the game's, not New's: a separate item for both renderers.
- **Back in the hangar** New kept 261 MB of core meshes (item 9c then). Four flights to three maps with the hangar between
  them held it at 180-197 MB: bounded. Readiness 2 frees the city's and towns' meshes with their World: 33 MB after each.

### Not checked

- Two real pages in one multiplayer room (needs PeerJS's broker; reviewed by code and by a peer made in the page).
- The tablet: every check above is on the Mac's Chrome.
- Low memory pressure.
- The `?viewer` developer pins: `viewer.js` poles are not drawn in New, only their labels (a developer tool).
- The fighter HUD at Medium+.
- Lightning's flash: the storm shots never caught one. By code, `hemi.intensity` reaches `frameGlobals`.
- Photo, replay and share features: none exist in the game.
- Ultra.

## Re-running it

```sh
python3 tools/test/parity_all.py --out /tmp/sweep                 # 4 maps x noon, sunset x every pose; every layer alone, then all together
python3 tools/test/parity_all.py --quick --out /tmp/quick                # ~2.5 min: NYC noon, 3 poses, all together + the layers whose files changed
python3 tools/test/parity_all.py --out /tmp/sweep --maps nyc --times noon --layers world.water,world.deck   # a part
python3 tools/test/layercost.py --out /tmp/cost.json               # per-layer update ms and packet bytes, NYC Low avenue flight
python3 tools/test/drawcost.py --out /tmp/draw.json [--profile route] [--root <another copy>]   # the draw side's CPU at the diagnostics' poses A, B and route, CPU throttle 4x
python3 tools/gfx/vertcount.py --out /tmp/vert [--poses A,B,C]     # vertex work per layer and program: vertices, triangles on screen / outside the frustum / under a pixel (#642 vertex cost)
```

- **`parity_all.py`** imports `parity.py` (the same launch, settings, owner showing and hiding, and every
  `tools/test/parity_layers/*.py` spec). Per map: one game start in New (its registry names the shots), one in Classic,
  and only if a shot failed, Classic again for those shots (the noise floor). Both times of day are set in the same
  flight (`World.setTime`, lighting settled). Per pose the world streams once (test stepper, as `goto.py --later`) and
  every layer's prep runs once; then each shot only changes what is shown: every object's visibility and layer mask are
  put back as they were after the preps, every layer's shot pin is applied (the vehicle's hides the crew: put back for
  the shots that show the crew), and the shot waits for two frames the core really drew. Poses:
  `tools/test/parity_layers/sweep_poses.json`. Out: `sweep.json` and `sweep.md` (the failing shots), all pictures.
- **Wall time:** one full sweep (4 maps x 2 times, 18 poses, 44 shots a pose: 43 layers alone + all together) took
  **43 min** on this Mac (load 4-15): 11 game starts (8 + 3 noise launches, 75 s of loading in all), 74 pose visits,
  3,256 screenshots. A healthy pose costs 20-30 s per side: streaming settle 4-8 s (the first pose of a place; one
  round for a pose within 150 m of the last), the layers' preps 3-8 s (buildings, flora, traffic, crowd, layout, airport;
  each once per pose), then 44 shots at about 0.45 s each (restore, pins, show, two drawn frames, PNG). Per map: NYC
  12.3 min (12 pose visits a side), islands 4.6, Lauterbrunnen 7.3-7.9, canyon 19 min, of which ~13 min were shots
  waiting out the 120-frame timeout after the core died there (fault 2, since fixed: canyon alone now 295 s, 264 of 264 shots pass). Without that a full sweep is about
  30 min: shots ~60%, preps ~20%, streaming ~15%, starts ~5%. Per-layer shots dominate, so the author's loop below
  cuts them first.
- **Quick loop (`--quick`, ~2.5 min measured)**: NYC, noon, three poses (cruise, street, harbour), all together plus
  alone only the layers registered in files under `src/gfx/layers/` that differ from `origin/main` (or `--alone`), no
  noise launch; one game start per mode. Measured 148 s with 9 changed layers (10 shots a pose), 140 s with none (1
  shot a pose): it is now bound by the two starts (~9 s each) and each pose's streaming and preps (~17-27 s), not by
  shots. To get under 2 minutes: `--poses cruise,harbour` (about 105 s), and next, run only the preps of the layers
  shot alone plus all together's (the crowd's and traffic's preps are a third of a pose), and keep one Chrome page
  per mode alive between runs (a page reload instead of a game start). The full four-map sweep stays an occasional
  run (before a merge that touches several layers, or after a port lands).
- **Targets:** mean absolute difference at most 1.0 of 255 and at most 0.5% of pixels over 8/255. A failing shot whose
  Classic-against-Classic difference at the same shot is at least two thirds of it is marked `noise` (Classic does not
  agree with itself there), else `FAIL`.

## Layers (registry, 2026-12-19)

46 registered ids at the sweep (#642 world rest added 10: the ribbons, the landside road, six sites, the landmarks, the sea of cloud). "Alone, maps" is where the layer alone met the targets in the final sweep (both times unless noted);
every one also met them in the all-together shots wherever those passed.

| Layer (Classic owner name) | Port | Low status | Alone, maps |
|---|---|---|---|
| `world.sky` | P5a | ported; the planet below the horizon from high up since #642 world rest (`sky_low_space`, [notes](layers/notes/world-rest.md)), not the table's ground-map rows | all four |
| `frame.globals` | P1 | ported (no drawables) | n/a |
| `world.terrain`, `world.patch`, `world.detail`, `world.tiles.group`, `farfield` | P1 | ported | all four |
| `world.layout.group` | P3 | partly: ground, streets, pavements, cliff chunks (walls and railways: `world.layout.structures`) | all four (Lauterbrunnen after the cliff-group spec fix) |
| `world.roadGroup.structures`, `world.towns.bridges`, `world.layout.structures` | P3 | road structures (#642, [notes](layers/notes/road-structures.md)): bridges, tubes, portals, street lamps (posts and glow), New York's landmark bridges at Low, the layout's retaining walls and railways (the ribbons: `world.roadGroup.ribbons`) | nyc (quick sweep, noon: MAD 0.003-0.043 alone at cruise, street, harbour); Lauterbrunnen by pictures only |
| `world.towns.city`, `.far`, `.sky`, `.furn`, `farCity` | P2, P2b | partly: no relief, signs, destruction, interiors (Medium up anyway) | all four; `world.towns.city` fails only at the NYC cruise pose (open fault 4) |
| `world.water` | P5b | ported (with shore, layout water, lakes) | all four |
| `world.clouds.mesh`, `world.deck` | P5b | ported (not the from-space height fog above ~6 km) | all four |
| `world.rain`, `world.snow`, `world.streams.group`, `world.falls.group` | P5b | ported | all four (rain and snow not visible in clear weather: shots compare empty) |
| `world.flora.group`, `canopy` | P4 | ported at Low; impostor sets split under the core's 32,767 (fault 1, fixed) | nyc, Lauterbrunnen, canyon (noon, flora set after the fix); islands |
| `F.ac.root` | P6, P6b, P9 | partly: no cabin night lamps (the break-up pieces, additive flames: P9; the fighter's HUD: `F.hud`, P9) | all four |
| `F.ac.crew`, `walker`, `world.crowd.group`, `world.crowd.fallers` | P7, P7b | ported (walker not in the sweep: needs the player out) | all four (crew, crowd, fallers) |
| `traffic.cars`, `traffic.signals` | P8 | ported; draws far more than Classic (Draws) | all four |
| `airport.ground`, `airport.lights`, `world.papi`, `world.rabbit` | P8 | ported (the canyon death blamed on `airport.ground` was flora's: fault 2, fixed) | all four |
| `world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`, `world.airfield.signs`, `airport.nameBoard`, `airport.fence` | P8b | ported (the landside road: `airport.road`) | nyc, islands, Lauterbrunnen |
| `traffic.birds`, `traffic.boats`, `traffic.balloons`, `traffic.pattern`, `traffic.heli` | P8b | ported; their pin throws where there are no boats (open fault 3) | nyc, islands (pinned); unpinned elsewhere |
| `fx.smoke`, `fx.fire`, `world.destruct.group`, `F.sonic.vapour`, `F.sonic.plasma`, `F.sonic.ringWarm`, `F.nav`, `F.hud`, `F.boatFx.mesh`, `F.streaks.lines` | P9 | ported at Low: every particle (moved in the vertex stage), a building's debris, glass, rubble, scorch marks, burnt cavities and toppling top, the sonic effects, the landing-light beams and (a visual trade) their ground pool; the vehicle's break-up pieces and additive flames are `F.ac.root`'s ([notes](layers/notes/effects.md)) | not in the sweep (transient: shot as strips, the notes) |
| `world.roadGroup.ribbons`, `airport.road` | world rest | ported (#642 world rest, [notes](layers/notes/world-rest.md)): the road tiles' tarmac and markings, decks' carriageway, shoulders, pavements and kerbs, paths and plazas, the skirts off a city; the airport's landside road | nyc (quick sweep: 0.000-0.004 alone), islands, Lauterbrunnen (0.002 alone at the airfield); off the sweep poses by parity.py (below) |
| `stuntPark`, `waterPark`, `evelJump`, `evelJump-chute`, `world.pad.group`, `world.marina.group`, `world.towns.landmarks` | world rest | ported (#642 world rest): the sites, the Statue of Liberty, Lauterbrunnen's cable-car cables; the stunt parks' night pool glow and the statue's distance levels since #642 looks rest | all four (alone, by parity.py at poses of their own, below) |
| `world.space.sheet` | world rest | ported (#642 world rest): the sea of cloud from above | islands at 40 km: 0.22 / 0.69% looking down (fails the 0.5%); at a low angle 4.3 / 14% (Classic's coarse ground map next to the local world not baked) |
| `world.towns.chunks`, `world.towns.rails`, `world.towns.river` | towns | ported (#642 towns, [notes](layers/notes/towns.md)): the towns' buildings outside a city (walls cut into plain pieces for `facade_lean`, roofs, steeples, porches, balconies, piers), the railways (`struct_low`, the layout's clip per triangle), the canyon's river (`river_low` since #642 looks rest: ripples and glints from one read) | islands, Lauterbrunnen, canyon (by parity.py at poses of their own and by pictures, below); the railways NYC too |
| `dev.grid` | T1 | development aid, off in play since #642 looks rest (made only once shown; not in the sweep) | |

## Results of the sweep

The final sweep on this branch (`parity_all.py`, all layers registered, Lauterbrunnen re-run after the cliff-group
fix). Per pose: how many of the 43 layers alone met the targets (and of those, how many only fail because the core
reported errors at that pose), then all together.

| map | time | pose | alone: pass / at targets with core errors / fail | all together (MAD / % > 8) |
|---|---|---|---|---|
| nyc | noon | cruise | 42 / 0 / 1 (`world.towns.city`: fault 4) | 0.25 / 0.49 pass |
| nyc | noon | street, harbour, high, park, airfield | 43 / 0 / 0 each | 0.003-0.017 / ≤0.07 pass |
| nyc | sunset | cruise | 42 / 0 / 1 (`world.towns.city`: fault 4) | 0.28 / 0.77 **fail** (fault 4; Classic against Classic 0.002) |
| nyc | sunset | street, harbour, high, park, airfield | 43 / 0 / 0 each | 0.004-0.008 / ≤0.03 pass |
| canyon | noon | airfield, low_out | 43 / 0 / 0 each | 0.020, 0.028 / ≤0.07 pass |
| canyon | noon | high_far | 43 / 0 / 0 (was 0 / 0 / 43: the core died here, fault 2, fixed) | 0.014 / 0.026 pass |
| canyon | sunset | airfield, low_out, high_far | 43 / 0 / 0 each (was 0 / 0 / 43: fault 2) | 0.002-0.010 / ≤0.014 pass |
| islands | noon, sunset | airfield, lagoon, high_far | 43 / 0 / 0 each | 0.003-0.029 / ≤0.05 pass |
| Lauterbrunnen | noon | airfield, falls | 43 / 0 / 0 each | 0.006, 0.079 / 0.05 pass |
| Lauterbrunnen | noon | high_far | 0 / 42 / 1 (`world.flora.group` 0.72 / 0.74%: fault 1) | 0.006 / 0.02 pixels pass, core errors |
| Lauterbrunnen | sunset | airfield, high_far | 0 / 43 or 42 / 0 or 1 (flora: fault 1) | 0.005, 0.002 pixels pass, core errors |
| Lauterbrunnen | sunset | falls | 0 / 42 / 1 (`world.flora.group` 12.3 / 10.9%: fault 1) | 0.65 / 2.71 **fail** (fault 1) |

So, at Low: every layer matches Classic alone and together at NYC (but for the known tower) and the islands, at both
times; Lauterbrunnen matches but for the near tree impostors once their set passes the core's instance limit (fixed since:
Open 1); canyon
matches until `airport.ground` crashes the core, after which nothing can be compared there. No failure in this table is
Classic's own noise (the Classic-against-Classic launches gave 0.000-0.003 at every failing shot).

## Anomalies the sweep was asked to resolve

- **Water and clouds at 45 / 0.2 / 42 of 255: the test, not the renderer.** Two set-up faults, found by looking:
  1. `world.water` draws the sea plane and also the core's shore, the layout's water and a city's lakes, which Classic
     keeps in other owners (`world.shoreWater`, `world.layout.group`, `world.towns.group`). With only `world.water`
     shown, Classic drew the distant plane and New the whole harbour: 32.4 / 34.7% at the NYC harbour at noon
     (seen in the pictures: Classic water only at the far shore, New the whole harbour). Fixed in the test: `tools/test/parity_layers/water.py`
     names those objects with a new spec key, `objects` (parity.py: drawn when the layer is wanted, whatever their
     owner; taken off Classic's camera when the layer is not wanted and their owner is shown). The same pose: 0.11 / 0.09%.
  2. Every sunset shot of a run that changes the time after a shot differed by about 110 of 255 (New's clear colour
     (10, 17, 29) against Classic's (172, 127, 89)): `Layers.only` had hidden the sky's bake quads (they were
     `ctx.drawable`s), so the change of light baked an empty sky table and every colour read from it went dark. A
     renderer fault the tooling exposes (any tool that hides `world.sky` and changes the light), fixed in `layers/sky.js`:
     the quads are no longer `ctx.drawable`s (only the bake views draw their bits; `dispose` destroys them).
  Neither is in water or clouds themselves: with both fixed, the water and cloud layers pass at both times
  (`world.water` 0.002-0.11 of 255, decks and puffs 0.0).
- **Visibility caching: fixed in `layers.js`, once for every layer.** `Layers.show(id, on)` now acts only when the shown
  state changes. Before, every `Layers.only` (parity.py, before each shot) showed all of a layer's `ctx.drawable`s again
  and a layer that sends only changes never hid them again. Who was hit (they track what they sent and use
  `ctx.drawable`): `world.deck` (both decks drawn in clear weather in New: 2 extra 60 km blended draws, invisible at
  opacity 0), `world.clouds.mesh`, `world.rain` / `world.snow` (hidden in clear weather; shown with stale positions),
  `world.water`, `world.streams.group` / `world.falls.group`, `F.ac.root`'s solo meshes. Not hit: `world.tiles.group`,
  `world.towns.city`, `farfield` and `world.layout.group` make their drawables with `gfx.createDrawable`, which
  `Layers.show` never touches (the flora port's suspicion about `tiles.js` does not hold); `world.sky`, the terrain
  layers, `world.flora.group`, `canopy`, the people, traffic lights, the airport and air/water layers send every
  frame. Why not "every layer sends every frame": `world.layout.group` sent ~700 visibilities (2.7 KB) a frame that way
  and now sends only changes (below). A layer that tracks must still send everything when it goes from hidden to shown
  (its `wasOn`): all of the above do.
- **Frames Filament skipped:** only the flora capture was affected (fixed in #667: it waits for `stats.frame` to move).
  The sky table's bake and readback and the decks' copy of it are safe by the core's design
  (`gfx/core/core_views.inc`, `core.cpp sg_frame`): on a frame with `beginFrame` false neither the pending `once` views
  nor the queued readbacks run (`issueReads` only runs inside a drawn frame, after the views), so the next drawn frame
  renders the views and then reads them; the readback promise resolves from the event whenever that is. The decks'
  copy view has a higher id than the sky's views and draws the sky's quad itself (no texture read), so its order holds.
  Nothing else is one-shot: uploads, mip generation and creation records are applied at submit, drawn or not. The test
  tools were not safe: parity.py waited six animation frames, so under load a shot could show the frame before the
  change; it now also waits for two frames the core drew (`stats.frame`), as `parity_all.py` does.
- **Layer bits: no collision.** Who uses what (every `BITS` use in `src/gfx/`):

  | Bit | Name | Drawables on it | Views that draw it |
  |---|---|---|---|
  | 1 | `world` | every drawn layer | view 1 |
  | 2, 4 | `cockpit`, `hud` | none: free (not "all 8 taken", as LAYERS.md said) | view 1 |
  | 8 | `debug` | `dev.grid` | view 1 |
  | 16 | `ground` | terrain, patch, detail, tiles, far field; and now the layout (it asked for `BITS.layout`, which does not exist, so its drawables were on `world` only and the ground's per-family stats missed it: fixed) | view 1 |
  | 32 | `city` | the buildings; the flora capture's drawables (3 frames at load, 5 km under sea level near the origin, hidden after) | view 1; the capture's two views and the support view (orthographic, a box of at most 40 x 32 x 10 m round (0, -5000, 0): no building reaches it) |
  | 64 | `offscreenHigh` | the sky's high table quad | the sky's high view; the decks' copy view when the camera is high |
  | 128 | `offscreen` | the sky's ground table quad | the sky's ground view; the decks' copy view otherwise |

  The all-together shots show every layer's drawables on screen as in Classic (the results above): no layer's drawable
  is lost to a bit view 1 does not draw, and no offscreen view draws a world drawable (the bake quads are clip-space,
  so a world drawable in a bake view would cover the table).

## All together: what single layers cannot show

The all-together shots (every registered layer but `dev.grid` and `walker`, against Classic restricted to the same
owners) passed at 23 of the 30 pose-times; the failures are faults 1, 2 and 4, each also failing alone. Looked at:

- **Draw order and depth.** The sky stays behind everything at every pose (NYC high and harbour, the islands' lagoon,
  the far poses); the water meets the ground and the layout's edges as in Classic (NYC harbour 0.003, Lauterbrunnen
  falls 0.08, the lagoon 0.003-0.004); the blended things (clouds, decks, the airport's point lights, car lights,
  balloons) draw over the opaque world and over each other in Classic's order at the airfield and city poses (0.006-0.02).
  Rain and snow were not visible (clear weather in the sweep), so blended rain over glass is not covered here; the
  water/cloud port's own storm poses cover rain.
- **Decals with polygon offset** (the airfield's paint on the runways, layout pavers and markings on roads): the
  airfield poses at four maps pass together at 0.006-0.021 (no z-fighting band in the difference pictures).
- **Fog at a distance and at sunset**: `high_far` at the islands, Lauterbrunnen and canyon (noon), and NYC `high`, pass
  together at both times (0.002-0.029): every layer's fog agrees with the others' and with Classic's at 3 km and
  through the sunset ring.
- What single layers cannot show and this did: the sky table baked after `world.sky` was hidden (anomaly 2 above), the
  water belonging to three Classic owners and the cliff chunks to a fourth (test set-ups), and the shared street table
  written from two sources (fixed).

## Not ported at Low (Classic owners with no New layer)

Classic owners with drawn meshes no New layer, part spec or objects spec covers (the #642 world rest owner dump, per map), so New draws
nothing for them at Low:

| Owner | What | Maps |
|---|---|---|
| `misc_Object3D` | an empty group (no meshes) | all |
| `world.deck2`, `world.shoreWater`, `world.layout.cliffGroup`, `traffic.vehicles`, `F.traffic.group` | listed but drawn: by `world.deck`, `world.water` (the shore: parity 'objects'), `world.layout.group` (the cliff chunks: 'objects'), the traffic and air/water layers (parts) | all |

Nothing static is left at Low (the owner dump after #642 towns: no owner left on any of the four maps): the towns' buildings
outside a city, the railways and the canyon's river, the last of `world.towns.group`, are `world.towns.chunks`,
`world.towns.rails` and `world.towns.river` since #642 towns (below; the effects and destruction: #642 P9, `fx.smoke` /
`fx.fire` the particle pools the dump before it showed as `misc_Mesh`). The owner dump that says so, per map: `python3 tools/gfx/ownerdump.py --out DIR` (a Classic
flight at Low per map: every top-level owner with drawn meshes no layer, part spec or 'objects' spec covers, its
triangles and its share of a 320 x 180 render; give a pose high up and cloud to count the space view's owners).

Also unported, not separate owners: the cabin night lamps (vehicle.md), the astronaut's transparent slots if any remain
(people.md), the from-space fog of clouds and decks and the sky table's
ground-map rows (world-rest.md; no Low program reads them), Medium and above.

## The visible losses closed (#642 looks rest, 2026-12-20)

What the port PRs listed as looking worse in New at Low, by look (Classic | New before | New after pictures in the PR):

- **`dev.grid`** is off in play: made only once shown (`Layers.show`, parity.py). -1 draw, -45 lines (90 vertices) in every flight, and the test material no longer fetched.
- **Debris chunks** (`world.destruct.group`): per-face colours from the bits of the cell Classic's chunk shows (wall or
  glass by WINDOW_RECTS), a shade per face and per chunk, the window face glossy: no texture read, `inst_std_low` as before;
  +2 instanced draws while windowed chunks fly (whole / walls / window face), the same triangles. Notes: effects.md.
- **The toppling top** now topples in New's city (destruction.js topple(): the debris material when the city has no three
  material); before, the top section vanished. Seen: NYC, an 88 m tower hit at 0.72 of its height (PR pictures).
- **The canyon river**: `river_low` (118 fragment instructions, 1 read, no branch; struct_low's 7 / 0 before);
  fragments a pixel the same (canyon street pose: 1.212 both, the river 0.138 of it). Notes: towns.md.
- **The stunt parks' night pool glow**: `glow_quad_low` (51 / 1 / 0). **The statue's levels** by the core (DRAW_BOX
  `SG_BOX_NEAR`, new: INTERFACE.md): 91k triangles near, 26k at 900 m, 8k at 2.4 km. Notes: world-rest.md.
- **Kept, measured**: the landing light's pool stays a ground decal (a spot per vertex: +32 vertex instructions in each
  lean program, and it cannot show on quad walls); notes: effects.md. **The fighter HUD** compared by picture at last
  (Classic's overlay needs a running flight): the same symbology, Classic's strokes bolder (not fixed). **Space at dusk,
  night and next to the local world**: the same at Low in these runs (world-rest.md).

## The towns outside a city (#642 towns, 2026-12-20)

The last static owner at Low: the towns' buildings outside a city (islands, the canyon, Lauterbrunnen), the railways and the
canyon's river of `world.towns.group`, now `world.towns.chunks`, `world.towns.rails` and `world.towns.river`
([notes](layers/notes/towns.md)). The river is lit per vertex with Classic's colour; its ripples and glints per pixel from one read of its own ripple map
since #642 looks rest (`river_low`). Walls, roofs (their
colours), fascias, ridge caps, steeples, verandas, balconies and their railings, motel walkways, bungalow decks and piers:
everything the town Builder writes. Composed walls are cut into plain pieces on the build side in New only
(`Builder.cutWall`: plinth, door, ground floor, band, shop bays, upper floors), so `facade_lean` draws all of them (its cut-out
cells with `facade_lean_cut`, a damaged piece with `building_low_dd`); no new material output. The railways draw with
`struct_low`. Pictures (Classic | New before | New after at noon, dusk and night) and crops: the PR.

- **Parity** (`parity.py tools/test/parity_layers/towns_poses.json --layers world.towns.chunks,world.towns.rails --later`, noon,
  Classic restricted to the two): islands from the air 0.079 / 0.28% (pass), roofs 0.768 / 2.12%; Lauterbrunnen from the air
  0.742 / 2.64%, the main street 4.00 / 9.70%, the church 2.15 / 5.76%; canyon from the air 0.190 / 0.66%, its street 1.11 /
  3.17%. Classic against Classic 0.000 / 0.00% at all seven. Like the city's (street 12.6 / 36.6%), the walls differ by design
  (`facade_lean`: the windows' panes, mullions and frames, lit flats, shop colours); the difference pictures show only window
  detail, frame edges and the plinths' top lines, no missing or extra geometry. Judge them by the pictures, not the
  thresholds (left as they are).
- **Fragments a pixel** (`fragcount.py --location ... --at`, 1920 x 934, New with the towns / New with them hidden / Classic
  restricted to New's layers): Lauterbrunnen from the air (`LA=-2700:700:900:90`) 2.134 / 2.052 / 2.304, over the main street
  at 40 m (`LS=-1560:610:790:300`) 1.580 / 1.427 / 1.727; islands, the marina village from the air (`IA=5000:60:-3400:120`)
  1.429 / 1.383 / 1.437, at 25 m (`IS=5300:30:-3700:90`) 1.417 / 1.348 / 1.407. The town walls alone: New 0.351 / 0.613 /
  0.256 / 0.292 against Classic's 0.382 / 0.651 / 0.259 / 0.308 (the tiles drawn near-first, `DRAW_PARTS`). A vehicle held at
  street height crashes into the buildings (their pieces then draw with `building_low_dd`): count from above the roofs.
- **Draws and triangles after culling** (the towns shown against hidden, New): Lauterbrunnen air +44 draws, +223k triangles,
  street +92, +192k; islands air +28, +102k, by a wall +34, +56k; canyon air +24, +25k, street +39, +17k.
- **Memory** (GPU: the towns' meshes in the core, within view + 1 km; Classic: its chunks within view, 31 B a vertex as three
  uploads them; JS: every chunk's arrays): Lauterbrunnen 32.7 MB (1.05 M vertices, 527k triangles) + rails 1.8 MB against
  Classic's 22-23 MB; JS 120 MB against Classic's 94 MB (the cut's extra vertices in the 780 chunks built but not yet in
  reach). Islands 14.7 MB against 10.8-11.4; JS 11.7 against 14.5. Canyon 1.8 + 0.3 MB against 1.6; JS 1.8 against 2.4. The
  cut costs +50% vertices against Classic's quads (Lauterbrunnen within 5 km: 595k -> 895k); a vertex is 28 B (the city's
  layout) against three's 31; a chunk's uv and index arrays are dropped once uploaded.
- **CPU** (4x throttle, the two layers' stream + update, a page frame, Lauterbrunnen at rest): 0.21-0.30 ms; the page's JS a
  frame with them shown against hidden within the load's noise (p50 14.0-15.7 ms both ways, load 10-14).
- **Every tier**: New made at Low, Medium, High and Ultra on all four maps: both layers made at every one (Medium up: the same
  three failures as main, `world.airportLOD`, `world.radar`, `world.flora.group`).

## The rest of the static world (#642 world rest, 2026-12-20)

What a child flying any map in New at Low still found missing after the road structures (#699), ported: the road ribbons
outside the baked layout and the skirts off a city (`world.roadGroup.ribbons`), the airport's landside road
(`airport.road`), the sites (`stuntPark`, `waterPark`, `evelJump`, `evelJump-chute`, `world.pad.group`,
`world.marina.group`), the Statue of Liberty and Lauterbrunnen's cable-car cables (`world.towns.landmarks`), the view
from space (the planet below the horizon in `world.sky`, `world.space.sheet`). Notes: [world-rest.md](layers/notes/world-rest.md).

- **Parity, alone, at poses of their own** (`parity.py --later`, noon, every new layer shown together; Classic restricted
  to them): islands stunt park 0.027 / 0.06%, water park 0.026 / 0.08%, rocket pad 0.002 / 0.01%, marina 0.004 / 0.02%,
  roads from 3.6 km 0.000 / 0.00%; NYC statue 0.119 / 0.35%, stunt park 0.047 / 0.13%; canyon Evel's jump 0.012 / 0.02%,
  landside road 0.218 / 0.06%; Lauterbrunnen roads from the air 0.051 / 0.25%, cables 0.000 / 0.00%. All pass.
- **Sweeps** (same session as main's): NYC `--quick`: every changed layer alone passes at cruise, street, harbour;
  all together fails as on main (11.647 / 8.860 / 0.310 against main's 11.646 / 8.860 / 0.304: the lean facade, by
  design). Islands and Lauterbrunnen (`--quick --maps islands,lauterbrunnen`): 143 of 144 shots pass; Lauterbrunnen's
  airfield all together 0.116 / 0.53% against main's 0.092 / 0.465% (the new ribbons' and cables' edges add 0.065% of
  pixels; by look nothing lost).
- **Fragments a pixel** (`fragcount.py`, New, 1920 x 934, against main): A 1.557 / 1.557, B 1.259 / 1.259, the statue
  (`--at LIB=-6744:110:16150:0`) 1.143 / 1.144, the NYC stunt park (`STUNT=-7600:160:14900:0`) 1.331 / 1.322 (+0.009).
- **Draws and triangles** (the new layers shown against hidden, submitted = visible after culling): islands stunt park
  +26 draws, +40k triangles; islands from 3.6 km +48, +82k; canyon landside road +27, +11k; Lauterbrunnen roads from the
  air +72, +120k; NYC statue +10, +136k (its scan's nearest level, 91k).
- **CPU** (`drawcost.py`, 4x throttle, NYC, load 21-30): the new layers' updates 0.18-0.21 ms a drawn frame together (each
  p50 at most 0.015 ms), after sending their state every 8th frame (0.36-0.45 ms before that); coreLoop.frame p50 against
  main in the same session: A 11.3 / 10.7, B 14.2 / 14.2, route 14.2 / 13.9 ms (within the load's noise).
- **Memory in the core**: the ribbons 0.7-1.2 MB (islands), 1.8 MB (canyon, NYC), 6.2 MB (Lauterbrunnen, with the
  skirts); the sites as Classic uploads them (stunt park 25k triangles, water park 18k, pad 4k, marina up to 159k with its
  boats, the statue 91k, the cables 3.3k lines).
- **Every tier**: New made at Low, Medium, High and Ultra at all four maps: the new layers made at every one; Medium and
  up logged three layer failures (`world.airportLOD`, `world.radar`: `map` of undefined; `world.flora.group`:
  `instanceCount` of null), none at Low on any map. They now fail soft with one console warning each (warm trim,
  2026-12-20): above Low the trees draw their Low far form for the impostor chunks (no near star impostors: Flora
  makes `nearImp` and the 4-spoke `g4` form at Low only), and the airport's buildings (the terminal shell, its far
  form, the parked planes' mid and far stand-ins, the radar) are left out, since their lean atlas (`m._A`) exists only
  at Low; the parked planes, beacon, sock, signs, board and fence still draw. The Medium port has to give those
  meshes a non-lean building material. **Done (#642 Medium):** every building material carries its atlas, the trees'
  lean forms exist at every tier: "Medium and above" below.

## Per-frame cost of the JavaScript round the core

`tools/test/layercost.py`: New, NYC Low, noon, clear, every layer shown but `dev.grid`; the flight is the game's own
(unpaused), the vehicle posed over its physics each step 150 m above the street up the avenue from 33rd St at 55 m/s
for 20 s (camera moving), then held for 10 s (still). M1 Pro, Chrome, 1280x720. Machine load (1-minute) 16-20 for
both runs, so read the milliseconds as ±10%; the tablet's JavaScript is several times slower.

| | before (main + the sweep's correctness fixes) | after (the cheap wins below) |
|---|---|---|
| all layers' updates, p50 / p90, moving | 1.87 / 2.08 ms | 1.27 / 1.54 ms |
| all layers' updates, p50 / p90, still | 1.82 / 1.97 ms | 1.23 / 1.39 ms |
| core `sg_frame` CPU p50 (moving / still) | 1.15 / 1.09 ms | 1.19 / 1.12 ms |
| packet bytes a frame (moving / still) | 143 / 42 KB | 140 / 38 KB |
| draws submitted / after culling (p50) | 470 / 347 | 471 / 349 |

Per layer (mean ms a frame, moving / still; packet bytes a frame, moving / still); layers under 0.008 ms and 500 B left out:

| layer | before ms | before B | after ms | after B | what it does every frame that it need not |
|---|---|---|---|---|---|
| `world.layout.group` | 0.54 / 0.55 | 2711 / 2708 | 0.21 / 0.21 | 2412 / 2392 | was: every shared instance's parameters keyed by a string of all their values, the street tables (`gTables`, 288 floats) joined into a string per instance, ~700 visibilities sent. Now value-by-value compares, tables once a frame, visibility only on change. Left: the 2.4 KB is the shared `gTables` texture flipping between the place's rock bands and none (open fault 5) |
| `world.towns.city` | 0.50 / 0.43 | 86 K / 0 | 0.50 / 0.43 | 89 K / 0 | a JavaScript frustum test of every live drawable against its own box each frame (hundreds), and the per-kind stats. Larger fix: give the core a box per drawable (it culls by the mesh's box only, so a tall group's cells sharing one mesh cannot be culled by Filament), or test per tall group and only descend into groups that moved across a plane. The moving bytes are the streaming uploads (6 MB budget) and draw ranges |
| `world.tiles.group` | 0.39 / 0.38 | 4 / 0 | 0.15 / 0.15 | 4 / 0 | was: per tile per frame the same tables joined into strings (`bindTables`), ~25 parameters keyed by strings. Left: `terrainParams` still builds ~25 small arrays per tile per frame to find nothing changed; skip it per tile unless the shared uniform objects' values moved (one signature per frame for `detailU` + `TUBES`) |
| `F.ac.root` | 0.09 / 0.08 | 9.0 K / 8.6 K | 0.09 / 0.08 | 9.0 K / 8.8 K | the whole part table (64 B a part) re-sent when any part moved (the propeller spins every frame); send only the moved rows (sub-rectangles). Also a `Set` of the batch's entries and two `Matrix4`s made per frame |
| `traffic.cars` (not edited: another session's file) | 0.07 / 0.07 | 19.8 K / 18.4 K | 0.07 / 0.07 | 19.4 K / 19.0 K | regroups every visible car by geometry and re-sends every record and box every frame, moving or not (`Inst.send(dirty = true)`); send a geometry's records only when vehicles.js wrote its matrices (a version), or only the slots that moved |
| `world.water` | 0.033 / 0.031 | 5.1 K / 3.4 K | 0.030 / 0.027 | 1.9 K / 0.26 K | was ~26 parameters per material instance every frame; now only changes. Left: the layout group scanned every 10 frames for streamed water meshes (a hook in layout/runtime.js would replace it) |
| `world.flora.group` | 0.032 / 0.030 | 5.8 K / 1.5 K | 0.035 / 0.032 | 5.6 K / 1.5 K | the wind (`FOG.uTime`) and impostor parameters per variant and chunk every frame: the time changes every frame, so it belongs in a per-view global slot (as the crowd's clock) and the rest only on change |
| `world.sky` | 0.014 | 740 | 0.015 | 124 / 89 | was ~25 dome parameters a frame; now only changes (the camera's `clipFromDir` changes whenever it turns) |
| `world.clouds.mesh`, `world.deck` | 0.011, 0.008 | 1172, 844 | 0.012, 0.008 | 652, 252 | now only changes; the deck still sends its two transforms and draw orders every frame (they follow the camera) |
| `world.terrain`, `world.patch`, `world.detail` | 0.022, 0.013, 0.011 | 1080, 82, 3271 | 0.014, 0.004, 0.003 | 1035, 82, 3273 | the patch and detail re-upload their vertices when the World rewrites them (moving: 3.3 KB); the cheaper tables cut the rest |
| `traffic.pattern`, `traffic.signals`, `traffic.heli` | 0.023, 0.010, 0.009 | 2090, 2038, 650 | 0.027, 0.007, 0.009 | 2090, 2044, 650 | not edited (another session's files): records re-sent every frame for one moving object each |
| `frame.globals` | 0.018 | 66 / 43 | 0.019 | 66 / 43 | builds all 27 slots' arrays each frame to send the 1-2 that change |

What was fixed here (cheap wins: an update skips work when nothing changed): `groundKit.js` (`kit.set` compares
values without making a string; `gTables` / `layBits` once a frame, compared in place), `layout.js` (visibility only
on change; a drawable's shared instance kept on it, not looked up by a string key), and a cached parameter setter
(`liteFog.js cachedParams`) in `sky.js`, `clouds.js` (puffs and decks), `water.js`, `falls.js`, `precip.js`. About
0.6 ms a frame on this Mac (32% of the layers' JavaScript), the most in `world.layout.group` and `world.tiles.group`.

## Draw-side CPU at the diagnostics' poses (#642, 2026-12-20)

`tools/test/drawcost.py`: one NYC Low flight kept warm (city loaded: `gfxDiag.js cityLoaded`), Chrome's CPU throttle 4x
as a rough stand-in for the tablet's CPU, the diagnostics' poses A (route t = 20 s) and B (t = 0.3 s) held 2 s + 6 s each
and 6 s of the route; every layer hook timed (the wrappers cost ~15% of the layers' time: compare ratios, not ms). Five
interleaved pairs against main (`--root` a copy of main), machine load 4-9. Before / after, ms p50, ratio = mean of the
pairs (spread in brackets):

| | A | B | route |
|---|---|---|---|
| core `sg_frame` | 3.64 / 3.51 = 0.96 (0.90-1.04) | 4.34 / 4.18 = 0.96 (0.93-1.04) | 4.21 / 3.86 = 0.92 (0.90-0.95) |
| of which `renderMs` (Filament) | 3.42 / 3.27 = 0.96 | 4.09 / 3.89 = 0.95 | 3.95 / 3.55 = 0.90 |
| layers' hooks | 4.56 / 4.75 = 1.04 (0.94-1.17) | 4.68 / 4.91 = 1.05 (0.96-1.16) | 4.77 / 4.69 = 0.98 (0.96-1.01) |
| draws submitted | 470 / 470 | 486 / 486 | 473 / 474 |

The pairs whose two runs saw the same load (1, 4, 5) put the core at 0.90-0.95 and the layers at 0.94-1.02; pairs 2-3
ran the new side under load 7.6-9.2 against 6.0-6.8. What changed:
- **Out of Emscripten's `FULL_ES3` emulation** (`gfx/build/03_core.sh`): every `glBindVertexArray` asked WebGL for the
  element buffer binding (`getParameter`, 1.7% of `sg_frame`'s samples, now 0.3%) and every draw checked for client-side
  arrays Filament never uses.
- **Hidden drawables out of the Filament scene** (`applyLayerMask`, INTERFACE.md section 7): ~4,000 of the ~4,470 live
  drawables are hidden at any time; `FView::partition` 2.9% -> 1.1% of `sg_frame`.
- **The city's frustum test and near-first priority in the core** (`DRAW_BOX`): it moved, but it was not where the
  city layer's time goes; that is its loop over ~3,900 records polling the build side's levels, visibility and
  occlusion (below).

Where the draw side's CPU is now (route, CPU profile, share of the layers' or the core's samples) and what kind it is:

| item | ms (4x) | kind | where it belongs |
|---|---|---|---|
| `world.towns.city` update + stream: polling ~3,900 records (level, visibility, `occ`, material) and every geo's dirty ranges | 1.6 | draw-side (camera + records), fed by realCity.js's LOD and occlusion in JS | the core: levels by distance and occlusion per drawable (below), the layer then only streams |
| CPU occlusion of the buildings (realCity.js `occlude`, occlusion.js; not in the layers: main.js calls it every frame) | ~4 (16% of all page samples, as much as every layer together) | draw-side: camera + static occluder boxes + each mesh's column boxes | the core: occluder records per tile and bounds per drawable uploaded once, the depth buffer and tests in C++, hiding as `DRAW_BOX` culls |
| `world.layout.group`, `world.tiles.group`, `world.terrain`: ~25 parameters a material instance a frame gathered from three's uniforms and compared (`groundParams`, `kit.set`, `kit.tex`) | 1.2 | game state in JS (the World's lighting, satellite balance, tubes) | with the lighting when it moves to the core; meanwhile (JS) one read of the shared values a frame, not one per tile |
| `F.ac.root`, `traffic.cars`, `traffic.pattern`, `F.ac.crew`, heli, crowd, boats | 0.9 | simulation in JS (moving things) | left: they already cross in the frame's one packet |
| Filament `FMaterialInstance::commit` (every material instance, every frame: ~700, a texture rebind each) | ~0.4 | core | fewer instances: the roof furniture's 276 and the cars' 158 are one per instanced drawable |
| console: `missing required attributes (0x319), declared=0x301`, logged by Filament (from inside `sg_frame`'s packet) ~3 times a second for each of a few recently made drawables: a material requiring uv0, uv1, custom0, custom1 (road_low's set) on a mesh with position, custom0, custom1 only. Cause not traced (likely the layout's fade swaps, `DRAWABLE_SET_MI`) | small | a layer's meshes | the mesh declaring what its material requires |

### The buildings' occlusion moved into the core (#642, 2026-12-20)

`realCity.js occlude` (occlusion.js) no longer runs in New mode; the core runs the same algorithm
(`gfx/core/occlusion.inl`, INTERFACE.md `OCC_*`), fed once per record by the buildings layer. **Equivalence**
(`tools/test/occlusion_parity.py`: the JavaScript `occlude()` run beside it on every drawn frame, same camera, same
records): poses B (t 0.3 s) and t 5 s held 3 s each and 40 s of the route, 2,762 drawn frames, 1,192 with occlusion on:
candidates, occluders drawn, corner depths and pixels written identical on every frame; 63,014 tested drawables,
20,752 occluded, every one the same in both (bit-exact: the same f64 / f32 arithmetic, three's `Matrix4.invert`).
Pose A (t 20 s) is above `OCC.h`: occlusion off in both. Extended run (2026-12-20, Low): route times 0.3-30 s, pose A
with the camera held at 149 and 151 m over the ground (on / off either side of `OCC.h`), pose B with the 12 strongest
occluders' buildings damaged (`destruction.js get`: 4,140 occluded drop to 2,896) and the damage reset (back to 4,140),
40 s of the route: 4,544 drawn frames, every count and all 107,510 tested drawables identical.

**Far sets' bounds (fixed with this item).** `realCity.js farSet` built a far set's bounds from its cells' `occL`, which
`occlusion.js worldBounds` drops once it has turned them into `occB`: a far set made again after its cells were tested
had no bounds and was never occluded (both modes; in Classic only cells tested before the set was remade). New made
every record's `occB` as soon as it was made, so every later far set lost its bounds; `parity_all --quick` showed it as
the street pose's `world.towns.city.far` shot alone (Classic occluded two far sets behind the hidden near city, New
none). `farSetBounds` now joins the cells' world boxes (`worldBounds`, the same matrix) in both modes.

`tools/test/drawcost.py` (now also the page's whole JS per drawn frame, every rAF callback, and the JS `occlude`),
4x throttle, two interleaved pairs against main (load 3-6), ms per drawn frame, before / after (ratio of the means):

| | A | B | route |
|---|---|---|---|
| page JS per drawn frame (everything, the core's call included) | 10.54 / 10.95 = 1.04 | 16.06 / 13.63 = **0.85** | 16.25 / 13.83 = **0.85** |
| of which JS `occlude` (per drawn frame; it ran every page frame) | 0.02 / 0 | 4.2 / 0 | 4.1 / 0 |
| core `sg_frame` p50 | 3.22 / 3.34 | 3.89 / 5.51 (+1.6: the occlusion pass) | 3.74 / 5.24 (+1.5) |
| `world.towns.city` update mean | 1.14 / 1.40 | 1.10 / 1.47 | 1.10 / 1.46 |

The wrappers' ~15% applies to the layer columns only. The pass costs ~1.5 ms in wasm against ~4.2 ms of JavaScript
(which also ran on page frames the core did not draw). The city layer's update grew ~0.4 ms. Not `heightAt` (0.5 us a call at 4x).
About half was the records' shape: `occs` / `occLv` added to some records after they were made split their hidden
classes in the layer's per-record loop; `CoreDraw` now makes both (drawcost, 4x, one run each, main / before / after:
A 1.14 / 1.51 / 1.27, B 1.08 / 1.56 / 1.32, route 1.09 / 1.54 / 1.30 ms). The other ~0.2 ms is not traced. Its per-record polling (levels, visibility,
draw ranges, material, boxes) is still there: next step, below.

### The city's distance levels moved into the core; the layer looks only at changed records (#642, 2026-12-20)

`realCity.js levels` (Classic's code, unchanged: once the camera has moved 20 m, each tall group's height level, its
cells near / far / in its far set, a far cell's facing sectors, the roof furniture's visibility and far level, the far
city's classes) no longer runs in New mode: `levelsCore` sends the groups, cells and furniture once (`LOD_*`) and asks
the core each page frame (`sg_city_lod`, synchronous: the far sets, `tallFrom` and the skyline's `skyN` are read back
at once); the answer is one word when the gate is shut, else every group's and only the cells and furniture whose
answer changed (`gfx/core/citylod.inl`, INTERFACE.md `LOD_*`). The records mark themselves changed (`CoreCity.dirty`:
`visible`, `setDrawRange`, a furniture kind's `far`), and the buildings layer's update looks only at those (plus the
drawables made since and a geo's users when its ranges are sent), every record only when a shared switch changes (a
sub-layer, `World.high`, the day's outputs, `NEAR_FIRST`, `DMG.ver`): about 40-80 records a frame on the route instead
of ~3,900.

**Equivalence** (`tools/test/lod_parity.py`: on every frame the JavaScript `levels()` run beside the core's, its own
gate, every field it writes compared and the core's put back; and the layer's sent state against a full look at every
record): Low, poses B (0.3 s), 5, 10, A (20), 30 s held 3 s each (each forced to work the levels out on its first
frame), a climb from pose A to +1,500 m and back (133 re-evaluations, through the cells' far distance and the roof
furniture's levels), pose B with the 12 strongest occluders' buildings damaged and then reset, 60 s of the route (110
re-evaluations): 4,622 frames, 16.0 M record states and 18.2 M layer records compared, **0 differences, the gate the same
on every frame**. Medium, High: the same phases shorter, identical. Ultra: identical with the climb at 75 m/s; the
climb at 187 m/s timed out at Ultra (the page stopped answering for 160 s; with the check on, each frame also runs the
JavaScript levels and a full look at the layer: not traced, see the PR). `occlusion_parity.py`: identical (2,400 route
frames, 74,500 tested). `fragcount.py` at A and B: 1.747 / 1.587 fragments a pixel, the same as main (#688's ranking
kept: the records' boxes are sent as before).

`tools/test/drawcost.py`, 4x throttle, two interleaved pairs against main (before #688; load 4.7-10.6), means:

| | A | B | route |
|---|---|---|---|
| `world.towns.city` update | 2.23 / 0.085 | 2.26 / 0.084 | 2.26 / 0.104 |
| page JS per drawn frame | 13.92 / 11.20 = **0.80** | 17.09 / 14.80 = **0.87** | 17.14 / 14.43 = **0.84** |
| `coreLoop.frame` p50 | 10.59 / 7.99 | 13.17 / 10.68 | 12.93 / 10.47 |
| core `sg_frame` p50 | 4.11 / 3.98 | 6.52 / 6.44 | 6.26 / 6.22 |
| realCity `update` a page frame (of which the levels, New: the core's call) | 0.043 / 0.063 (0.019) | 0.078 / 0.105 (0.021) | 0.242 / 0.239 (0.033) |

The layer's 2.2 ms (wrapped) was its per-record poll; realCity's own level selection was already small per frame (gated
by 20 m of movement): the core's call and the answer cost ~0.02-0.03 ms a page frame. The city layer's `stream` hook
(~0.6 ms: the upload queue, `ranges` over every geo) is left. Left in JavaScript and not in this move: `farCity.js
update` (the far city's classes and facing, per frame), the skyline's block indices (`skyUpdate`), the far sets'
index runs (`farSet`), all driven by the core's answer.

The console warning `missing required attributes (0x319), declared=0x301`: Filament's `setMaterialInstanceAt` check
(RenderableManager.cpp), printed on each `DRAWABLE_SET_MI` of the layout's ground surface meshes (position, custom0,
custom1: `layout.js part`) when a fading chunk's alley / gravel / pavers drawables step to their next `road_low_fade`
instance (`layout.js` fade steps). road_low.mat `requires` uv0 and uv1 only to get them as interpolants (its vertex
stage writes `material.uv0 / uv1` from custom0 / custom1: the normal and record id "for free"); the mesh never needs
them as attributes, so nothing drawn is wrong. Harmless; silencing it would take dummy attributes or a variant without
those requires (layout's and the road material's owners). Since #642 ground adopt the alleys' / gravel's / pavers' outputs (`road_low_vl`, `_vl_fade`) require
no uv0 / uv1 (their swaps no longer log it) and the tarmac keeps one output for every fade step (no swap); the
lean terrain outputs require only what their meshes have (`TERRAIN_REQ`, `ROAD_REQ` templates). Left: the diagnostics'
"old ground" rows swap the tarmac and tiles back to outputs that require more. **Fixed (#642 cull2):** the warning's
real cause in flight was the city (~13,000 at a start, ~40 a second after: required 0x71b / 0xf1b, declared 0x70b, the
facade_lean* outputs require uv1 for an interpolant, and every record was made with building_low, which requires custom3,
then swapped) and the tarmac's drawables (0x319 / 0x301 as they were made): the city's meshes and the tarmac's now
declare uv1 (and the tarmac uv0) over existing bytes, and a record is made with the output it draws with; left: ~380 at
a start (warm-up stand-ins, roof furniture's building_low_f, which reads custom3) and under 1 a second.

## Draws: New against Classic

From the sweep's shots (each layer alone, NYC, noon): New's draws submitted / after the core's culling test
(`statsConfig({ culled: true })`: what WebGL received) / Classic's `renderer.info.render.calls` (after three's
culling, so compare the second and third numbers). Layers with no draws at these poses left out.

| layer | cruise (33rd St, 150 m) | street (5th Ave, 28 m) | harbour (300 m) | airfield |
|---|---|---|---|---|
| `world.sky` | 1 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| `traffic.cars` | **158 / 157 / 2** | **158 / 151 / 3** | **157 / 157 / 0** | **158 / 158 / 2** |
| `traffic.signals` | 4 / 4 / 4 | 4 / 4 / 4 | 4 / 4 / 0 | 4 / 4 / 4 |
| `airport.ground` | 12 / 12 / 12 | 12 / 12 / 12 | 12 / 12 / 12 | 12 / 12 / 12 |
| `world.towns.city` | 23 / 23 / 24 | 8 / 8 / 9 | 2 / 2 / 3 | 7 / 7 / 9 |
| `world.towns.city.far` / `.sky` / `.furn` | 3/3/4, 3/3/3, 16/16/16 | 1/1/2, 3/3/3, 9/9/9 | 2/2/2, 3/3/3, 2/2/2 | 4/4/4, 2/2/3, 4/4/4 |
| `farCity` | 18 / 18 / 17 | 17 / 17 / 16 | 17 / 17 / 17 | 10 / 10 / 11 |
| `F.ac.root` | 22 / 22 / 18 | 22 / 22 / 18 | 22 / 22 / 18 | 22 / 22 / 21 |
| `traffic.balloons` | **20 / 16 / 16** | **20 / 13 / 0** | **20 / 20 / 0** | 20 / 0 / 0 |
| `traffic.pattern`, `traffic.heli`, `traffic.boats` | 2/2/2 each | 2/2/2 each | 2/2/2 each | 2/1/1, 2/1/1, 2/2/2 |
| airport area (`world.airportLOD` 2, radar, beacon, `world.sock` 2, signs, name board, fence: 1 each) | as Classic | as Classic | as Classic | as Classic |
| `world.flora.group` | 26 / 13 / 21 | 31 / 24 / 26 | 15 / 14 / 13 | 12 / 6 / 6 |
| `canopy` | 28 / 13 / 13 | 28 / 13 / 13 | 18 / 10 / 10 | 22 / 10 / 11 |
| `world.layout.group` | 64 / 29 / 35 | 65 / 34 / 39 | 29 / 13 / 15 | 60 / 29 / 34 |
| `world.terrain` | 16 / 11 / 12 | 16 / 11 / 12 | 16 / 16 / 16 | 16 / 9 / 9 |
| `world.tiles.group` | 39 / 11 / 11 | 39 / 11 / 11 | 36 / 5 / 6 | 36 / 12 / 13 |
| `world.water` (with shore and layout water) | 12 / 5 / 8 | 12 / 5 / 8 | 20 / 11 / 11 | 10 / 8 / 7 |
| `farfield` | 1 / 1 / 2 | 1 / 1 / 2 | 1 / 1 / 2 | 1 / 1 / 2 |
| `world.crowd.group` | 1 / 0 / 1 | 5 / 1 / 2 | 0 | 0 |
| **all together** | **485 / 376 / 224** | **470 / 359 / 210** | **395 / 330 / 158** | **420 / 316 / 175** |

- **New draws clearly more than Classic in `traffic.cars`**: ~155 draws where Classic's BatchedMesh makes 0-3 calls
  (one multi-draw; three culls per instance). That is most of the gap in the totals (+150 of +150-170). On the tablet
  (#474: ~7-20 µs a draw) that is 1-3 ms a frame. Fix (traffic.js, another session's file): fewer geometries per frame
  (merge a model's levels into one drawable whose instances pick a level range, or one drawable per model with the
  level in the record), and drop instances outside the frustum in the regrouping loop it already runs.
- **`traffic.balloons`**: 13-20 after culling where Classic draws 0 (street, harbour): the balloons' boxes let them
  through though none is on screen (airWater.js; their culling box should be each balloon's, or the set's union only
  when it is near the frustum).
- `F.ac.root` 22 against 18: the part-table batches (`notes/vehicle.md` option b), as measured there.
- Submitted against after culling: `canopy`, `world.tiles.group`, `world.layout.group` and `world.flora.group` submit
  2-4x what is drawn; Filament culls those for free (box test per drawable), so this costs only the core's packet and
  sort work, not draws.
- `world.layout.group` draws a little fewer than Classic after culling (29 against 35 at the cruise pose): not traced
  (Classic splits some meshes by material group where the core's merged blocks draw one range).

## Warm-up: no program first drawn in play (#642 D1, 2026-12-20)

Every layer declares the outputs it can ever draw (`OUTPUTS`, static data; LAYERS.md "Warm-up"); the loading screen
(and the boot splash, for the hangar) waits while the core warm-draws each (output, variant) once (`MATERIAL_WARM`,
`gfx/core/warm.inl`). The core's first-draw ledger counts any (material, variant) first drawn after loading with no
warm draw: exact, no timing. The hangar job's New step fails unless it is 0.

- **Declared:** 73 layers, 115 programs (output x variant; the 4 crew outputs skinned only: every figure is skinned).
  No baked output is undeclared: `street_low_walk` is gone, `street_low_tarmac` is a bench candidate (the tarmac row's
  reference). GROUND.old's programs before, the facades' diagnostics and what a layer obtains but can never draw are
  declared `warm: false`.
- **Trimmed (warm trim, 2026-12-20):** each entry says when it can be drawn (`maps`, `tiers`, `needs`: LAYERS.md
  "Warm-up"), decided from the code that picks it, and only those are warmed. Programs warmed at Low, before -> after:
  the hangar's boot 27 -> 19 (the tunnel's outputs now warm behind its own opening screen: 17, 2 of them new); a
  flight 117 on every map -> NYC 78-80, Islands 52 (boat) to 65 (plane), Canyon 50 (car) to 64, Lauterbrunnen 60 (car)
  to 64. The first-draw count stays 0 (the extended session: every map by day and night, a crash, rain, storm and
  snow, a plane, a boat and a car, a vehicle switch, the walker, the edge of space, the tunnel; and one flight each
  at Medium, High and Ultra). Programs linked (`loadtime.py`, NYC noon, the Kestrel): the hangar 31 -> 23, flying
  127-129 -> 90-91. Mac, throttle 4x, interleaved runs, load average 13-35: start to hangar 9.1-9.6 -> 8.6-9.3 s,
  start of the flight to flying 21.4-29.6 -> 20.8-25.8 s: within the noise (Chrome on the Mac links in parallel).
  Tablet, estimated at 75-130 ms a program serial: about 0.6-1 s off the boot and 3-5 s off an NYC flight's loading,
  more on the other maps (50-65 programs wanted where 117 were); not measured.
- **Before** (the per-layer warm draws, the ledger on; one session: the hangar, NYC noon with a Viper crash and a boom,
  dusk, night with the lights, Islands in a Speedboat and at night, Canyon, Lauterbrunnen at dusk, the hangar and the
  tunnel): 110 first draws in play, 57 distinct outputs, 9 to 19 each flight: the hangar's own 11 (all of them: the
  splash went before its materials had loaded), the vehicle's outputs every flight, damaged buildings' and the
  far city's, the detail ground's lean outputs, water, the trees' impostors and canopy, smoke, decks, clouds, lamps.
- **After:** 0 in the same session, at every tier (Low to Ultra, NYC). Warmed and never drawn by the end of it: 43
  (mostly damage, night and vehicle-kind outputs this session did not reach). Note: that session's settings had no
  `v: 2`, so main.js reset its tier to auto (High on the Mac): its "Low" figures were High's. After the trim, at Low:
  19 warmed and never drawn over the extended session, each reachable (the PR lists why).
- **Load time** (M1 Pro, CPU throttle 4x, New at Low, NYC noon, 2 runs each; load average 7-16): start to hangar
  6.3-6.5 s before, 8.8-9.3 s after (programs linked by then: 4 before, 29 after); start of the flight to flying
  19.4-25.9 s before, 25.7-30.8 s after (programs linked: 74-88, 123). A second launch with the same profile is no
  cheaper in either (ANGLE's cache on Metal: no measurable help). Tablet, estimated: 75-130 ms a program serial, so
  the hangar boot about +2-3 s and the flight's start about +4-8 s (from ~21 s); not measured.
- **The pace** (warm draws a frame; `window.__skyWarmPerFrame` sets it for a measurement, not a player switch). Mac,
  headless Chrome (it exposes `KHR_parallel_shader_compile`, so Filament compiles asynchronously), throttle 4x, NYC,
  2 runs each, load average 14-200: the warm phase took 8.7-9.9 s at 1 a frame, 6.4-7.7 s at 4, 3.0-3.2 s at 16, with
  the page's frames 220-460 ms apart through it at every pace and the longest 0.7-1.1 s at every pace; start of the
  flight to flying 21-26, 20.6-21.2 and 19.8-20.8 s. On the Mac the phase is bound by frames, not by compiles. On the
  tablet each program is 75-130 ms on the driver's thread whatever the pace, so 16 a frame would hold one frame for
  1.2-2 s; the default stays 4 until the tablet's own numbers (try 4, 8 and 16: the paint step's time and its longest
  frame).
- **Unverified:** the tablet (no run). The ledger tracks GL programs; a driver that builds more per program (ANGLE's
  Metal pipeline per vertex layout and blend, an Adreno recompile on state) is below it. On the Mac a warm draw on the
  core's own vertex layout left the real first draw at 0.3 ms (`prewarm.html?warm=1`).

## The hangar (#642 H1, 2026-12-20)

Ported at Low: the building, floor, sky, hills and props, the vehicle, its crew and stand, the balance markers, thrust
arrow, selection box and placing ghost (layers/notes/hangar.md: the inventory). Before, New drew the hangar as one flat
colour, its fog's (no layer had the `hangar` view). Figures (Mac M1 Pro, Chrome, CPU throttle 4x, the Kestrel at 1280 x 800,
`tools/gfx/hangar_shots.py --measure`, load average 3.6-4.4; ratios only):

| | Classic | New | New / Classic |
|---|---|---|---|
| frame JS, orbiting (median; the render call's part) | 6.9 ms (5.3) | 5.0 ms (3.5) | 0.74 (0.65) |
| a held Move step: the edit's JS + the frame's JS | 4.0 + 7.6 = 11.6 ms | 4.6 + 5.3 = 10.0 ms | 0.86 |
| a paint: the edit, then the frame that shows it | 584 ms, 318 ms | 604 ms, 158 ms | 1.0, 0.5 |
| draws / triangles (New: before culling) | 81 / 192 k | 99 / 223 k | |
| texture memory the frame reads (estimated, mips counted) | 136 MB | 99 MB | 0.73 |

Fragment programs (`shader_size.py`): floor 1038 instructions / 11 reads (Classic) against 52 / 2 (`hangar_low_floor`);
cladding 1183 / 24 against 44 / 1 (`hangar_low`). Tablet: pending (`gfx/test/materials/serve.py --bench hangar`).

### The rest of the hangar side (#642 H1, second part)

The wind tunnel is drawn in New (`tunnel-set`, `tunnel.model`, `tunnel.crew`); the Vehicles window's and the part
palette's pictures are drawn by the core (`pictures`): **New mode makes no three WebGLRenderer** (the hangar job checks every
WebGL context the page makes). The hangar's floor got the roof steel's shadows in its sun patches, the vehicle's sun shadow
and a warmer tone; a big vehicle's outer parts get the key spot's fall-off in their vertex colours (the Jumbo's engines were
too bright) (layers/notes/hangar.md). Figures (Mac M1 Pro, Chrome, CPU throttle 4x, 1280 x 800, `hangar_shots.py
--measure`; ratios only):

| | Classic | New | New / Classic |
|---|---|---|---|
| hangar, frame JS orbiting (the render call's part) | 6.0 ms (4.6) | 5.7 ms (4.1) | 0.95 (0.89) |
| hangar, a held Move step: edit + frame JS | 3.9 + 7.0 = 10.9 ms | 4.2 + 5.6 = 9.8 ms | 0.90 |
| hangar, a paint: shown after | 2.1 s | 0.9 s | 0.44 |
| hangar draws / triangles (New: before culling) | 81 / 192 k | 99 / 223 k | |
| hangar texture memory the frame reads | 135 MB | 99 MB | 0.73 |
| wind tunnel (Kestrel, smoke on): its frame work, incl. the render call | 5.8 ms | 5.0 ms | 0.86 |
| wind tunnel draws / triangles | 144 / 133 k | 188 / 135 k | |
| Vehicles window: 6 pictures asked at once, per picture | 707 ms | 800 ms | 1.13 |
| the same: the longest page frame meanwhile (buildDesign of one vehicle, in both) | 873 ms | 895 ms | 1.02 |
| a part picture (asked to answered) | 63 ms | 142 ms | 2.3 (two core frames of latency) |

The wind tunnel's core textures: 42 MB (`textureBytes`, all of the core's while it is open). Its programs: no new one fills the
screen (walls and floor are `hangar_low`, the hangar bench's cladding row).

Vehicle looks (#642, layers/notes/vehicle.md; `tools/gfx/vehicle_sweep.py`: every stock vehicle, the Vehicles-window
picture and three hangar views, Classic against New, one warm game per renderer):
- **Fixed in New:** every livery on the flight's merged skins was missing (no `livPos` after planeDetail.js mergeStatic;
  Classic's flight loses them too, not changed); the Dragonfly's body grey (its cabin lining won the depth tie with the
  skin); the hangar crew kept the previous vehicle's figures (Viper without a pilot, a pilot on the Tempest's wing).
- **Looked at, left:** the Dragonfly cockpit frame (now ~10 / 255 darker in New on 1.4% of the frame); the Centipede's
  wing trailing-edge band (1-2 px, not a visible loss); the Dune Buggy's driver (matches). Canopies and glossy paint in
  the hangar are plainer (no room reflections: envLite, as #703 says).
- **Classic faults found (not changed):** its flight drops every livery on merged skins (partDetail.js `norm` KEEP has no
  `livPos`); its Dragonfly body colour depends on material ids (grey or red by session).

## Medium and above (#642 Medium, 2026-12-20)

**What New's Medium was before this:** not the Low look, a blank one. Every flight above Low drew the world in one flat
fog colour (NYC, islands: the contact sheets' "before" column): World built Classic's Medium fog (`THREE.FogExp2`, no
near / far) and `frameGlobals.js` turned it into linear fog from 0 to 1 m, so every owned material was fogged through
at 1 m. The sky, clouds and lights still showed. The three layers ported for Low only fell back as STATUS said (the
airport's buildings and radar left out; the trees' 190-700 m band empty, the near detailed trees within 120 m missing).

**What Medium has now:**

1. **The world drawn** (`src/world.js` `leanLook`): New mode's World takes Low's shading inputs at every tier (the lite
   fog, envLite's sky stand-in instead of the reflection map, the lean sky fill in the ground's white balance, lite water
   and clouds), because New's owned materials are the lean programs at every tier; the content numbers stay the tier's.
   Classic unchanged (`leanLook` is `qName === 'low'` there).
2. **The three layers** at every tier: `world.airportLOD` and `world.radar` draw the airport's buildings with
   `building_low_ddn` (every building material carries its atlas `_A` now, the full one above Low too: `src/buildings.js`;
   `airWater.js` takes any `_A` material as a building); `world.flora.group` draws Flora's lean impostor forms at every
   tier (Flora makes the near stars and the 4-spoke far form in New mode at every tier, `src/flora.js` core branch) and,
   from Medium up, the near detailed models (Flora's `V.near`, within the tier's `near` radius: 120 m at Medium), which
   cast the sun's shadow. No layer fails or falls back at Medium (NYC, islands: `failed: []` at every shot).
3. **Content numbers** come through the shared build sides already (the tier's distances, densities, LOD radii: the
   table below, column "New"); measured: NYC noon from the air 663 draws / 4.9 M triangles at Medium against the Low
   numbers in "Cost" below.
4. **The sun's shadows** (stock Filament, a run-time switch: `gfx/core/shadows.inl`, `src/gfx/quality.js`,
   gfx/materials/CONVENTIONS.md "Shadows above Low"): one 1024 cascade to 160 m round the camera, PCF, received by the
   ground, roads, streets, paths and `inst_std_low` (the airport's ground, traffic, signals) through their `_sh` twins;
   cast by the player's vehicle and crew and the near trees (Classic's Medium casters). On at Medium, High and Ultra
   (their settings in quality.js are untested guesses); `Layers.setShadows(on)` flips it at run time.
5. **Post-processing:** since #642 Medium 2 (below).

**The inventory: what differs between the tiers in Classic, and how New provides it.** Classic's own figures are from
the code (file:line in the #642 Medium PR); "how" is (a) a Filament feature to turn on, (b) more content through the
lean layers (numbers), (c) a material change, (d) not worth doing (or decided against). L / M / H / U = Low, Medium,
High, Ultra; U reads H's numbers wherever Classic uses `baseTier`.

| Feature | Classic L / M / H / U | Where (Classic) | Classic's cost (recorded) | New: how | New now |
|---|---|---|---|---|---|
| sun shadow map | off / 1024 +-60 m / 4096 +-60 m / CSM 4 maps [45, 220, 900, 3600] m 4096+2048 | world.js:865-876, cascades.js:62 | Ultra's cascades drew every relief cell 1-4x more (realCity.js:74) | (a) SHADOW_CONFIG: M 1 cascade 1024 to 160 m; H 2 x 2048 to 600 m; U 4 x 2048 to 2 km | **M done** (#713); the pass off by the night rule (#642 Medium 2: quality.js NIGHT_SUN, a bright moon still casts); H: 2 x 2048 to 600 m with H's casters, shipped (#642 Medium 3: a shadow keeps half the fill above Medium and the lamps' light always; "Medium 3" below); U not looked at |
| shadow filter | - / PCF / PCFSoft / PCFSoft | main.js:155 | - | (a) View shadow type PCF; PCSS or DPCF for H+ (stock) | PCF |
| casters | - / vehicle, crew, near trees, airport shell / + towns, city, landmarks, bridges, road poles, debris / + terrain | world.js:1299, realBuildings.js:337, realCity.js:1883, roads.js:402, destruction.js:36 | Ultra's 0.9-1.1 M tree triangles in the cascades (#574: near trees cast the plain model) | (a) cast flags by layer (quality.js CASTERS, `ctx.drawable({ cast })`, DRAW_SHADOWS) | M: vehicle, crew, near trees, airport shell (#642 Medium 2: Classic's Medium list complete); H: + city, towns, landmark bridges, road structures, debris, radar (quality.js CASTERS_BY_TIER: 148-265 casters, 1.0-1.7 M triangles) |
| receivers | - / ground, roads, everything lit / + trees, grass | flora.js:874, :1535 | - | (c) `_sh` twins (one header template, one macro) | ground families, roads, streets, paths, inst_std_low incl. the white markings, facades, the vehicle (self-shadowing and others' on it), the near trees (#642 Medium 2: 46 twins, made from their originals); the signs and the ground cover (#642 Medium content: inst_std_low's and veg_low's twins); not the crew, impostor trees |
| post: bloom, grade (vignette, saturation, contrast, flare, grain) | - / on / on / on | post.js:270, :15-106 | - | (a) Filament bloom, ColorGrading, vignette: needs post-processing on, so the outputs must write linear HDR (a `_hdr` twin like `_sh`) and Filament's ACES take over | **grade and vignette done** (#642 Medium 2: Filament's chain on the display colour, the game's grade numbers, no twin); **bloom and flare done** (#642 Medium 3: seven `_hdr` glow twins write their highlights over 1, Filament's bloom with its threshold, added; Classic's analytic flare as a layer, `flare_low`); grain not done (not in Filament's stock chain) |
| AA | canvas MSAA / FXAA-lite / SMAA / SMAA | main.js:121, :153, post.js:47 | MSAA 7-22 ms a frame, SMAA ~1 ms (M1 Pro, main.js:1926) | (a) the canvas MSAA New has at every tier (Smooth edges); Filament FXAA / TAA with post-processing later | FXAA (Filament's) with Smooth edges while post is on, Classic's Medium kind; canvas MSAA at Low and with post off |
| SSAO, sun shafts, film split-tone | - / - / - / on | post.js:117-192, :293 | AO 14 samples half-res | our own passes (`POST_SCREEN`, gfx/core/post.inl; layer `post.screen`): occlusion 8 samples at half res, shafts at a quarter; Auto quality sheds both first, as Classic | occlusion and shafts done; film not |
| heat shimmer, crash shock, CAS sharpen | - / on / on / on | main.js:1730, :1932 | - | `POST_SCREEN` too: one pass, only while one is on | shimmer and shock done; CAS not |
| pixel ratio cap | 1 / 1.25 / 1.25 / 1.25 | main.js:149 | 2x was 2.4x slower than 1.25x | (b) the game's canvas size, shared | follows the tier |
| anisotropy | 2 / max / max / max | aniso.js:5 | - | (b) layers' samplers by tier | follows (8-16 above Low) |
| reflection environment (PMREM) | envLite / PMREM / PMREM / PMREM | world.js:1073 | cube reads ~7% of a tablet frame (shaders.js:43) | (d) for now: envLite at every tier (leanLook); (a) Filament IBL only with lit materials | envLite. Decided against (#642 Medium): the cube reads were ~7% of a tablet frame and the owner's direction is lean programs. Tried as a candidate (#642 Medium content: facade_lean_sheen, the coated glass's sheen by its reflected ray, 311 SPIR-V instructions against facade_lean_p's 284), not adopted, and retired by the owner's decision (#642 low finish: the output, its LEAN_SHEEN define and buildings.js SHEEN are gone) |
| lean vs full materials (terrain, buildings, roads, water, clouds, sky, trees, glass) | lean / full / full / full | terrainTex.js:34, buildings.js:558, roadSurface.js:58, world.js:760, :857, :1360 | walls ~half the tablet's pixel time (buildings.js:558) | (d) by the owner's direction: higher tiers add models, not heavier shaders; New draws the lean programs at every tier | lean at every tier |
| building interiors | - / on / on / on | buildings.js:576 | - | (b) baked into the atlas layers (content); (c) the lit room's picture: one multiply in the _r outputs | **done as content** (#642 Medium content): a room seen straight on painted into every window's texels of the lean layers above Low (leanAtlas.js LEAN_ROOM: back wall, floor, ceiling, side walls, a sofa, a picture, curtains or a blind; a shop's wider and brighter), lit by day as the wall is; at night a lit room shows it (facade_lean_r, _p_r, _gf_r, _cut_r in their bases' place above Low: LEAN_ROOMS). No parallax: the rooms do not move with the eye; per window mirrored and tinted (#642 High looks: eight rooms a code); a shop's window traced as a room by interior mapping (#642 High looks: facade_lean_gf_r, one room a three-bay shop: shelves, counter, floor, ceiling panels) |
| building atlas cellPx | 128 / 192 / 256 / 384 | buildings.js, world.js:1259, towns.js:101 | - | (b) | follows; the lean bake reads each tier's cells (#642 Medium 3); its layers at the tier's size, Low 112, Medium 168, High 224, Ultra 224 (its 336 averaged: LEAN_MAX), and the normal atlas's relief light baked in above Low (#642 Medium content: leanAtlas.js leanSize, LEAN_RELIEF) |
| building relief levels / reach | - / 1 [450] / 2 [700, 300] / 3 [700, 450, 180] | cityBuild.js:32, realCity.js:72 | - | (b) relief.js's geometry as core records (realCity.js relPutCore) | **done** (#642 Medium content): relief.js's cells (made in the city worker, as Classic) as core records in the city's layout, levels by each sub-cell's distance as Classic: Medium the roofline within 450 m; High + the street (storefronts, sign boards, awnings, belt courses, canopies, fire escapes) within 300 m; Ultra + the close-up within 180 m. Switch: buildings.js RELIEF |
| signs (billboards, wall, paint, Times Sq) | - / some / more / most | signs.js:329 | - | (b) the signs layer: signs.js's meshes, inst_std_low (no new program) | **done** (#642 Medium content): world.towns.signs, signs.js's meshes (shop boards and blades with the relief's street level, billboards, wall boards, painted ads, Times Square's screens, street-name blades, one-way and stop signs, gantries) through inst_std_low, lit at night as Classic's. Switch: the layer's shown state |
| grass (ground cover) | - / R 60, 16k / R 110, 110k / R 150, 240k | flora.js:90, :1497 | - | (b) the cover through veg_low, instanced | **done** (#642 Medium content): world.flora.cover, GroundCover's grass, flowers or scrub and ferns through veg_low (MAX_INSTANCES a drawable, 256-record blocks culled by the core); Classic's shrink at the edge is veg_low's dithered hand-off. Switch: flora.js COVER |
| terrain grid, chunks, near patch, detail grid | 180, 4, 80, [96, 4] / 220, 8, 128, [128, 3] / 420, 8, 192, [192, 2.5] / 420, 8, 256, [256, 2] | world.js:101-108, :568, :586 | Ultra bake +2 s loading | (b) shared build side | follows |
| far field radius, far canopy | 16 tiles, 2.7 km / 22, T.far / 22 / 22 | farfield.js:21, flora.js:44 | - | (b) | follows |
| town buildings view, chunks, rails | 4.5 km, 1 km / 8 km, 2 km / 14 km / 15 km | realBuildings.js:35, :805 | - | (b) | follows |
| city low-building radius, tall levels, roof furniture | 900, [5, 3, 1.8] km, 1.3 km / 1.6, [8, 5, 3], 2.4 / 2.4, [14, 8, 5], 4 / 2.6, [15, 9, 5.5], 4.5 | realCity.js:39-68 | - | (b) the core's distance levels take them (LOD_CONFIG) | follows |
| roads drawn, kerbs, bridge girders and railings, NYC bridge detail | 4 km, 0.5 km, -, 0 / 6, 0.8, girders, 1 / 9, 1.2, +railings, 2 / 12, 1.5, posts 2.4 m, 3 | roads.js:699, :721, :201, bridgeDetail.js:23 | - | (b) | follows (bridge detail tiers not checked) |
| trees: candidates, far, model detail, hand-off, impostor budget, views | 450, 12 km, q0, 150 m, 60k, 4 / 1000, 13 km, q1 (twigs), 190 m, 120k, 6 / 2000, 16 km, q2, 270 m, 350k, 8 / 2800, 19 km, q3, 380 m, 600k, 8 | flora.js:84-89 | - | (b) Flora's numbers, the lean impostor forms | follows (near models since this PR) |
| crowd reach, density | 120 m, .22 / 160, .35 / 320, .65 / 460, 1 | crowd.js:36 | - | (b) | follows |
| cars: wanted, draw distance, LOD distances | 70, 1.2 km, [35, 150] / 140, 1.8 km, [50, 220] / 240, 3 km, [70, 320] / H, [110, 450] | vehicles.js:69-187 | traffic atlas full ~70 MB | (b) | follows |
| boats, destruction, tunnel flow lines | 2.5 km, 110 chunks, 7x4 / 4 km, 240, 9x5 / 6 km, 480, 11x6 / 8 km, 720, 13x7 | marina.js:31, destruction.js:35, tunnelFlow.js:24 | - | (b) | follows |
| clouds, cirrus | 0.45, - / 0.65, on / 1, on / 1, on | world.js:1360, :987 | - | (b) | follows (cirrus: not checked) |
| hangar: shadows, floor normal map, props, mirror floor, shafts, dust | baked sun / 1024 + key 512, normal map / 2048 + 1024, 'hi' set, mirror 0.28x, shafts / 4096 + 2048, mirror 0.36x, + dust | hangarEnv.js:723-1082 | Low frames 67-78 ms on the tablet (main.js:2010) | (a) the hangar view's own sun light (SHADOW_CONFIG per view: not built), mirror an offscreen view (C2f); (d) dust | the Low hangar at every tier, plus above Low the key spot's vehicle shadow on the floor (#642 Medium 2: a CPU fill from the key's position into the floor composite, made when the vehicle or hour changes; stock Filament's shadow multiplier takes only a directional light) |
| satellite imagery, hex tiling | 2048 / 2048 / 4096 / 4096; hex H+ | realworld.js:211, terrainTex.js:33 | hex: 3x the texture reads | (b) imagery; (d) hex | imagery follows |

**Cost** (M1 Pro, Chrome, 1280 x 720, the poses of the contact sheets, NYC noon, paused; CPU = Chrome's main-thread
task time per page frame under CPU throttle 4x over 5 s: compare ratios; machine load 17-27, so +-15%):

| | New Low | New Medium | Classic Medium |
|---|---|---|---|
| draws / triangles, from the air | 577 / 2.69 M | 663-771 / 4.1-4.9 M | 441-526 / 1.9-2.5 M |
| draws / triangles, the chase (runway) | 401 / 2.05 M | 567-600 / 3.1-3.7 M | 405-489 / 2.0-2.2 M |
| shadow pass: casters / triangles | - | 29-39 / 34-46 k (one cascade) | (not counted) |
| shadow map memory | 0 | 2 MiB (1024 x 1024 DEPTH16, estimate) | 1024 x 1024 |
| programs warmed at the loading screen (outputs) | 76 (76) | 85 (76): the twins replace their originals, + 9 depth programs of the casters | (three's program pool) |
| GL programs linked in the flight | 90 | 111-116 | 269 |
| CPU ms a frame, from the air / street / chase | 12.9 / 16.8 / 11.0 | 15.8 / 19.3 / 14.1 | 21.5 / 29.1 / 24.8 |
| the switch: Medium with shadows on / off (`Layers.setShadows`), CPU ms from the air, street, chase, airport (load 18-28) | | 13.3 / 15.4 / 13.1 / 12.9 on, 14.7 / 14.6 / 14.7 / 13.2 off: no measurable CPU cost; GPU not measured | |
| in-play first draws (the ledger) | 0 | 0 at the start's time of day; NYC Medium noon, islands noon | - |

The ledger counted 1-4 first draws when the sheets' tool moved the time of day to 22 h inside a flight (the night
outputs are warmed by the start's facts): the same before and after this change, at Low and Medium alike (a tool's
artefact, not a flight's). The hangar job's Medium step (tools/test/jobs/hangar_new.js `medium`) flies Medium with the
switch off and on again and its ledger check covers it.

**Low unchanged:** at Low no twin is loaded and no shadow record is sent; the warm-up is the same 76 programs (NYC) / 60
(islands); the GL programs linked are the same (90); the pictures New-vs-New (main against this branch, NYC Low noon,
four poses) differ no more than main against itself (air 0.000 / 0.002, street 0.000 / 0.547, airport 0.280 / 0.245,
chase 4.6 / 5.8 MAD: the runway's grain is random per start). The Low `.filamat` files changed only in matc's recorded
command line (CONVENTIONS.md "Shadows above Low").

### Medium 2: post-processing, more receivers, the night, the hangar's key shadow, High's first casters (#642 Medium 2, 2026-12-20)

**What Medium has now, against Classic's Medium, item by item** (contact sheets Classic | New before (#713) | New after:
NYC air, street (along a street now), the plane on the runway (chase) and in flight, the airport, at 12, 7.6, 17.2 and
22 h; the islands' runway and airfield; the hangar with a Kestrel and a Jumbo; PR pictures):

| Classic Medium | New Medium now | Same / differs |
|---|---|---|
| sun shadow 1024 +-60 m, PCF | 1 cascade 1024 to 160 m, PCF | same in kind; New's reaches further |
| shadow colour | the shadowed light keeps the hemisphere's sky and drops the sun and the lean fill (CONVENTIONS.md) | chase at 7.6 h: Classic keeps 0.12 / 0.36 / 0.61 of the lit runway (r, g, b), #713 0.75 grey, now as dark and as blue as Classic's |
| casters: vehicle, crew, near trees, airport shell | the same | same |
| receivers: everything lit | ground, roads, streets, paths, airport ground and markings, traffic, facades, the vehicle, near trees | the crew and far trees do not |
| moon shadows at night | the pass stays on while the moon is bright, off under a new moon or starlight | same |
| grade (saturation, contrast, warmth by the hour), vignette | Filament's chain with the same numbers each frame, Classic's vignette exactly | same |
| bloom (over 4 before tone mapping), sun flare, grain, CAS (heat shimmer: done, `post.screen`) | none | **differs**: no glow round the sun and lights beyond the sprites' own; the plan below |
| FXAA-lite (Smooth edges) | Filament's FXAA (Smooth edges) | same in kind |
| reflection environment (PMREM) on glass and water | envLite | **differs** (decided: lean shaders) |
| building relief, signs, grass | not ported | **differs** (content layers) |
| hangar: sun 1024 + key 512 shadows | the sun's shadow baked (Low), the key's filled on the CPU above Low | same in kind; New's key shadow is lighter (its key pool is a smaller share of the floor's light) |

**Costs** (M1 Pro, Chrome 1280 x 720, NYC noon, paused; CPU: Chrome's main-thread task time a page frame under CPU
throttle 4x over 5 s, load 16-19: +-15%; "after" is this branch on main with #714's culling, "before" #713 without it):

| | Classic Medium | New Medium before (#713) | New Medium after |
|---|---|---|---|
| CPU ms a frame, air / street / chase | 22.5 / 28.2 / 25.2 | 15.4 / 16.0 / 16.6 | 15.9 / 19.2 / 16.0 |
| draws / triangles, air | 531 / 2.55 M | 808 / 3.34 M | 768 / 2.88 M |
| programs warmed at the loading screen (outputs), NYC / islands | (three's pool) | 85 (76) / - | 100 (83) / 84 (66) |
| GL programs linked in the flight (air) | 269 | 125 | 142-143 |
| shadow pass: casters / triangles (air, chase) | - | 37 / 34 k, 39 / 36 k | 39 / 37 k, 41 / 74 k (the airport's shell casts now) |
| render targets | its composer's 2 HalfFloat targets | the shadow map, 2 MiB | the shadow map 2 MiB + Filament's post colour buffer RGBA16F: 8 bytes a pixel (6.5 MB at the shots' drawing size); the grading LUT 64^3 x 4 bytes (1 MiB) |
| core wasm | - | 1,469,237 | 1,490,207 (main with #714: 1,486,482; this change +3.7 KB: Filament's post chain was linked already) |
| in-play first draws (the ledger) | - | 0 | 0 at 12, 7.6, 17.2 h (NYC, islands); the hangar job's Medium step toggles shadows, post and both, ledger 0. At 22 h set by the tool inside a flight, 1-4 (the night outputs), as on main |

GPU cost of post-processing and the extra receivers: not measured (no sound per-pass GPU timer on the web build:
Filament's post passes are not in the core's frame timer split). The hangar's key shadow fill: 55-73 ms of CPU once
per vehicle change or hour (Kestrel, Jumbo), above Low only.

**High, first steps (measured, not looked at enough to ship):** 2 cascades of 2048 to 600 m and High's casters
(quality.js CASTERS_BY_TIER; a layer that makes its drawables with gfx itself, the city and the road structures, gets
a gfx whose createDrawable casts: no layer edit). NYC noon / 7.6 h: 148-265 casters, 1.0-1.7 M caster triangles (before
Filament's shadow culling, per cascade), shadow maps 16 MiB, 117 programs warmed (Medium 100), first draws 0. Looked
at: buildings' shadows over the city from the air look right; at street level a street fully in shadow is close to
black where Classic's High shows it sunlit (Classic's High map is +-60 m round the focus), so before High ships: the
shadowed street's light (keep part of the lean fill in shadow above Medium) and Classic's own coverage.

**The plan for High and Ultra, in steps** (each a run-time switch wired to the tier, Low untouched):

1. High's shadows: the street-level darkness above, then ship the casters measured here; PCSS or DPCF (stock).
2. Bloom: the glowing outputs (the sky's sun disk, lamp points, glow quads, vehicle lamps, landing lights, the
   windows at night) as `_hdr` twins (the shadow twins' mechanism) that write their highlights over 1; then
   Filament's bloom with its threshold, added (CONVENTIONS.md "Post-processing above Low" D). Sun flare: Filament's
   lens flare in the same pass.
3. AA above Medium: Filament's MSAA on its own buffer, or TAA; measure.
4. Content: the relief, signs and grass layers (instanced; the build sides exist), then High's numbers come through.
5. Ultra: 4 cascades, SSAO (Filament's, needs post on: now there), terrain casting; the hangar's mirror floor (an
   offscreen view) and shafts.
6. Dynamic quality (#584): the switches (`Layers.setShadows`, `Layers.setPost`, densities) driven by frame time.

**Unverified:** GPU time of everything above; the night rule at a new moon (the date's moon was bright: the pass
stayed on at 22 h, as Classic's moonlight does); High and Ultra pictures beyond the NYC sheet above; any tablet number
(Medium is desktop-only).

### Medium 3: the buildings above Low, bloom and the sun's flare, High's shadows (#642 Medium 3, 2026-12-20)

**The buildings above Low were the wrong buildings.** At nyc_street (Classic Medium | New Medium) Classic showed a grey
stone apartment block with framed windows and a door; New showed a blue glass curtain wall over a blank white base. At
Low the two agreed. Cause: Classic paints its building atlas at a cell size per tier (buildings.js buildingAtlas: 128
texels at Low, 192 at Medium, 256 at High, 384 at Ultra; the same 8 x 8 layout, a sixteenth's gutter), and the lean
bake (`src/gfx/layers/leanAtlas.js`, the city's and the towns' layers) read every tier's atlas as Low's 128-texel cells,
so above Low each code's layer held texels from another place in the atlas (a part of a neighbouring cell, rows from the
wrong band). The facade codes, kinds and colours per building were right in both renderers (the city is the same code
and data at every tier); only the per-code texels were wrong. Fix: the bake takes the cell size from the atlas's width
and box-averages the content under each 112 x 112 layer texel (Low read texel for texel: its bake is byte-identical to
main's, arrays, lcodes and mips). The check (hangar job, New step: "the lean facade codes are Classic's cells at every
tier"): at each tier's cell size, every one of the 64 codes' kind (uCP z), window share and wall colour (linear, the
bake's darkening undone) against Classic's own cellAverages for that cell. The fixed bake's worst code at any tier:
colour 0.06, windows 0.07; main's bake above Low: colour 0.58 / 0.71 / 0.79 and windows 0.76 / 0.50 / 0.82 (Medium /
High / Ultra), so it would have caught this; the limits are 0.12 and 0.15. The Medium flight step also checks that the
towns layer bakes the atlas Classic's towns draw at that tier.

**Other faults of the same class at Medium, looked for at street level and from the air** (air, two streets, a plaza
of glass towers, a street of shops, the airport, the islands, 4 hours): none of a wrong code or cell elsewhere. What
differs and is not a fault of this kind: the lots' and plazas' paving (pale and flat in New, Classic's Medium full
material draws slabs and joints, darker: the lean look at every tier, as at Low where Classic is pale too); the shops'
lit interiors and the glass's reflections (Classic Medium's full facade); the runway at 7.6 h on the islands (Classic's
darker overall, a difference #715 already had); the engines' flames (paler and more transparent in New at Low too:
a vehicle-layer difference, not a tier one).

**Bloom and the sun's flare** (CONVENTIONS.md "Post-processing above Low"): seven glow twins (`_hdr`, generated from
`"hdrTwin": true`) write their highlights over 1 where Classic's radiance is over its threshold and their display colour
is already white; Filament's bloom with its threshold, added, at Classic's strength by the hour. The sun's flare is
Classic's analytic one as a layer (`flare_low`, `post.flare`). Grain: not done (not in the stock chain). Night lit
windows are not glow twins: Classic's windows (emissive 1.6 x their colour) stay under its night threshold of 2.5.
Pictures: the sun at 7.6 / 17.2 h (a bloomed disc and the halo ring as Classic's), the landing and nav lights at 22 h
(soft glows as Classic's; before the white gate they showed as white blobs).

**High's shadows, shipped** (quality.js: 2 x 2048 to 600 m, the city, towns, bridges, road structures, debris and radar
casting, as #715 measured). Why the shadowed street was "close to black where Classic High shows it sunlit": two things.
(1) The comparison: the picture tool pauses the flight and moves the camera, and Classic's shadow box (+-60 m round the
rig's focus) stayed where the flight started, so Classic showed no shadow at all at that pose; with the focus on the
street Classic High's street is in shadow too, dark blue. (2) New's shadow was darker than Classic's there: the shadow
twins drop the lean fill (right for the runway under the plane, #715's measure) and scaled the lamps' light with
everything else. Now a shadow keeps half the fill above Medium (global slot 28, `fillKeep`; Medium 0) and always keeps
the ground's emitted light (`SG_FINISH_E`). At night High's streets were black under the buildings' moon shadows (the
lamp pools gone); they now show their lamp pools as Classic's do. No false shadowing (acne, peter-panning, back faces or
cut pieces casting) seen at street level or from the air; the far cascade's coarse texels are not visible at these poses.

**Costs** (M1 Pro, Chrome 1280 x 720, NYC noon; load 4-12):

Main-thread CPU per frame at 4x throttle (Chrome's TaskDuration over 6 s, the pose paused; noise about +-10%):

| ms / frame (air / street / chase) | Classic | New main | New this branch | this branch / Classic |
|---|---|---|---|---|
| Medium | 23.1 / 28.3 / 23.2 | 18.4 / 19.8 / 16.3 | 17.8 / 18.1 / 15.7 | 0.77 / 0.64 / 0.68 |
| High | 26.7 / 36.8 / 29.7 | 21.0 / 20.5 / 17.4 | 20.9 / 20.9 / 18.8 | 0.78 / 0.57 / 0.63 |

The flare layer's work a frame: one visibility check, four numbers when the sun moves. GPU time not measured (no sound
per-pass timer on the web build).

- Programs warmed (outputs / programs): Medium NYC 84 / 101 (main 83 / 100: + flare_low; the glow twins take their
  bases' places), islands 67 / 85 (66 / 84); High NYC 84 / 120 (83 / 119). GL programs linked: Medium NYC 148-158, High
  149-153 (main 142-156, 144-148).
- Shadow pass, High: 90-177 casters, 0.21-0.83 M caster triangles, 16 MiB of maps, the same as main. Medium: 39-60 casters.
- Render targets: none new (bloom's pyramid is Filament's, about 1.6 MB at this size; the flare draws into the post buffer).
- wasm: unchanged (no core change).
- First draws: 0 at 12, 7.6 and 17.2 h at every pose, Medium and High, NYC and islands; at 22 h set by the tool inside a
  flight 1-4, the same outputs as main (the streets' lamp variants). The hangar job's Medium step toggles post and
  shadows, together and apart, with the glow twins loaded; its ledger check covers it.

**Low unchanged:** the base outputs' GLSL is main's (190 of 190, matc's text normalised as #715 did; the `.filamat` bytes of
the sources that gained a define changed: sky, lamp points, glow quads, vehicle lamps, landing, fx, vehicle_low's);
warm-up counts main's (NYC 83 outputs / 83 programs / 99 linked, islands 66 / 66 / 81, first draws 0); pictures, New Low main against
this branch no further apart than main against itself (mean absolute difference, main vs branch | main vs main: NYC air 0.000 |
0.001, street 0.048 | 0.044, airport 0.243 | 0.252, chase 4.20 | 6.25; islands airfield 0.25 | 0.65, chase 4.53 | 4.73: the chase
poses' runway grain is random per start). No glow twin, flare layer or slot 27 / 28 at Low.

### Medium content: the relief, signs, ground cover and rooms above Low (#642 Medium content, 2026-12-21)

What Classic adds above Low as content, now in New, each a run-time switch, none of it at Low (notes:
[medium-content.md](layers/notes/medium-content.md)). Pictures (Classic | New main | New this branch: NYC air, a stone
street, a street of shops, a glass plaza, a park by the water at 12, 7.6, 17.2 and 22 h at Medium, 12, 7.6 and 22 h at High;
the islands' village and runway and Lauterbrunnen's main street and valley; crops of windows, a shopfront and the signs): the PR.

| Classic (Medium / High) | New now | Same / differs |
|---|---|---|
| framed, recessed windows, sills, lintels, mouldings (the full facade program's normal atlas, 192 / 256-texel cells) | the tier's cells' texels in the lean layers (168 / 224) with the normal atlas's light baked in (one read, no program change) | close by day; the light on them is fixed (from above-left), not the sun's |
| rooms behind the windows (interior mapping: walls, floor, furniture, curtains, blinds; lit at night) | a room per window painted into the layers (no parallax), curtains or a blind on some; a lit room shows it (facade_lean _r outputs above Low) | upper floors' rooms do not shift with the eye (a shop's do: #642 High looks); a code's windows vary by mirror and tint only; from the air the rooms fade into the far blend by mip level |
| relief.js geometry: Medium cornices and parapets (450 m), High + storefronts, sign boards, awnings, belt courses, canopies, fire escapes (300 m) | the same geometry, the same levels by distance (core records; fire escapes as roof furniture instances); casting within 120 m at High as Classic | same |
| painted awnings only past the 3D ones (High) | the same (facade_lean_gf_r: uProf.w) | same |
| signs: shop boards and blades, neon, billboards, wall boards, painted ads, Times Square's screens, street-name blades, one-way and stop signs, gantries | signs.js's meshes through inst_std_low (its shadow twin above Low), lit at night | same |
| ground cover: grass, flowers or scrub, ferns (R 60 m / 110 m) | the same tufts through veg_low, culled in 256-record blocks; the edge a dithered fade instead of a shrink | shaded at High and Ultra (#642 High looks: COVER.recv; the LiSPSM warp starts at 20 m there), unshaded at Medium as Classic's |
| PMREM reflections on glass towers | envLite (decided against); facade_lean_sheen tried, not adopted, retired (#642 low finish) | differs: no reflected sky gradient or sun glint on the glass by default |
| the shop windows by day | the room plus the lean program's sky in the pane | #642 High looks: a shop's window shows a traced shop behind clear glass (the sky in the pane at 0.45); its goods and counter are not Classic's sofa and picture |

**Costs** (M1 Pro, Chrome 1280 x 720, NYC noon, paused; CPU: Chrome's main-thread time a page frame at 4x throttle over 6 s,
load 3-9; draws and triangles: what each renderer submitted):

| Medium: air / street / shops / chase | Classic | New main | New this branch |
|---|---|---|---|
| CPU ms a frame | 16.97 / 20.59 / 19.41 / 16.70 | 13.45 / 14.72 / 13.67 / 12.78 | 13.74 / 15.41 / 14.13 / 12.88 |
| draws | 526 / 484 / 375 / 404 | 897 / 694 / 588 / 551 | 942 / 741 / 632 / 572 |
| triangles (M) | 2.51 / 2.62 / 2.06 / 2.19 | 2.50 / 2.54 / 1.96 / 2.45 | 2.62 / 2.62 / 2.04 / 2.47 |

| High: air / street / shops / chase | Classic | New main | New this branch |
|---|---|---|---|
| CPU ms a frame | 22.69 / 28.25 / 23.95 / 22.16 | 18.58 / 19.28 / 16.99 / 16.48 | 18.95 / 19.40 / 17.34 / 16.54 |
| draws | 723 / 711 / 503 / 552 | 1064 / 894 / 661 / 686 | 1153 / 976 / 755 / 710 |
| triangles (M) | 4.76 / 4.84 / 3.66 / 3.69 | 4.81 / 5.00 / 3.74 / 4.38 | 5.14 / 5.21 / 4.04 / 4.39 |
| shadow casters' triangles (k) | - | 323 / 214 / 207 / 883 | 493 / 357 / 330 / 830 (the relief within 120 m, as Classic) |

- **Per layer** (the branch's own counts at those poses): the relief, Medium 23-35 cells, 31-206k triangles, 61-411k vertices;
  High 40-79 cells, 90-503k triangles, 0.18-1.0 M vertices, 0.3-11.7k fire-escape instances (Classic makes the same cells and
  counts). Its cells are made in the city worker as Classic's (relief.js reliefJob); the page's time putting them in, over the
  whole start: Medium 118-151 ms, High 241-439 ms. The signs: 12-15k triangles at Medium, 36-44k at High, 17-78 meshes, the
  layer's own JavaScript 8 ms over the start; nothing a frame unless a mesh comes or goes or the night glow moves. The ground
  cover: islands High, 21k tufts (163k triangles) at the runway, 41k (331k) in the village; CPU a frame 6.95 / 7.80 ms against
  main's 6.93 / 7.83.
- **Vertex work** (tools/gfx/vertcount.py --tier, the route's poses A (150 m up) and B (35 m over Sixth Avenue), 1920 x 934,
  main / branch): Medium triangles 1.90 / 1.99 M (A), 1.72 / 1.82 M (B); vertex-shader work 1119 / 1226 M instructions (A),
  830 / 957 (B); High (the shadow pass's draws included) triangles 6.02 / 6.40 M, 4.81 / 5.24 M; work 3853 / 4315, 2282 / 2789.
- **Fragments a pixel**: (tools/gfx/fragcount.py --tier, post-processing off while counting, poses A / B, main / branch / branch without the signs and the cover) Medium 1.524 / 1.545 / 1.546 (A), 1.246 / 1.295 / 1.295 (B); High 1.537 / 1.576 / 1.575, 1.250 / 1.363 / 1.358: the relief adds 0.02-0.11 (its cornices and storefronts over the walls), the signs and cover nothing measurable from these poses (no grass there).
- **Memory, GPU** (the core's own count): textures +37 MB at Medium (the lean layers 9.9 MB against 4.4; the signs' atlas, 2048 x
  3072 with mips, 33.5 MB, as Classic's), +45 MB at High (lean layers 17.6 MB); meshes +12-18 MB at Medium, +29-36 MB at High
  (the relief's vertices, 28 bytes each, and indices). **JS:** the relief's arrays are dropped once uploaded (its damage bytes kept);
  the signs' atlas is read once at the start (25 MB, then garbage); the lean bake runs on the page at the start: Medium 445 ms,
  High 694 ms against main's 194 / 204 (and again when the facade photos arrive).
- **Programs warmed** (outputs / programs): Medium NYC 86 / 103 (main 85 / 102: + veg_low itself, the cover's; the _r facade
  outputs take their bases' places), High 86 / 123 (85 / 122), islands High 68 / 98 (67 / 97). GL programs linked +1. First draws
  0 at 12, 7.6 and 17.2 h; at 22 h set by the tool mid-flight the same street-lamp twins as main (2-3), none of this branch's.
  The hangar job's Medium step now also toggles the cover, the relief and the signs.
- **Low unchanged**: the base facade outputs' GLSL is main's (16 of 16, matc's text normalised; their .filamat bytes changed only
  by the new define LEAN_ROOMS at 0; LEAN_SHEEN, also added then, was retired in #642 low finish); warm-up NYC 84 / 84 both; texture and mesh bytes identical; the lean bake
  byte-identical at Low (a synthetic atlas, Node); pictures New Low main against this branch no further apart than main against
  itself (mean absolute difference, main | branch and main | main: air 0.000 | 0.000, street 0.180 | 0.188, shops 0.077 | 0.080,
  airport 0.247 | 0.303, chase 5.86 | 5.30 (the runway grain is random per start), at 22 h 0.044 | 0.027, 0.049 | 0.034,
  0.031 | 0.026, 0.165 | 0.156, 1.63 | 1.47).

**Not done, for High and Ultra:** Ultra's terrain casting (Classic casts the terrain's back faces; the core has no per-material
shadow culling, Filament's MaterialInstance shadow culling mode would need a core change); SSAO (stock Filament's applies to
lit materials only: every owned output is unlit, so it would change nothing); the reflection sheen (retired, #642 low finish); per-window
variety of the rooms (#642 High looks: mirror and tint); the vehicle's glass sheen (not looked at).

### High looks: shops you can see into, rooms by window, shaded grass, the flames (#642 High looks, 2026-12-21)

What #722's sheets showed missing or wrong above Low, fixed by looking (notes: [medium-content.md](layers/notes/medium-content.md)
"High looks"; pictures and every number: the PR).

| Item | Cause | Fix | Tiers |
|---|---|---|---|
| shop windows: flat bluish glass with a red rectangle | the painted room (a picture lit as the wall) under the lean sky's gloss | `facade_lean_gf_r` traces a shop room a three-bay group behind the glass (back wall, shelves of goods, side walls, floor, ceiling panels, a counter in some), lit by its own light by day and its lamps at night, the pane's sky at 0.45; one read, no branch, 341 -> 604 instructions | Medium up |
| every window of a code the same room; the rooms hidden by the pane's sky at street level | one painted room a layer, lit by the sun on the wall outside, under the lean sky's gloss | mirrored on half the windows (textureGrad, the unmirrored gradients) and tinted +-10 % by window; near, lit by its own daylight as Classic's (uDay x 0.5 of the texel), the pane's sky at 0.6: `_r` outputs 290 -> 335 (`_cut_r` 303 -> 348) | Medium up |
| grass never shaded at High; received, the trees' shadows beside it went faint | Filament's LiSPSM warp starts at the nearest receiver (near hint 1 m): the tufts round the camera made it spend the map on the first metres | the cover drawn with veg_low's twin at High and Ultra (flora.js COVER.recv), their shadow maps' nearHint 20 m (quality.js) | High, Ultra |
| engine flames pale, no bloom | the additive output lit three's MeshBasicMaterial as a rough surface | unlit, its own colour (liv.w, VEH_ADD); its glow twin at 2x the radiance against the threshold, 6x the gain | all (Low: a correction to Classic's) |
| the runway black at night | two things: Classic's own night grade leaves the runway black at these poses too (22 h, measured 0 / 255 in both); what made New's read blacker were the flames (above) and, above Low, the runway's and taxiways' lights: Filament's FXAA took the 1-2 pixel lamp points for edges and smoothed them away (a third of the bright pixels of post off, of Low, of Classic Medium) | the lamp points 1.5 x their size while FXAA runs (quality.js PTS, Layers.applyPost; traffic.js lampParams); shadows on / off change nothing there | Medium up (Low: x 1) |


### Low sun: the city's depth by day and at dusk above Low (#642 low sun, 2026-12-21)

Measured with `tools/gfx/lowsun.py` (Classic's ID mask per pose: walls by their face to the sun, roofs, streets, the haze
over the skyline; the same pixels in every renderer), six poses (Midtown from the air along and across, the harbour skyline,
a street canyon, Brooklyn's brick rows, Lauterbrunnen) at 7.6, 12, 17.2, 18.5 and 22 h, Low / Medium / High. Pictures and
every number: the PR.

| Term | Probe | Cause | Fix |
|---|---|---|---|
| the walls' sky light | Classic with its environment off: walls lose 19-32 / 255; New with the lean fill off: 21-44, and its colour is the hemisphere's sky (noon 0.39 0.63 1.15; 17.2 h 0.58 0.59 0.88), not the horizon's (0.46 0.65 0.73; 0.63 0.68 0.54) | the lean sky fill (uLeanK.x 2 x the hemisphere sky, the same on every face) is Low's stand-in for Classic's reflection environment; above Low Classic lights the walls with half the sky, mostly its horizon, and half the ground. New's walls at 17.2 h were pink-blue (hue 305-355 degrees against Classic's 24-41) | `LEAN_ENV` (facade_lean `_r`, `facade_lean_fu_r`, `far_city_low_r`): include/lean_env.glsl leanEnvFill per vertex from slots 22-24 (no variable, no read) |
| the panes and the coated glass | glass saturation from the air 0.43-0.64 against Classic's 0.23-0.37 | a pane showed the lean sky's colour whichever way it faced; Classic's reflect the environment along the reflected ray and its coated glass the towers round it: from the air, dark | leanEnvRefl per pixel: the sky by height, the ground, Classic's stepped skyline of towers for coated glass in a city, at the pane's Fresnel |
| shadowed walls (High) | High's shaded walls 46-70 against Classic's 61-89 | a shadow took the lean fill with the sun (fillKeep 0.5); three's takes the sun only | the environment's light kept whole in a shadow (leanEnvKeep) |
| a sunlit wall's sheen | sunlit:away at 17.2 h from the air 1.68 against 2.13 | Classic's walls are a rough dielectric: a faint highlight of the sun's own colour | leanEnvSheen: 0.05 of the sun's Lambert term, any colour, not on panes or in shadow |
| the grade | New with post-processing off, Classic's grade formula applied by hand: mean within 0.3 / 255 of New's post-processed frame at the air pose, 7.6-18.5 h | none: the LUT gives Classic's numbers | - |
| haze, sun | the haze over the skyline within 3 / 255 by day (7 at 18.5 h); the sun's colour and intensity the same values | none | - |
| building shadows from the air (High) | Classic High's one 4096 map covers 60 m round the focus; New's two cascades 600 m | at 17.2 h most of Midtown's sunlit faces are in towers' shadows in New, lit in Classic (sunlit walls 70 against 115) | not changed (New's is the physically right picture; a far limit is a one-line choice: quality.js SHADOWS.high.far) |
| building casters at Medium | Classic's Medium buildings cast nothing (world.js: 1024 map, 60 m) | - | none in New either; a baked canyon darkening was not made: Classic has none at Medium or High (Ultra's SSAO only), it would make New darker than Classic |

Low: Classic Low and New Low already agree (walls within 1-9 / 255, the same hue); Low's programs do not include
lean_env.glsl and their text is unchanged. **Tool fault found:** a paused flight does not run the towns' update, so
buildings.js BLD_U (uDay, uDark, the lit shares, the lean sky) kept the last hour's values after a tool set the clock
(tools/gfx/lowsun.js focus sets them again): earlier measures that set the time and then shot without streaming were of the
previous hour's windows and sky.

**Still differs:** brick is more saturated at low sun (0.43-0.50 against 0.27-0.39); roofs 5-13 / 255 brighter at noon; at
18.5 h New's walls are darker than Classic's (about 30 against 45); the streets: brighter by day at street level (12 h:
134 / 161 against 118 / 130) and olive, not blue-grey, in shadow at low sun (the ground's programs, not changed here);
High from the air at low sun (the shadows' reach, above); High's canyon at 17.2 h: Classic shades the wall from the
buildings across the street, New does not (cause not found).


### Ultra ground: the city's lots paved, the shade's blue (#642 ultra ground, 2026-12-21)

| Seen | Cause | Fix |
|---|---|---|
| lots, plazas and yards one flat colour in big facets | `cityPave` was one grey, a tone per 3 m square, no texture; each triangle has its own street's angle (mesh.js `ang`) and turns the pattern round the map's origin, so a fraction of a degree moved it by metres from one triangle to the next | `terrain_low_rot_pave*` (`TERRAIN_PAVE`): one read of an array of four pavings (`tex/lots_d.webp`, `lotPaving.js`), one per 32 x 24 m cell; the angles snapped (`snapAngles`) |
| the same ground olive at 17.2 h | the photo's green test ran on the graded photo, whose white balance follows the hour: grey counted as green and the bare, blurred photo showed | the test on the raw photo |
| the same ground blue at noon | the photo is divided by the game's own light (`satWB`), the paving was not: it showed the light's blue | the paving takes `satWB` too |
| shaded walls and all shade blue at noon | the hemisphere's sky colour (0.39 0.63 1.15), then the environment's zenith in the walls' fill | above Low by tier: `skyTone.js` keeps `hemi` 0.4 and `env` 0.5 of their colour at the same luminance; the ground's and far canopy's white balance follow |
| parks' clearings near white | the photo there is blurred and pale | where the land cover says park, three parts lawn and dirt to one of the photo |

Ultra only (`quality.js` `GROUNDS`; pave also needs its tier in `layout.js` `OUTPUTS`). Run-time switch: `Layers.setGround({ pave, hemi, env })`
(0, 1, 1: as before). Fragment instructions / reads against the lean output replaced: 234 / 4 (236 / 3), `_m` 380 / 7
(382 / 6), `_s` 462 / 8 (464 / 7); the plain one has no branch. The array is about 22 MB of GPU memory. Not measured on the
tablet. Left: the lots take no street-lamp light, so at night they are near black beside the lit pavement; flat roofs
still take the uncorrected sky; the paving is chosen by a hash, not by what is there.

## Open faults (for someone to fix)

- **Fixed here (#642 H1): every livery's decal art was missing in New** (the Kestrel's name and number, in flight too):
  vehicle.js `coreTexture` uploaded an image in the packet that created its texture, before the core had it, and the upload
  was lost. Now flushed first, as `groundKit.js` does.

Fixed here (small and clearly correct):

- **The city's curtain-wall glass was compiled out of every building material** since #669 (P8b): its new
  `#if !defined(BLDG_NO_GLASS)` is false for every output, because `gfx/build/materials.py` defines every flag of a
  source as 0 or 1 ("so `#if FLAG` never sees an undefined name"). Glass towers drew dark and flat in New (NYC cruise
  pose, `world.towns.city`: 7.1 / 23% before, against 0.34 / 0.68% on #667 and on this branch: bisected #661, #666,
  #667, #669 with parity.py). Now `#if !BLDG_NO_GLASS`; re-baked (`building_low`, `_dd`, `_f`, `_fdd`, `_gtex`; the
  airport's `_ddn` keeps no glass). Lesson for material authors: test a flag with `#if FLAG`, never `defined()`.
- **The sky's bake quads were hidden by `Layers.show`** (above). **`Layers.show` re-showed hidden drawables** (above).
- **`world.layout.group` asked for `BITS.layout`**, which does not exist: its drawables were on `world` only.
- **`groundKit.js`'s street tables (`gTables`) were one texture shared by sources with different rock bands** (the
  terrain's and the layout ground's: the place's; the street materials: none). Written from each in turn, it was
  uploaded several times a frame (1.2 KB each) and every instance drew with the last writer's (the terrain's, by update
  order, so it looked right). Now one table per source of rock bands, written once a frame.

Open (not fixed here):

1. **Fixed (#642 fault 1): impostor sets over 32,767 trees.** The near impostor buffer (40,720 at Lauterbrunnen,
   33,505-37,126 at the canyon) and far-block chunks over the limit (Lauterbrunnen `high_far`: 31,323 trees, capacity
   40,720) were refused by the core and drew nothing (then, after the canyon-crash fix below, only their first 32,767).
   Now the near buffer is split by place into 550 m tiles, each a drawable per form with its own box (culled), and an
   over-limit chunk by count (`layers/notes/flora.md`); every tree is drawn. `gfx.js` reports any set outside
   1..`MAX_INSTANCES` loudly and `Layers.instanceReport()` lists each layer's largest set. A set is only ever replaced
   on the same drawable by one within the limit, so no material instance is left on a destroyed set (and the core's
   blank-texel safety covers it anyway). Flora set (`world.flora.group`, `canopy`, alone and together), noon:
   Lauterbrunnen 9 / 9, canyon 9 / 9, NYC 18 / 18.
2. **Fixed (#642, canyon crash): the core died at the canyon, and not because of `airport.ground`.** The cause:
   `flora.js` destroyed its near-impostor instance set when Flora swapped in a bigger buffer (33,505), the core
   refused the replacement (over 32,767: fault 1), and the drawable, back to one copy, drew on with a material
   instance whose rows sampler still held the destroyed set's texture. Filament resolves every sampler of an instance
   it draws with, so that is a failed postcondition ("use-after-free of Handle ... tag=FTexture" in
   `HandleAllocator::handleCast` from `GLDescriptorSet::bind`, seen with the debug core) and an abort of the whole
   module; every later call ran on a dead module and trapped "memory access out of bounds". `airport.ground` was only
   the first layer to call into the module (its texture flush) after the abort, so it was the one marked failed. It
   shows at the canyon and not at NYC because there the near buffer first had a set under the limit, then outgrew it
   (at Lauterbrunnen the first set was already over, so no set was ever made and nothing was freed). Fixed on both
   sides: the core gives a material instance a blank rows texel when its set is destroyed or moved
   (`DRAWABLE_SET_MI`), so no sampler ever holds a destroyed texture; flora.js keeps its sets within `MAX_INSTANCES`.
   The core's record handlers were audited for the same class of fault (`gfx/INTERFACE.md` section 5 lists what each
   checks; new: mesh bounds finite, camera finite, skins and instance sets exclusive); `gfx/test/malformed.html` sends
   53 malformed records and the two crash cases. A dead core is now loud (INTERFACE.md section 5 "A dead core"):
   detected on the call that faulted, reported (console, `render_core_dead` analytics event with the last records
   and their layers), Classic from the next start with a one-line message and a restart, and the comparison tools stop
   at once (`CoreDead`).
3. **Fixed: `tools/test/parity_layers/air_water.py`'s shot pin threw at a place with no boats** (canyon, Lauterbrunnen:
   `Traffic.updateBoats`: `this.boats is not iterable`). The pin now skips the boats where `T.boats` is empty, as
   `Traffic.update` does.
4. **The Midtown stacked tower** (`notes/buildings.md`): NYC cruise, `world.towns.city` 0.25-0.28 / 0.51-0.77%,
   Classic against Classic 0.003. Known since #661; the build side's duplicate coplanar walls are the real fix.
5. **`traffic.cars` draws ~155 times where Classic draws 0-3**, and **`traffic.balloons` passes culling where Classic
   draws none** (Draws, above).
6. **Per-frame JavaScript left** (Per-frame cost, above, and "Draw-side CPU", below): `world.towns.city`'s frustum
   test and near-first priorities are the core's now (`DRAW_BOX`); its loop over ~3,900 records polling the build side's
   level, visibility and occlusion is left, `traffic.cars` re-sending every record every frame (19 KB), the vehicle's whole part
   table on any moved part (9 KB), `terrainParams` per tile per frame, the flora wind clock per instance.
7. **The noise floor itself is fragile across launches when the plan differs**: a Classic launch that shot fewer
   poses before a pose reached another state there (95 of 255 apart at the NYC street pose at sunset: near buildings
   not built). `parity_all.py`'s noise launch now repeats side a's full plan for every pose with a failure.

## G1: why New is not faster on the tablet (2026-12-19)

The first complete tablet comparison (run gmxv23hj2, SM-X210, Adreno 619, 1919x1159, Low, NYC route, pacing Off; read
with `python3 tools/analytics/gfx_compare.py --device d-091c33845a491baa`):

| | Classic C1 / C2 | New |
|---|---|---|
| Page frames per second | 18.5 / 18.4 | 30.6 |
| Frames the core skipped | - | 1331 of 2032 |
| **Frames drawn per second** | 18.5 / 18.4 | **10.6** |
| Main-thread JS per frame p50 | 16.8 / 16.5 ms | 14.2 ms (layer updates 6.5, core 0.8) |
| GPU backlog p50 | 248 / 245 ms (fence) | 14 ms |
| Start to flying | 26.8 / 28.5 s | 23.9 s |

New drew about 0.57x Classic's pictures. The owner saw it as choppier while the on-screen readout showed more fps: the
readout counted page frames. **Fixed here:** every frame-rate consumer in New mode now counts frames the core drew
(below).

### What is known

**The frame skipper (suspect a).** Filament's `Renderer::beginFrame` (latency 2, `FrameSkipper`) skips a frame when
the fence of the frame before last has not signalled. On WebGL the fence state it reads is what its last driver tick
saw, and that tick runs inside `Engine::execute` at the end of the previous `sg_frame` (single-threaded build), so the
question it asks at frame N+1 is "had the GPU finished frame N-1 by the end of page frame N?". On the Mac (glprobe,
below) a fence reads signalled one rAF after it is made, 60 of 60 times, and the skipper skipped 0 frames in 5 s at
both poses. When the GPU is the limit and its frame time G is longer than the page interval T, latency 2 keeps one
frame queued behind the one the GPU is drawing, so the GPU should not idle and drawn fps is about 1000 / G. Read that
way the tablet's 10.6 drawn fps means **about 94 ms of GPU per drawn frame in New against about 54 ms in Classic**
(Classic GPU-bound with a 245 ms queue): 1.7x. That reading holds only if the tablet's fence status is not much later
than the Mac's; if it is (Chrome's GPU process on Android), the skipper idles the GPU and New's GPU frame is cheaper
than 94 ms. The diagnostic's `A filament` / `A always` / `A pending2` / `A pending3` / `A flush` rows decide it.

**But on the Mac the skipper is over-cautious under GPU load** (`gfx/test/frame.html`, its new FRAME_POLICY checks;
a full-screen quad of 1,500 shader iterations per pixel, two runs agreeing): with Filament's skipper 39 frames drawn
per second (13 of 40 skipped); drawing every frame Filament declined (39 of 40 declined, all drawn) 57-59 per second,
`pending` 3 53-54, and in every mode the core's own fences never had more than one frame pending (backlog 1). So the
GPU had room for about 50% more pictures than Filament let it draw, with no added queue. Why Filament's fence reads
unfinished while the core's (polled at the end of the same `sg_frame`) reads finished is not traced; Filament's
second skip rule (`engine.skip_frame_when_cpu_ahead_of_display`, on by default) needs display-present times WebGL
does not give, so it should not fire. (The core's `gpuMs`, a timer query round render and execute, doubles when
every frame is drawn: it includes waiting behind the previous frame, so it is not a per-frame cost.) Whether the
tablet behaves the same is what `A always` / `A pending2` against `A filament` show; if it does, FRAME_POLICY
`pending` 2 (Filament's own depth, on the core's fences) is the default to adopt.

Skipped page frames are not free: each runs the game step and every layer's update (6.5 ms) and sends a packet that
draws nothing. If the skipper is right, a candidate fix is to ask before the layers' updates whether the core will
draw (the core can answer from its own fences, as FRAME_POLICY's `pending` mode does) and skip the updates on frames it
will not draw.

**GL command stream (suspect e), Mac, one steady frame** (`tools/gfx/glprobe.py`): Filament draws one pass straight
into the default framebuffer: no render target, blit, resolve, MSAA renderbuffer, depth pre-pass, structure pass or
read-back. One `clearBufferfv` colour + depth, and `invalidateFramebuffer(DEPTH)` at the end (good on a tiled GPU;
Classic has none). 203 GL draws (Filament culls the 446 submitted to the visible ones), 27 programs; Classic 242 draws,
37 programs. Two `fenceSync` per frame (the skipper's and the core's stats fence), four zero-timeout polls, one timer
query begun (the tablet has no timer extension). **Nothing unrequested: no fix.**

**Uploads (suspect b), Mac, per frame:** New about 76 calls and 207 KB against Classic's 16 and 66 KB. Of New's:
Filament's per-object uniform buffer (106 KB orphaned with `bufferData`, then 51 KB `bufferSubData`), about 42
material-instance uniform buffers of 0.4-1.1 KB (18 from `world.flora.group`: the wind's clock `FOG.uTime` in the
`wind` parameter, per variant; 13 from `F.ac.root`: `navTime` in `nav`; water 4, crew 2, decks 2, sky 1, pattern and
helicopter traffic 1 each), and 20-28 float-texture instance tables from `traffic.cars` (13 KB), of which 8-10 were
byte-identical to the frame before (parked and waiting cars). `frame.globals` fans out nothing (the uniform route only
sends changes). Classic's uploads are three's per-draw `uniform*` calls (about 380), which are not counted as uploads.
Note: `src/diag.js` counts a `texSubImage2D` as width x height x 4 bytes whatever the format, so float-texture uploads
(New's instance tables, Classic's batched-mesh matrices) are under-counted 4x in both modes' MB/s; not changed here
(it would change the meaning of an existing analytics field).

**Triangles and vertex cost (suspect c), Mac, after culling** (`start35`, New after the core's frustum test against
Classic's `renderer.info`, Classic not restricted): New 1.09M triangles in 203 draws against Classic's 1.60M in 262.
Per family New draws about Classic's or fewer, except **`traffic.cars`: 94.5k against 26k** (New's car tiles have one
box each, no per-car culling; Classic's batched mesh culls per car) with an alpha-tested (`discard`) material, and
the canopy (20k against 0.1k, unexplained: Classic may draw it under another owner). Bytes per vertex: buildings 26.8
average (16 or 32) against 20.9; the vehicle and the airport's models 116 (five float4 custom values, all float32)
against 80 and 43; terrain 12 against 32; the rest about equal. Vertex-stage texture reads: `building_low` 7 (the
instance record), `vehicle_low` 4 (the part matrix), `inst_std_low` 4, `veg_low` 3, `crowd_low` 4 + 4 (pose texture),
`road_low` 3 plus up to about 20 per-line record reads, terrain and water 0. On this GPU the vertex stage re-runs per
screen tile, so the building record reads (7 per vertex) and the car tiles' unculled triangles are the vertex-side
suspects.

**Draw order (suspect d).** The channels are Classic's order: the opaque world (8), water (16), ground (24), the sky
last of the opaque draws (47), then blended. Within a channel Filament sorts by priority, then coarse depth front to
back, then material. Not confirmed from the GL stream that the sky draws last (draws were not mapped to layers).

### What the diagnostic decides

(The run as it was then, New against Classic; today's: "What each feature costs", at the top.)

Settings > Developer > **Renderer diagnostics** (src/gfxDiag.js through gfxCompare.js's run; result:
`python3 tools/analytics/gfx_diag.py --device <id>`). New, then Classic restricted to New's layers; each experiment
toggles one thing, settles 1.5 s and measures 5 s (pose A: 20 s along the route, 150 m over Sixth Avenue; pose B:
35 m at its start; route: its first 10 s):

| Experiment | Decides |
|---|---|
| A filament / always / pending2 / pending3 / flush (New) | Whether the skipper is right. Equal drawn fps: it is, and ms per drawn frame is New's GPU frame. `always` or `pending2` clearly higher: over-cautious; then `pending2` (same depth, the core's fences), `pending3` (latency 3) or flush is the fix to adopt, weighed against the backlog (input latency) it adds |
| 1/2 and 1/4 of the pixels (both) | Fragment-bound (ms per drawn frame falls in proportion) or vertex / upload / per-draw bound (barely moves): splits c from d, in each renderer |
| hide ground, city, flora, traffic, vehicle, water and sky (both) | Each family's share of the GPU frame, New against Classic: where New's extra ~40 ms is |
| freeze all / traffic / vehicle / flora updates (New) | What the per-frame uploads (uniform buffers, instance tables) cost the GPU and the CPU |
| ground first, sky first (New) | What draw order is worth on this GPU (Classic's tuning: ground late cut fragments by about 25%) |
| A always again, A filament again, A again | Drift over the run (thermal, streaming); the hide, freeze and order rows are read against the mean of the two baselines |
| B, B always, B 1/2 px; route filament / always | The same at street level and moving |

The whole run takes about 7 minutes on the tablet's start times (two starts, 39 experiments, the restart back). Run
locally end to end: `python3 tools/test/gfxcompare.py --diag --tablet --kill` (touch-started, settings restored byte
for byte, a Chrome killed mid-pass recovered by the watchdog). Its Mac numbers say nothing about the tablet's GPU (the
emulated tablet's CPU is throttled 4x, so every experiment there is CPU-bound); the run holds the resolution governor
still and starts at pose A so the canvas and the streaming do not move under the experiments.

The attribution rows run with every frame drawn (`always`), so the browser paces the page to the GPU and the deltas
read as GPU ms; each row also reports page fps, drawn-frame intervals, backlog in frames and the fence's latency, JS,
the core's time and uploads per frame, so a row that turns out CPU-bound shows as such.

### Candidate fixes and expected effect

- **Traffic cars:** per-car culling (or smaller tiles) in `traffic.js`: about 65-70k fewer triangles per frame at the
  street pose, more with masked `discard` fragments off-screen; worth it if `hide traffic` shows a large share.
- **Building instance record in the vertex stage** (7 reads per vertex, 26.8 B per vertex): pass the record's
  per-instance values as attributes or pack them into fewer texels, if `1/4 px` barely moves the frame and `hide city`
  is large.
- **Per-frame uniform-buffer uploads** (flora's wind clock, the vehicle's nav clock: 31 instance uniform buffers a
  frame): move the clocks to a per-view slot (as the crowd's is, `globals.glsl`) so instances are touched only on
  change; needs the materials re-baked and parity re-checked; worth it if `freeze flora` / `freeze vehicle` move the
  GPU frame, not only the CPU.
- **Skipped frames' JavaScript:** skip the layers' updates on page frames the core will not draw (6.5 ms each), if the
  skipper is right.
- **The skipper:** FRAME_POLICY `pending` 3 (or `always`) by default, if `always` draws clearly more.
- **Draw order:** adopt the better of the order rows if one wins by more than the drift.

### Fixed here

- **Frames drawn, not page frames, in New mode** (`src/main.js`, `src/pacer.js`): the on-screen fps readout and
  `perf.fps` (also in `flight_end` and the analytics events that carry `fps`), the resolution governor (`governPerf`:
  its EMA, slow/fast timers and hitch test run per drawn frame on drawn intervals), the flight's frame counts
  (`F.frames`, `F.fpsLow`), `flight_perf`'s frame times (`ms`: drawn-frame intervals; new fields `drawn_frames`,
  `undrawn_frames` in New), the hangar's `hangar_perf` (a skipped frame is not a drawn one) and the pacer's Steady
  hold (timed from the last drawn frame, `Pacer.undrawn`). Classic is unchanged (every frame drawn). Not changed:
  diag.js's timeline fields in `flight_perf` (`vs_*`, `tail`, `idle`, hitches) still describe page rAF intervals; the
  pacer's Smooth mode still has no GPU queue to look at in New (its fence is the game's context's; New's context is the
  core's).
- **The comparison and the diagnostic report drawn frames first**: drawn frames per second and drawn-frame interval
  p50/p90/max are rows of `gfx_compare` (and `tools/analytics/gfx_compare.py`, which works the drawn rate out from
  the skipped count for older events), and columns of every `gfx_diag` experiment.
- **`traffic.cars` and every user of `traffic.js`'s `Inst` no longer re-send instance records identical to the last
  ones sent** (8-10 of about 20 float-texture uploads a frame on the Mac).
- **A dead core** (#672's `core.dead`) fails the comparison's or the diagnostic's pass with the reason, instead of the
  restart into Classic being taken for the next pass.
- **Core: FRAME_POLICY** (`gfx/core/frame_policy.inl`, INTERFACE.md): draw a frame Filament declined (`always`), or
  draw while fewer than K of the core's frame fences are pending (`pending`); `stats.declined` counts Filament's
  refusals apart from `stats.skipped` (frames not drawn). Default unchanged (Filament's).

### After the diagnostic's tablet run (dmxv6fhl2; frame-policy branch)

- **Default frame policy: the core's own fences at depth 2** (`gfx/core/frame_policy.inl`). Tablet, adjacent rows at
  pose A: 14.5 drawn fps with Filament's skipper, 34.1 drawing every frame, 33.1 at depth 2 (24.4 at depth 3), the
  backlog never above 1 frame; hot, pose B 8.5 -> 12.1 and the route 10.1 -> 14.2 leaving Filament's skipper. Depth 2
  over `always`: the same frames drawn within the run's noise, and a bound (`always` has none: Classic's backlog once
  reached 4 s). A **time escape** keeps the bound from becoming a deadlock: with no frame drawn for 250 ms one is drawn
  anyway, the interval doubling per escape in a row to 1 s (a context whose fences stop signalling still shows 1-4
  pictures a second; a GPU slower than the interval cannot build a queue). `frame.html` checks the default, the
  escape under fences that never signal, under a GPU slower than the escape, and after a pause. A context restored
  under a live core now draws nothing explicitly (lifecycle.html; it used to be Filament's skipper waiting forever).
- **Undrawn frames skip the layers' updates** (`sg_frame_ready`, `coreLoop.js`): the decision is known before the
  layers run (it uses the fence state of the last frame's end, the same the frame will see), and the frame after it
  keeps to it. Only `stream` hooks run on such frames (`buildings.js`: its upload queue, so the city keeps streaming
  while the GPU is behind). Mac, NYC Low, CPU throttled 4x, undrawn frames forced: `CoreLoop.frame` 1.55 ms against
  5.35 ms with every update run, the page's frame JS 5.9 against 9.5 ms.
- **The diagnostic is drift-proof** (`src/gfxDiag.js`, `tools/analytics/gfx_diag.py`): a baseline between every two
  rows, each row read only against the baselines either side; a state per row (cool / step / hot) from the baselines'
  trend; a warm-up that holds the load until the step was seen and the baselines settled (or a time limit), with the
  frame-policy rows between its baselines; the family rows and the half canvas at both poses, in both renderers.
- **The comparison holds each pass until the device is hot** (`src/gfxCompare.js` HOT), order kept C, N, C.

### Per-pixel cost by surface (2026-12-19, #642 pixel cost)

Pose B and the route leg cost more per pixel in New. The pixel-cost bench (`gfx/test/bench_globals.html`, default suite:
`gfx/test/README.md`) measures each street-level surface, Classic's real program against the owned outputs, one
full-screen copy at a time; the table and what is cheap are in `gfx/materials/CONVENTIONS.md` "Pixel cost at street
level". On the Mac (owned / Classic per copy): facade 1.5, its cut-out twin 1.04, tarmac with markings 1.3, without 1.7,
pavement 1.3, **layout ground and terrain 13-15** (any loop in an owned program costs about 10x there, even one that never
runs; both loops written out: 2.7), town tarmac 13 -> 1.6 with its lane loop written out (now the default; no New layer
draws it yet). Fixed here: the cut-out walls' atlases at 2x anisotropy at Low, as Classic (were 8x). **Tablet-pending:**
everything else (`python3 gfx/test/materials/serve.py --bench pixels`, then `http://<this Mac's IP>:8080/` on the
tablet, hands-off).

### Shaded fragments at the diagnostics' poses, and the step (2026-12-19, #642)

`tools/gfx/fragcount.py` counts, deterministically on the Mac, the fragments each renderer shades (passed the depth
test, so shaded on an early-z GPU) per family and per material at poses A and B, Classic restricted to New's layers
(1920x934, NYC Low, scene loaded). Fragments per screen pixel:

| | A Classic | A New before | A New now | B Classic | B New before | B New now |
|---|---|---|---|---|---|---|
| all | 2.03 | 2.06 | 1.75 | 1.69 | 1.75-2.48 | 1.57 |
| city | 1.62 | 1.66 | 1.33 | 1.50 | 1.61-2.06 | 1.43 |
| ground | 0.10 | 0.06 | 0.06 | 0.15 | 0.10 | 0.10 |

- **Street-level cause:** Filament sorts opaque draws of one channel and priority by a 10-bit bucket of the distance to
  each drawable's box CENTRE (log2, two steps per octave), then by material. The big low tile the camera stands in
  has its centre hundreds of metres off, so it fell in a bucket with the tiles beyond it and drew after them: at B,
  eight farther tiles shaded 0.93 of the screen that the near tile then covered. Classic (three: material, then depth)
  draws it first. The city pixels are facade pixels (18.5 ms a screen on the tablet), so New's ~0.15-0.55 extra
  screens are ~3-10 ms of the 12 ms city gap at B. Fixed: `buildings.js` gives every city drawable a priority (world
  channel, 0-7) from the camera's distance to the nearest point of its box (0 inside, doubling rings from 64 m), sent
  only when it changes (`NEAR_FIRST`). New now shades fewer fragments than Classic at both poses.
- **The step** (~45-60 s into each pass on the tablet, both renderers): the tall building groups beyond 2 km of the
  start are built after the flight starts (`realCity.js` tallLater, one at a time on the one city-worker lane), and
  until each is in, its area is drawn by the far city's flat-colour boxes (`far_city_low`, no texture). At pose A
  before (53 groups queued): 1.58 fragments per pixel of far boxes, 0.73 of the screen; after: the same pixels shaded
  by `building_low` (1.33). A constant-colour screen costs 0.3 ms on the tablet, a facade screen 18.5: ~+24 ms, the
  30 -> 60 ms step. Not the facade photos: they load at boot, and the repaint changes no size, format, mips or
  program. Not a load-order bug either: the loaded city is what play costs; the early frames are the cheap picture.
- **The diagnostic waits for it**: `gfxDiag.js` `cityLoaded` (no tall group queued, building or arriving, no skyline
  block pending, World.later empty) ends the warm-up; each row records `loaded` and `tall_q`, its state is
  'loading' / 'loaded' (no cool / hot heuristic); New's B has a 'B centre order' row (NEAR_FIRST off) to measure the
  fix on the tablet; the frame-policy rows are dropped (answered: dmxvay41e).
- **The comparison waits for it too**: `gfxCompare.js` holds each pass (C1, N, C2) at the route's start until
  `cityLoaded` (shared, from `gfxDiag.js`) holds for 2 s, at most 150 s (`out.hold`: state, loaded at, the hold's
  ms-per-drawn-frame windows with their state); the 1.3x-step "hot hold" is gone. On the route it samples the city's
  state once a second per leg (up Sixth Avenue, the turn, down Seventh: `seg.legs`, with the tall groups, low tiles
  and skyline blocks queued), and `tools/analytics/gfx_compare.py` gives N / mean C per leg only where every pass flew
  that leg loaded.

**Tablet results (#642, the pixel bench and "Road markings, tablet bench"):** per pixel New equals Classic on every
surface but marked roads, where form d (`road_low_marks`) cost 26.5 / 30.3 ms a full screen against Classic's 17.1 /
16.6. The variables-only program (`road_low_marks_vlp`: no texel path in its fragment) costs 11.1-11.2: **a texel-fetch
branch no pixel takes still costs the Adreno 619 15-19 ms a screen.** Keep fragment programs small; a rarely taken path
goes in another output drawn only where it is needed. Loops are free there (the Mac's 13-15x does not transfer;
written out they cost 1.6x on the ground). Adopted: the road layer draws every marked-road triangle whose values all fit
in variables with `_vlp` and the rest with form d (`src/gfx/layers/layout.js`), and the build side splits a junction
triangle that does not fit until its pieces do (`src/layout/roadRecords.js`): at nine NYC street-level poses `_vlp`
draws 99.5-99.98% of the marked road on screen (94.3% overall before the split, 63.5% at a junction). The losing
candidates (`_lp`, `_e`, `_elp`, form c) are gone.

### Triangles, uploads and worker time, New against Classic (2026-12-20, #642 budget count)

`tools/gfx/budget.py` (with `tools/gfx/budget.js`, injected): deterministic counts on the Mac at poses A and B and over
the whole comparison route (pacing off, New at frame policy 'always'), NYC Low, city loaded, Classic restricted to
New's layers. What the GPU was given (every draw call's triangles, multi-draw included, per GL program / owner), the
renderers' own counters, each New layer hidden in turn, uploads per call / target / object with byte-identical
re-sends, New's gfx calls per layer, and the workers' time per job kind (pool.js JOBS).

**Triangles: the x1.75 was mostly the counters.** New's `stats.triangles` (the comparison's "Triangles p50") counts
every shown drawable before culling; Classic's `renderer.info` after. Route p50, k triangles:

| | New counter (before culling) | New after culling | Classic (renderer.info = GL) |
|---|---|---|---|
| before this change | 1627 | 1102 | 1046 (restriction faulty, below) |
| after | 1547 | 1037 | 1095 |

The rest of the 700k: (1) **Classic's restriction left out what New draws**: `restrictClassic` did not apply the parity
specs' `objects` (`world.water` also draws `world.shoreWater`; `world.layout.group` the cliff group's chunks), so
Classic drew no shore (51k triangles at A and B, and its pixels), and without the traffic prep (the diagnostic and
these tools skip it) Classic's traffic group was unnamed (`misc_Group`) and hidden: no cars. Both fixed
(`src/gfxCompare.js restrictClassic`); the comparison's own run (preps on) did draw Classic's cars. (2) **New's cars
were not culled per car**: one instanced drawable per car geometry with a box round all its instances, so cars behind
the camera were drawn; A 90k (Classic 22k), B 296k (Classic 47k), pre-culling 299k. Fixed: each car's sphere against
the frustum in `src/gfx/layers/traffic.js`, as three's BatchedMesh (A 19k; B 249k with a street of cars in view, the
traffic not pinned; route equal to Classic's). Per family otherwise New equals Classic (aircraft 61 vs 62k; city, far
city, flora, ground within ~10%; New's water 94k against Classic's 55-66k with the shore).

**Roads (#680's split), Classic's drawn carriageways through `roadRecords` (pose B; A alike):**

| rounds | fine k tris (near / far) | x | k verts | `_vlp` area | `_vlp` share of tris |
|---|---|---|---|---|---|
| 0 | 4.4 / 7.3 | 1.0 | 22 | 78% | 79-90% |
| 1 | 7.5 / 10.3 | 1.5 | 33 | 93% | 69-83% |
| 2 (now) | 12.2 / 16.1 | 2.4 | 47 | 97% | 65-74% |

Coarse chunks have no split (100% `_vlp`). The whole carriageway is 30-46k of New's 1.0-1.3M visible triangles (GL:
`_vlp` 41k + form d 5k at B; 9k at A): the split adds ~17k triangles and ~25k vertices near the camera. Its vertex
stage (up to 15 record texels a vertex) is the open cost; the tablet row "B hide roads" bounds everything the marked
roads cost. The rounds cannot be switched at run time (the split is the worker's, from markings the main thread no
longer has in New mode): a rounds test needs a re-mesh (see the PR).

**Uploads: New's 3x is uniform buffers.** Mac, per frame: New 55-69 calls / 170-340 KB, Classic 11-20 / 10-90 KB. Of
New's: ~45 material-instance uniform buffers orphaned with `bufferData` (0% byte-identical: each holds a value that
changes every frame, the wind clock, `navTime`; New's `setParam` calls: 0% the same values as the frame before) plus the
per-object uniform buffer (55-95 KB `bufferSubData`): ~75% of the calls and 70% of the bytes. Classic sends the same
values as ~380 `uniform*` calls a frame, which the counter does not count. The rest (meshes streaming, instance tables)
is about Classic's (New ~21 calls / 100 KB a frame on the route, Classic 15 / 63 KB). Re-sent unchanged: New 6-10% of
calls, 1% of bytes (texture rows of ~1 KB); Classic 66-86% of calls (three's batched-mesh / instance matrices). No New
waste to fix.

**Workers: equal on the Mac.** Route, ms of worker work per second: New 29-30 (layout fine 20.7, coarse 5.4, flora
1.5, city foot 1.6), Classic 24-28 (fine 15.5-18.0, coarse 5.3-6.4, ...): the same jobs, counts within one or two. New's
only extra step is the road records (`w_rec`: 12 ms a fine chunk on the Mac, ~25% of a fine job; coarse 0.1). So the
tablet's 18.5% against 4% is not more work; likely the same jobs taking longer on a CPU New's main thread keeps busier
(worker time is wall time in the handler). The comparison now reports `worker_ms_by` (per kind: ms / jobs) to tell.

**Facades (#642 facade adopt).** The tablet's facade bench: a dormant block costs 6-9 ms a screen (ms a full screen: composed
facade by day `building_low` 18.3 / `_day` 11.8; a plain code 15.6 / `_pl` 8.6 / `_pl_day` 8.3; night 23.0; cut-out by day
21.9 / `_dd_nc_day` 11.9). Adopted in `src/gfx/layers/buildings.js` (`FACADE`, notes: `layers/notes/buildings.md`): the
`_day` outputs while uDark stays under 0.06 (hysteresis to 0.03; every output warm-drawn at create), plain-coded
triangles in a range of their own with `_pl` / `_pl_day` (the layer reorders each index run as it sends it: a record is
two drawables), undamaged cut-out geos with `_dd_nc` / `_dd_nc_day`. `_pk` removed. Share of the city's shaded facade
fragments that are plain (`tools/gfx/fragcount.py`, Mac, 1920x934): A 20% (0.26 of 1.31 screens), B 18% (0.27 / 1.52),
route 2 s 29% (0.47 / 1.59); city fragments -0.7% / +5.5% / +1.8% of before (Filament sorts a distance bucket by
material, so a record's halves no longer draw together). Inferred tablet saving by day (bench ms x screens): A ~10 ms,
B ~9, route 2 s ~11; at night only `_pl` on the plain share (unmeasured, the bench's by-day plain gap is ~7 ms a screen).
Tablet-pending.

### The city's draw order, ranked (#642 city order, 2026-12-20)

`tools/gfx/fragcount.py` (Mac, 1920x934 canvas, NYC Low, city loaded) at A, B and the route at 2, 8 and 40 s (C, D, E;
`--route-times C=2,D=8,E=40`). Fragments per screen pixel; city = every building_low output, plain half included; waste
= city fragments shaded and later covered (what a depth pre-pass would save):

| pose | all before | all now | city before | city now | city owned | city waste now | of it, the camera's own cell |
|---|---|---|---|---|---|---|---|
| A | 1.767 | 1.747 | 1.348 | 1.338 | 0.72 | 0.62 | 0.42 (+0.04 its plain half) |
| B | 1.638 | 1.588 | 1.498 | 1.449 | 0.87 | 0.57 | 0.56 |
| C | 2.179 | 2.159 | 2.043 | 2.024 | 0.89 | 1.13 | 1.10 |
| D | 1.800 | 1.779 | 1.617 | 1.599 | 0.87 | 0.73 | 0.66 (+0.04) |
| E | 2.007 | 1.993 | 1.885 | 1.871 | 0.93 | 0.94 | 0.81 (+0.07) |

- **Where the overdraw is:** inside one drawable, the tall group's cell (~500 m square, 2.7-7.4k triangles) the
  camera is in: its own triangles drawn far before near. Per kind (the per-draw counts matched to the core's order,
  `sg_rank_info`): near cells 0.54-1.11 screens of waste, far sets 0-0.04, skyline blocks 0-0.03, low tiles and roof
  furniture under 0.01, the ground 0.003-0.008. No order of whole drawables reaches it: an exact nearest-point order of
  every drawable (the oracle, now the default) saved 0.01-0.05 screens.
- **Changed:** the core ranks the city's drawables every frame by the camera's distance to each box's nearest point
  (`DRAW_BOX` cull + near first, `gfx/core/drawbox.inl`), both halves of a record in one slot, using priority 0-6 x 120
  Z buckets (a stand-in Filament box per drawable sets its bucket; Filament's culling off for them, the core's box test
  culls). The rings stay for near first without cull. `order.html` checks it (fails on the old core).
- **Headroom left: the camera's cell, 0.4-1.1 screens of facade** (~7-20 ms by day on the tablet at 18 ms a screen,
  inferred). Options: split the near cells into smaller ranges each with a box (build side: a cell's buildings are
  already runs), or a depth pre-pass for the city: saves exactly the waste column, costs the city's triangles twice
  (B: +0.50M, A: +0.51M) and the city's fragments again depth-only (1.3-2.0 screens of no-colour fragments). Not built;
  both need a tablet timing.
- Not back to before #686 at B (1.449 against 1.43, A 1.338 against 1.31-1.33): the split reordered the cell's own
  triangles (plain first), which only a change inside the cell can undo.

### The camera's own cell split near the camera (#642 near split, 2026-12-20)

`tools/gfx/nearsplit.py` (fragcount.py's flight and counting, New only, Mac, 1920x934, NYC Low, city loaded; poses A, B
and the route at 2, 8, 40 s as C, D, E). Fragments per screen pixel; waste = city fragments shaded and later covered.
**Headroom of each option** (waste left; before = main: 0.643 / 0.582 / 1.125 / 0.717 / 0.884). Emulated in JavaScript
at the pose (near cells within 400 m hidden and drawn as separate drawables over the same mesh, each ranked by its box)
unless marked core:

| option | A | B | C | D | E | city GL draws (main 41-50) |
|---|---|---|---|---|---|---|
| (a) every building its own box and range, within 400 m | 0.255 | 0.205 | 0.124 | 0.090 | 0.428 | 283-880 (4-5k drawables) |
| (b) pieces, cell cut 2 x 2 (its buildings in piece order), within 400 m | 0.504 | 0.285 | 0.278 | 0.435 | 0.875 | 49-55 |
| (b) 4 x 4, within 400 m | 0.516 | 0.330 | 0.154 | 0.295 | 0.608 | 64-96 |
| (b) 6 x 6, core, within 250 m (adopted) | 0.471 | 0.199 | 0.165 | 0.128 | 0.898 | 57-83 |
| (b) 6 x 6, core, within 400 / 600 m | 0.485 / 0.477 | 0.185 | 0.150 | 0.096 / 0.092 | 0.895 | 76-153 |
| (b) 8 x 8, core, within 400 m | 0.628 | 0.174 | 0.213 | 0.101 | 0.617 | 89-215 |
| (d) depth-only pre-pass (from main's counts, not built) | 0 | 0 | 0 | 0 | 0 | x2 |

- **(c) within a building:** what (a) leaves, 0.09-0.43 screens, bounds the waste inside one building plus what box
  order gets wrong between overlapping buildings: most of the cell's waste is building behind building.
- **(d) the pre-pass** saves all of it and costs the city's triangles again (A 0.59M, B 0.57M, C 0.60M, D 0.55M, E
  0.72M) and its fragments again depth-only (1.28 / 1.43 / 1.80 / 1.26 / 1.60 screens). Not built.
- **The knee:** pieces of ~80 m (6 x 6) get most of (a) at B, C and D for a tenth of its draws; at A (150 m up) and E
  no piece size helps (the waste there is between buildings inside a piece: tallest first is the wrong order from
  above), only (a) does: 0.2-0.5 screens left on the table there. Splitting farther than 250 m adds draws and saves
  little. Within a piece the static order matters a lot whole (the same pieces drawn as one cell: B 1.97-2.34 against
  main's 0.58; Filament orders a record's two halves by material, whose ids follow the async material loads, so that
  number moves between runs), which is why the split must be on wherever pieces are drawn whole near the camera.

**Built:** the build side orders each cell's buildings by piece (`tallAssemble.js NEAR_PIECES`, 6 x 6 by footprint centre,
tallest first in each) and keeps each building's runs and box (`partsOf`); the buildings layer sends each half's pieces
(two ranges a piece: main and late runs, through the facade split) once (`buildings.js NEAR_SPLIT`, `partsSend`); the
core draws them (`DRAW_PARTS`, `gfx/core/drawbox.inl`, INTERFACE.md): within 250 m of the cell, while the cell is
shown, each piece is a Filament renderable of its own over the cell's buffers, culled and ranked by its box (both
halves share slots), clipped to the cell's draw range; the material swaps (day / night, the damage twin) go to the
pieces at once. Before (main) / after, Mac:

| pose | all | city | city waste | city owned | draws (all / city) | triangles k (all / city) |
|---|---|---|---|---|---|---|
| A | 1.796 / 1.619 | 1.284 / 1.112 | 0.643 / 0.471 | 0.641 / 0.641 | 402 / 420, 50 / 60 | 3,812 / 3,712, 588 / 570 |
| B | 1.594 / 1.254 | 1.432 / 1.050 | 0.582 / 0.199 | 0.850 / 0.850 | 407 / 473, 41 / 75 | 4,085 / 4,004, 567 / 556 |
| C | 2.152 / 1.194 | 1.803 / 0.843 | 1.125 / 0.165 | 0.678 / 0.678 | 403 / 443, 43 / 64 | 4,078 / 3,986, 597 / 582 |
| D | 1.801 / 1.224 | 1.261 / 0.672 | 0.717 / 0.128 | 0.545 / 0.545 | 382 / 457, 44 / 83 | 3,809 / 3,712, 552 / 543 |
| E | 2.006 / 1.982 | 1.600 / 1.614 | 0.884 / 0.898 | 0.716 / 0.716 | 251 / 275, 45 / 57 | 3,345 / 3,292, 720 / 708 |

The pixels the city owns are the same at every pose (the picture: only the order of the cell's triangles changed).
Fewer triangles: the pieces out of the frustum are not drawn. **Inferred tablet saving by day** (city waste saved x
~11 ms a composed facade screen, the bench's 11.8 by day with the plain 8.3 for ~20% of it): A ~1.9 ms, B ~4.2, C
~10.6, D ~6.5, E ~0; at night (23 ms a screen) about twice that. Against it: 10-40 more draws in the city (core draw
cost low; tablet-pending). `src/gfxDiag.js` 'B no split' and 'C no split' (pose C: 2 s along the route) measure it on
the tablet; they turn the split off with the piece order kept, so they read the split against pieces drawn whole
(worse than main at B, above), not against main.

### Composed walls drawn by the plain program (#642 facade cut, 2026-12-20)

Composed facade codes (>= 64) were 82-96% of the walls on screen and 97-99% of their pixels draw their upper code
(tablet, ms a full-screen layer: `_day` 10.1-11.05 against `_pl_day` 8.0; night 23.3 against `_pl` 12.5 / `_pl_dk` 11.3).
New mode's writers now cut those walls into pieces (`cityBuild.js MeshW.cutWall`; how and why: `gfx/materials/CONVENTIONS.md`
"Composed walls by day"; the layer: `layers/notes/buildings.md` "The wall cut"):

- **Strips of the composed code** over the ground floor / band / door and the top line / cornice shade, one position unit
  past the line; **the upper piece** between them with the upper code (plain range). Moved and new corners carry their edge
  (CUSTOM3 `xs`) so the vertex stage works out the quad's v, height and fog there. Programs equal to their upper code
  (75, 76) are only written over. Not cut: floodlit programs, quads with < 1 m of upper floor. The far skyline's copies bake
  the values in (no `xs`). Far copies are unchanged.
- **By night** the plain range draws `building_low_pl_dk` past uDark 0.97 and `_pl` again under 0.94 (warm-drawn).
- **Diagnostics:** `src/gfxDiag.js` 'B cut, composed program' and 'C cut, composed program' (the same triangles through the
  old program: `buildings.js FACADE.comp`) tell the shader saving from the triangle cost on the tablet.

**Counts** (`tools/gfx/fragcount.py --waste`, New, Mac, 1920x934, NYC Low, city loaded; before = `--cut-off`, the same tree;
poses A, B and the route's 2 s as C):

| | A | B | C |
|---|---|---|---|
| plain share of the facade fragments | 13.4% -> 90.8% | 7.5% -> 89.7% | 19.1% -> 95.1% |
| screen owned by composed walls | 0.629 -> 0.030 | 0.835 -> 0.010 | 0.689 -> 0.006 |
| all fragments a pixel | 1.574 -> 1.584 | 1.266 -> 1.273 | 1.212 -> 1.217 |
| triangles submitted (k, cells / low tiles / far sets / skyline) | 113 / 69 / 199 / 54 -> 172 / 113 / 339 / 86 | 141 / 78 / 176 / 80 -> 209 / 170 / 308 / 120 | 136 / 78 / 180 / 80 -> 202 / 170 / 314 / 120 |

- **Walls** (every writer built by B): 455,956 composed quads; 34,096 (7.5%) written over (programs equal to their upper
  code), 419,502 (92%) cut (219,855 ground strips, 350,474 top strips), 1,026 too short, 1,331 floodlit. A wall face is one
  quad (2 triangles) today, and a cut face is 6 (two strips and the upper piece): #690's x3.2-3.5 was the same three
  strips plus the diagonal. Writers' triangles 1.36M -> 2.50M (x1.84; 913k composed + 447k plain -> 1,354k plain + 1,141k
  strips + 5k composed), vertices 2.94M -> 5.22M (x1.78).
- **Waste in the city meshes today** (the same writers, exact positions): 6 degenerate triangles, 98 duplicated faces (the
  same three corners, the same way), 0 back to back, of 1.36M: a tidy-up would recover nothing to speak of. Interior faces
  (walls inside a neighbour) are not counted here.
- **GPU memory** (the meshes live at B): city vertices 89.7 -> 199.6 MB (CUSTOM3 is 40 MB of it), indices 45.0 -> 94.1,
  skyline 29.2 -> 47.3: 164 -> 341 MB. **Worker:** city.tall 1,161 -> 1,298 ms over 147 jobs (+12%), city.far 210 -> 254.
- **Pictures** (New against New, cut off / on, 12 poses: day, night, full dark, street and air): no visible change; mostly
  1/255 (the fog's crease), 21-147 pixels over 32 a pose at far silhouettes. `parity_all.py --quick`: cruise 0.528% over 8
  (cut off, the same run: 0.482%): the cut's tone, over the 0.5% line by Classic's own noise margin; the rest pass.
- **Parity tools:** `lod_parity` IDENTICAL (Low full, Medium / High / Ultra short, 0 core errors), `occlusion_parity` IDENTICAL.
- **Inferred tablet saving** (composed fragments moved to the plain program x the bench's ms a screen; not measured): by day
  ~2-3 ms at A and B, ~2 at C; at night ~10-11 at A and B, ~9-10 at C. Against it, the triangles: the diagnostics' rows
  'B / C cut, composed program' read it on the tablet.

### The lean facade in the game (#642 facade lean adopt, 2026-12-20)

New's buildings layer draws the walls with `facade_lean` (one output, day and night, one texture read, no branch): every
undamaged solid geo's plain half with `facade_lean` (273 fragment instructions), its ground-floor pieces with
`facade_lean_gf` (311); an undamaged geo with cut-out cells its plain half with `facade_lean_cut` (286, alpha test: none at
NYC Low today); a damaged geo with `building_low_dd` as before; roof furniture, the far city and Classic unchanged. How:
`gfx/materials/CONVENTIONS.md` "Adopted (#642 facade lean adopt)" (the cut, the atlas pass, the rule for building a wall
cheaply, the vertex layout); the layer: `layers/notes/buildings.md` "The lean facade". The programs before stay as
`FACADE.old` (the same triangles), which the diagnostics' 'B / C today's programs' rows time on the tablet.

**Counts** (Mac, New, NYC Low, 1920 x 847 canvas, city loaded; before = origin/main at #694, the same poses;
`tools/gfx/fragcount.py --poses A,B,C --route-times C=2`):

| | A | B | C (route 2 s) |
|---|---|---|---|
| share of the city's wall fragments on `facade_lean*` | 0 -> 94.1% | 0 -> 94.1% | 0 -> 97.9% |
| all fragments a pixel | 1.624 -> 1.596 | 1.261 -> 1.248 | 1.205 -> 1.193 |
| wall draws (`_pl*` + composed -> lean + gf) | 41 + 60 -> 76 | 59 + 75 -> 112 | 48 + 64 -> 90 |

(The rest of the city's fragments, 2-6%: the roof furniture's instanced pieces, `building_low_f`.)

- **The cut** (every writer by B): 441,456 composed quads; 33,618 written over (a program equal to its upper code); 407,838
  cut into 211,245 ground floors, 195,750 bands, 407,802 upper pieces and 97,703 top pieces (band-coloured parapets); 246,563
  top lines drawn per pixel, 116,809 cornices; 1,331 floodlit walls now cut (their pieces carry the flood bit); 1,414 other
  composed codes (roofs, crowns: `v()`) written as their upper code.
- **GPU memory** (the city's meshes live at B): city vertices 197.4 -> 169.2 MB (4.93 M -> 5.29 M vertices at 40 -> 32 B:
  CUSTOM3 gone), indices 93.9 -> 107.3, skyline 47.3 -> 53.0: **338.6 -> 329.5 MB, against 164 before the wall cut (#694):
  not met.** What limits it: the pieces' triangles (city index lists 3.11 M -> 3.52 M triangles), held about 2.5 times in a
  tall group's lists (its levels, then each cell's), u32 indices. Next, not done: the normal as two oct bytes in CUSTOM2 zw
  in place of TANGENTS (-8 B a vertex: about -52 MB), the band drawn per pixel by `facade_lean_gf` (-4 vertices and 2
  triangles a banded wall: about -25 MB with its index copies), the skyline's positions as int16 (-4 B a vertex).
- **Worker:** city.tall 1,529 ms over 147 jobs (before: 1,813 in a run beside another game; #694 measured 1,298 alone): the
  same within this Mac's noise; the writers keep 1 byte a vertex for the cut (was 8: `xs`).
- **Static counts** (`shader_size.py`): `facade_lean` 273 / 1 read / 0 branches (the bench's 186 + the top line select +
  the window's Fresnel per pixel: the vertex Fresnel read the glass light near the camera); `facade_lean_vf` (the Fresnel per
  vertex, a bench row) 217.
- **Inferred tablet saving** (not measured: the wall fragments on lean x the bench's ms a screen; the bench timed the 186-
  instruction version): by day today's plain pieces `_pl_day` ~7.8 ms a screen against lean 4.2-5.5: about 2.5-3.5 ms a frame
  at A and B (1.05-1.18 screens of wall), less whatever the per-pixel Fresnel and top line add (bench rows `facade_lean` vs
  `facade_lean_vf`); at night `_pl` / `_pl_dk` 11-12.5 against 4.9-5.4: about 6-8 ms a frame. To confirm: `serve.py --bench
  lean` (new rows `facade_lean_vf`, `_cut`, `_gf`) and the diagnostics' 'B / C today's programs' rows.
- **Parity tools:** `lod_parity` IDENTICAL (Low full; Medium / High / Ultra short, 0 core errors), `occlusion_parity`
  IDENTICAL. `parity_all.py --quick`: the city layers and ALL fail against Classic, as expected (cruise ALL MAD 13.7, 34.5%
  of pixels over 8; street 12.6 / 36.6%; harbour 1.2 / 3.2%; world.towns.city.far 0.3-5.1, .sky 0.9-1.1): the lean facade is
  a new picture, not a port. Proposal (PR): judge the lean facade New against New (accepted reference pictures per pose and
  time), keep Classic parity for every other layer.
- **Pictures** (New before | after | diff x4, 4 times x 5 route poses + a damaged building): what changed is listed in the
  PR; in short, by day the walls are a little brighter (mean +4-12 of 255) and the windows of mid-distance stone towers
  less crisp; at dusk and night the lit windows are another pattern (MAD 10-37 of 255) of about the same brightness, offices
  whiter than homes; the band's and cornice's mouldings and the shops' awnings are gone (flat colour and a shade).

### The lean facade finished: contrast and memory (#642 facade lean finish, 2026-12-20)

- **Contrast by day (the cause):** the lean atlas's mips came from `generateMipmaps`. Classic's alpha packs the window and
  tint masks in one channel (window 1 - 2a, tint 2a - 1), so a box filter cancels them where a window meets a wall (0.5:
  no window, no tint) and averages the dark room into the wall. From a few hundred metres the towers' windows went pale and
  soft and their walls lost the building's tint: brighter and flatter (+4-12 of 255). The program before kept them crisp by
  deciding per pixel (any window mask over 0.01 a dark room, gradients capped at mip 3) and drew a dark edge from its
  filtered mask (the glass panes' dark rim).
- **The fix (atlas only; the program, the sampler and the bench are unchanged):** `leanAtlas.js` makes the mips itself,
  each texel decided from the level-0 texels it covers (CONVENTIONS.md "The lean atlas's mips"). Means at the route poses,
  old New (`FACADE.old`) / #696 / now: noon A 120.4 / 126.3 / 118.6, B 84.5 / 91.5 / 85.4, C 77.0 / 85.2 / 80.9; the
  rooftops crop 105.1 / 115.5 / 105.8. Night: the lit pattern is #696's (another hash than before), its windows with dark
  edges; means within 0-5 of 255 of the old New. Bake time on the page about 95 ms on this Mac (was ~40).
- **City mesh GPU memory** (NYC Low, the same 181 geos; `MEM` of the scratch shots tool): before the wall cut 164 MB; #696
  324.5 (city vertices 164.7, indices 106.8, skyline 44.7 + 8.3); TANGENTS as i8x4 (the normal is int8 as written: 4 B,
  not 8) 299.0; a far cell's index without its second run (`farCellCore`; `lodFarRange` / `farRange`: a range round past
  S15 draws all of it, any other on to the end) 274.7; the skyline's positions int16 (`skyMesh`) 269.7; its index 16-bit
  under 65,536 vertices 269.4 MB (vertices 144.1 at 28 B, indices 82.5, skyline 34.8 + 8.0). **The target (164) is not met.**
  What limits it: the cut's pieces (5.15 M vertices against about 3 M before; a piece's rows are its own, its code differs
  from its neighbour's) and a tall group's index copies (its levels, each cell, the far cells' room, the far set's room
  sized for every cell's far copies: 24.8 M slots for 9.9 M near indices). CUSTOM2 cannot fold into POSITION w (the damage
  bytes are rewritten alone; the positions are not kept). Next: the band per pixel in `facade_lean_gf` (~-25 MB), a far-set
  room sized to the far copies (the core picks the far sets: needs its overflow rule).
- **JS kept** after the city is in: the build side's arrays 8.1 MB (dmg bytes, plain bits, split records), the far copies'
  first runs for the far sets 21.9 MB (now a copy: the second run no longer held through a subarray), the skyline's compact
  copies 37.5 MB and draw index 7.9 MB. The lean array atlas 4.3 MB (as before).
- **Tests:** `lod_parity` IDENTICAL (Low full; Medium / High / Ultra short). Ultra first showed 851-2448 layer differences
  (`occLive`, while the city was still loading on a loaded Mac): a cell sent again for its occluders (`occAgain`) reset its
  sent state without being marked, so its build-side visibility for them waited for its next change; it is now marked
  (`R.dirty`). `occlusion_parity` IDENTICAL. Fragments a pixel at A / B / C against main in the same run: 1.554 / 1.259 /
  1.212 -> 1.554 / 1.259 / 1.211. A damaged building still switches to `building_low_dd` (MAD 0.24 against the old New).

### The lean facade's details back (#642 facade detail, 2026-12-20)

What the lean walls had lost against Classic (pictures, Classic | New before | New after at noon, dusk and night, in the PR),
brought back without a new per-pixel path (`facade_lean` one unconditional read, no branch):
- **Mullions and frames:** the atlas's dark edge round a room (`leanAtlas.js`, 2 texels at level 0) had eaten every bar under
  about 5 texels: the light window crosses of the town houses and the city's stone and brick towers, the transoms of the
  shopfronts. The edge is 1 texel now (glass panes keep 2) and never on a bar between window texels (`bar`); a LOD bias of -0.5
  in the read keeps them, and the windows' rectangles, half a level further (the "rounder dots" of mid-distance towers).
- **Awnings and mouldings:** detail layers past the 64 codes (`src/facades.js LEAN_VAR`: a LIME cornice, the LIME / METAL /
  PLAIN bands, the SHOPFRONT awning), named by the piece byte (CUSTOM0 w, 1 + the layer) rather than by the 8-bit code: the
  composed-code range stays as it is. City: `MeshW.cutWall` writes them (cornices 118,772, bands 197,456 at NYC Low, no
  cornice without its layer); `facade_lean_gf` finds a code's awning layer in `lcodes` and draws it on some three-bay groups.
  Towns: `Builder.cutWall` (Classic's own awning hash per group), the bytes as runs in `userData.shR`.
- **Lit share:** a Monte Carlo of Classic's and the lean program's rules per kind and light profile matched within 1-2 points
  everywhere but the city's apartment and tall-window towers (an office half the time in Classic: 9 points under at dusk, 9 over
  at 22 h): now the same rule, and the dusk ramp linear in uDark as Classic's per-unit switch-on. Vertex stage only.
- **The towns' plinth:** a metric plinth's v is linear in the height, negative below the floor datum: its stone runs on at its own scale (it had been stretched from the wall's foot). Other ground codes keep the old stretch: a row at the datum (Classic's v held at 0) cost +405 k vertices (+10%) at Lauterbrunnen, dropped.
- **Cost:** fragment instructions `facade_lean` 273 -> 272, `_gf` 311 -> 319 (the awning select), `_cut` 286 -> 285; reads 1,
  branches 0 / 0 / 2; vertex +27-30 (`shader_size.py`). Tablet-pending: `serve.py --bench lean` (its rows are these outputs).
  The atlas 69 layers, 4.3 -> 4.6 MB (decimal) each; its bake about 107 ms on this Mac (95). City meshes unchanged (the same
  vertices: band pieces only get another v), towns too (only the piece bytes' runs, about 1,000 a place).
- **Tests:** fragments a pixel at A / B / route 2 s against main in the same run 1.517 / 1.233 / 1.204 -> 1.516 / 1.240 /
  1.204 (the lean facades' own 1.060 / 1.029 / 1.045 both); city meshes 154.25 MB (4.764 M vertices), Lauterbrunnen's towns
  3,872,892 vertices (main's exactly); `occlusion_parity` and `lod_parity` IDENTICAL (Low full; Medium / High / Ultra short,
  no core errors); a damaged building still draws (`building_low_dd`); no new output.

### City memory: each triangle's indices once, 16-bit, no skyline copy (#642 city memory, 2026-12-20)

- **GPU memory of the city meshes, NYC Low** (the scratch shots tool's `MEM`, main and this branch in the same session;
  main counts 185 geos here, #698's table 181): main 271.3 MB (vertices 145.7: 5.20 M at 28 B; indices 82.7; skyline
  34.8 + 8.0) -> **154.2 MB** (vertices 133.4: 4.76 M; indices 20.9; no skyline). Steps: no index room for far cells or
  far sets, the far cells and far sets drawn from the cells' own ranges, no cell far copies (their vertex room 565 k ->
  124 k), no skyline in New mode: 167.2; tall groups past 65,535 vertices as 16-bit chunks: 154.2. Triangles the same
  (3.48 M).
- **The floor and why.** Vertices are 86% of it: 4.76 M at 28 B (position 8, normal 4, uv 4, colour + piece byte 4,
  atl 4, dmg + stack rank 4); 4.34 M of them the near buildings, most of them the wall cut's pieces. Under that needs
  fewer piece vertices (the band and top drawn per pixel, ~-25 and -11 MB by #698's estimate; not done: a program change
  with a tablet bench) or a smaller layout (CUSTOM2 would fold into another slot only if damage could rewrite that slot,
  and the other slots' data are not kept). Indices: 10.4 M at 2 B, each near triangle once in its cell's list plus the
  levels list of the buildings a far group draws (2.5 M: their far copies are written over it).
- **JS kept** after the city is in: 87.7 -> 10.7 MB (geo arrays 18.9 -> 9.2: the shade bytes and plain bits dropped after
  the far copies; far-set copies 21.9 -> 0; skyline copies 37.5 -> 0 and its draw index 7.9 -> 0; the near split's part
  boxes 1.5).
- **Workers:** `city.far` 113 jobs 525 ms -> 91-98 jobs 154-204 ms (the groups' own far copies only), `city.sky` 29 jobs
  -> none, `city.tall` unchanged (147 jobs, 2.5 s; 5.1 s in a run at load 30). Per-worker peaks (V8 heap plus array
  buffers, polled every 150 ms through load) 92-192 MB on main, 71-265 MB here: lane- and GC-timing noise, not
  attributable to the city's jobs (every pool job shares the lanes).
- **Draws:** far groups draw their own levels (37 at pose A where main drew 4 skyline blocks), each one draw:
  `facade_lean` takes a composed code in its vertex stage (pixel program unchanged). The far sets draw 1-3 ranges a half
  (`DRAW_PARTS`); a chunked group's far set is one per chunk. Core draws at A 545 -> 563, B and the route within one.
  `drawcost.py` (throttle 4, interleaved with main, two pairs, load 9-25): coreLoop frame ratio A 0.97 / 1.03, B 1.02 /
  1.09, route 0.94 / 1.04.

### Vertex work per frame, ranked; the empty car models, the far rails and the vehicle's chase level cut (#642 vertex cost, 2026-12-20)

The tablet's evening run (dmxwes3ns) showed New no longer pixel-bound (half the pixels saves a third, not two thirds;
hiding the city 4.3 ms at A) and pointed at geometry: the ground -7.5, the player's vehicle -6.3 / -7.6, roads -6.6 at
B. `tools/gfx/vertcount.py` (with `tools/gfx/vertcount.js`, injected) counts what the GPU's vertex stage is given, per
draw call, on the Mac at the diagnostics' poses A, B and the route's 2 s (C), NYC Low, city loaded, 1920 x 934: each
draw's triangles, indices and unique vertices (vertex-shader invocations with index reuse counted once: what a
post-transform cache gets at best; per instance), and every triangle replayed through its own vertex shader (transform
feedback over its index range, rasterizer discard) and classified in clip space: outside the frustum, back-facing and
culled, degenerate, on screen (and of those, under a pixel's area), plus the unique vertices of the on-screen ones. Each
draw gets its layer by hiding every layer for one frame; each program's vertex stage is measured as the core compiled it
(`shader_size.py measure`: SPIR-V instructions after spirv-opt, texel fetches). Vertex work = vertices x instructions.

**Ranked, before** (main at #704; M instr = vertices x the vertex stage's instructions; share of the frame's):

| layer | A: k tris / on screen / out / on < 1 px | A: k verts, M instr (share) | B: k tris / on / out / < 1 px / degenerate | B: k verts, M instr (share) |
|---|---|---|---|---|
| `world.towns.city` (walls 633-656 instr / 4 texels a vertex) | 187 / 70 / 58 / 25 | 333, 212 (22%) | 149 / 54 / 36 / 14 / 0 | 267, 171 (14%) |
| `world.towns.city.far` | 149 / 64 / 35 / 27 | 262, 167 (18%) | 73 / 18 / 37 / 9 / 0 | 130, 83 (7%) |
| `world.layout.group` (roads `_vlp_vl` 723 instr / 15 texels; ground 411) | 344 / 139 / 191 / 70 | 258, 125 (13%) | 561 / 268 / 248 / 215 / 0 | 390, 185 (16%) |
| `world.roadGroup.structures` (lamp posts 465 instr, instanced) | 150 / 68 / 83 / 66 | 269, 123 (13%) | 159 / 45 / 114 / 42 / 0 | 268, 119 (10%) |
| `farCity` | 166 / 62 / 67 / 24 | 290, 66 (7%) | 160 / 62 / 56 / 32 / 0 | 281, 64 (5%) |
| `world.flora.group` | 102 / 41 / 43 / 7 | 124, 62 (7%) | 93 / 42 / 43 / 11 / 9 | 119, 57 (5%) |
| `world.towns.city.furn` | 72 / 19 / 34 / 8 | 118, 61 (6%) | 48 / 11 / 25 / 5 / 1 | 82, 42 (4%) |
| `world.layout.structures` (rails 431 instr) | 55 / 29 / 26 / 24 | 117, 50 (5%) | **299 / 135 / 164 / 135 / 0** | **648, 279 (24%)** |
| `traffic.cars` | 17 / 8 / 0 / 7 | 21, 7 (1%) | **250 / 22 / 0 / 22 / 205** | **284, 91 (8%)** |
| `F.ac.root` (the vehicle, 419 instr) | 61 / 32 / 0 / **26** | 50, 21 (2%) | 61 / 32 / 0 / **25** / 0 | 50, 21 (2%) |
| **all** | 1,594 / 649 / 671 / 350 | 2,052, 945 | 2,199 / 816 / 883 / 596 / 218 | 2,770, 1,179 |

C (route 2 s) ranks like B: rails 22%, far cells 15%, layout 14%, cells 13%, lamp posts 9%, cars 7%; all 2,306k
triangles, 2,962k vertices, 1,300 M instructions. Texel fetches in the vertex stages: 5.8 M (A) to 6.9 M (C) a frame, a
quarter of them the marked roads' records (`road_low_marks_vlp_vl`, 15 a vertex: 1.1-1.6 M), the walls' 4 a vertex
another 1.3-2.4 M.

- **Submitted but outside the frustum: 42% of the triangles the GPU is given** (A 671k of 1,594k, B 883k of 2,199k):
  the core's box test passes a drawable that is partly in view and the GPU's clipper drops the rest. Most of it is in a
  few big single draws: the layout's chunk meshes (191k / 248k), the lamp posts' tile sets (83k / 114k: one instanced
  draw a tile, posts 1 km round), the rails' chunk (164k at B), farCity, water (59k / 52k), flora. The core can cull per
  piece only where a layer gives it pieces (`DRAW_PARTS`, the city's near cells).
- **On screen under a pixel's area: 54% of the on-screen triangles at A, 73% at B.** On a tiler each still costs its
  vertices in both passes and at least one 2 x 2 quad of its fragment program.
- **Plainly waste, fixed here:** (1) **every car model not in view was drawn**: `traffic.js Inst` made a model's instance
  set with its first car, so until then the drawable (visible) drew once from the blank record: at B 143 draws, 205k
  degenerate triangles, 234k vertices a frame. Now every `Inst` has its set from the start, count 0, and the core takes a
  drawable with no instances out of the scene (`INSTANCES_COUNT` 0, INTERFACE.md section 8; `instancing.html` now also
  checks that no plain draw is made). (2) **The rail yard west of Penn Station** (one fine chunk's rails and sleepers:
  247k triangles, 529k vertices) was a fifth of B's vertex work and drew no pixel: behind the towers ~700 m off, every
  triangle in the frustum under a pixel. A fine chunk's rails are now culled past 400 m (`layoutStructures.js RAILS`,
  `DRAW_BOX` far; a sleeper is half a pixel wide there). Pictures with the rails hidden at A, B, C: no pixel changed past
  the frames' own noise. (3) **The vehicle's chase level** (below).

**After** (this branch, the same poses and counts):

| | A before / after | B before / after | C before / after |
|---|---|---|---|
| draws (GL) | 322 / 324 | **536 / 398** | **519 / 384** |
| triangles given, k | 1,594 / 1,556 | 2,199 / 1,724 (-22%) | 2,306 / 1,834 (-20%) |
| of them degenerate, k | 22 / 22 | 218 / 13 | 219 / 16 |
| vertices (unique, per draw), k | 2,052 / 2,002 | 2,770 / 1,993 (-28%) | 2,962 / 2,188 (-26%) |
| vertex work, M instructions | 945 / 923 (-2%) | 1,179 / 871 (-26%) | 1,300 / 994 (-24%) |
| vertex texel fetches, M | 5.81 / 5.75 | 6.15 / 5.16 | 6.91 / 5.93 |
| the vehicle: triangles / on screen / on < 1 px, k | 60.8 / 31.8 / 25.9 -> 34.0 / 17.3 / 11.4 | the same | the same |
| fragments a pixel (`fragcount.py`, main at #706 / this branch) | 1.517 / 1.517 | 1.241 / 1.233-1.240 | 1.211 / 1.203 |

The vehicle's own fragments at A (`fragcount.py`): 0.0095 of a screen pass depth (17k), it owns 0.0057 (10k pixels): the
quads its 17-32k on-screen triangles shade are several times that (not countable here: helper lanes never reach the
target). City meshes' GPU memory unchanged; the vehicle's second index is 34k triangles (~0.2-0.4 MB).

**The vehicle: why hiding one aircraft saves 6-8 ms.** Not its vertices: the Kestrel is 2% of the vertex work (50k
vertices x 419 instructions). It is its fragments: 22 draws, 60.8k triangles from ~20 m behind, of which 31.8k on
screen and **25.9k under a pixel's area**, through a fragment program of **6,308 SPIR-V instructions and 64 texel
fetches** (`vehicle_low_l8`, the livery's 8 layers written out; `facade_lean` is 273 and 1). A sub-pixel triangle still
shades at least one 2 x 2 quad, so most of the vehicle's quads are three-quarters helper lanes of a program 23 times the
walls'; Classic draws the same meshes through its own large programs and saves 9 ms hiding them. No skinning, no
per-part draws (the part table: one draw a batch), the canopy's blend is 10 triangles, no shadow pass at Low (one
framebuffer), the propeller disc 2 triangles. The fix here is the geometry (the program is the next lever): **the chase view's level**
(`vehicle.js VEH_LOD`, notes/vehicle.md): each batch's mesh carries a second index, every part simplified to within 6 mm
(meshoptimizer across attribute seams, the normal and uv weighed in, the vertices kept), drawn while 6 mm is under half a
pixel from the camera: 60.5k -> 33.8k triangles, on-screen sub-pixel triangles 25.9k -> 11.4k, 60 ms at build. Pictures
(New against New, poses A and B, zoomed 4x, the livery on): no visible change past the strobes' noise
(`scratchpad/vertex-cost/shots/r1_A_zoom.png`); a coarser 1 cm level (9.6k triangles) smudged the tail stripe and lost
the wing's panel lines, and was not kept.

**Draw-side CPU** (`tools/test/drawcost.py --profile B`, throttle 4x, the core built once with `--profiling-funcs` for
names, not committed; measured before the cars' fix). Of `sg_frame`'s samples at B: Filament's GL backend (descriptor sets, state, the draws) 20.5%,
the WebGL calls themselves 14.9% and Emscripten's GL glue 11.1% (VAO binds, UBO range binds, draws: **~47% of the core's
frame is per visible draw**), the core's own work (packet, boxes, ranks, inlined) ~22%, occlusion 5.9%, Filament's
culler 4.7%, renderer / frame graph 5.3%, material-instance commits ~5% (1.6% of all page samples), Filament's console
printing (`missing required attributes`) 3.6%. So the core's frame follows the visible draws: the 138 empty car draws
gone at B are about a quarter of them. Per frame work proportional to submitted (not visible) drawables is small since
hidden ones left the scene (`FScene::prepare`, culler: ~5%). Outside the core, at B, the layout's `splitLong` (the near
tessellation, `layout.js`, on the main thread when a fine chunk arrives) was 5.4% of all page samples.

**The tablet run (`src/gfxDiag.js`, ~7 min).** Dropped (settled): old ground, today's programs, no split and pose C,
hide water / sky, traffic, flora. New rows: 'A / B 1/16 px' (a quarter of the width and the height: pixels nearly gone,
geometry and draws whole), 'B roads plain' and 'B 1/16 px roads plain' (the carriageway's triangles through the alleys'
program `road_low_vl`, no record reads, no markings: against '1/16 px' it prices the `_vlp` vertex stage alone), 'A / B
vehicle full detail' (`VEH_LOD` off). Every row keeps main-thread JS, the core's frame, idle and the fence;
`tools/analytics/gfx_diag.py` ends each pass with "What limits the frame" (refresh steps, pixel share, the floor without
pixels and what it waits on, each priced row). What it decides:

- **1/16 px ~ base (within a refresh):** the frame is geometry or CPU. Idle near 0 there: CPU (the JS floor, 16 ms, and
  the core's draws: fewer draws and instances, merging the cars' models, the layout's `groundParams`); idle large with
  the pixels gone: vertex work (next: the walls' vertex stage, 633 instructions and 4 texels a vertex for 600k city
  vertices: a far level without band and top pieces, or the walls lit per pixel again where the pieces are small; the
  lamp posts' per-block cull; per-piece culling of the layout's chunk meshes).
- **1/16 px a refresh or more under base:** pixels still decide a step; the vehicle's program (6,308 instructions) and
  quads first.
- **'1/16 px roads plain' vs '1/16 px':** the marked roads' record reads per vertex; over ~1 ms, move them out of the
  vertex path (per-run data, or attributes).
- **'vehicle full detail' vs base:** what the chase level saves; if 'hide vehicle' is still several ms, the program's
  size is the cost (a chase-view program without the written-out livery layers, or the livery baked per part).
- **To reach 3 refreshes (33.3 ms) from 44.5:** -11 ms; the counts here remove ~26% of B's vertex work and ~25% of its
  draws, the vehicle's sub-pixel quads by more than half.

Unverified: every tablet effect above (Mac counts only); the post-transform cache's real reuse on the Adreno (the
counts take each unique vertex once per draw); bins (a tiler shades an on-screen triangle's vertices once per bin it
touches). Vertex counts with #706's towns in: not re-run (the poses are inside the city); the fragment counts are. `occlusion_parity`, `lod_parity`: IDENTICAL.

### Cull pieces, instance blocks, the plain facade program: a third of the vertex work cut (#642 cull2, 2026-12-20)

#707 found 42% of New's triangles outside the frustum, most of them in a few big single draws the core could not cut
because the layer gave it nothing smaller. Two core mechanisms (INTERFACE.md section 7 "Cull pieces", section 8
"Instance blocks"; `order.html` 5c-5d, `instancing.html` E):
- **Cull pieces** (`DRAW_PARTS` with `SG_PARTS_CULL`; `SG_PARTS_FAR` on a ranked drawable: the near split within near,
  cull pieces past it): index ranges with world boxes; every frame the core draws the pieces in view, neighbours in the
  index (and runs at most `gap` triangles apart) joined in one draw, a ranked drawable's runs ranked by their own boxes.
  Layers order their pieces in space (`src/gfx/layers/pieces.js`: Z-ordered ground squares, or runs of an index whose
  order means something).
- **Instance blocks** (`INSTANCES_BLOCKS`): blocks of a set's records with world boxes (and a far distance); the core
  draws the blocks in view, packed to the front of the table, still one draw.
Per frame nothing in JavaScript; `sg_cull_info` (gfx.js `cullInfo`) reads the counts.

**Where (vertcount.py; M instr = unique vertices x vertex-stage SPIR-V instructions; the steps measured on main at #708, before the rebase on #711):**

| class | change | A | B | C | draws A / B / C |
|---|---|---|---|---|---|
| instanced | lamp posts: 125 m blocks, far POLE_D from the block (`roadStructures.js LAMPS`) | -88 | -65 | -64 | 0 |
| big draws | layout ground and streets: 125 m (fine) / 250 m (block) squares, gap 400 (`layout.js PIECES`) | -51 | -62 | -75 | +6 / +10 / +5 |
| big draws | a road tile's bridges and tunnels, 250 m squares (`STRUCT_PIECES`) | -26 | -40 | -40 | -4 / -5 / -3 |
| instanced | roof furniture, 64 m blocks from the build side's extents (`buildings.js FURN_BLOCKS`) | -28 | -21 | -20 | 0 / -3 / -2 |
| vertex stage | a split geo's plain half on `facade_lean_p` (no composed-code path: 660 -> 563 instructions at #711, 4 -> 2 fetches) | -37 | -24 | -35 | 0 |
| big draws | the far city: 480-triangle runs of its own index, gap 1,920 (`FAR_PIECES`) | -13 | -7 | -7 | +6 / +3 / +3 |
| big draws | the layout's walls, rails, portals, 125 m squares (`layoutStructures.js PIECES`) | -8 | -18 | -23 | 0 / -4 / -5 |
| instanced | tree impostor chunks, blocks of 64 records in Flora's order (`flora.js IMP_BLOCKS`) | -16 | -14 | -14 | -2 / 0 / -1 |
| big draws | far sets: each far cell by its near record's pieces, runs ranked (`FAR_CELL_PIECES`) | -30 | -35 | -38 | +8 / +2 / +2 |
| big draws | a near cell past the 250 m split: its pieces as cull pieces (`CELL_FAR`, SG_PARTS_FAR) | -30 | -18 | -6 | +6 / +2 / +5 |
(The rows are the steps' differences in the order they were made; the run-to-run noise of a count is a few M.)

**After, per layer (NYC Low; before = main at #713 -> this branch, rebased on it):**

### pose A
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 334 -> 352 | 1,545 -> 1,101 | 656 -> 273 | 1,986 -> 1,360 | 930 -> 599 (100%) | 5.74 -> 3.38 |
| world.towns.city | 76 -> 82 | 187 -> 158 | 58 -> 29 | 333 -> 281 | 222 -> 174 (24%) | 1.33 -> 0.87 |
| world.towns.city.far | 16 -> 24 | 149 -> 119 | 35 -> 5 | 262 -> 209 | 175 -> 124 (19%) | 1.05 -> 0.53 |
| world.layout.group | 35 -> 41 | 344 -> 203 | 191 -> 51 | 259 -> 160 | 125 -> 75 (13%) | 1.24 -> 0.70 |
| world.roadGroup.structures | 20 -> 16 | 150 -> 11 | 82 -> 1 | 269 -> 18 | 122 -> 8 (13%) | 0.20 -> 0.01 |
| farCity | 15 -> 21 | 167 -> 135 | 68 -> 36 | 292 -> 235 | 67 -> 54 (7%) | 0.00 -> 0.00 |
| world.flora.group | 20 -> 18 | 102 -> 75 | 43 -> 16 | 124 -> 90 | 62 -> 45 (7%) | 0.50 -> 0.36 |
| world.towns.city.furn | 16 -> 16 | 72 -> 39 | 33 -> 0 | 118 -> 64 | 61 -> 33 (7%) | 1.07 -> 0.57 |
| world.layout.structures | 13 -> 12 | 27 -> 18 | 9 -> 0 | 63 -> 42 | 27 -> 18 (3%) | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 0 -> 0 | 28 -> 28 | 9 -> 9 (1%) | 0.11 -> 0.11 |
| world.terrain | 9 -> 9 | 80 -> 80 | 21 -> 21 | 41 -> 41 | 9 -> 9 (1%) | 0.00 -> 0.00 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 0 -> 0 | 14 -> 14 | 9 -> 9 (1%) | 0.02 -> 0.02 |
| traffic.cars | 16 -> 15 | 21 -> 18 | 1 -> 0 | 26 -> 22 | 8 -> 7 (1%) | 0.10 -> 0.09 |
| world.water | 6 -> 6 | 94 -> 94 | 59 -> 59 | 74 -> 74 | 6 -> 6 (1%) | 0.00 -> 0.00 |
| **all** | 334 -> 352 (+5%) | 1,545 -> 1,101 (-29%) | 656 -> 273 | 1,986 -> 1,360 (-32%) | **930 -> 599 (-36%)** | 5.74 -> 3.38 |

### pose B
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 403 -> 409 | 1,718 -> 1,255 | 737 -> 296 | 1,988 -> 1,390 | 877 -> 568 (100%) | 5.14 -> 3.17 |
| world.layout.group | 44 -> 54 | 561 -> 368 | 248 -> 55 | 390 -> 259 | 185 -> 122 (21%) | 1.68 -> 1.10 |
| world.towns.city | 94 -> 96 | 149 -> 131 | 36 -> 19 | 267 -> 236 | 178 -> 142 (20%) | 1.07 -> 0.63 |
| world.roadGroup.structures | 23 -> 18 | 159 -> 21 | 114 -> 2 | 268 -> 35 | 119 -> 15 (14%) | 0.15 -> 0.01 |
| world.towns.city.far | 8 -> 10 | 73 -> 39 | 37 -> 2 | 130 -> 68 | 87 -> 41 (10%) | 0.52 -> 0.17 |
| farCity | 16 -> 19 | 160 -> 143 | 56 -> 39 | 281 -> 248 | 64 -> 57 (7%) | 0.00 -> 0.00 |
| world.flora.group | 27 -> 27 | 93 -> 69 | 43 -> 18 | 119 -> 89 | 57 -> 42 (7%) | 0.46 -> 0.34 |
| world.layout.structures | 17 -> 14 | 52 -> 34 | 18 -> 0 | 119 -> 77 | 51 -> 33 (6%) | 0.00 -> 0.00 |
| world.towns.city.furn | 13 -> 10 | 47 -> 23 | 25 -> 0 | 82 -> 41 | 42 -> 21 (5%) | 0.73 -> 0.37 |
| traffic.cars | 17 -> 17 | 43 -> 46 | 0 -> 0 | 53 -> 57 | 17 -> 18 (2%) | 0.21 -> 0.23 |
| world.terrain | 11 -> 11 | 98 -> 98 | 34 -> 34 | 50 -> 50 | 11 -> 11 (1%) | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 0 -> 0 | 28 -> 28 | 9 -> 9 (1%) | 0.11 -> 0.11 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 0 -> 0 | 14 -> 14 | 9 -> 9 (1%) | 0.02 -> 0.02 |
| world.water | 6 -> 6 | 94 -> 94 | 51 -> 51 | 74 -> 74 | 6 -> 6 (1%) | 0.00 -> 0.00 |
| **all** | 403 -> 409 (+1%) | 1,718 -> 1,255 (-27%) | 737 -> 296 | 1,988 -> 1,390 (-30%) | **877 -> 568 (-35%)** | 5.14 -> 3.17 |

### pose C
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 390 -> 394 | 1,827 -> 1,327 | 789 -> 310 | 2,182 -> 1,562 | 1,004 -> 674 (100%) | 5.90 -> 3.60 |
| world.towns.city.far | 16 -> 18 | 177 -> 139 | 43 -> 5 | 312 -> 244 | 208 -> 145 (21%) | 1.25 -> 0.61 |
| world.layout.group | 44 -> 49 | 563 -> 333 | 296 -> 67 | 391 -> 237 | 185 -> 110 (18%) | 1.68 -> 0.96 |
| world.towns.city | 76 -> 81 | 148 -> 142 | 30 -> 24 | 266 -> 254 | 177 -> 154 (18%) | 1.06 -> 0.71 |
| world.roadGroup.structures | 23 -> 20 | 159 -> 20 | 117 -> 2 | 268 -> 35 | 119 -> 15 (12%) | 0.15 -> 0.01 |
| farCity | 14 -> 17 | 160 -> 143 | 56 -> 39 | 281 -> 248 | 64 -> 57 (6%) | 0.00 -> 0.00 |
| world.flora.group | 24 -> 23 | 92 -> 67 | 40 -> 14 | 119 -> 87 | 57 -> 41 (6%) | 0.46 -> 0.33 |
| world.layout.structures | 18 -> 14 | 58 -> 34 | 24 -> 0 | 131 -> 77 | 56 -> 33 (6%) | 0.00 -> 0.00 |
| world.towns.city.furn | 14 -> 12 | 56 -> 32 | 24 -> 0 | 91 -> 52 | 47 -> 27 (5%) | 0.82 -> 0.47 |
| traffic.cars | 18 -> 16 | 37 -> 39 | 0 -> 0 | 45 -> 48 | 14 -> 15 (1%) | 0.18 -> 0.19 |
| world.terrain | 11 -> 11 | 98 -> 98 | 34 -> 34 | 50 -> 50 | 11 -> 11 (1%) | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 0 -> 0 | 28 -> 28 | 9 -> 9 (1%) | 0.11 -> 0.11 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 0 -> 0 | 14 -> 14 | 9 -> 9 (1%) | 0.02 -> 0.02 |
| world.water | 6 -> 6 | 94 -> 94 | 52 -> 52 | 74 -> 74 | 6 -> 6 (1%) | 0.00 -> 0.00 |
| **all** | 390 -> 394 (+1%) | 1,827 -> 1,327 (-27%) | 789 -> 310 | 2,182 -> 1,562 (-28%) | **1,004 -> 674 (-33%)** | 5.90 -> 3.60 |


**Other places from the air** (`vertcount.py --location`, 200 m over the place's middle, headings 0 and 120; main -> branch):

Islands
### pose S0
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 161 -> 165 | 436 -> 384 | 240 -> 198 | 398 -> 334 | 166 -> 133 (100%) | 0.76 -> 0.54 |
| world.airportLOD | 1 -> 1 | 33 -> 33 | 25 -> 25 | 69 -> 69 | 47 -> 47 (28%) | 0.14 -> 0.14 |
| world.towns.chunks | 16 -> 16 | 28 -> 15 | 4 -> 1 | 57 -> 30 | 36 -> 19 (22%) | 0.23 -> 0.12 |
| world.flora.group | 4 -> 3 | 37 -> 16 | 22 -> 2 | 46 -> 20 | 23 -> 10 (14%) | 0.18 -> 0.08 |
| F.ac.root | 62 -> 62 | 72 -> 72 | 72 -> 72 | 51 -> 51 | 21 -> 20 (12%) | 0.15 -> 0.14 |
| world.layout.group | 12 -> 16 | 71 -> 53 | 27 -> 9 | 51 -> 40 | 13 -> 10 (8%) | 0.00 -> 0.00 |
| farfield | 1 -> 1 | 41 -> 41 | 20 -> 20 | 19 -> 19 | 5 -> 5 (3%) | 0.02 -> 0.02 |
| world.water | 11 -> 11 | 64 -> 64 | 30 -> 30 | 43 -> 43 | 4 -> 4 (2%) | 0.00 -> 0.00 |
| world.pad.group | 9 -> 9 | 4 -> 4 | 0 -> 0 | 7 -> 7 | 4 -> 4 (2%) | 0.01 -> 0.01 |
| world.terrain | 8 -> 8 | 31 -> 31 | 13 -> 13 | 16 -> 16 | 4 -> 4 (2%) | 0.00 -> 0.00 |
| **all** | 161 -> 165 (+2%) | 436 -> 384 (-12%) | 240 -> 198 | 398 -> 334 (-16%) | **166 -> 133 (-20%)** | 0.76 -> 0.54 |

### pose S120
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 223 -> 218 | 623 -> 535 | 328 -> 237 | 824 -> 659 | 332 -> 264 (100%) | 1.93 -> 1.37 |
| world.airportLOD | 18 -> 18 | 105 -> 63 | 64 -> 22 | 285 -> 159 | 137 -> 84 (41%) | 1.00 -> 0.50 |
| world.towns.chunks | 16 -> 15 | 25 -> 20 | 5 -> 1 | 51 -> 42 | 32 -> 26 (10%) | 0.20 -> 0.17 |
| stuntPark | 4 -> 4 | 26 -> 26 | 0 -> 0 | 77 -> 77 | 32 -> 32 (10%) | 0.05 -> 0.05 |
| waterPark | 3 -> 3 | 19 -> 19 | 0 -> 0 | 56 -> 56 | 24 -> 24 (7%) | 0.00 -> 0.00 |
| world.flora.group | 9 -> 8 | 38 -> 35 | 6 -> 2 | 46 -> 42 | 23 -> 21 (7%) | 0.19 -> 0.17 |
| F.ac.root | 76 -> 76 | 75 -> 75 | 75 -> 75 | 56 -> 56 | 23 -> 23 (7%) | 0.16 -> 0.15 |
| world.layout.group | 15 -> 13 | 93 -> 54 | 49 -> 9 | 65 -> 40 | 17 -> 10 (5%) | 0.00 -> 0.00 |
| traffic.cars | 15 -> 15 | 29 -> 29 | 0 -> 0 | 37 -> 37 | 12 -> 12 (4%) | 0.15 -> 0.15 |
| fx.smoke | 1 -> 1 | 18 -> 18 | 18 -> 18 | 24 -> 24 | 8 -> 8 (3%) | 0.12 -> 0.12 |
| world.water | 10 -> 10 | 83 -> 84 | 47 -> 47 | 56 -> 57 | 5 -> 5 (1%) | 0.00 -> 0.00 |
| farfield | 2 -> 2 | 37 -> 37 | 15 -> 15 | 17 -> 17 | 5 -> 5 (1%) | 0.02 -> 0.02 |
| world.roadGroup.ribbons | 9 -> 9 | 8 -> 8 | 7 -> 7 | 8 -> 8 | 3 -> 3 (1%) | 0.00 -> 0.00 |
| world.terrain | 7 -> 7 | 26 -> 26 | 9 -> 9 | 14 -> 14 | 3 -> 3 (1%) | 0.00 -> 0.00 |
| **all** | 223 -> 218 (-2%) | 623 -> 535 (-14%) | 328 -> 237 | 824 -> 659 (-20%) | **332 -> 264 (-20%)** | 1.93 -> 1.37 |


Lauterbrunnen
### pose S0
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 235 -> 231 | 849 -> 589 | 480 -> 229 | 1,113 -> 782 | 536 -> 367 (100%) | 2.89 -> 1.63 |
| world.towns.chunks | 36 -> 38 | 143 -> 113 | 35 -> 6 | 286 -> 227 | 181 -> 143 (34%) | 1.14 -> 0.91 |
| world.flora.group | 10 -> 9 | 213 -> 50 | 177 -> 14 | 265 -> 62 | 133 -> 31 (25%) | 1.06 -> 0.25 |
| world.airportLOD | 1 -> 1 | 36 -> 36 | 27 -> 27 | 75 -> 75 | 51 -> 51 (9%) | 0.15 -> 0.15 |
| stuntPark | 4 -> 4 | 29 -> 29 | 0 -> 0 | 88 -> 88 | 36 -> 36 (7%) | 0.05 -> 0.05 |
| world.layout.group | 39 -> 37 | 104 -> 53 | 67 -> 16 | 92 -> 53 | 34 -> 17 (6%) | 0.30 -> 0.11 |
| waterPark | 3 -> 3 | 20 -> 20 | 0 -> 0 | 59 -> 59 | 25 -> 25 (5%) | 0.00 -> 0.00 |
| world.roadGroup.structures | 7 -> 6 | 16 -> 3 | 6 -> 0 | 25 -> 4 | 11 -> 2 (2%) | 0.01 -> 0.00 |
| F.ac.root | 22 -> 22 | 34 -> 34 | 34 -> 34 | 25 -> 25 | 10 -> 10 (2%) | 0.10 -> 0.10 |
| world.roadGroup.ribbons | 29 -> 29 | 20 -> 20 | 3 -> 3 | 22 -> 22 | 9 -> 9 (2%) | 0.00 -> 0.00 |
| canopy | 13 -> 13 | 57 -> 57 | 26 -> 26 | 33 -> 33 | 8 -> 8 (2%) | 0.00 -> 0.00 |
| world.streams.group | 1 -> 1 | 28 -> 28 | 28 -> 28 | 29 -> 29 | 7 -> 7 (1%) | 0.00 -> 0.00 |
| world.layout.structures | 8 -> 8 | 8 -> 5 | 3 -> 0 | 16 -> 10 | 7 -> 4 (1%) | 0.00 -> 0.00 |
| farfield | 1 -> 1 | 41 -> 41 | 19 -> 19 | 19 -> 19 | 5 -> 5 (1%) | 0.02 -> 0.02 |
| **all** | 235 -> 231 (-2%) | 849 -> 589 (-31%) | 480 -> 229 | 1,113 -> 782 (-30%) | **536 -> 367 (-32%)** | 2.89 -> 1.63 |

### pose S120
| layer | draws | k tris | k out of frustum | k verts | M instr (share before) | M tex fetches |
|---|---|---|---|---|---|---|
| all | 262 -> 255 | 815 -> 583 | 439 -> 213 | 1,062 -> 697 | 477 -> 309 (100%) | 3.20 -> 1.94 |
| world.airportLOD | 18 -> 18 | 108 -> 66 | 67 -> 25 | 291 -> 165 | 141 -> 88 (30%) | 1.01 -> 0.51 |
| world.flora.group | 10 -> 9 | 216 -> 92 | 150 -> 26 | 269 -> 114 | 135 -> 57 (28%) | 1.08 -> 0.46 |
| world.towns.chunks | 31 -> 31 | 68 -> 56 | 16 -> 7 | 136 -> 113 | 86 -> 71 (18%) | 0.54 -> 0.45 |
| world.layout.group | 36 -> 33 | 100 -> 65 | 52 -> 17 | 87 -> 61 | 29 -> 22 (6%) | 0.20 -> 0.20 |
| world.roadGroup.structures | 7 -> 5 | 20 -> 2 | 14 -> 0 | 36 -> 3 | 17 -> 1 (4%) | 0.03 -> 0.00 |
| traffic.cars | 17 -> 17 | 34 -> 34 | 0 -> 0 | 43 -> 43 | 14 -> 14 (3%) | 0.17 -> 0.17 |
| F.ac.root | 22 -> 22 | 34 -> 34 | 34 -> 34 | 25 -> 25 | 10 -> 10 (2%) | 0.10 -> 0.10 |
| canopy | 16 -> 16 | 59 -> 59 | 26 -> 26 | 35 -> 35 | 9 -> 9 (2%) | 0.00 -> 0.00 |
| world.streams.group | 1 -> 1 | 28 -> 28 | 2 -> 2 | 29 -> 29 | 7 -> 7 (2%) | 0.00 -> 0.00 |
| world.roadGroup.ribbons | 25 -> 25 | 14 -> 14 | 4 -> 4 | 15 -> 15 | 6 -> 6 (1%) | 0.00 -> 0.00 |
| farfield | 2 -> 2 | 37 -> 37 | 16 -> 16 | 17 -> 17 | 5 -> 5 (1%) | 0.02 -> 0.02 |
| world.layout.structures | 8 -> 7 | 5 -> 5 | 0 -> 0 | 11 -> 10 | 5 -> 4 (1%) | 0.00 -> 0.00 |
| world.terrain | 8 -> 8 | 30 -> 30 | 13 -> 13 | 16 -> 16 | 3 -> 3 (1%) | 0.00 -> 0.00 |
| **all** | 262 -> 255 (-3%) | 815 -> 583 (-28%) | 439 -> 213 | 1,062 -> 697 (-34%) | **477 -> 309 (-35%)** | 3.20 -> 1.94 |



**Not done, and why:**
- **The marked road's 15 vertex fetches** (`road_low_marks_vlp_vl`, 723 instructions; at B 50 M, 9% now): the records it
  reads hold more than the attribute slots and memory allow per vertex (4 vec4 of variables a vertex from 15 texels:
  ~3M tarmac vertices x 32-64 bytes = 100-190 MB). Left; its cost on the tablet is the 'B 1/16 px roads plain' row.
- **Distance levels for sub-pixel triangles** (far cells' walls as whole-wall quads, the layout's 6 m split far off,
  town buildings, bridges' cables): not started. On screen under a pixel is still 47% (A) to 68% (B) of the on-screen
  triangles; the biggest are the layout's fine chunks at street level (215k at B: the 6 m split is applied to a whole
  fine chunk, near or far) and the city's walls.
- **Water** (59k of its 94k triangles outside the frustum at A) and the airport's shell: 6 M at 83 instructions; left.

**Memory:** the core's mesh bytes at B 423.73 MB on main and the branch (within 96 bytes; the aliases add none); the
city's mesh layouts' bytes unchanged per vertex (city: 28 + 4.3 per vertex index). The wasm heap 167 MB on both (the
records the core keeps for instance blocks: lamp posts 16 bytes, furniture 112, impostors 32 a record).

**Fragments a pixel** (`fragcount.py`, main / branch, rebased on #711): A 1.516 / 1.515, B 1.232 / 1.237, C 1.203 / 1.205 (within the frames' own spread, about 0.007; at #711). At Medium (#713) a run or part is built with a box that is not empty (Filament refuses an empty box on a shadow caster) and follows its drawable's shadow flags (DRAW_SHADOWS); the pieces are culled by the camera's frustum, as DRAW_BOX's boxes are, so a piece out of view casts no shadow into it (unchecked at Medium). Two causes of a rise found and fixed on the way: the runs of a ranked drawable first went unranked in priority 0, ahead of every ranked drawable past the first 120 slots (+3 to +11%), now ranked by their own boxes; and `facade_lean_p` was created after `facade_lean_gf` (material creation followed fetch completion), so a record's two halves, which share a ranked slot and are ordered by material id there, drew the ground floors first (+1.5% at A): layers.js now creates materials in the order asked for.

**Pictures** (New main against New branch, `scratchpad/cull2/shots/`, `compare.py`: two frames of each version a pose, a
pixel "beyond noise" where main and branch differ by over 24/255 and neither version's own two frames do there): NYC noon
and night at A, B, C and the route in 0.2 s steps over 0-2.4 s and 0.25 s steps over 19-21 s (pose A's region); islands
and Lauterbrunnen from the air at headings 0, 120, 240, noon and night. Found and fixed on the way: roof furniture (water
tanks, penthouse boxes) missing at A, its first blocks' boxes from the instance matrix wrong; now from the build side's
own per-instance extents. After: what is left beyond noise is traffic (cars move between runs), the park's and the
slopes' trees (the set of trees in their near and impostor forms differs from one run to the next: the same comparison
with the impostor blocks off differs from main as much, and switching the blocks off in one session changes nothing
there), the HUD's digits, the apron's texture shimmer. No piece or block boundary showed a pop in the route sequences.

**CPU** (`drawcost.py`, 4x throttle, main / branch / main / branch, machine load 18-21, mean ms a drawn frame, ratio
branch over main): the core's frame A 1.02, B 1.04, route 0.99; the page's whole frame A 0.98, B 1.04, route 0.96; GL
draws -5 to -6%. A first run was +60% at A: Filament's `Frustum::intersects(Box)` runs its culler's batch of 8 for one box,
and the pieces' and blocks' ~3,500 tests a frame were 10% of the core's frame (`--profiling-funcs` profile, not
committed); the test is written out (instancing.inl `boxInFrustum`, the culler's own arithmetic) and used by DRAW_BOX's
pass too.

**The "missing required attributes" warning:** see "Draws: New against Classic" above (fixed): ~13,800 at a start and
~40 a second in flight before, ~380 and under 1 a second after.

**Tablet rows** (src/gfxDiag.js, New): 'A/B lamps whole' (the lamp posts without their blocks: the whole tile in reach,
as before) and 'A/B ground whole' (the layout's chunks without their pieces: the same reordered triangles, each chunk
one draw). Their delta against the baselines prices the two biggest changes on the tablet; the reader prints them
(tools/analytics/gfx_diag.py). About +25 s of the run.

Unverified: every tablet effect (Mac counts only); the CPU of the packs on the tablet (an upload per frame the blocks in
view change); the Adreno's vertex reuse.
### The city at night (#642 night city, 2026-12-20)

A review at night: "NYC towers at night: New's are lighter and beige-lit, Classic's darker with warm windows". Measured with
`tools/gfx/nightlook.py` (new): both renderers at Low, the same held poses (route 20 s = A, 0.3 s = B, 40 s; the skyline from
the harbour; a Lauterbrunnen and a Bora Bora town view), the clock set to dusk (17.9 h, lights coming on), 22 h and 2 h (and
noon at A and B), a fixed moon, the vehicle hidden; each frame shot twice, as drawn and with every window lamp out (uLit x y z
held 0); the walls' pixels from Classic's ID render (the same walls and camera in New); a lit window = brighter than its
lamps-out twin by more than 10 in luma. Unlit = the rest of the wall (its surface and dark panes). Luma sRGB 0-255; warm /
neutral / cool by R / B over 1.45 / 1.12; contrast = median lit over median unlit.

| pose, time | renderer | unlit mean (p50/p90) | lit share | lit mean | warm/neutral/cool | contrast |
|---|---|---|---|---|---|---|
| harbour skyline 22 h | Classic / New before / New after | 7.6 (2/23) / 11.7 (8/27) / 7.8 (3/22) | 0.249 / 0.580 / 0.267 | 44 / 32 / 45 | .39/.42/.19 / .19/.30/.51 / .46/.36/.19 | 18.5 / 4.0 / 12.9 |
| harbour skyline 2 h | | 1.6 / 2.6 / 1.6 | 0.085 / 0.297 / 0.090 | 46 / 24 / 48 | .34/.54/.12 / .02/.48/.50 / .66/.24/.10 | 43.8 / 21.5 / 41.1 |
| harbour skyline dusk | | 26.4 / 33.2 / 27.1 | 0.182 / 0.327 / 0.181 | 64 / 60 / 71 | .56/.35/.08 / .13/.73/.14 / .68/.26/.06 | 3.3 / 1.8 / 3.3 |
| A 22 h | | 7.9 / 8.0 / 7.6 | 0.118 / 0.157 / 0.112 | 71 / 53 / 65 | .58/.29/.14 / .29/.36/.35 / .59/.28/.13 | 25.3 / 12.8 / 22.8 |
| A 2 h | | 2.0 / 2.3 / 2.1 | 0.047 / 0.052 / 0.037 | 76 / 52 / 67 | .57/.29/.14 / .11/.53/.36 / .73/.17/.10 | 83.8 / 32.5 / 74.8 |
| A dusk | | 29.7 / 30.0 / 29.1 | 0.102 / 0.110 / 0.094 | 79 / 76 / 79 | .52/.38/.10 / .14/.58/.28 / .53/.39/.08 | 3.0 / 2.7 / 3.4 |
| B 22 h (street) | | 5.3 / 4.7 / 5.3 | 0.136 / 0.091 / 0.076 | 90 / 82 / 81 | .40/.42/.18 / .01/.45/.53 / .44/.52/.04 | 95.6 / 94.5 / 91.1 |
| route 40 s 22 h | | 4.2 / 4.0 / 4.0 | 0.136 / 0.098 / 0.088 | 81 / 70 / 71 | .42/.45/.12 / .31/.36/.33 / .56/.31/.13 | 91.2 / 75.5 / 79.7 |
| Lauterbrunnen 22 h | | 5.6 / 5.7 / 5.5 | 0.041 / 0.064 / 0.040 | 70 / 48 / 70 | .85/.08/.07 / .73/.08/.19 / .80/.09/.11 | 28.6 / 13.8 / 26.2 |
| Bora Bora 22 h | | 5.6 / 5.4 / 5.4 | 0.010 / 0.016 / 0.014 | 90 / 76 / 88 | .84/.01/.15 / .75/.12/.13 / .85/.02/.13 | 74.3 / 52.4 / 66.2 |

(Every pose and time, and per kind of building: the PR.) Causes, each found by direct probe:
- **The light, beige towers: the lights averaged too early.** With the lamps out the walls are the same or darker in New at
  every pose (no extra light on the wall surfaces: not the uDay floor, the sky / moon term, the street-lamp glow or tone
  mapping; the earlier "Classic's walls lighter" was the landing lights' glare, now hidden). What lit them was
  `facade_lean`'s far blend: from a third of a bay a pixel each window took the building's lit share times the lamp (`on =
  mix(.., occ, pf)`), so a tower a few hundred metres off glowed evenly over its whole window grid (harbour: 58 % of the wall
  "lit", the unlit mean 11.7 against 7.6, contrast 4 against 18.5). Classic averages only past 1.2 .. 4 bays a pixel
  (`far`); the lamps now do the same (`pfo`), the masks keep their 0.3 .. 0.6 blend. The same cause made far shopfronts
  read lit more often (#709's open question): shop pixels lit at A 0.37 -> 0.25 (Classic 0.16), the harbour 0.74 -> 0.17
  (0.22), every shop window glowing at the share from the air. A glass lobby (SHOP3_N) is now lit 0.95 all night as
  Classic's (it had the shops' hours).
- **White offices:** one two-colour mix per kind, offices nearly (0.92, 0.9, 0.86). Now a 2700 K .. warm white ..
  fluorescent ramp with three steps a unit, the kinds placed as Classic's lamp colours times its rooms' colours
  (CONVENTIONS.md "Night"); a room's brightness 0.7 .. 1 (was 0.55 .. 1: the dim tail), offices 0.3, coated glass 0.6 of it.
- **Not a cause:** the atlas mips (the lit mask is the vertex share plus the per-unit hash; the mips only carry the masks,
  which match Classic's averaging), the street-lamp glow at the foot (the same height falloff and strength), the far city
  boxes (no windows in either renderer). No atlas or per-vertex layer change was needed: the fix is in `facade_lean.mat`.

Still different: at street level and close to glass towers New shows about half Classic's lit glass (B 0.077 against 0.141,
route 40 s 0.116 against 0.246): with every office lit (uLit y 1) New's panes cover 0.63 / 0.57 of the glass against 0.72 /
0.75 (the panes' 2-texel dark rim, `LEAN_RIM0G`, a day look too: left), the rest is which floors the two hashes light (one
or two towers fill the view: 0.3 office share gives 0.150 against 0.181). New is a little warmer than Classic at 2 h (offices'
warm white where Classic's rooms' palette makes some neutral). Lit windows near are a little dimmer at the median (B 91
against 96), the same at the top (p90 105 both).

Cost: `shader_size.py` fragment instructions `facade_lean` 272 -> 284, `_p` 272 -> 284, `_gf` 319 -> 331, `_cut` 285 -> 297, `_vf` 216 -> 228
(diagnostics `_grad` 230 -> 242, `_px` 298 -> 310; `_floor` / `_win` / `_day` unchanged); reads 1 (unconditional), branches 0
/ 0 / 2 as before; vertex +23. Tablet-pending: `serve.py --bench lean` (its rows are these outputs); no Mac timings ranked.
Fragments a pixel (`fragcount.py`, New, A / B / route 2 s, on #714's main: its programs, then these) 1.517 / 1.238 / 1.206 ->
1.516 / 1.238 / 1.207; city meshes 154.29 MB (4,765,362 vertices at A; 4,829,072 at B both; main's run had 1,949 more at A,
streaming, and the run before the rebase 4,765,362 both); the atlas untouched (no `leanAtlas.js` change: its memory and bake time are as before);
`occlusion_parity` and `lod_parity` IDENTICAL, core errors 0; no new output (warm manifest unchanged). Noon at A and B: the
walls' pixels identical but where traffic and trees moved across them (0.1 %).

### Distance levels: the ground's 6 m split near only, far walls as their quads (#642 lod-far, 2026-12-20)

#714 left 47-68% of the on-screen triangles under a pixel. `vertcount.py` now also sorts every on-screen triangle by
its projected area (< 1, 1-4, 4-16, > 16 px²) and by distance band (the nearest corner's eye depth: < 150, 150-400,
400-1,000, 1,000-3,000, > 3,000 m), per layer (`summary_<pose>.json` beside the tables). **The baseline (main at #714)
said where the sub-pixel triangles are**, which was not quite where #714 guessed:
- **The layout's 6 m split far off**: at B 148 k of the 176 k sub-pixel triangles at 400-1,000 m are the layout's;
  the split is applied to a whole fine chunk, out to ~1 km.
- **The city's walls past FAR.d**: the far sets (`city.far`) draw the far cells' near lists, every wall cut into
  ground / band / upper / top pieces: 27 k sub-pixel at A, all at 1-3 km. **The near cells' pieces are not the
  problem:** the city's near cells have 1.5 k (A) to 5 k (C) sub-pixel triangles within 1 km. No mid level is needed
  (moving the far switch to 600 m, a measured try: -13 M instructions at A, -8 at B, and the ground floors' shop colours
  would change at 600 m; not kept).
- **The rest is far and cheap**: water (31-39 k sub-pixel, > 3 km, 6 M instructions), terrain (26 k, > 3 km, 9-11 M),
  farCity (24-33 k, > 1 km, 52-57 M), the layout's structures in coarse blocks (12-34 k, 1-3 km), traffic at 400-1,000 m
  (8-23 k), the vehicle (11 k, its chase level already).

**1. Distance levels by piece in the core** (`DRAW_PARTS` with `SG_PARTS_WITHIN` / `SG_PARTS_BEYOND`, INTERFACE.md
section 7; `order.html` 5e): two drawables over two levels of the same triangles, pieces with the same boxes and the same
`near`, one drawn within `near` of a piece's box, the other beyond. Each piece's area is drawn once, at one level; no
state, so no hysteresis (used only where the levels differ by under a pixel at the switch). `sg_cull_info` out[10]: the
triangles a level left out.

**2. The ground: the 6 m split within 300 m only** (`src/gfx/layers/layout.js LEVELS`). A fine chunk's pavements and
carriageway hold both levels over shared vertices (splitLong appends its midpoints after the chunk's own): the
triangles as built cut into 125 m squares (the far level), then each square's triangles cut to 6 m in the same order
(the near level), a cut triangle kept with its parent's square, so the two levels of a square cover the same ground
(no gap, no overlap). Memory: the far level's index only (the triangles as built: a few hundred kB). The carriageway's
far level keeps its marked programs: `LEVELS.plain` (the plain road program past the ring, no record reads: the marked
road's 15 texel fetches a vertex gone there) was tried and is off, the avenues' crossings and lane lines still showing
at 300-600 m (`scratchpad/lod-far/shots/cropC_road.png`). The marked road's vertex fetches fall anyway with its
vertices: the layout's 0.70 / 1.10 / 0.96 M a frame at A / B / C -> 0.39 / 0.43 / 0.38 M (all vertex-stage fetches
3.39 / 3.18 / 3.62 -> 2.84 / 2.42 / 2.77 M).

**3. The far walls** (`src/cityBuild.js FAR_WALLS`, `MeshW.farOn` / `cutWall` / `farEnd`; realCity.js `farList`, `farB`;
`facade_lean_fu`; CONVENTIONS.md "The far walls"). The writer keeps a second index stream: each building's main
triangles but the cut walls' pieces, then each such wall as its quad before the cut (two triangles, the upper code from
the foot to the top, the top line per pixel, a band-coloured parapet's top piece kept). The quad has **no vertices of its
own**: its top corners are the upper piece's top row, its foot the ground piece's bottom row (a composed code, which
`facade_lean_fu`'s vertex stage reads as the program's upper code) or, without a ground piece, the upper piece's own foot;
for that the ground piece carries the upper piece's piece byte, which its pixels never select (written only where its v
stays 0.15 under the line). Each cell gets a far list after the near lists (one run, not split by facade: one draw a
run with `facade_lean_fu`); the far cells, the far sets and a far group's own levels (until its far copies are written
over them) draw it. The switch is the existing far-cell switch (the core's `LOD_*`, FAR.d = 1 km from the cell's box),
unchanged: Classic's far copies switch to the upper code at the same distance, so New's picture past 1 km is now
Classic's rule (no ground floors, bands or parapet strips there: 1-4 pixels tall at 1 km). `lod_parity.py` therefore
needs no new reference.

**Memory** (NYC Low, the city's core meshes: vertices x 28 B + indices; this script and switch, the same session):
vertices +144 (72 of the 376 k cut walls need a foot of their own), indices +4.1 M (+8.3 MB: the far lists); the city's
meshes 180.7 -> 186.7 MB measured over all 594-597 city geos (#700's 154 MB counted the tall groups' only), the core's
mesh bytes 404 -> 411 MB. JS: the far stream is dropped once the group's mesh is made. The layout's far level: its index
only.

**Result** (`vertcount.py`, NYC Low, main at #716 -> this branch rebased on it; size buckets of the on-screen triangles' projected
area; M instr = unique vertices x the vertex stage's SPIR-V instructions):

| | A (150 m over Midtown) | B (street) | C (route 2 s) |
|---|---|---|---|
| on-screen triangles under 1 px², k | 270 -> **209 (-22%)** | 453 -> **301 (-34%)** | 438 -> **307 (-30%)** |
| on-screen triangles, k | 568 -> 484 | 672 -> 516 | 692 -> 545 |
| vertex work, M instructions | 611 -> **525 (-14%)** | 573 -> **500 (-13%)** | 684 -> **571 (-17%)** |
| unique vertices, k | 1,353 -> 1,231 | 1,384 -> 1,260 | 1,557 -> 1,374 |
| vertex-stage texel fetches, M | 3.39 -> 2.83 | 3.14 -> 2.45 | 3.58 -> 2.81 |
| GL draws | 346 -> 378 (+9%) | 408 -> 436 (+7%) | 394 -> 420 (+7%) |

**Short of the target** (sub-pixel halved, vertex work -25%): what is left under a pixel is far and in layers with no
level yet: water and terrain past 3 km (cheap programs: 15-20 M instructions together, 57-65 k sub-pixel triangles),
farCity (24-33 k, 52-57 M), the coarse blocks' rail beds and decks at 1-3 km (12-34 k, 18-33 M: culling them would
remove 2-4 pixel wide lines; a far level needs simplified meshes), traffic at 400-1,000 m (8-23 k), the vehicle. The
vertex work left is mostly the near cells' walls within 1 km (100-130 M: not sub-pixel, so no level), farCity, the trees
(42-46 M), roof furniture (21-33 M). Not done here: **the towns** (their cut is a grid of door, shop and band cells:
their far quads need vertices of their own, and the chunks' near split plus a level needs a second distance in the core's
record), the far city, the bridges' cables (9 M, all past 3 km), the coarse blocks' structures.

**Per layer** (main at #716 -> this branch; the layers over 4 M instructions on either side):

### pose A
| layer | draws | k tris given | k on screen | k on < 1 px² | 1-4 / 4-16 / > 16 px², k | k verts | M instr | M tex fetches |
|---|---|---|---|---|---|---|---|---|
| **all** | 346 -> 378 | 1,101 -> 968 | 568 -> 484 | 270 -> **209** (-22%) | 123/94/82 -> 107/86/82 | 1,353 -> 1,231 | 611 -> **525** (-14%) | 3.39 -> 2.83 |
| world.towns.city | 82 -> 82 | 164 -> 158 | 74 -> 70 | 27 -> **25** | 14/13/19 -> 14/13/19 | 285 -> 281 | 183 -> **173** | 0.89 -> 0.77 |
| world.towns.city.far | 24 -> 46 | 119 -> 71 | 64 -> 40 | 27 -> **13** | 13/12/13 -> 8/7/12 | 209 -> 129 | 129 -> **78** | 0.53 -> 0.39 |
| world.layout.group | 41 -> 45 | 203 -> 119 | 139 -> 81 | 70 -> **24** | 31/24/14 -> 20/21/15 | 159 -> 111 | 75 -> **48** | 0.70 -> 0.39 |
| farCity | 19 -> 21 | 130 -> 135 | 62 -> 62 | 24 -> **24** | 17/12/9 -> 17/12/9 | 226 -> 235 | 52 -> **54** | 0.00 -> 0.00 |
| world.flora.group | 18 -> 18 | 75 -> 74 | 41 -> 41 | 7 -> **7** | 9/16/10 -> 9/16/10 | 90 -> 89 | 45 -> **44** | 0.36 -> 0.36 |
| world.towns.city.furn | 16 -> 16 | 39 -> 39 | 19 -> 19 | 8 -> **8** | 7/3/1 -> 7/3/1 | 64 -> 64 | 33 -> **33** | 0.57 -> 0.57 |
| world.layout.structures | 12 -> 12 | 18 -> 18 | 18 -> 18 | 12 -> **12** | 5/1/0 -> 5/1/0 | 42 -> 42 | 18 -> **18** | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 17 -> 17 | 11 -> **11** | 5/1/0 -> 5/1/0 | 28 -> 28 | 9 -> **9** | 0.11 -> 0.11 |
| world.terrain | 9 -> 9 | 80 -> 80 | 42 -> 42 | 26 -> **26** | 11/4/2 -> 11/4/2 | 41 -> 41 | 9 -> **9** | 0.00 -> 0.00 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 3 -> 3 | 3 -> **3** | 0/0/0 -> 0/0/0 | 14 -> 14 | 9 -> **9** | 0.02 -> 0.02 |
| world.roadGroup.structures | 16 -> 16 | 11 -> 11 | 10 -> 10 | 8 -> **8** | 1/0/0 -> 1/0/0 | 18 -> 18 | 8 -> **8** | 0.01 -> 0.01 |
| traffic.cars | 11 -> 14 | 16 -> 18 | 8 -> 9 | 7 -> **8** | 1/0/0 -> 1/0/0 | 20 -> 22 | 6 -> **7** | 0.08 -> 0.09 |

bands (all, on screen / of them < 1 px², k): <150 m: 18/12 -> 19/12; 150-400: 53/21 -> 42/15; 400-1k: 117/53 -> 71/14; 1-3k: 212/84 -> 189/70; >3k: 167/100 -> 165/99

### pose B
| layer | draws | k tris given | k on screen | k on < 1 px² | 1-4 / 4-16 / > 16 px², k | k verts | M instr | M tex fetches |
|---|---|---|---|---|---|---|---|---|
| **all** | 408 -> 436 | 1,250 -> 1,050 | 672 -> 516 | 453 -> **301** (-34%) | 103/65/52 -> 97/65/53 | 1,384 -> 1,260 | 573 -> **500** (-13%) | 3.14 -> 2.45 |
| world.towns.city | 96 -> 96 | 131 -> 131 | 54 -> 54 | 14 -> **14** | 9/9/23 -> 9/9/23 | 236 -> 236 | 147 -> **146** | 0.63 -> 0.61 |
| world.layout.group | 54 -> 56 | 368 -> 177 | 268 -> 116 | 215 -> **66** | 30/15/7 -> 27/16/7 | 259 -> 150 | 122 -> **63** | 1.10 -> 0.43 |
| farCity | 19 -> 19 | 143 -> 143 | 62 -> 62 | 32 -> **32** | 14/13/3 -> 14/13/3 | 248 -> 248 | 57 -> **57** | 0.00 -> 0.00 |
| world.towns.city.far | 10 -> 34 | 39 -> 25 | 18 -> 12 | 9 -> **4** | 3/3/3 -> 2/2/4 | 68 -> 47 | 42 -> **28** | 0.17 -> 0.14 |
| world.flora.group | 27 -> 27 | 69 -> 67 | 42 -> 41 | 11 -> **10** | 17/12/2 -> 16/12/2 | 89 -> 86 | 42 -> **41** | 0.34 -> 0.33 |
| world.layout.structures | 14 -> 14 | 34 -> 34 | 34 -> 34 | 34 -> **34** | 0/0/0 -> 0/0/0 | 77 -> 77 | 33 -> **33** | 0.00 -> 0.00 |
| world.towns.city.furn | 10 -> 10 | 23 -> 23 | 11 -> 11 | 5 -> **5** | 3/2/1 -> 3/2/1 | 41 -> 41 | 21 -> **21** | 0.37 -> 0.37 |
| traffic.cars | 16 -> 18 | 42 -> 48 | 20 -> 23 | 20 -> **23** | 0/0/0 -> 1/0/0 | 51 -> 59 | 16 -> **19** | 0.21 -> 0.24 |
| world.roadGroup.structures | 18 -> 18 | 21 -> 21 | 19 -> 19 | 15 -> **15** | 3/1/0 -> 3/1/0 | 35 -> 35 | 15 -> **15** | 0.01 -> 0.01 |
| world.terrain | 11 -> 11 | 98 -> 98 | 38 -> 38 | 27 -> **27** | 8/2/1 -> 8/2/1 | 50 -> 50 | 11 -> **11** | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 17 -> 17 | 11 -> **11** | 5/1/0 -> 5/1/0 | 28 -> 28 | 9 -> **9** | 0.11 -> 0.11 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 3 -> 3 | 3 -> **3** | 0/0/0 -> 0/0/0 | 14 -> 14 | 9 -> **9** | 0.02 -> 0.02 |

bands (all, on screen / of them < 1 px², k): <150 m: 26/12 -> 26/12; 150-400: 63/35 -> 42/17; 400-1k: 216/174 -> 89/46; 1-3k: 171/100 -> 167/97; >3k: 195/131 -> 192/129

### pose C
| layer | draws | k tris given | k on screen | k on < 1 px² | 1-4 / 4-16 / > 16 px², k | k verts | M instr | M tex fetches |
|---|---|---|---|---|---|---|---|---|
| **all** | 394 -> 420 | 1,323 -> 1,106 | 692 -> 545 | 438 -> **307** (-30%) | 114/75/65 -> 101/72/65 | 1,557 -> 1,374 | 684 -> **571** (-17%) | 3.58 -> 2.81 |
| world.towns.city | 81 -> 81 | 142 -> 142 | 58 -> 58 | 16 -> **16** | 9/9/24 -> 9/9/24 | 254 -> 254 | 160 -> **157** | 0.71 -> 0.67 |
| world.towns.city.far | 18 -> 38 | 139 -> 81 | 69 -> 41 | 34 -> **16** | 12/12/11 -> 6/8/11 | 244 -> 149 | 151 -> **90** | 0.61 -> 0.45 |
| world.layout.group | 49 -> 51 | 333 -> 169 | 229 -> 109 | 173 -> **59** | 31/16/9 -> 25/16/10 | 237 -> 143 | 110 -> **59** | 0.96 -> 0.38 |
| farCity | 17 -> 17 | 143 -> 143 | 63 -> 63 | 33 -> **33** | 14/13/3 -> 14/13/3 | 248 -> 248 | 57 -> **57** | 0.00 -> 0.00 |
| world.flora.group | 23 -> 23 | 67 -> 65 | 43 -> 42 | 10 -> **10** | 17/12/4 -> 16/12/4 | 88 -> 85 | 41 -> **40** | 0.33 -> 0.32 |
| world.layout.structures | 14 -> 14 | 34 -> 34 | 34 -> 34 | 33 -> **33** | 0/0/0 -> 0/0/0 | 77 -> 77 | 33 -> **33** | 0.00 -> 0.00 |
| world.towns.city.furn | 12 -> 12 | 32 -> 32 | 15 -> 15 | 8 -> **8** | 3/2/1 -> 3/2/1 | 52 -> 52 | 27 -> **27** | 0.47 -> 0.47 |
| world.roadGroup.structures | 20 -> 20 | 20 -> 20 | 18 -> 18 | 15 -> **15** | 3/1/0 -> 3/1/0 | 35 -> 35 | 15 -> **15** | 0.01 -> 0.01 |
| traffic.cars | 17 -> 19 | 36 -> 41 | 18 -> 19 | 17 -> **19** | 1/0/0 -> 0/0/0 | 45 -> 50 | 14 -> **16** | 0.18 -> 0.20 |
| world.terrain | 11 -> 11 | 98 -> 98 | 38 -> 38 | 27 -> **27** | 8/2/1 -> 8/2/1 | 50 -> 50 | 11 -> **11** | 0.00 -> 0.00 |
| F.ac.root | 29 -> 29 | 34 -> 34 | 17 -> 17 | 10 -> **10** | 6/1/0 -> 6/1/0 | 28 -> 28 | 9 -> **9** | 0.11 -> 0.11 |
| world.towns.bridges | 5 -> 5 | 6 -> 6 | 3 -> 3 | 3 -> **3** | 0/0/0 -> 0/0/0 | 14 -> 14 | 9 -> **9** | 0.02 -> 0.02 |

bands (all, on screen / of them < 1 px², k): <150 m: 29/12 -> 29/12; 150-400: 64/34 -> 42/17; 400-1k: 178/132 -> 81/37; 1-3k: 218/123 -> 195/108; >3k: 202/137 -> 197/132

**Proof:**
- **Pictures** (New main against New branch, `scratchpad/lod-far/shots/`, `compare.py` as #714's: a pixel beyond noise
  differs by over 24/255 where neither version's own two frames do): NYC at A, B, C, islands and Lauterbrunnen from the
  air (headings 0, 120), noon and night. Beyond noise: the trees (they differ run to run, as #714 found), the strobes,
  traffic, the HUD's digits, the islands' surf line; at A 57 pixels above the skyline differ by over 24/255, no building
  appears or goes. Medium: see the end.
- **Popping** (`scratchpad/lod-far/ed/pop.py`, `popcmp.py`, `popmask.py`; frames in `scratchpad/lod-far/pop/`): at 12
  route times and a descent over Midtown (600, 450, 320, 220, 150, 100, 60, 35 m) the same camera drawn with both levels
  on and both off (`FAR_WALLS.draw`, `LEVELS.d`), the switch markers recorded (far cells on far lists: 89-115; layout
  triangles a level left out: 72-224 k). Outside the vehicle (its strobes) and the HUD, the most a pose differs beyond
  noise is 1,054 pixels (450 m up), in the far walls 1-2 km off: a window row's pixels, no element appearing or going,
  mean brightness equal to 0.04/255 (`pop/worstX0_d450.png`, on | off). The worst in the whole frame are the strobes
  (`pop/worst0_r4.png`). A continuous descent, a frame every 10 m from 600 m: 59 steps, a far cell switched in one, its
  step's change (MAD 22.8) under the steps' median without a switch (24.3).
- **Fragments a pixel** (`fragcount.py`, main / branch): A 1.517 / 1.518, B 1.238 / 1.239, C 1.207 / 1.214 (C's frames
  1.207-1.215 / 1.207-1.214).
- **`lod_parity.py`: IDENTICAL** (the levels' rule is unchanged: the far cells' far count is the far list's on both
  sides). **`occlusion_parity.py`: IDENTICAL.**
- **CPU** (`drawcost.py`, 4x throttle, main / branch / main / branch, load 9-11; branch over main): the core's frame A
  1.02, B 0.98, route 0.99; the coreLoop frame 1.00 / 0.97 / 0.99; the page's per drawn frame 0.99 / 0.98 / 0.98. Draws
  +28 at A (the far sets' runs), flat at B and the route.
- **Other places** (`vertcount.py --location`, 200 m over the middle): islands 133 / 265 M instructions at headings 0 /
  120, Lauterbrunnen 369 / 303, as main (#714: 133 / 264, 367 / 309): no tall city, the layout's fine chunks seen from
  the air already past the ring; the towns (39% of Lauterbrunnen's vertex work) have no level yet.
- **Core pages** `order` (5e: the levels), `instancing`, `state`, `lifecycle`, `c2`: PASS. `run.py --changed --tier
  node`: PASS (139/139), `bakekeys`: PASS.

**Tablet rows** (src/gfxDiag.js, New): 'A/B far walls cut' (`FAR_WALLS.draw` off: the far cells and far sets on their
near lists; a far group's own levels keep the far stream) and 'A/B ground split everywhere' (`LEVELS.d` Infinity),
in place of #714's 'lamps whole' and 'ground whole' (their switches kept): the run's length unchanged. On the Mac the
far walls are 49 / 14 / 58 M instructions at A / B / C, the ground's ring 27 / 59 / 51.

Unverified: every tablet effect (Mac counts only); a damaged building past 1 km (`building_low_dd` draws a far quad
whose foot has the composed code and whose top the upper code: not looked at); the far sets' extra runs (why the far
lists' runs break more often than the near lists' did).
- **After the rebase on #715 / #716** (Medium 2's shadow twins and post-processing, the night city): the counts above are
  main at #716 against this branch rebased on it; `facade_lean_fu` has its shadow twin (`facade_lean_fu_sh`, materials.json
  `shadowTwin`). Pictures again, noon and night at Low and noon at Medium (shadows and post-processing on), A, B, C
  (`scratchpad/lod-far/shots2/`): outside the vehicle (strobes) and the HUD, 66-458 pixels beyond noise a pose, the far
  skyline's window pixels and tree edges, nothing appearing or going (`shots2/cropMedA_1.png`). `run.py --ci hangar nyc
  islands canyon-lauterbrunnen`: hangar (with its Medium-with-shadows flight), islands, canyon-lauterbrunnen PASS; nyc
  failed twice with "streaming never went quiet" at load 29 and passed alone (24 of 24).

### Every other vehicle on the lean family; the towns' far walls (#642 vehicles rest, 2026-12-21)

**What draws with which program (Low, New).** The lean family (`gfx/materials/vehicle_lean.mat`) now draws: the player's
vehicle as before plus tyres (`_skin`, no skin hook), brushed metal (`_rmap`), decals (`_decal`), airliner skins with
windows (`_*_w`), M.paint parts (`_skin_r`), the prop and rotor discs (`_unlit`), the bikes' liveried skins (their sheen
colour is black: no sheen in three) with their 4-6-layer triangles split further; the parked planes (palette materials
baked per vertex), the traffic's boats, pattern plane, helicopter and balloons, the sites' vehicle meshes (marina boats,
the rocket), the windsock's pole, peers (peers.js, through drawVehicle). Past Mach 1 the heat glow is its own pass
(`_heat`), so no batch switches back. Left on today's programs: relief (cockpit tubs, decks, the boats' vinyl), sheen
with a colour (upholstery), the instrument panels' atlas, dials and nav lights, the crew (another layer), and the
fallback triangles (cabin light, a non-grey vertex colour under an edge). Stock vehicles in the hangar: 1.2-13% of their
triangles on today's programs (the boats 26-69%: vinyl and decks), against 5-53% before.

**Memory.** In flight today's whole mesh is no longer kept beside the lean one: Kestrel 7.6 -> 1.8 MB, Jumbo 13.3 ->
3.5, Centipede 16.5 -> 3.4, SR-71 9.5 -> 2.3, Sport Bike 3.0 -> 0.07 MB (mem.py, vehicleStats wholeOldBytes / oldBytes).
Parked planes: 17.7 MB of lean meshes (their merged meshes are unindexed: no simplified level; the stand-ins past 800 m
as before). Towns at Lauterbrunnen: +272 k vertices for the far quads, 33.3 -> 41.8 MB of town meshes.

**The towns' far level.** `Builder.cutWall` (New only, `lvFar`) also writes each cut wall whole (its upper code, the
building's colour, as the city's far walls); `towns.js` orders each tile's triangles shared / near / far and sends the
parts with their levels (`DRAW_PARTS` `SG_PARTS_LEVELS`, a new core record: one drawable, levels by part, ranked near
split and cull pieces alike; INTERFACE.md, `order.html` 5f), switching at `TOWN_FAR.d` = 1 km from the tile's box.
Vertex work (`vertcount.py --location`, main -> branch, M instructions): Lauterbrunnen S0 towns 154.8 -> 103.4 (-33%),
all 374.6 -> 321.5 (-14%); S120 towns 76.9 -> 54.2 (-30%), all 304.9 -> 291.8 (-4%); islands S0 towns 20.3 -> 16.8
(-17%), all 133.8 -> 129.0; S120 towns 28.4 -> 26.2, parked 84.4 -> 74.8, all 265.6 -> 252.5 (-5%). The 25% target
on the whole frame is not reached: the towns are a third of Lauterbrunnen's vertex work and a tenth of the islands'.
Not done: merged roofs, the bridges' cables, the rail beds.

### The aerial photos stay compressed on the chip (2026-12-26)

`satHi` and `satFar` were bitmaps sent as SRGB8_A8 with the chip's own mipmaps: 85 MB each at 4096, 341 MB for the Grand
Canyon at High and Ultra. They are now stored as the chip holds them (`assets/real/<id>/*.ktx2`: ASTC blocks, 6x6 for New
York, 8x8 for the others, packed by Basis Universal's XUASTC), and turned in a worker into what the device samples
(`src/photos.js`, `photoWorker.js`, `gfx/photo/`). `groundKit.js` `tex()` takes such a picture (`image.stored`) in place of
a bitmap. The detailed photo is the game's own painted one (ground map and infield in it), so a new ground map, infield or
set of squares makes it stale: `tools/bake/photos.py`, checked by `tools/test/photos.js`. A device with no format gets the
JPEGs, painted at load as before; a stored file that is missing or wrong is an error. Next: the walls' atlases.
