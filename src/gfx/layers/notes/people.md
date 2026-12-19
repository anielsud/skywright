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
  2-step loop written out). The astronaut's transparent bubble, gold film and sun visor (`clear`, `gold`, `tint`) are
  NOT ported (none on the vehicles checked; the layer lists what it left in `PEOPLE_STATS.crew.left`).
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
- **Open (first PR):** the crowd draws and animates, but its parity poses (`tools/test/parity_layers/people.py`'s prep and
  pinned clock) did not match: New showed a different set of people than Classic at the 3 m and 40 m poses (150 m
  passed). In a dev page with the same pin the near person matched what Classic draws, so the suspect is the parity
  set-up (which chunks are worked out and when crowd.js gathers on each side), not the material; not yet traced.
- **Not ported:** knocked-over pedestrians (crowd.js fallers: Walkers added to the World's group, ragdoll.js poses
  them; the same figure code would draw them: a layer keyed on `crowd.fallers` is the follow-up), street furniture
  (Medium up), the astronaut's transparent slots, the cabin's night lamps on crew (`CABIN_LAMP`), Medium and above.
- **Who reads the crew's three objects, and New mode:** they all still exist, built and posed exactly as in Classic, so
  every reader works unchanged: the cabin light bake (`cabinLight.js`, bones' world positions and the crew attributes
  it writes, which the layer reads when it builds the figure), hangar picking (CPU raycasts on the part tree), tests
  (`riders`, `cockpitcheck`, the walker and crowd suites, which read rigs, bones and meshes). A cabin bake that replaces
  a figure's geometry (the position attribute or a level the layer does not know) makes the layer build that figure again.
