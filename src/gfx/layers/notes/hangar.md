# The hangar (H1): what the next ports should know

Layers [`hangar.js`](../hangar.js) (`hangar.globals`, `env.root`, `hangar.designGroup`, `hangar.stand`, `hangar.overlay`) and
[`people.js`](../people.js) (`hangar.crew`); material `gfx/materials/hangar_low.mat` (outputs `hangar_low`, `hangar_low_floor`,
`hangar_low_blend`, `hangar_sky_low`, `hangar_flat_low`). Pictures and figures: `tools/gfx/hangar_shots.py` (Classic | New contact
sheets, `--measure`). Browser test: the hangar job's New part (`tools/test/jobs/hangar_new.js`). Pixel bench rows:
`gfx/test/materials/serve.py --bench hangar`.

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
    shell), the colour map with its normal map's relief baked in on the CPU once (`reliefOf`: the slope towards up, as the
    hemisphere and key light the walls), metalness as the fill's reflection;
  - `hangar_low_floor` (52, 2 reads): the tile, and one composite at the decal's size (1536 x 1280) of the floor's paint times
    every light it gets: hemisphere and fill and the lamps' light map under the AO, the key's pool, the sun patches through
    the door and the skylights (a ray test per texel against the openings). Made on the CPU (`floorComposite`) when the
    hour, the light map or the AO (a footprint: the vehicle's moves with each rebuild) changes: the hour's part once, then
    per AO change about 2 ms of table lookups plus the canvas composite and one upload;
  - `hangar_sky_low`: the dome's own formula per pixel (sun disc, glow, stars); `hangar_low_blend`: the hills band;
    `hangar_flat_low`: the overlays (a colour, tone mapped; depth test per instance).
- **The vehicle's light in the hangar** is the frame-wide slots (`hangar.globals`): the key spot as the sun (its direction, its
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
| `env_props` | Poly Haven GLB, an InstancedMesh per prop mesh, simplified at Low | `inst_std_low` / `_blend`, instanced |
| shafts, dust | High / Ultra only | not drawn (Medium+ falls back to Low) |
| floor reflection | High / Ultra only (planar, mipmapped) | not drawn |
| `hangar.designGroup` | acBatch.js batches; loose meshes while unbatched | `vehicle_low` buckets (vehicle.js `drawVehicle`) |
| crew | crew.js figures with detail levels | `crew_low` (`hangar.crew`; the LOD objects updated from the layer) |
| `hangar.stand` | launch stand, bike stand, boat trailer: M.paint standard | `vehicle_low_l0`, each mesh |
| `hangar.markers` (balance dots, ring, thrust arrow), `hangar.selBox`, `hangar.ghost` | MeshBasic / LineBasic, the dots and arrow with depth test off | `hangar_flat_low`; lines 1 px (three's are too) |
| shadows | the sun's (1024, PCF; the floor's from the sun bake); the key's off at Low | none; the floor's sun patches by ray test |
| post | none at Low | none |
| picking | three's raycaster on the build side | the same (unchanged) |
| part / vehicle pictures | the game's renderer | their own three WebGLRenderer (thumbs.js, `thumbnailDrawer`): see below |

## What differs, what is missing

- **Looks** (sheets: `hangar_shots.py`): the floor a little flatter and more even (no key highlight or reflection sheen on the
  polished concrete; the skylights' sun patches are uniform bands, Classic's are broken by the trusses' and purlins'
  shadows); **the vehicle casts no shadow** where it stands in a sun patch (Classic's sun shadow map; at the default 10 h
  the vehicle stands outside every patch, a big wingspan reaches into the skylights' ones); walls lose the per-pixel key
  falloff across large faces (vertex lighting over two-triangle walls); metals and the vehicle's reflections show envLite's
  greys, not the hangar's own cube.
- **Medium and above** draw the Low look: no shadows, floor normal map and reflection, shafts and dust, bloom and grading
  (#642 M1 / M2). Every tier constructs with no error (checked: medium, high, ultra).
- **Still a second three renderer in New:** the part pictures the deploy did not bake (every one on a `dev` checkout) and the
  Vehicles window's pictures are drawn by their own small three WebGLRenderer (thumbs.js, hangar.js `thumbnailDrawer`;
  #642 H1 keeps them, X1 moves them). The game's canvas has one renderer, the core.
- **The wind tunnel** (`view: 'tunnel'`) has no layer yet: New draws its background colour only.
- Not looked at in the hangar: the cockpit view's live panels (flight only), night lamps in cockpits (`CABIN_LAMP`, vehicle.md).
