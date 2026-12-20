# New mode at Low: where it stands (#642 sweep, 2026-12-19)

The render core (Settings > Developer > Renderer > New) against Classic, everything together, at Low. How to re-run all
of it, what matches, what does not and why, what is not ported, what the JavaScript round the core costs per frame, and
the open faults with enough detail to fix each. Port notes per layer: [`layers/notes/`](layers/notes/); the guide:
[`LAYERS.md`](LAYERS.md).

## Re-running it

```sh
python3 tools/test/parity_all.py --out /tmp/sweep                 # 4 maps x noon, sunset x every pose; every layer alone, then all together
python3 tools/test/parity_all.py --quick --out /tmp/quick                # ~2.5 min: NYC noon, 3 poses, all together + the layers whose files changed
python3 tools/test/parity_all.py --out /tmp/sweep --maps nyc --times noon --layers world.water,world.deck   # a part
python3 tools/test/layercost.py --out /tmp/cost.json               # per-layer update ms and packet bytes, NYC Low avenue flight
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

46 registered ids. "Alone, maps" is where the layer alone met the targets in the final sweep (both times unless noted);
every one also met them in the all-together shots wherever those passed.

| Layer (Classic owner name) | Port | Low status | Alone, maps |
|---|---|---|---|
| `world.sky` | P5a | ported (not the planet below the horizon from high up) | all four |
| `frame.globals` | P1 | ported (no drawables) | n/a |
| `world.terrain`, `world.patch`, `world.detail`, `world.tiles.group`, `farfield` | P1 | ported | all four |
| `world.layout.group` | P3 | partly: ground, streets, pavements, cliff chunks; not walls, railways, portals | all four (Lauterbrunnen after the cliff-group spec fix) |
| `world.towns.city`, `.far`, `.sky`, `.furn`, `farCity` | P2, P2b | partly: no relief, signs, destruction, interiors (Medium up anyway) | all four; `world.towns.city` fails only at the NYC cruise pose (open fault 4) |
| `world.water` | P5b | ported (with shore, layout water, lakes) | all four |
| `world.clouds.mesh`, `world.deck` | P5b | ported (not the from-space height fog above ~6 km) | all four |
| `world.rain`, `world.snow`, `world.streams.group`, `world.falls.group` | P5b | ported | all four (rain and snow not visible in clear weather: shots compare empty) |
| `world.flora.group`, `canopy` | P4 | ported at Low; impostor sets split under the core's 32,767 (fault 1, fixed) | nyc, Lauterbrunnen, canyon (noon, flora set after the fix); islands |
| `F.ac.root` | P6, P6b | partly: no cabin night lamps, landing-light beams, fighter HUD | all four |
| `F.ac.crew`, `walker`, `world.crowd.group`, `world.crowd.fallers` | P7, P7b | ported (walker not in the sweep: needs the player out) | all four (crew, crowd, fallers) |
| `traffic.cars`, `traffic.signals` | P8 | ported; draws far more than Classic (Draws) | all four |
| `airport.ground`, `airport.lights`, `world.papi`, `world.rabbit` | P8 | ported (the canyon death blamed on `airport.ground` was flora's: fault 2, fixed) | all four |
| `world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`, `world.airfield.signs`, `airport.nameBoard`, `airport.fence` | P8b | ported (not the landside road) | nyc, islands, Lauterbrunnen |
| `traffic.birds`, `traffic.boats`, `traffic.balloons`, `traffic.pattern`, `traffic.heli` | P8b | ported; their pin throws where there are no boats (open fault 3) | nyc, islands (pinned); unpinned elsewhere |
| `dev.grid` | T1 | development aid (not in the sweep) | |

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

Classic owners seen at a sweep pose with no New layer and no part spec (`sweep.json` `per_map.*.unported`), so New draws
nothing for them at Low:

| Owner | What | Maps |
|---|---|---|
| `world.roadGroup` | the road network's own meshes (bridges and viaducts, tunnels, street lamps: P3's remainder) | all |
| `world.towns.group` (the parts no layer names) | landmarks, rails and the rest beside the city's buildings (P2 parts) | all |
| `world.layout.cliffGroup`, `world.layout.group` (walls, rails, portals) | retaining walls, railways, tunnel portals (layout.md) | all |
| `world.destruct.group` | destruction effects and debris (P9) | all |
| `F.sonic.plasma`, `F.sonic.ringWarm`, `F.sonic.vapour` | sonic and heat effects (P9) | all |
| `world.space.sheet` | the planet from high up (space.js) | all |
| `world.pad.group` | the rocket launch complex | all |
| `world.marina.group`, `waterPark`, `stuntPark`, `evelJump`, `evelJump-chute` | marina, water park, stunt sites (P8's list) | as present |
| `airport.road` | the airport's landside road | nyc, canyon, Lauterbrunnen |
| `misc_Mesh`, `misc_Object3D` | unnamed top-level owners: name them (LAYERS.md "Names") before porting | all |
| `world.deck2`, `world.shoreWater`, `traffic.vehicles`, `F.traffic.group` | listed but drawn: by `world.deck`, `world.water` and the traffic and air/water layers (parts) | all |

Also unported, not separate owners: the landing-light beams, cabin night lamps and the fighter's HUD (vehicle.md),
the astronaut's transparent slots if any remain (people.md), the from-space fog of clouds and decks, Medium and above.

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

## Open faults (for someone to fix)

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
6. **Per-frame JavaScript left** (Per-frame cost, above): `world.towns.city`'s own frustum test of every drawable
   (0.43-0.50 ms on the Mac), `traffic.cars` re-sending every record every frame (19 KB), the vehicle's whole part
   table on any moved part (9 KB), `terrainParams` per tile per frame, the flora wind clock per instance.
7. **The noise floor itself is fragile across launches when the plan differs**: a Classic launch that shot fewer
   poses before a pose reached another state there (95 of 255 apart at the NYC street pose at sunset: near buildings
   not built). `parity_all.py`'s noise launch now repeats side a's full plan for every pose with a failure.
