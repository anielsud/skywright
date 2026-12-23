# Traffic and airports port notes (#642 P8)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). Layers: [`traffic.js`](../traffic.js) (`traffic.cars`,
`traffic.signals`) and [`airport.js`](../airport.js) (`airport.ground`, `airport.lights`, `world.papi`, `world.rabbit`).
Materials: `gfx/materials/inst_std_low.mat` (outputs `inst_std_low`, `_mask`, `_blend`) and `lamp_pts_low.mat`. Parity
needs: [`tools/test/parity_layers/traffic.py`](../../../../tools/test/parity_layers/traffic.py),
[`airport.py`](../../../../tools/test/parity_layers/airport.py). No existing `src/` file is edited.

## Which pattern where

- **The traffic batch (vehicles.js's BatchedMesh): the core's instancing, one instanced drawable per model geometry.**
  A BatchedMesh lets any slot hold any geometry, and vehicles.js re-deals slots every frame (a car's level of detail,
  wheels on and off, parked cars dealt by distance). A per-vertex part index (the player-vehicle pattern) would need the
  mesh rewritten whenever a slot changes geometry, so it does not fit. Instead: ONE core mesh holds the batch's own
  vertex and index buffers (every level of detail of every model, uploaded once), and each geometry is a drawable over
  its index range with an instance table (3 matrix rows + paint colour, 64 bytes a car). Each frame the layer walks the
  batch's instance list (`_instanceInfo`, `_matricesTexture`, `_colorsTexture`: what vehicles.js wrote), groups the
  visible instances by geometry and sends each geometry's records, count and box. A geometry with no instance has
  count 0: no draw. Draws = the geometries in use (25-32 in Midtown at Low, against Classic's 1 multi-draw). A table
  grows by doubling (destroyed and made again: `Inst`).
- **Culling boxes** follow the traffic's own grain: the box of a geometry's instances this frame. vehicles.js picks the
  level of detail by distance (35 / 150 m at Low), so the near levels' boxes are a few blocks round the camera and the
  far level's the draw distance (1,200 m at Low, cars within 600 m in a city). No per-instance culling (Classic's batch
  culls per instance: Filament does not).
- **Blobs**: one instanced drawable (the InstancedMesh's matrices), blended, polygon offset (-2, -2) from the three
  material, blend order 0 (renderOrder -1: first of the blended draws). **Lights**: one points mesh; vehicles.js packs
  the lit slots first, so each frame only `drawRange.count` positions and colours are sent, and the draw range set.
- **Signals**: the core's instancing, one drawable each for poles, arms, heads and lamps. Which crossroads are near and the records
  are the module's (`kern/movers.h` Lights): all dealt again when the camera has moved 60 m, between only a changed head's three lamps.
- **The airfield's paint**: one drawable per decal plane (runway strips, shoulders, taxiway, connectors, apron, the
  shoulders and blast pads of airportGround.js), `inst_std_low` with one instance (an identity record) and the plane's
  matrixWorld; polygon offset (-1, -6 / -4) from the three material. The apron's night glow is its emissive map.
- **The airfield's lights**: one points mesh per three Points (runway, taxiway, approach and in-pavement lights, the
  airfield kit's fixtures, the floodlights, the rabbit, the PAPI), size and opacity from the three material when they change
  (the World switches them by night). No colour is ever sent again: the PAPI's mesh has its four lamps white and red and an index
  run for each count of white ones, the rabbit's has a run a row, and the module (`kern/airfield.h`) says which run is drawn.

## Materials

- **`inst_std_low`** (new): three's MeshStandardMaterial at Low (include/light_standard.glsl, envLite) and
  MeshBasicMaterial, instanced, frame-wide values from the global slots. What three compiled as separate programs (map
  or not, the traffic's paint mask, lit or not, tone mapped or not, vertex / instance colours) are parameters; the blend
  mode is the output (opaque, masked for three's alphaTest, transparent). 4 variables (fog T, fog I, normal, colour).
  `vehicle_low` was not reused: it reads a per-vertex part table (not an instance index), has no paint mask, and still
  takes the frame-wide values per instance; its shading is the same standard model (same includes' code).
- **`lamp_pts_low`** (new): three's PointsMaterial with a glow map, additive (three's SRC_ALPHA, ONE: rgb x alpha here),
  size in pixels or attenuated (size x drawing-buffer height / 2 / depth), the runway lights' distance dimming as a
  parameter. `vehicle_lamp_low` (navLights.js's own lamp program) is a different shading.

## Traps

- **Classic names.** The traffic's group is unnamed and too deep for gpuBench.js ownerLabels (F.traffic.vehicles.group):
  the parity prep names it `traffic.vehicles`. The airfield's planes and points are unnamed direct children of the World
  group: the prep names the ones `airportParts` picks. The PAPI and the rabbit ARE World properties, so Classic already
  calls them `world.papi` / `world.rabbit`: a name set by the prep is ignored for them, hence layers of their own (the
  first comparison hid them in Classic and drew them in New).
- **Moving traffic in a paused shot.** The two launches reach a pose after different frame counts, so the traffic and
  the signals' clock differ. The prep makes the vehicles again (vehicles.js is deterministic from the place's seed),
  awaits the baked lanes, and steps it 600 x 0.1 s round the pose's spot (`window.__gotoT`), then once from the camera;
  `window.__p8frames` more 1/30 s frames for a sequence. The layer notices a new `F.traffic.vehicles` and rebuilds.
- **Random textures.** world.js paints the runway strips, taxiway, connectors and apron with `Math.random` (grain, patches,
  slabs, oil stains): Classic against Classic was 2.8-4.4 / 255 at the airfield. The prep paints them again with a seeded
  `Math.random` in both modes (world.js's own painters).
- **From high up** World.highHide hides the traffic inside three's scene.onBeforeRender, which New mode never runs: the
  traffic layers read `World.high` themselves.

## Not ported here

Ported since by P8b ([`airport-area.md`](airport-area.md)): the terminal area and its far form, the ground equipment,
signs, name board, beacon, radar, windsock, fence, the parked planes, birds, boats, the pattern plane and the
helicopter. Still not ported: the landing-light beams (the landside road since: world-rest.md). Nothing needed
editing in the NET_CODE files (airportGround.js, airportKit.js): the layers read their objects only.
