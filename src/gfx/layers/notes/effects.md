# The flight's effects and destruction (P9): what the next ports should know

Layers: [`fx.js`](../fx.js) (`fx`: the particles, a boat's wake and a rocket's streaks (`kern/trails.h`), the vapour cones, plasma and boom rings of everyone's vehicles (`kern/sonic.h`): one layer, drawn whole by `kern/effects.h` in one call a frame; the measurements below name its two pools `fx.smoke` and `fx.fire`, which were a layer each), [`destruct.js`](../destruct.js) (`world.destruct.group`), [`hud.js`](../hud.js) (`F.hud`), [`lights.js`](../lights.js) (`F.nav`),
and the break-up pieces and additive flames in [`vehicleShow.js`](../vehicleShow.js) (`F.ac.root`). `destruct.js` and `lights.js` hand their shapes to C++ once
(`kern/things.h debris`, `kern/nightlamps.h`), which decides and draws the rest; the suite `structk` runs both beside the JavaScript they were. Materials:
`gfx/materials/fx_low.mat` (`fx_smoke_low`, `fx_fire_low`), `cavity_low.mat`, `sonic_low.mat` (`sonic_shell_low`,
`sonic_plasma_low`, `sonic_ring_low`), `landing_low.mat` (`landing_beam_low`, `landing_pool_low`), `hud_low.mat`, `trail_low.mat`
(`trail_blend_low`, `trail_add_low`), and
`vehicle_low_add_l0` (a new output of `vehicle_low.mat`).

## What Classic adds to the scene, and how New draws it

Enumerated by snapshotting every scene owner's renderables (type, material, blending, instances) before and during a
crash into a building, a crash on the ground, a water landing, a supersonic pass, an afterburner climb and a night
landing (NYC, Low, Viper). At Low the explosion flash light is off (effects.js `flash`), the heat shimmer is a
post-processing pass (none at Low), and there are no contrails or wingtip vortices in the game (the airshow smoke and the
transonic condensation are smoke-pool particles).

| Effect | Classic | New |
|---|---|---|
| smoke, dust, spray, splashes, condensation, tyre smoke, feathers, leaves (effects.js smoke pool) | one Billboards mesh, 3,000 instances, straight alpha, renderOrder 2; every live particle moved, sized and faded in JS every frame (gone: each start is written once, by `kern/fx.h`) | `fx.smoke`: one instanced drawable over a ring of 3,000 spawn records (5 texels); motion, size, spin and fade in the vertex stage from the pool's clock; `fx_smoke_low` (37 fragment instructions, 1 texture read, no branch; fog per vertex) |
| fire, sparks, glints, the explosion's fireball (fire pool) | the same, 1,500, additive, renderOrder 3 | `fx.fire`, `fx_fire_low` (24 instructions) |
| building debris chunks, rubble mounds (destruction.js) | InstancedMesh x 2 of the building material (Low: 110 chunks, 24 mounds), per-instance facade cell and colour; simulated in JS (now `kern/wreck.h`, on the ground in its own memory) | records `kern/wreck.h` writes, sent when something moved, of `inst_std_low`, no facade texture. A chunk (#642 looks rest): its five wall faces and its window face take the colours of the bits of its cell Classic's chunk shows (chunkGeo's uv rects against WINDOW_RECTS: the wall colour, cellAverages row 0, times the building's colour, mixed with C.GLASS's pane colour by how much of the bit is window), a shade per face (vertex colours), a shade per chunk (its random atl.y); the window face of a windowed cell glossy (roughness 0.18: the sky's glint), the walls roughness 0.6: three instanced drawables over one mesh (whole and matte for a cell without a window; walls and window face for one with). A mound: one colour, the wall colour darkened by its windows |
| glass shards | InstancedMesh, MeshStandardMaterial, instanceColor, 50 | `inst_std_low`, instance colours |
| scorch marks | InstancedMesh of a canvas-textured plane, transparent, polygon offset, 48 | `inst_std_low_blend` |
| burnt cavities behind holes | InstancedMesh of a BackSide sphere, clipped per pixel to the building's box, embers (onBeforeCompile), 48 | `cavity_low` (its own program: the clip is a discard every pixel it draws needs) |
| a tall tower's toppling top | a Mesh of the town building material per falling top (at most 3) | `building_low_ddn` (`things.h top`), its transform per frame. Until #642 looks rest a New city's tower never toppled: destruction.js topple() wanted the city's three material, which New mode's city does not make (realCity.js core: `mat` null), so the top was cut off and vanished with no falling piece; now it takes the debris' building material (the same atlas) there |
| the damaged wall | building_low_dd's carving | already the buildings layer's (not this port) |
| vehicle break-up (aircraft.js Debris) | each broken part's meshes in a Group in the scene (14 groups for a fighter) | vehicle.js: a piece that is still its batch entry's geometry is drawn from the batch's own mesh, its index range, with a material instance whose part table is all identity (no vertex laid out again: laying out a fighter's 160k vertices took 64 ms on the Mac, a hitch at the crash); a dented piece is laid out again, at most 2 every 8 frames |
| engine flames, flame cores, shock diamonds | MeshBasicMaterial, AdditiveBlending, in the vehicle's tree | were drawn by vehicle.js as straight alpha; now `vehicle_low_add_l0` (Filament's add) |
| vapour cone, plasma sheath | a lathe mesh each, ShaderMaterial (value noise, rim), normal / additive | `sonic_shell_low`, `sonic_plasma_low`; transform and one parameter block while shown |
| the boom's shock rings | two RingGeometry meshes made per boom, 1.6 s | `sonic_ring_low`: a drawable a ring that shows, over one mesh |
| landing-light beams | a cone mesh per landing lamp, ShaderMaterial, additive, tone mapped | `landing_beam_low` |
| the landing light's pool on the ground | a SpotLight in every lit program after dark | a VISUAL TRADE: one decal on the ground under the spot's cone (`landing_pool_low`, added: the spot's light on a ground of albedo 0.12, per pixel cone, falloff and N.L, tone mapped); it lights only the ground, not walls or vehicles. Kept (#642 looks rest): a spot cone per vertex (position, direction, cone and colour in three global slots, cone x N.L x falloff added to the diffuse) costs +32 vertex instructions in `struct_low` (428 -> 460, +7.5%), as much in each of the ground, road and facade programs, in every vertex of the frame by day too (no dormant branch, but no free skip either), and the walls are quads tens of metres across: a pool evaluated at their corners does not show |
| the fighter's HUD (liveHud.js collimatedHud) | a ShaderMaterial on the combiner glass; from the cockpit drawn after the scene (renderHudOverlay) | `F.hud` ([`hud.js`](../hud.js), `hud_low`), drawn by C++ (`kern/hud.h` Hud): the page says once a frame where the glass is, whether it is watched from the cockpit, and what the aircraft says (north, where the velocity points, its wheels); the heading, pitch, bank, eye and marker are worked out there and only what changed is sent. The ladder and tape R8 textures once; of the numbers' canvas (liveHud.js, the one thing left to the page: its letters) the fields that changed. From the cockpit in the overlay channel, the depth test off, the overlay's values |
| a boat's wake (boatFX.js) | one ribbon Mesh rebuilt every frame (MeshBasicMaterial, vertex colours, transparent, polygon offset) | `fx`, `trail_blend_low` (`kern/trails.h` Wake): the used vertices sent when it has been stepped (up to ~27 KB a frame) |
| the rocket mode's speed streaks (streaks.js) | 80 additive 1-px LineSegments round the camera | `fx`, `trail_add_low` (`kern/trails.h` Rush), 1-px lines as Classic's |

Everything the snapshots found Classic adding in these flights is drawn (the toppling top is ported but was seen only in a
Classic run: the random hits of the New runs pancaked). Not drawn at Low in either renderer: the explosion flash light and
the heat shimmer.

## Lessons

- **A straight-alpha colour over 1 must be clamped before premultiplying.** GL clamps a fragment's colour to the
  framebuffer's range before it blends, so Classic's NormalBlending of a colour of 1.3 is 1.0 x a; a premultiplied
  output of 1.3 x a is brighter (the vapour cone and the condensation puffs: the clouds' lit colour is (1.2, 1.35, 1.56)).
- **Pixels are the cost, so the sprite is an octagon**: the puff and glow textures are round, the quad's corners alpha 0;
  the octagon round the inscribed circle shades 17% fewer fragments for the same picture (8 vertices instead of 4).
  Classic discards fragments under alpha 0.003; New has no discard (a dormant branch), so `fragcount.py` counts the
  transparent fragments New shades and Classic discards; both run the shader on them.
- **Per-frame JS when nothing happens**: one comparison per pool and per sonic / lamp drawable (`P.t < P.end`, `shown`):
  under 0.01 ms a layer (p50 at 4x throttle). When a lot happens, a frame sends only that frame's new spawns (a crash
  into a building: 1,383 smoke and 718 fire records over 6 s, about 30 per frame, 2.4 KB).
- **Warm draws**: every effect drawable is shown for 4 drawn frames from create with nothing visible (a dead record, a
  parked instance, a zero-size transform), so its program is linked behind the loading screen. The break-up pieces use the
  vehicle's own programs; the debris pools use `inst_std_low` (the traffic's).
- **Order**: every blended effect draws in the transparent channel with a global blend order of twice its renderOrder
  (Classic sorts transparent draws by renderOrder first): pool decal 0, smoke 4, clouds 5, fire 6, sonic 4-6, beams 8.

- **A one-letter material parameter can kill the core** (CONVENTIONS.md, matc traps): `hud_low`'s `m` became `eat3` in the
  generated uniform block; the driver refused the shader and Filament aborted at the first draw. Bisecting by hiding the
  drawable, then swapping its material, then compiling the generated GLSL in a plain WebGL page found it in minutes.
- **The HUD from the cockpit, Classic in headless Chrome**: in the comparison shots Classic drew the combiner glass but no
  symbology. The cause (#642 looks rest): liveHud.js draws the overlay only while the HUD mesh was seen within 300 ms
  (`OV.t`); a paused flight on a slow headless page drew its frames further apart. Shot from a running flight (the vehicle
  held, ~30 frames, then paused and shot at once) Classic draws it: the same symbology, values and places as New. What
  differs: Classic's strokes are bolder (about 40% more bright-green pixels over the glass), New's dark halo round them a
  little stronger, and Classic shows a faint outline of the dynamic field's rectangle (left and bottom edges) that New
  does not; the cause of the weight is not isolated (same textures, filters, anisotropy cap 2, and overlay values).

## Measured (M1 Pro, Chrome, 1280 x 720, Low, NYC, Viper; CPU throttle 4x)

A crash into a 62 m building at 250 m/s (it collapses, two neighbours knocked; 14 break-up pieces), the 6 s after
impact, against the same flight held with nothing happening (`cost.js`, frame JS and draw part from main.js's fstat):

| | Classic held | Classic crash | New held | New crash |
|---|---|---|---|---|
| frame JS p50 / p90 / max ms | 28.6 / 31.1 / 39.7 | 31.4 / 35.4 / 49.6 | 19.1 / 21.1 / 27.2 | 16.7 / 19.5 / 36.7 |
| draw part p50 / p90 / max ms | 14.3 / 15.9 / 19.0 | 17.8 / 20.5 / 27.4 | 13.8 / 14.7 / 19.3 | 13.8 / 14.8 / 27.1 |
| core `sg_frame` CPU p50 / max ms | | | 7.6 / 8.5 | 7.7 / 13.4 |
| draws p50 | 344 | 448 | 568 | 596 |

The effect layers' update: `fx.smoke` / `fx.fire` 0.01 ms p50 (0.8 max: the first frame of a burst), `world.destruct.group`
0.02 / 0.26 / 0.87, `F.ac.root` 0.8 / 1.2 / 13.5 (13.5: the frame the 83 pieces are made: material instances and
drawables; before the batch-mesh reuse it was 85 ms).

Shaded fragments per screen pixel the effects add (`tools/gfx/fragcount.js`: everything minus the same frame with the
effect owners hidden), 1280 x 633 canvas:

| moment | Classic | New |
|---|---|---|
| the building collapse 3 s on, from the avenue ~100 m off | +0.055 (343 -> 391 draws: +6 effect draws) | +0.085 (+5) |
| the ground crash 1.4 s on, camera 25 m from the fireball (two runs) | +2.7, +2.1 (32-deep at 3-5% of pixels) | +2.8, +2.5 (32-deep at 3-4%) |
| the supersonic boom 0.1 s on (chase camera: the rings and the condensation burst) | +0.72 (+8 draws) | +0.64 (+3) |
- **Classic's billboards face the camera of the last `updateCamera`** (`billboard.js` `camRight` / `camUp`, set by
  `effects.update` each frame in play). A tool that holds the flight and then moves the camera sees Classic's smoke and
  fire edge-on (thin streaks, or nothing); New's face the camera of the frame. `readiness.py` `R.look` refreshes them
  (#642 low finish); the airshow smoke is the same puffs in both renderers.
- **A peer's boom needs a peer that crosses Mach 1**: `SonicFX` arms below Mach 0.95 and booms on the way through 1; a
  peer that appears already supersonic gets the cone (band 0.86 to 1.16 round Mach 1) but no boom. `readiness.py`
  `R.peerM` drives a peer through Mach 1 by the game's own receive path.
