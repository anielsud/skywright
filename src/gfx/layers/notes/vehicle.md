# The player's vehicle (P6): what the next ports should know

Layer [`vehicle.js`](../vehicle.js) (`F.ac.root`), materials `gfx/materials/vehicle_low.mat` (outputs `vehicle_low`,
`vehicle_low_blend`, and `vehicle_low_a`, the measurement's option a) and `vehicle_lamp_low.mat`. Parity pins:
[`tools/test/parity_layers/vehicle.py`](../../../../tools/test/parity_layers/vehicle.py).

- **The choke point is acBatch.js.** The part tree, its metadata, picking and physics stay three objects. The layer reads
  each `BatchedMesh` acBatch.js made (its geometry, its per-instance matrices, its instance visibility) and nothing else
  of the tree, except meshes acBatch.js leaves out (below). No edit to any existing `src/` file.
- **Batching: one mesh per batch, a part table.** Every part's copy of its geometry carries its row (CUSTOM0.w); the
  vertex stage reads that row's matrix (4 texels, RGBA32F, one table for the whole vehicle) and the drawable's transform
  is the vehicle root's. Measured on this Mac (M1 Pro, Chrome, Kestrel: 100 parts in 18 batches, load average 40-60
  from other agents, so indicative): option b 22 draws, core frame CPU 0.37 ms, 6.4 KB of part table a frame; option a
  (one drawable per part, `VEH.mode = 'a'`) 101 draws, 0.39-0.40 ms, 100 transforms (6.8 KB). The Mac hides GL draw cost;
  on the tablet each draw is the expensive part (#474: ~7-20 µs a draw, ~60 µs a program switch at 4x throttle), so b's
  80 fewer draws are worth ~1-2 ms there against one 6.4 KB texture upload. Chosen: b.
- **Materials from the three material, once.** `harvest()` runs the material's `onBeforeCompile` chain on three's own
  physical (or basic) shader text: the uniform objects it attaches are the live ones (FOG, the heat uniforms, CABIN, the
  livery's tables), and the patched text says which patches are present. One program per blend mode; the combination is
  feature flags in parameters. A hook with uniforms the layer doesn't know is reported once (console.warn).
- **Draw-time hooks.** three ran `material.onBeforeRender` (planeMaterials.js `tickFx`: the lights' clock and night)
  and the lamps' `onBeforeRender` (navLights.js `tick`) while drawing; the layer calls them in its update, with a stub
  renderer (canvas size, pixel ratio).
- **Meshes acBatch.js leaves out are drawn one by one** (their own matrixWorld): clipped gear struts (clipping planes are
  NOT ported: drawn unclipped), rotor and propeller discs, and every mesh a damage or swap evicts. Crew are out (their
  own port), as are three ShaderMaterials (the landing-light beams, night only) and debris (`Debris` takes broken parts
  out of the root: another owner).
- **A Classic quirk matched on purpose:** acBatch.js merges livery parts whose geometry has no `livPos`; three then
  reads GL's default (0, 0, 0) for it and those parts show no livery (the Kestrel's fuselage stripe is missing in
  Classic). The port reads zeros there too; drawing `position` instead shows the stripe. Worth a look in Classic.
- **Frame-wide values** are still per material instance (`liteFog.js` and the light / envLite parameters), about 20 KB of
  the layer's ~26 KB packet a frame. Moving to the global slots (`include/globals.glsl`, `SG_GLOBALS 1`) is the next step.
- **Not ported:** the cabin's night lamps (`CABIN_LAMP`), clipping planes, the beams, sheen / transmission / normal maps
  (none on vehicle parts at Low), Medium and above (shadows, the reflection environment: Filament's own, #642 decision 1).
