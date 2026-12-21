# The rest of the static world: port notes (#642 world rest)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). What a child flying any of the four maps in New mode
at Low still found missing after the road structures (#699): the road ribbons outside the baked layout, the airport's
landside road, the places built into the world (stunt parks, water park, Evel's jump, the rocket pad, the marina), the
Statue of Liberty, and the view from space. Their parity needs: [`roads.py`](../../../../tools/test/parity_layers/roads.py),
[`sites.py`](../../../../tools/test/parity_layers/sites.py).

| Layer | Classic objects | Output |
|---|---|---|
| [`world.roadGroup.ribbons`](../roads.js) | part of `world.roadGroup` (src/roads.js buildRoadMeshes, per road tile): the tarmac with its markings and the junction boxes (`tarmac4-<region>-lean\|layout3`), the decks' and tubes' carriageway on a place with a layout (the same, rLay 1), the gravel shoulders (`shoulder2`), a city's pavements with their kerbs (`sidewalk3`; the kerbs drawn within KERB_D only), the ways off the network and the plazas (`path3`), the embankment skirts off a city (the terrain patch's program) | `street_low_tarmac_vl` / `_vl_lamp`, `street_low_shoulder_vl`, `street_low_walk_lean_cut` / `_lamp_cut`, `path_low_vl`, the skirts `terrain_low_layout`'s lean outputs (groundKit.js groundPick) |
| [`airport.road`](../roads.js) | airportGround.js's 'landside road' (tarmacMaterial, not lean, not clipped by the layout) | `street_low_tarmac_vl` / `_vl_lamp`, the layout window empty on its instances (no cut) |
| [`stuntPark`, `waterPark`, `evelJump`, `evelJump-chute`, `world.pad.group`, `world.marina.group`](../sites.js) | each its own owner: stunts.js, waterPark.js, rocketPad.js, marina.js meshes made with the World (the marina's moored boats as the camera nears) | per mesh by its material (sites.js kindOf): the building material `building_low_ddn`; a vehicle's (the boats, the rocket) `vehicle_low_a`; plain lit `struct_low`; lit with vertex colours `struct_low_vcol`; anything else `inst_std_low` / `_mask` / `_blend`; glow sprites `lamp_pts_low` |
| [`world.towns.landmarks`](../sites.js) | part of `world.towns.group`: realLandmarks.js's Statue of Liberty ('liberty pedestal': the star, foundation and pedestal; 'liberty': the scan, a LOD; 'liberty copper' / 'liberty flame' for the stand-in without the model) | the pedestal `building_low_ddn`, the scan `struct_low_vcol_em` (its floodlight: emissive times the colours, new), the flame `struct_low` |
| [`world.space.sheet`](../space.js) | space.js's sea of cloud from above (from 7 km up when there is cloud) | `cloudsea_low` (new: the cloud pattern per pixel, its light and the fog per vertex on a 48 x 48 grid) |
| `world.sky` (the planet, [`sky.js`](../sky.js)) | the dome's space branch: the round Earth below the horizon from high up, the Blue / Black Marble imagery, the cloud sea on it | `sky_low_space` (new: `sky_low` with SKY_SPACE), swapped in while space > 0, warm-drawn at create |

## How they are drawn

- **The ribbons as the structures** (road-structures.md): roads.js's tiles looked at each drawn frame (a tile built, its
  meshes meshed again by restGen); a tile mesh uploaded once, matched to its kind by its three material
  (`group.userData.ribbonMats`, new in roads.js); draw distances by the core (`DRAW_BOX` far: D for the ribbons,
  WALK_D for a pavement's slabs, KERB_D for its kerbs: two drawables over the one mesh's two index ranges, as roads.js
  update's `setDrawRange` split); the lamps' state (ROAD_U.rLamp) swaps the tarmac's and pavements' instances
  (DRAWABLE_SET_MI) between the day output (no lamp pools: STREET_NO_LAMP) and the night one.
- **Lean**: every ribbon output lights per vertex (light_vertex.glsl: the tarmac's per-pixel roughness, 0.84-0.96, as
  one 0.93), keeps the patterns per pixel (markings, slabs and kerb, pavers, gravel ruts) and the layout cut (one texel
  fetch inside the layout window, none outside it). The shoulder is a new pattern in street_low.mat (STREET_SHOULDER:
  the gravel grain, the shadow line, the outer part dropped as Classic's lean program does with fbm 0.5).
- **Sites, generically**: a site layer walks its roots once at create and again every 120 drawn frames for what was
  added (the marina's boats appear as the camera nears), makes one drawable per mesh (its matrixWorld once, again only
  if it moved), shares a material instance per three material for `struct_low` and the building material, and sends
  the materials' values every 8 frames (only changes go) and visibility only when it changed. A `THREE.LOD` (the
  statue's scan) is drawn at its nearest level always: three switched at 450 and 1,600 m inside its renderer, which New
  does not run; the near level is 91k triangles, cheap on this GPU, and small on screen from far.
- **The space view**: below 5 km the dome is `sky_low` (no space code compiled in: the Adreno pays for a dormant
  branch); from 5 km up the layer swaps `sky_low_space` in (the planet's imagery and cloud sea, 6 texture reads, only
  where the planet is) with PLANET's values (sky.js, written by space.js each frame) and the imagery through the
  flight's kit. The sea-of-cloud sheet takes its transform and values from space.js's mesh each frame it is shown.

## What differs from Classic (by look; contact sheets in the PR)

- **The stunt parks' pool glow** (the additive basic quad under each floodlight at night, `stuntPark-pool`): drawn since
  #642 looks rest with `glow_quad_low` (lamp_pts_low's additive glow on triangles, the map at uv0: 51 fragment instructions,
  1 read, no branch; vertex 226), kind `glow` in sites.js, warmed only where the night lights are on (needs `lights`).
- **The statue's levels** (#642 looks rest): every level of a THREE.LOD is drawn, each by the core between its distance and
  the next one's (DRAW_BOX `SG_BOX_NEAR` + `SG_BOX_FAR`, the horizontal distance to the nearest level's box: a level switches
  up to the box's half-width before or after three's, which measures to the LOD's origin). The statue's model carries its
  own lod1 and lod2: 91,248 triangles near, 25,553 at 900 m, 7,609 at 2.4 km (statue and pedestal), the same draws.
- **The planet next to the local world**: the sky table's ground-map rows are not baked (`sky_lut.mat`). At Low no game
  program reads them (only FOG_GLSL's full from-space branch does, FogLite has none), so in the whole picture New and Classic
  match at 40 km looking down and at a low angle, clear and cloudy (#642 looks rest pictures: the local world's square covers
  the spot); the soft blobs the layer-alone parity shot showed are the dome's cloud sea where the local world is hidden.
- **From high up at dusk and at night** (#642 looks rest): not reproduced at Low. Started at 22 h or 18.6 h, or set there
  from noon in the same flight, clear or cloudy, New and Classic give the same dark sea and haze at 40 km (Classic at Medium
  too). The sheet that showed Classic bright blue came from poses with no tier or weather (scratchpad poses_space.json); how it was shot is not known (goto.py would take Medium for them), so the cause is not pinned down: unverified.
- **The ribbons' specular** is per vertex: on a wet-looking low-sun glint along a long ribbon it is a gradient.
- **Night lamps on the ribbons**: one output swap for all of a kind at once (Classic changes rLamp continuously; the
  night output takes rLamp's value, so the pools fade the same; only the switch from rLamp 0 is a program change).

## Traps

- `group.userData.ribbons` is already roads.js's function for the road worker check (`ribbons(ks)`): the materials are
  `ribbonMats`.
- The landside road is not clipped by the layout in Classic: drawn with the cut it vanished inside the layout window
  (the canyon's airport); its instances get an empty window (`noCut`).
- A site's objects can be taken out of the scene (made again): an item whose object no longer reaches the scene is
  hidden (sites.js inScene), not shown by its own visible flag.
