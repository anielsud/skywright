# People port notes (#642 P7)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). The layers are in [`people.js`](../people.js):
`F.ac.crew` (the crew in and on the player's vehicle), `walker` (the player on foot), `world.crowd.group` (the
pedestrians). Materials: `gfx/materials/crew_low.mat` (outputs `crew_low`, `crew_low_glass`) and `crowd_low.mat`.
Parity: [`tools/test/parity_layers/people.py`](../../../../tools/test/parity_layers/people.py).

- **No edit to the build side.** crew.js, crewMerge.js, crewLod.js, planeDetail.js, walker.js and crowd.js are unchanged
  (crew.js and body.js key the solved postures, `deploy.yml` SOLVER; crowd.js is no bake key but nothing needed changing).
  The layer reads their three objects: each figure `SkinnedMesh` (geometry, skeleton, material), the vehicle's DetailLOD,
  crowd.js's cells and uniforms.
- **A figure mesh is one core mesh with every level.** The vertices once (crewLod.js's levels share them), every
  level's indices after one another; the level three would draw (`mesh.geometry`, which DetailLOD swaps) becomes a
  `DRAW_RANGE`. Swapping a level uploads nothing.
- **Work three's renderer did while drawing:** `DetailLOD.update(camera)` (an `isLOD`'s autoUpdate: the crew's levels,
  the vehicle's near items, and the camera `crewPose` reads) and `Skeleton.update` (the bone matrices) run in the crew
  layer's update. Bones go as object-from-bind (`bindMatrixInverse · bone.matrixWorld · boneInverse · bindMatrix`),
  only when they changed (posed when seen: most frames send none), never when one is not finite (the core refuses it).
  One skin per skeleton: the walker's seven slot meshes share one.
- **The flat values.** crewMerge.js carries each slot's material numbers per vertex as three flat vec4 (`crewA`,
  `crewS`, `crewC`). Every triangle belongs to one slot, so the layer replaces them with a slot index, equal at the three
  corners, in CUSTOM0.w, passed as one smooth float (rounded in the pixel stage), and the numbers in a per-mesh table
  (`kinds`, 3 RGBA32F texels a slot): 3 `texelFetch` a pixel of a texture of a few texels. A per-slot mesh (the walker,
  glass) has one row, from its material (crewMerge.js's `fields`, read the same way).
- **Budget:** 4 of 5 variables (fog in two `.rgb`s; normal + cabin sky visibility; colour + cabin glow; the baked sun
  fit and the slot index in the fog `.w`s), the rest position (crew.js's bump field) in uv0 / uv1, the view-space maths
  (the bump's derivatives, the geometric roughness's per-component maximum) from Filament's world position.
- **Custom normal skinned explicitly** (`skinNormal`, as `gfx/test/materials/test_skin.mat`); the rest position is
  Filament's unskinned `mesh_position` (an internal name, like the skinning ones: re-check on an upgrade).
- **Glass** (`crew_glass`: visors, goggles, sunglasses) is its own output with three r170's thin-film iridescence (its
  2-step loop written out).
- **The astronaut's helmet** (Rocket, Stardust: crew.js `clear` bubble, `gold` film, `tint` sun visor; per-slot meshes,
  never merged) is two more outputs of the same source, the header's blending and depth write by template:
  `crew_low_clear` (bubble and visor mirror: crew.js clearMaterial's premultiplied glass, alpha from the opacity in
  `irid.w` rising to 0.85 at grazing angles, the reflections added whole, then tone mapping, encoding and the fog mixed in
  by the alpha; Filament's `transparent` is three's ONE, ONE_MINUS_SRC_ALPHA) and `crew_low_gold` (the film: unlit vertex
  colour, encoded, no fog; Filament's `multiply` is three's ZERO, SRC_COLOR). three draws blended objects by renderOrder
  before distance (bubble 0, film 1, mirror 2); Filament by priority before distance, so the three go in the blended
  channel at priorities 0, 1, 2 (`ORDER.transparent + renderOrder`). What the layer still leaves: `PEOPLE_STATS.*.left`.
- **The crowd: tiles by layout chunk.** crowd.js gathers 50 m cells into one near and one far mesh; the core culls an
  instanced drawable by one box, so the layer splits the same gather (same cells, same near/far test, from crowd.js's
  `at`) per chunk: one instanced drawable per (chunk, near/far), its records crowd.js's own 16 floats, its box from the
  people's stretches. Remade only when crowd.js gathers (`stats.gathers`). The pose textures are half-float data
  textures read with `texelFetch` by `gl_VertexID` in the vertex stage, as Classic.
- **The crowd's clock is global slot 7** (`uCrT`): it changes every frame, so `frameGlobals.js` sends it per view in slot 1's w and `sgGlobal(7)` reads it there (no fan-out to every instance each frame, #642 globals uniforms); the camera is Filament's.
- **Traps found:** the slot table first held one array object for every slot (all slots the last vertex's numbers):
  the shading came out wrong only on some slots (sheen on the boots), so compare per slot, not the whole figure; a
  per-slot mesh's numbers must come from `mesh.material`; Chrome kept serving the old `people.js` from its cache in the
  reused profile (`Network.setCacheDisabled` in a dev driver, or clear the profile's caches before `parity.py`).
- **Parity set-ups (second PR: what made the first comparisons wrong).** In `tools/test/parity_layers/people.py`; each
  checked Classic against Classic (0.0) and New with the layer off (fails) before it was trusted.
  - *Walker:* Classic's owner list (gpuBench.js ownerLabels) names the walker's group `F.walker.root`, after its F path,
    not `walker`: the Classic side showed nothing at all (the "empty sky" front view). Then the walker and the camera
    were wherever the real-time exit left them (main.js getOut runs with the flight going: the exit spot, the walk
    camera's chase and fov depend on how long that took). Now the pose's `walker` field pins the place, heading, speed
    and gait phase (Walker.place, Walker.sync(0)) and the camera relative to the walker; `window.__gotoPose` (goto.py)
    gives a shot its pose.
  - *Crowd:* crowd.js works a chunk's people out once, as the chunk arrives, from the layout's kinds and heights (its
    neighbours' too near the chunk's edges): the two sides worked them out at different points of the streaming and got
    different people. The prep now settles the layout (as layout.py), works every chunk out again from scratch, then
    gathers; the clock (`uCrT`, read by frameGlobals.js into slot 1's w) and the fade's camera are pinned for the shot. A frame-wide threshold
    cannot catch a wrong crowd from 40 m or 150 m (the people are 0.4% / 0.08% of the frame: even New with the layer
    off passes): judge those by the pixels of the people (their box, or over-8 within them).
  - *Crew:* the paused flight left the crew mid-sway (springs, the bike's lean and reach) at a point that depended on
    real time, and DetailLOD's level has a margin either way (depends on earlier views): the shot settles the rest pose
    (160 visual steps, stopped, no input) and chooses the level again from the full figure.
  - *Knocked over:* the prep knocks the walking person nearest the pose's `faller` spot (the crowd's clock pinned first:
    crowd.js around() places people by it) and steps the ragdoll a fixed number of 1/60 s frames.
- **Knocked-over pedestrians** (`world.crowd.fallers`): crowd.js knock makes a Walker (its own recoloured figure) in the
  World's group, posed by ragdoll.js until they get up and go back into the instanced crowd. They were not drawn in New
  (neither the crowd layer nor the walker layer, which follows `F.walker` only, saw them): now one figure set per person
  down (the same `Figures` as the walker), made when they go down, dropped when they are back. Classic names each such
  group `walker` (its .name) in the owner list.
- **Street furniture** (`world.crowd.furn`, [`furniture.js`](../furniture.js), High and Ultra): crowd.js's three
  InstancedMeshes (benches, hydrants, bins) as one instanced `inst_std_low` drawable a kind (above Low its `_sh` twin).
  The records go only after a gather (the mesh replaced, or its instanceMatrix version moved).
- **Not ported:** the cabin's night lamps on crew (`CABIN_LAMP`), Medium and above.
- **Who reads the crew's three objects, and New mode:** they all still exist, built and posed exactly as in Classic, so
  every reader works unchanged: the cabin light bake (`cabinLight.js`, bones' world positions and the crew attributes
  it writes, which the layer reads when it builds the figure), hangar picking (CPU raycasts on the part tree), tests
  (`riders`, `cockpitcheck`, the walker and crowd suites, which read rigs, bones and meshes). A cabin bake that replaces
  a figure's geometry (the position attribute or a level the layer does not know) makes the layer build that figure again.
