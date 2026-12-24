# The rest of the airport, parked planes, air and water traffic: port notes (#642 P8b)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide); continues [`traffic-airports.md`](traffic-airports.md).
Layers: [`airportArea.js`](../airportArea.js) (`world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`,
`world.airfield.signs`, `airport.nameBoard`, `airport.fence`) and [`airWater.js`](../airWater.js) (`traffic.birds`,
`traffic.boats`, `traffic.pattern`, `traffic.heli`). Parity needs:
[`tools/test/parity_layers/airport_area.py`](../../../../tools/test/parity_layers/airport_area.py),
[`air_water.py`](../../../../tools/test/parity_layers/air_water.py). No existing `src/` file outside `src/gfx/layers/` is
edited; `vehicle.js` and `quats.js`, `wallPics.js` (layers) only export helpers they already had.

## Which pattern where

- **The terminal area is one Builder mesh** (world.js buildAirport: hangars, terminal, tower, fuel farm, car park, mast
  poles, the ground equipment round the stands from tools/models/airport.mjs, the fence posts), drawn with the town building
  material. So the shell is ONE drawable, its far form ('airport far', AIRPORT_FAR 2500 m) another, as in Classic. The
  ground equipment needs nothing of its own.
- **Which form is drawn** (the terminal area's near and far, the parked planes' stand-ins within the near one) is worked out in
  the game's module (`kern/airfield.h`, `src/airfieldK.js`) from the camera, and every drawable's visibility sent when it changes. The
  pattern plane's and the helicopter's: `kern/movers.h`.
- **The parked planes** (parkedBatch.js: one Bundle (bundle.js) per shared material, plain meshes for the rest; static) use
  vehicle.js's harvest of the plane materials (liveries, relief, grime, decals, canopy glass) and `vehicle_low`, the
  player-vehicle pattern: per three object ONE core mesh holding each instance's vertices tagged with its row, ONE
  drawable, and ONE part table for all of them (a world matrix per instance), written once. Each mesh's box is the box
  of its instances, so the core culls it. 26 drawables for six planes at NYC (Classic: 26 objects, the batches multi-draw).
- **Small things** (radar, beacon, windsock and its pole, sign mesh, name board, fence): one drawable each. The radar's
  and the sock's matrices and the beacon's colour come from the module as finished records, only when they change (and, past
  6 km, where their turning is under a pixel, not at all); the material's values through the kit (the signs' and board's night glow).
- **Birds and sails** (InstancedMesh): one instanced drawable each (`Inst` from traffic.js), the records each frame
  the instance matrix moved. **Boats, the pattern plane and the helicopter** are moved in C++
  (`kern/movers.h`, `src/moversK.js`). The boats: vehicle_low with a part table, a matrix a boat, written by the module and sent when one
  moved. The other two are a `Rig` each: the layer hands over its pieces once (where each sits, what it spins with, in which form it's
  drawn) and gets every piece's matrix a frame and whether the far form is on. Anything else made of moving pieces can use it.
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
  planes' stand-in prisms over them). So whatever tracks what it sent says all of it again when
  the layer itself is hidden or shown (`shown.js`; the module's `again`).
- **Classic names.** `World.airfield.signs` is named `world.airfield.signs` by gpuBench.js ownerLabels (not by its
  `.name`); the name board, the windsock's pole and the fence are unnamed or spaced: the parity prep names them.
## Not ported (Classic unchanged; New mode draws nothing for these yet)

- **The landside road**: ported since (#642 world rest, `airport.road` in roads.js, [world-rest.md](world-rest.md)): the
  lean tarmac output with an empty layout window (Classic's is not clipped by the layout).
- **Landing-light beams** (navLights.js, ShaderMaterial, additive, night only) of the pattern plane and helicopter:
  as for the player's vehicle (vehicle.md). At dusk the pattern plane's beam is a large soft cone in Classic: that
  comparison fails on it.
