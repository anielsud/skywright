# The rest of the airport, parked planes, air and water traffic: port notes (#642 P8b)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide); continues [`traffic-airports.md`](traffic-airports.md).
Layers: [`airportArea.js`](../airportArea.js) (`world.airportLOD`, `world.radar`, `world.beacon`, `world.sock`,
`world.airfield.signs`, `airport.nameBoard`, `airport.fence`) and [`airWater.js`](../airWater.js) (`traffic.birds`,
`traffic.boats`, `traffic.pattern`, `traffic.heli`). Parity needs:
[`tools/test/parity_layers/airport_area.py`](../../../../tools/test/parity_layers/airport_area.py),
[`air_water.py`](../../../../tools/test/parity_layers/air_water.py). No existing `src/` file outside `src/gfx/layers/` is
edited.

**The airport is set up and drawn in C++ whole** ([`kern/airside.h`](../../../../kern/airside.h)): `apBuild` makes an `Airport` (`kern/airport.h`) and keeps it, and
its layers take their meshes, looks and pictures (`kern/airpaint.h`) from that in the one call that makes a place's layers. The page
only says which layers there are (`airside` in [`airport.js`](../airport.js)). What is still handed over is the parked planes' near form (`world.parked`),
which wears vehicles' paint. The pictures' lettering is the displays' own (`kern/ink.h`), so nothing waits for a font.

**The rest is decided and drawn in C++ too** ([`kern/things.h`](../../../../kern/things.h), a struct `Things` a layer; the page's side is
[`src/thingsK.js`](../../../thingsK.js), and each layer file only says what it is made of). The page hands over the meshes once, each with the
material it wears, and then a frame's camera, light and clock; a material is read once a frame however many things wear it (a `skin`), and
what differs from the last frame's goes to each that does. The suite `thingsk` compares it with the JavaScript it was (`tools/test/ref/airlayers/`).

## Which pattern where

- **The terminal area is one Builder mesh** (`kern/airport.h`: hangars, terminal, tower, fuel farm, car park, mast
  poles, the ground equipment round the stands from tools/models/airport.mjs, the fence posts), drawn with the town building
  material. So the shell is ONE drawable, its far form ('airport far', AIRPORT_FAR 2500 m) another, as in Classic. The
  ground equipment needs nothing of its own.
- **Which form is drawn** (the terminal area's near and far, the parked planes' stand-ins within the near one) is worked out in
  `kern/airfield.h` from the camera; an item has the forms it is in (`Item.form`). The pattern plane's and the helicopter's: `kern/movers.h`.
- **The parked planes** (parkedBatch.js: one Bundle (bundle.js) per shared material; static): a batch's paint is baked onto the lean
  programs by the compiled code (`kern/build/coats.h`, as the player's vehicle), what they can't draw left to `vehicle_low`. Each plane has a
  row of ONE table of places, written once, and is a piece culled by its own box; a see-through batch is drawn whole, in its place among
  the rest (pieces are only for what isn't sorted).
- **Small things** (radar, beacon, windsock and its pole, sign mesh, name board, fence): one drawable each. The radar and the sock are
  turned and the beacon coloured in the module, sent only when they change (past 6 km, where turning is under a pixel, not at all).
- **Birds and sails**: a shape drawn many times (`Things::many`), its records an `Out` of the module's (`kern/traffic.h`), sent when its number
  has moved on. **The boats, the pattern plane and the helicopter** are moved in `kern/movers.h`. The boats are one drawing with a table of
  places, a row a boat, sent when one moved; thinned past a distance by the nearest. The other two are a `Rig` each, an item a piece,
  stored finished (`assets/traffic/rigs.bin.gz`: meshes, paints and lamps, written by `tools/traffic/rigs.mjs`, opened by `kern/rigs.h`; the suite
  `rigfile` says when it is out of date).
- **Programs**, chosen by the material: the town building material -> `building_low_ddn`; plain MeshStandard /
  MeshBasic (only the shared fog hook) -> `inst_std_low` (`_mask`, `_blend`); anything else (MeshPhysical, bump or
  roughness maps, shader hooks) -> a vehicle's paint (`ThingsK.paint`: the lean programs, `vehicle_low*` for the rest).
- **Lamps** (navLights.js, the pattern plane's and the helicopter's): as vehicle.js draws the player's (one points
  mesh, `vehicle_lamp_low`, their numbers put in the frame's by the layer: `airWater.js`).

## Materials

- **`building_low_ddn`** (new output of the owned `building_low.mat`): `BLDG_NO_GLASS`. The airport's material is
  buildingMaterial with `glass: false` (program `bldg6l2`); the city's is glass. Only the coated curtain-wall block
  differs; the source change is one `#if` round it, so the city's four outputs are the same programs.
  World.js never gives the airport's meshes the solid twin (useSolid runs on the towns only), so the cut-out
  variant (alpha test 0.5, tData) is the right one. The atlas (`mat._A`: map, data, avg) goes through the flight's
  kit, uploaded once and again when repainted.
- Reused unchanged: `inst_std_low` (+ `_mask`, `_blend`), `vehicle_low` (+ `_a`, `_blend`), `vehicle_lamp_low`.

## Traps

- **One table's `placed`.** What says the boats have moved is a count, not a flag cleared by who reads it first: two readers and the second's
  table stood still.
- **The World's module goes before its layers do** (`World.dispose`): what is drawn from it is let go first (`WorldK.ends`), and made again if
  the module is (`thingsK.js inFlight`).
- **A vehicle's paints are told of before anything is made** (`ThingsK.paint` before `make`): reading a palette takes the room things are put in.
- **Classic names.** `World.airfield.signs` is named `world.airfield.signs` by gpuBench.js ownerLabels (not by its
  `.name`); the name board, the windsock's pole and the fence are unnamed or spaced: the parity prep names them.
## Not ported (Classic unchanged; New mode draws nothing for these yet)

- **The landside road**: ported since (#642 world rest, `airport.road` in roads.js, [world-rest.md](world-rest.md)): the
  lean tarmac output with an empty layout window (Classic's is not clipped by the layout).
- **Landing-light beams** (navLights.js, ShaderMaterial, additive, night only) of the pattern plane and helicopter:
  as for the player's vehicle (vehicle.md). At dusk the pattern plane's beam is a large soft cone in Classic: that
  comparison fails on it.
