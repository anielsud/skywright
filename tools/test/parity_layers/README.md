# parity.py: what each layer needs (one file per port)

`tools/test/parity.py` knows nothing about particular layers. What a layer's comparison needs beyond "show this
owner in Classic, this layer in New" lives here, one Python file per port (any name not starting with `_`), each
defining `LAYERS = { '<layer id>': { ... } }`. parity.py loads every file; an id defined twice is an error. A port
adds its own file; it does not edit parity.py or another port's file.

Keys (all optional). Page JS strings may use `__S` for the game's debug handle (`window.__sky`).

| Key | Side | When | What |
|---|---|---|---|
| `classic_side` | Classic | flight start | a module path whose `classic(THREE, F)` returns a stand-in object for a New-only layer (`dev.grid`) |
| `owner` + `keep` | Classic | each shot | the layer is part of a Classic owner: `owner` is shown, and its direct children for which the JS predicate `keep(o, F)` is false are taken off the camera's layers (layer 30, whole subtree) |
| `before` | Classic | flight start | an expression (awaited) that switches Classic to what the port draws so far |
| `prep` | both | after each pose's streaming | an expression (awaited), run, then one more streaming round, then run again (e.g. flush queued builds, wait for uploads) |
| `shot` | both | just before each shot | a statement (not awaited) that pins something for both sides (e.g. an animation's time) |

Example: [`buildings.py`](buildings.py).
