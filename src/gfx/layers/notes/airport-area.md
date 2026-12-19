# The rest of the airport, parked planes, air and water traffic: port notes (#642 P8b)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide); continues [`traffic-airports.md`](traffic-airports.md).
Layers: [`airportArea.js`](../airportArea.js) (`world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`,
`world.airfield.signs`, `airport.nameBoard`, `airport.fence`) and [`airWater.js`](../airWater.js) (`traffic.birds`,
`traffic.boats`, `traffic.balloons`, `traffic.pattern`, `traffic.heli`). Parity needs:
[`tools/test/parity_layers/airport_area.py`](../../../../tools/test/parity_layers/airport_area.py),
[`air_water.py`](../../../../tools/test/parity_layers/air_water.py). No existing `src/` file outside `src/gfx/layers/` is
edited; `vehicle.js` and `buildings.js` (layers) only export helpers they already had.

## Which pattern where

- **The terminal area is one Builder mesh** (world.js buildAirport: hangars, terminal, tower, fuel farm, car park, mast
  poles, the ground equipment round the stands from airportGSE.js, the fence posts), drawn with the town building
  material. So the shell is ONE drawable, its far form ('airport far', AIRPORT_FAR 2500 m) another, as in Classic. The
  ground equipment needs nothing of its own.
- **The FarLOD switches** (World.airportLOD, World.parkedLOD inside its near group, the pattern plane's and the
  helicopter's) are made by the layers' `update` calling `FarLOD.update(camera)`, as three's renderer did for each
  visible LOD, then each drawable's visibility follows its objects' (`near.visible`, `far.visible`). One distance a LOD
  a frame. The game's own state stays right in New mode (`isFar`).
- **The parked planes** (parkedBatch.js: one BatchedMesh per shared material, plain meshes for the rest; static) use
  vehicle.js's harvest of the plane materials (liveries, relief, grime, decals, canopy glass) and `vehicle_low`, the
  player-vehicle pattern: per three object ONE core mesh holding each instance's vertices tagged with its row, ONE
  drawable, and ONE part table for all of them (a world matrix per instance), written once. Each mesh's box is the box
  of its instances, so the core culls it. 26 drawables for six planes at NYC (Classic: 26 objects, the batches multi-draw).
- **Small things** (radar, beacon, windsock and its pole, sign mesh, name board, fence): one drawable each; the
  transform sent when the object's matrixWorld moved (the radar turns, the sock follows the wind), the material's
  values through the kit (sent when they change: the beacon's flash, the signs' and board's night glow).
- **Birds and sails** (InstancedMesh): one instanced drawable each (`Inst` from traffic.js), the records each frame
  the instance matrix moved. **Boats** (one BatchedMesh, M.paint with vertex colours): vehicle_low with a part table,
  re-sent when a boat moved (8 rows). **Balloons, pattern plane, helicopter**: every mesh under each root a drawable,
  as `mergeByMaterial` left them (one per material).
- **Programs**, chosen by the material: the town building material -> `building_low_ddn`; plain MeshStandard /
  MeshBasic (only the shared fog hook) -> `inst_std_low` (`_mask`, `_blend`); anything else (MeshPhysical, bump or
  roughness maps, shader hooks) -> vehicle.js's harvest (`vehicle_low_a`, `vehicle_low_blend`, `vehicle_low`).
- **Lamps** (navLights.js, the pattern plane's and the helicopter's): as vehicle.js draws the player's (one points
  mesh, `vehicle_lamp_low`, the Points' draw-time `onBeforeRender` tick called from `update`).

## Materials

- **`building_low_ddn`** (new output of the owned `building_low.mat`): `BLDG_NO_GLASS`. The airport's material is
  buildingMaterial with `glass: false` (program `bldg6l2`); the city's is glass. Only the coated curtain-wall block
  differs; the source change is one `#if` round it, so the city's four outputs are the same programs.
  World.js never gives the airport's meshes the solid twin (useSolid runs on the towns only), so the cut-out
  variant (alpha test 0.5, tData) is the right one. The atlas (`mat._A`: map, data, avg) goes through the flight's
  kit, uploaded once and again when repainted.
- Reused unchanged: `inst_std_low` (+ `_mask`, `_blend`), `vehicle_low` (+ `_a`, `_blend`), `vehicle_lamp_low`.

## Traps

- **Visibility after `Layers.show`.** `show(id)` sets every drawable of a layer at once. A layer that tracks what it
  sent and sends only changes then shows both near and far forms (the first parked-plane comparison showed the
  planes' stand-in prisms over them). These layers send their drawables' visibility every frame (4 bytes each).
- **Classic names.** `World.airfield.signs` is named `world.airfield.signs` by gpuBench.js ownerLabels (not by its
  `.name`); the name board, the windsock's pole and the fence are unnamed or spaced: the parity prep names them.
- **Balloons are black in Classic.** `mergeByMaterial` drops the envelope's colour attribute and three reads a missing
  attribute as black. The port matches it (a zero colour buffer where the material wants vertex colours and the
  geometry has none). No location sets `loc.balloons` today; the parity shot builds them to compare them.
- **Moving traffic in a paused shot**: the parity shot puts flocks, boats, balloons, the pattern plane and the
  helicopter in fixed states with traffic.js's own update functions (Math.random seeded, performance.now fixed while
  they run), fixes the lamps' clock (as vehicle.py), and aims the camera at the subject the pose names
  (`at = [1000 + k, distance]`).

## Not ported (Classic unchanged; New mode draws nothing for these yet)

- **The landside road** (airportGround.js 'landside road'): roadSurface.js `tarmacMaterial` without `lean`, program
  `tarmac4-us`. `street_low_tarmac` is the lean program with the layout cut; this needs a non-lean tarmac variant.
- **Landing-light beams** (navLights.js, ShaderMaterial, additive, night only) of the pattern plane and helicopter:
  as for the player's vehicle (vehicle.md). At dusk the pattern plane's beam is a large soft cone in Classic: that
  comparison fails on it.
