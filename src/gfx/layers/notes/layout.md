# Layout port notes (#642 P3)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). [`layout.js`](../layout.js) (`world.layout.group`): the
baked layout's ground, alleys, gravel, pavers, ballast, carriageway with its markings, pavements, gravel tracks and
skirts, fine chunks and coarse blocks. Its parity needs: [`tools/test/parity_layers/layout.py`](../../../../tools/test/parity_layers/layout.py).

- **The chunks live with the Layout, the drawing with the flight** ([`kern/chunks.h`](../../../../kern/chunks.h), its page side
  [`src/layout/chunksK.js`](../../../layout/chunksK.js)): a worker's answer is one block of bytes a level
  ([`kern/chunkBlock.h`](../../../../kern/chunkBlock.h)), put into the game's module once and drawn from where it lies. Which chunks are drawn at
  which level, the 4 x 4 squares of coarse ones and when each is laid together again, the skirts and the water follow from the
  blocks and the stream's `shown`; runtime.js says when a frame has time for one (`lay.show`, `lay.merge`). This layer hands over its
  Land (`meet`), which takes up at once what is drawn already, and takes it back (`leave`). The one thing asked of the page: today's
  heights where a skirt is to stand, all of a call's in one go.
- **Uniforms set inside an `onBeforeCompile` hook** (roadMat's `tDet` and `uYellow`, groundFade's imagery and `uGF`): call
  the hook once on an empty shader object (`uniOf`) and read the live `{ value }` objects it adds.
- **Fades by instance swap** (`kern/land.h pick`): one shared instance per (skin, output, step), its `uGF` step / 12, and
  `DRAWABLE_SET_MI` when a chunk's step (kept by `kern/stream.h`) moves. A per-mesh table (the road records) means a per-mesh
  instance: its `uGF` is set instead.
- **The road records are made in the worker** (`src/layout/roadRecords.js`, from `layoutWork.js` when the job carries
  `rec`), after draw.js: no MESH_CODE file changes (`gfx/materials/CONVENTIONS.md` "Roads in the game").
- **Two programs for the markings, picked per triangle on the build side** (#642 "Road markings, tablet bench"): on the
  Adreno 619 form d's record-fetch branch cost 15-19 ms a full screen even where no pixel took it, so `roadRecords.js`
  orders each part's index buffer form d first and the triangles that keep every value in variables from `vAt` on, and
  the layer draws the two ranges of one mesh with `road_low_marks` and `road_low_marks_vlp` (11.1-11.2 ms against d's
  26.5-30.3 and Classic's 16.6-17.1). A junction triangle with 3-4 lines, or 2 where a nearest mouth changes, is cut
  into pieces until they fit (2 rounds, not under 1 m2, neighbours cut at the same midpoints: no T-junctions); at nine
  NYC street-level poses 99.85% of the marked road on screen is `_vlp` (94.3% without the cut). A block's merge keeps
  the order (every part's form d triangles, then every part's variables-only ones). Keep fragment programs small on
  that GPU: a dormant branch is not free (`gfx/materials/CONVENTIONS.md` "Program size on the Adreno 619").
- **Street-level parity poses**: [`tools/test/parity_layers/layout_poses.json`](../../../../tools/test/parity_layers/layout_poses.json)
  (`python3 tools/test/parity.py tools/test/parity_layers/layout_poses.json --layers world.layout.group --out DIR --later`).
- **Trap: wall-clock animation in a paused shot.** The fine chunks' fade-in runs on the page's clock (runtime.js `fadeOn`),
  which a paused, stepped flight barely advances: parity shots caught the two sides at different points of the fade, and
  it read as a shading mismatch on the roads and pavements (brighter under the sun, darker under the sky light, flatter
  slabs: the satellite colour mixed in by `uGF`). Settle such state on both sides before a shot (`prep` in the parity file).
- **Not here**: the layout's water (`world.water`), retaining walls and railways (`world.layout.structures`,
  [road-structures.md](road-structures.md): kern/lining.h, given them from the same blocks); the parity
  file takes them off Classic's camera for this layer's own shots so the comparison is like with like. Tunnel portals
  inside the baked chunks are part of the railway arrays (draw.js railBuffers: the `tube` meshes).
- **The lean programs (#642 ground adopt)**: the C++ picks each drawable's output by kind, fade step and state
  (`kern/land.h outOf`): ground / cliffs / skirts by the ladder over the mesh's box; pavements
  `street_low_walk_lean` (day), `_lean_lamp` (rLamp > 0), `_lean_fade` (a fading chunk's steps); alleys, gravel, pavers
  `road_low_vl` / `road_low_vl_fade`; ballast `road_low_vl`; tracks `path_low_fade` (now without its dead rock bands);
  the carriageway `road_low_marks_vl` (form d's remainder) and `road_low_marks_vlp_vl` (the variables-only range), both
  lit per vertex with the fade kept (one output for every step: the tarmac mesh lacks uv0 / uv1, so a swap would log
  0x319). `road_low_vl*` require no uv0 / uv1, so the alleys' fade-step swaps no longer log 0x319 either. A fine
  chunk's pavements and carriageway are cut to edges of at most 6 m on the draw side (`SPLIT`, longest-edge bisection,
  midpoint attributes: the picture is otherwise unchanged) so the per-vertex sheen of a low sun holds near the camera
  (NYC street at dawn against the per-pixel programs: MAD 1.71, 7% of pixels over 8/255, the pavement 10-26/255 darker; 1.54 with the sheen in the sun's hue; 0.21 and none over 8/255 cut).

- **Cull pieces (#642 cull2).** Each drawable's triangles are ordered by 125 m squares of the ground (a fine chunk; a
  block's 250 m) in Z order at build (a fine chunk's in `layout/gpuParts.js`, a block's in `kern/streets.h lay`), each square a piece with its box: the core draws
  the squares in view, neighbours joined (runs at most `GAP` = 400 triangles apart joined too). The layout went
  from 125 / 185 / 186 M vertex-stage instructions at poses A / B / C to 75 / 122 / 110, for +6 / +10 / +5 draws (64 m
  squares: another -9 M for +40 draws, the knee is 125 m). The carriageway's mesh declares uv0 and uv1 over its normals'
  bytes (`kern/streets.h part`, no memory): road_low_marks* require them only as interpolants, and Filament formatted 'missing
  required attributes' for every tarmac drawable made. The retaining walls, rails and portals (layoutStructures.js) likewise.
- **The 6 m split near only** (#642 lod-far, `NEAR_D`). A fine chunk's pavements and carriageway hold two levels over
  shared vertices: the triangles as built (cut into 125 m squares: the far level) and the same squares' triangles cut to
  6 m (the near level, a cut triangle kept with its parent's square). Each level is a drawable with the squares as cull
  pieces, the near one drawn within `NEAR_D` (300 m) of a square's box, the far one beyond (the core's `DRAW_PARTS`
  levels, `SG_PARTS_WITHIN` / `SG_PARTS_BEYOND`): every square drawn once, at one level, no gap, no overlap. Past 300 m
  the split was sub-pixel (at B 148 k of the frame's 176 k sub-pixel triangles at 400-1,000 m were the layout's). The
  layout's vertex work at A / B / C: 75 / 122 / 110 -> 48 / 63 / 59 M instructions, sub-pixel triangles 70 / 215 / 173 k
  -> 24 / 66 / 59 k. The far carriageway on road_low_vl was tried and left: crossings and lane lines still show at
  300-600 m.
- **What a frame costs (`kern/land.h`).** Every drawable is a piece in a set (a fine chunk, a block of coarse ones, the
  skirts). One pass over them says what to show and hide, which chunks' first drawing is in (only then is the ground
  before cut away) and which sets have been replaced and go. Parameters and programs are worked out again only when one
  of the numbers or textures they are read from (the bank `LandK.feed` fills, one compare) changes: about one frame in
  700 over New York. Before, all of it was, every frame: 0.175 ms of JavaScript for the streets on the Mac it was measured on.
