# What each render-core layer covers (one file per port)

Each file defines `LAYERS = { '<layer id>': { ... } }`: which of the scene's objects a layer draws, where that is not simply the object
of its name. `tools/test/parity_specs.py` merges them into `specs.json` (not committed; an id defined twice is an error), and
`tools/gfx/readiness.py` reads that to list drawn objects no layer covers. (They were written for the comparison with the three.js
renderer, which is gone, hence the names; `classic_side`, `before` and `shot` were only for it.)

| Key | What |
|---|---|
| `objects` | a JS function `(F) => [objects]`: objects of other owners the layer also draws (`world.water`: the shore, the layout's water, the lakes) |
| `owner` + `keep` | the layer draws part of an owner: those of `owner`'s direct children for which the JS predicate `keep(o, F)` holds |
| `prep` | an expression (awaited) that names unnamed owners first |

Example: [`buildings.py`](buildings.py).
