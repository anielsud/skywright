# parity.py: what each layer needs (one file per port)

`tools/test/parity.py` knows nothing about particular layers. What a layer's comparison needs beyond "show this
owner in Classic, this layer in New" lives here, one Python file per port (any name not starting with `_`), each
defining `LAYERS = { '<layer id>': { ... } }`. parity.py loads every file; an id defined twice is an error. A port
adds its own file; it does not edit parity.py or another port's file.

Keys (all optional). Page JS strings may use `__S` for the game's debug handle (`window.__sky`).

| Key | Side | When | What |
|---|---|---|---|
| `classic_side` | Classic | flight start | a module path whose `classic(THREE, F)` returns a stand-in object for a New-only layer (`dev.grid`) |
| `objects` | Classic | each shot | a JS function `(F) => [objects]`: the layer also draws these objects of other owners (`world.water`: the shore, the layout's water, the lakes). Wanted: they are drawn, and an owner not otherwise shown is shown with only them. Not wanted: taken off the camera's layers where their owner is shown (layer 30, whole subtree). `src/gfxCompare.js` does not read this key yet |
| `owner` + `keep` | Classic | each shot | the layer is part of a Classic owner: `owner` is shown, and its direct children for which the JS predicate `keep(o, F)` is false are taken off the camera's layers (layer 30, whole subtree) |
| `before` | Classic | flight start | an expression (awaited) that switches Classic to what the port draws so far |
| `prep` | both | after each pose's streaming | an expression (awaited), run, then one more streaming round, then run again (e.g. flush queued builds, wait for uploads) |
| `shot` | both | just before each shot | a statement (not awaited) that pins something for both sides (e.g. an animation's time) |

Example: [`buildings.py`](buildings.py).

The game's renderer comparison (Settings > Developer, `src/gfxCompare.js`, #642 G1) reads these files too, as JSON
(`tools/test/parity_specs.py` writes `specs.json`; the deploy makes it, it is not committed), to restrict Classic to
what New draws during a flight: `owner` + `keep` and the owner hiding re-applied every 0.5 s, `before` and
`classic_side` at the flight's start, `prep` once in the warm-up before the measured route (both modes; what it takes
off the camera's layers in Classic is then applied by name to what streams in later). `shot` is not used there. Keep
`before` and `prep` safe to run in a flying game, not only a paused one.
