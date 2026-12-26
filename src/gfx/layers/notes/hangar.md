# The hangar (H1): what the next ports should know

(The wind tunnel and the pictures: below, "The wind tunnel" and "Pictures".)

Layers [`hangar.js`](../hangar.js) (`env.root`, `hangar.props`, `hangar.designGroup`, `hangar.stand`) and
[`people.js`](../people.js) (`hangar.crew`); material `gfx/materials/hangar_low.mat` (outputs `hangar_low`, `hangar_low_floor`,
`hangar_low_blend`, `hangar_sky_low`, `hangar_flat_low`). Pictures and figures: `tools/gfx/hangar_shots.py` (Classic | New contact
sheets, `--measure`). Browser test: the hangar job's New part (`tools/test/jobs/hangar_new.js`). Pixel bench rows:
`gfx/test/materials/serve.py --bench hangar`.

- **The room is set up and drawn by C++** ([`kern/rooms.h`](../../../../kern/rooms.h) makes it, [`kern/shed.h`](../../../../kern/shed.h)
  says how it is now): `env.root` is a line of the show ([`stageK.js`](../stageK.js) `drawn`), its numbers the hour, the camera and
  where the vehicle is; what differs from what was sent is sent, and a still hangar sends nothing (from High up: the
  mirrored view only). Its shapes: `assets/models/rooms.bin.gz` (`tools/models/bake.mjs`); its pictures: `assets/hangar/`,
  the walls' relief already in their colour (`tools/hangar/relief.py`). In that layer too: the frame-wide light, the
  balance marks and the box round the chosen part (from the session's own numbers, `hangarK.js`), the reflection, the
  shafts and the dust. The page's: the floor's picture, a canvas ([`src/hangarFloor.js`](../../../hangarFloor.js)), and the
  ghost of a part being put on, whose shape the page builds ([`src/shedK.js`](../../../shedK.js)). Another quality chosen in
  the hangar: the room is made again (`tiers`), drawn as it was till the new one's pictures are in.
- **What stands about** ([`kern/props.h`](../../../../kern/props.h), `hangar.props`): `tools/hangar/props.mjs` stores the scans'
  shapes, where each stands and Low's fewer corners in `assets/hangar/props.bin.gz`, their pictures small and big in
  `props_256.bin` and `props_512.bin` (webp; [`src/roomProps.js`](../../../roomProps.js) decodes them).
- **The layers get the Hangar itself.** `core.frame`'s globals carry `hangar` in the hangar (main.js `hangarFrame`), and every
  layer's ctx has it (`ctx.hangar`): the design group, its batches, the environment, the overlays. The layers are made per
  scene (the hangar's scene is the key), so they go when a flight starts and are made again on the way back, as Classic
  releases and restores the hangar's GPU memory.
- **Drawn on demand, as Classic.** main.js calls `core.frame` only on frames the hangar draws (`Hangar.update` true), so an
  update runs only then: every layer catches up from the hangar's state, never from a count of frames. The vehicle
  layer's eviction scan ran every 8th frame in flight; in the hangar it runs at once whenever the hangar built new meshes
  (`opt.sig`: `Hangar.objs`), and a new build always scans on its first frame (else a stand built on a still frame never
  showed).
- **A held part costs its rows, not a rebuild.** A held Move / Turn / Size step is `Hangar.moveParts`: the part's meshes are
  moved and `syncBatch` writes the batch matrices; the vehicle layer copies them into its part table (one RGBA32F upload,
  64 bytes a part) and nothing else (the hangar job checks: no new build while held). A paint, a part added or removed, a
  symmetry change are rebuilds in both renderers (new materials and geometry): New then makes the vehicle's records again
  from the new batches (`build`, about 0.15 s at 4x CPU for the Kestrel; Classic's frame after a paint 0.3 s, its shader
  programs). While the vehicle is unbatched (a quick rebuild during a held size step, before the sliced full rebuild swaps
  in) every mesh is drawn by itself with the vehicle's livery bucket (`drawVehicle`'s hangar options).
- **Lean on purpose, not converted.** Classic's hangar at Low is three's standard material everywhere: per pixel the sun
  with a 1024 shadow map, the key spot, the hemisphere and a PMREM cube of the hangar itself, plus normal and roughness
  maps (1038 / 1183 fragment instructions and 11 / 24 reads for the floor and the cladding, `shader_size.py`). New's:
  - `hangar_low` (44 instructions, 1 read): all light per vertex (hemisphere, the fill standing for the reflection cube, the
    key spot as a point light with its cone, the sun only where a vertex is outdoors: Classic's sun is shadowed inside the
    shell), the colour map with its normal map's relief baked in, stored so (`tools/hangar/relief.py`: the slope towards up, as the
    hemisphere and key light the walls), metalness as the fill's reflection;
  - `hangar_low_floor` (52, 2 reads): the tile, and one composite at the decal's size (1536 x 1280) of the floor's paint times
    every light it gets: hemisphere and fill and the lamps' light map under the AO, the key's pool, the sun patches through
    the door and the skylights (a ray test per texel against the openings). Made on the CPU (`floorComposite`) when the
    hour, the light map or the AO (a footprint: the vehicle's moves with each rebuild) changes: the hour's part once, then
    per AO change about 2 ms of table lookups plus the canvas composite and one upload;
  - `hangar_sky_low`: the dome's own formula per pixel (sun disc, glow, stars); `hangar_low_blend`: the hills band;
    `hangar_flat_low`: the overlays (a colour, tone mapped; depth test per instance).
- **The vehicle's light in the hangar** is the frame-wide slots (kern/shed.h Room::light): the key spot as the sun (its direction, its
  irradiance at the vehicle's centre), the hemisphere, the hangar's linear fog (lite fog off), envLite's horizon, zenith and
  ground set to the hangar's greys for its reflections. `HANGAR_LOOK` holds every stand-in value, tuned by looking at the
  sheets (the bench page keeps a copy of the fill and floor gain: change both).
- **The texture bug this found** (vehicle.js `coreTexture`, flight too): an image texture's upload asked for the core
  texture's GL name in the same packet that created it, before it existed, and the upload was lost: every livery's decal
  art (the Kestrel's name and number) was missing in New. Now flushed first, as `groundKit.js` does.
- **The props** reuse `inst_std_low` (per-pixel standard lighting with envLite): about 1% of the hangar's pixels (#530), one
  instanced drawable per prop mesh (39).

## Inventory (Low)

| Drawable (Classic owner) | Classic at Low | New |
|---|---|---|
| shell, interior, outside: `env_paint`, `env_metal`, `env_clad`, `env_block`, `env_door`, `env_plate`, `env_wood`, `env_rubber`, `env_tarp`, `env_ground`, `env_apron`, `env_marks`, `env_sign` | merged batches, MeshStandardMaterial, vertex colours, world uvs, colour + normal + roughness maps, sun shadow map, key, hemisphere, PMREM | `hangar_low`, one drawable each |
| self-lit: `env_lit` (signs, office windows), `env_glow` (lamp lenses, HDR), `env_sky` (glazing, tinted by the hour) | MeshBasicMaterial | `hangar_low`, unlit (`kA.w`) |
| `env_floor` | patched standard (decal, AO, light map, the sun bake: the shadow map drawn into a 768 x 640 target) | `hangar_low_floor` |
| `env_sunBake` | the sun bake's mesh (its own layer) | not needed (the composite) |
| sky dome | ShaderMaterial (SKY_FRAG), after the opaque | `hangar_sky_low`, ORDER.sky |
| hills band | MeshBasicMaterial, canvas map, transparent, no fog | `hangar_low_blend` (keyD.w: no fog) |
| `env_props` | Poly Haven scans, an InstancedMesh per prop mesh, simplified at Low | `inst_std_low` / `_blend`, instanced |
| shafts, dust | High / Ultra only | not drawn (Medium+ falls back to Low) |
| floor reflection | High / Ultra only (planar, mipmapped) | not drawn |
| `hangar.designGroup` | built.js batches and solos | `vehicle_low` buckets (vehicle.js `drawVehicle`) |
| crew | crew.js figures with detail levels | `crew_low` (`hangar.crew`; the LOD objects updated from the layer) |
| `hangar.stand` | launch stand, bike stand, boat trailer: M.paint standard | `vehicle_low_l0`, each mesh |
| `hangar.markers` (balance dots, ring, thrust arrow), `hangar.selBox`, `hangar.ghost` | MeshBasic / LineBasic, the dots and arrow with depth test off | `hangar_flat_low`; lines 1 px (three's are too) |
| shadows | the sun's (1024, PCF; the floor's from the sun bake); the key's off at Low | none; the floor's sun patches by ray test |
| post | none at Low | none |
| picking | three's raycaster on the build side | the same (unchanged) |
| part / vehicle pictures | the game's renderer (vehicles); their own three WebGLRenderer (parts) | the core: `pictures` (below) |

## The floor's light picture (#642 H1, second part)

Three things Classic's floor has that the first port lacked are now in the CPU composite (`floorComposite`), so the floor's
program is unchanged (52 instructions, 2 reads):
- **The roof's steel in the skylights' sun** (kern/pixel.cpp `Roof`; it, the shadows and the bytes were JavaScript here until 1.440): each skylight ray from a floor texel is tested against the portal
  frames' trusses (top and bottom chords, the verticals every 4 m), the purlins, the sprinkler mains and the heating ducts
  (hangarEnv.js buildShell's sizes). The patches are broken into Classic's panes; `floorSkySun` (the glazing's share) went
  from 0.45 (which stood for the steel too) to 0.8. Part of the hour's work (about 18 ms on the Mac, once per hour change).
- **The vehicle's sun shadow** (`castShadow`): the vehicle's and stand's triangles projected along the sun onto the floor
  and filled into a mask on the composite's grid (768 x 640, a 3 x 3 blur as the shadow map's PCF; every triangle: the
  JavaScript skipped some above 120k, which left holes under the Jumbo), taking `vehShadow` (0.85) of the sun's patches where it falls. The key's pool is untouched (Classic's key casts
  no shadow at Low). Made when the vehicle is built again or the hour changes, not while a part is held (about 5 ms for
  200,000 triangles on the Mac). Only visible where a patch reaches the vehicle (15 h for the Kestrel, 9 h for the Jumbo), and faint
  near the key's pool, which lights the floor under the vehicle more than the sun does.
- **The floor's tone**: Classic's floor is warmer and a little darker (its reflection map of the hangar); `floorTint`
  colours the ambient and `floorFill` went from 1.8 to 1.15 (by looking, at 9, 10, 12 and 15 h).

## What differs, what is missing

- **Looks** (sheets: `hangar_shots.py`): the floor has no view-dependent sheen (Classic's polished concrete reflects the bright
  door; New's is baked, the same from every side); walls lose the per-pixel key falloff across large faces (vertex lighting
  over two-triangle walls); metals and the vehicle's reflections show envLite's greys, not the hangar's own cube (a baked
  environment would be a second texture read on every vehicle pixel, and the core has no cube textures yet: not done).
- **Big vehicles' outer parts were too bright** (the Jumbo's engines, about 12% on the nacelles' blue). Cause (measured): the
  vehicle's programs take the key spot as a directional sun with its irradiance at the vehicle's centre (5.4
  for the Jumbo), but the key is a spot that falls off: at the Jumbo's engines it gives 1.8; Classic lights per pixel. Fixed
  with no program change: the hangar's vehicle layer passes `keyFalloff` to the vehicle layer's `layout` (vehicle.js
  `opts.light`), which scales each vertex's colour by (key there + `keyRest`) / (key at the centre + `keyRest`) when the
  records are made (a rebuild; a held part keeps its scale until the release's rebuild). An approximation: it scales the
  albedo, so the hemisphere's and envLite's share on those parts drops with it, and the key's highlights are untouched.
  Nacelle blue 126 -> 110 against Classic's 112; the Kestrel is unchanged (it sits inside the pool). `keyFall: 0` turns it off.
- **Medium and above** draw the Low look: no shadows, floor normal map and reflection, shafts and dust, bloom and grading
  (#642 M1 / M2). Every tier constructs with no error (checked: medium, high, ultra).
- New mode makes no three WebGLRenderer any more (the hangar job checks every WebGL context the page makes).
- Not looked at in the hangar: the cockpit view's live panels (flight only), night lamps in cockpits (`CABIN_LAMP`, vehicle.md).

## The wind tunnel

Layers [`tunnel.js`](../tunnel.js) (`tunnel-set`: the room, the smoke and the shocks, set up and drawn by C++, `kern/rooms.h`,
`kern/shed.h` and `kern/flow.h`; `tunnel.model`) and [`people.js`](../people.js)
(`tunnel.crew`); material `gfx/materials/tunnel_low.mat` (outputs `tunnel_flow_low`, `tunnel_cone_low`). main.js passes the
WindTunnel in `core.frame`'s globals (`tunnel`, `ctx.tunnel`); the layers are made per tunnel scene.

| Drawable (Classic owner) | Classic at Low | New |
|---|---|---|
| `tunnel-set`: the hall, test section, contraction, diffuser, fan, desk, pillars (one merged mesh per material) | MeshStandardMaterial, hemisphere + sun + fill directional, RoomEnvironment PMREM x 0.55; no shadows at Low | `hangar_low`: the sun as its sun (every vertex reached), the fill directional as its key (a point 10 km off, the cone open), a fill for the room's reflections and `spec` added to dielectrics' albedo (the room's reflection, strong at the floor's grazing view); BackSide walls with their normals flipped |
| lamps, screens, LEDs, needles, the sign (MeshBasic) | MeshBasicMaterial (the sign toneMapped false) | `hangar_low` unlit (the sign x `SIGN`) |
| glass walls and roof | MeshStandard, transparent 0.1, envMapIntensity 2.2 | `hangar_low_blend` (`GLASS_A` 0.2, the fill as its reflection) |
| the fan, the dials' needles | spun by windTunnel.js | the same shapes, turned by C++ (`kern/shed.h` `RoomMoves`, set by `kern/tunnelRun.h`) |
| the rake, the ball | MeshStandard metal | `hangar_low` |
| force arrows | MeshBasic, toneMapped false, depth test off, renderOrder 30 | `hangar_flat_low` in the overlay channel, the colours sent through the inverse of its tone map (`Room::untoned`) |
| the model (`tunnel.model`) | the Aircraft unbatched, its meshes | the vehicle layer (`drawVehicle`), every mesh by itself (112 drawables for the Kestrel; Classic draws as many) |
| crew | crew.js figures | `crew_low` (`tunnel.crew`) |
| smoke (`kern/flow.h`; tunnelFlow.js) | ShaderMaterial ribbons: widened in view space, tumbled and coloured per vertex, puffs per pixel; NormalBlending | `tunnel_flow_low`: the same, in world space (the cross product is the same in either), 2 variables, no read; the lines traced again since the last frame sent as runs of their buffers |
| shock cones above Mach 1 | ShaderMaterial, AdditiveBlending | `tunnel_cone_low`: the rim per vertex, ripple and rays per pixel |
| labels, gauges, chart, tips | DOM | unchanged |

What differs (sheets: `tools/gfx/hangar_shots.py --only tunnel,tunnel_speed,tunnel_super,tunnel_dragonfly,tunnel_hall`): the
turntable's metal disc and the hall's floor are a little flatter (no per-pixel reflection of the room); the glass a little
plainer at grazing angles; no shadows (Classic has none at Low either). No new program fills the screen: the walls and floor
are `hangar_low`, the hangar bench's cladding row; the smoke and cones are thin or rare.

## Pictures

[`pictures.js`](../pictures.js) (`pictures`, in the hangar and tunnel views): `core.picture(job)` (mode.js) draws a three
object (built by the caller) into an offscreen target with the core and reads it back. The object's meshes are drawn by
`drawVehicle` (every mesh by itself) on the `offscreen` bit, which only the layer's own view draws; the picture's sun is in
the view's own global slots (0-3), its ambient (slot 2) making up the studio's brighter fill; the frame-wide hemisphere and
envLite are the hangar's. One picture at a time: made, rendered and read back in one frame, the pixels two core frames later,
the meshes dropped the frame after. main.js draws the hangar's frame while one waits (`picturesBusy`).
- thumbs.js `CoreStudio`: the Vehicles window's pictures. The core draws the vehicle over a clear of nothing; the backdrop (the
  studio's gradient, through ACES as Studio's OutputPass shows it) and the contact shadow (the vehicle's triangles projected
  along the key onto the floor, filled by hand into a quarter-size mask: a canvas path of tens of thousands of triangles cost
  0.8 s) are drawn in 2D under it.
- hangar.js `thumbnailDrawer(size, core)`: the palette's part pictures; `draw(id)` answers a promise (main.js
  `drawPartThumbs` waits for each).
- vehicle.js `harvest` is kept per material (hook and version): every mesh by itself ran each material's hook chain once per
  mesh, about 1 ms of shader text each.

## High and Ultra: the reflection, the shafts, the dust ([`kern/shed.h`](../../../../kern/shed.h), `gfx/materials/hangar_fx.mat`)

- **Reflection.** A view of its own draws what is on `REFLECTED` (the ground bit: the building, the vehicle, its stand and
  crew; not the floor, props or overlays) from the camera mirrored in the floor, into a half-size RGBA8 target with mips and
  depth; the floor's mesh is then drawn once more, mixing it in by the viewing angle. On the hangar's drawn frames only.
- **Shafts, dust.** hangarEnv.js's own geometry and tints, additive, visible when hangarEnv.js's meshes are.
- Low and Medium make none of it (nothing loaded or drawn).
