# Layout port notes (#642 P3)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). [`layout.js`](../layout.js) (`world.layout.group`): the
baked layout's ground, alleys, gravel, pavers, ballast, carriageway with its markings, pavements, gravel tracks and
skirts, fine chunks and coarse blocks. Its parity needs: [`tools/test/parity_layers/layout.py`](../../../../tools/test/parity_layers/layout.py).

- **A build side that streams and merges by itself** (runtime.js keeps each chunk's arrays, `c.d`, and draws a chunk again
  from them when it changes level, and merges a block's coarse chunks from them): in New mode it makes no three geometry
  for these and calls a sink instead (`Layout.sink`: `chunk(c, level)`, `block(B)`, `skirts()`, `drop(c)`), inside its own
  budgeted stages (`lay.show`, `lay.merge`), so the core's uploads are paid where Classic's mesh making was. The layer
  catches up with what was drawn before it existed (behind the loading screen).
- **Uniforms set inside an `onBeforeCompile` hook** (roadMat's `tDet` and `uYellow`, groundFade's imagery and `uGF`): call
  the hook once on an empty shader object (`uniOf`) and read the live `{ value }` objects it adds.
- **Fades by instance swap**: the fade steps' three materials come from runtime.js's own `fadeSet(s)`; one shared instance
  per (kind, step), and `DRAWABLE_SET_MI` when a chunk's step (`c.gfStep`) moves. A per-mesh table (the road records)
  means a per-mesh instance: its `uGF` is set instead.
- **The road records are made in the worker** (`src/layout/roadRecords.js`, from `layoutWork.js` when the job carries
  `rec`), after draw.js: no MESH_CODE file changes (`gfx/materials/CONVENTIONS.md` "Roads in the game").
- **Trap: wall-clock animation in a paused shot.** The fine chunks' fade-in runs on the page's clock (runtime.js `fadeOn`),
  which a paused, stepped flight barely advances: parity shots caught the two sides at different points of the fade, and
  it read as a shading mismatch on the roads and pavements (brighter under the sun, darker under the sky light, flatter
  slabs: the satellite colour mixed in by `uGF`). Settle such state on both sides before a shot (`prep` in the parity file).
- **Not ported**: the layout's water, retaining walls, railways and portals (still three objects in New mode, drawn by
  nobody); the parity file takes them off Classic's camera so the comparison is like with like.
