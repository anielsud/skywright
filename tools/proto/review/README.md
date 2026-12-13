# Road review: deciding the "decide" places one at a time

The owner's tool for the work units of the New York road rebuild that the rules cannot settle (`PIPELINE.md`; queue in
`~/.cache/skywright-real/nyc/planimetric/city/queue/`). Per unit: what the 2017 scan measured, what is unresolved and why, an
answer authored as a few height pins or a level choice, and the re-solved result at once.

```
V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
$V -I tools/proto/review/serve.py            # http://localhost:8375/   (#u=R0040 opens a unit)
$V -I tools/proto/review/test_locality.py    # proof that one unit's answers never move another unit
$V -I tools/proto/review/snapshot.py         # re-snapshot the city products (after the other runs finish), then restart serve.py
./tools/proto/review/shots.sh OUTDIR "R0040&sel=46590816&view=north"   # headless screenshots
```

| file | what |
|---|---|
| `answers.json` | the authored answers (committed data; format below) |
| `answers.py` | load / validate / atomic save (keeps `answers.json.bak`); `seed` converted `roadmesh/corrections.json` |
| `data.py` | per-unit data from a **snapshot** of the city products (`<cache>/review/snap/`, never the live files) |
| `solve_unit.py` | the local solve for one unit and its report (grades, clearances, warnings) |
| `serve.py` | the server (standard library; numpy/scipy for the solve), port 8375 |
| `view/` | the page (three.js from `/vendor/`, `stages/view/util.js` helpers) |
| `test_locality.py`, `snapshot.py`, `shots.sh` | as above |

## Using the page

- Left: the place in plain words (names, what is unresolved and why, what an answer looks like, effort, the proposed
  default and whether it would settle it), links out (OpenStreetMap, Google Maps satellite at the unit's box, Street View on
  the selected road facing along it), the result table (each unresolved stretch: length, steepest grade, gap under the deck
  over it) with warnings in red, the answer buttons, and the answers touching the place.
- 3D view: checked ground (translucent), the scan's points (ground tan, deck cyan, other grey; the **Points** sliders show
  only points between two heights, to peel stacked decks apart), city outlines, roads as ribbons at their width coloured by
  state, pins (yellow, drag up/down), clearance ties with their numbers where short or on the selected road. **North up** /
  **Top-down** turn the view so north is up (the game frame is 32 degrees off north); the compass shows north.
- **Map beside**: Google Maps satellite in a resizable pane next to the 3D view, re-centred on each unit; **Centre here**
  follows the 3D view's centre. (Keyless embed; satellite only, no tilt.)
- Profile chart (bottom) for the selected road: scan road heights (white dots, deck readings cyan), scan ground under it
  (tan), the DEM (dashed), deck layers over it (cyan dashes), the solved line (orange; red where steeper than 8%), red ties
  where the gap under a deck is short, other roads crossing (purple, with the gap), pins (drag them; with **Add pin** on, click
  to add one). Edits in either view re-solve and redraw both.
- Answer buttons act on the selected unresolved stretch: Add pin (P), Delete pin (Del), Use the DEM here, Under / Over that
  road (then click the other road), Its surface is the deck / the ground (mixed surfaces), Defer to today's game, Note.
  Undo (Ctrl+Z) for the session; Save draft (S); Accept (locks the place's answers; Unlock in the list to change one).
- ← / → step through the queue; the filter limits it to one kind of place; "needs a decision" hides places the proposed
  default settles (post-scan structures always count as needing a decision, per the owner's later rule).

## answers.json

```json
{"format": 1, "answers": [ {
  "id": "a-20261213-3f9c1a",
  "kind": "pins",                                   // pins | level | use-dem | defer-to-game | note
  "status": "draft",                                // draft | accepted (accepted = locked data)
  "stretches": [{"way": 46590816, "from_m": 0, "to_m": 197.9}],
  "pins": [{"way": 46590816, "at_m": 157.3, "h": 58.9, "under": 16586045,
            "x": -8990.2, "z": -3902.1, "lat": 40.8497, "lon": -73.9432}],
  "level": {"under": [44763891], "min_gap_m": 5.2},
  "reason": "free text, the owner's words", "by": "owner", "at": "...", "updated": "...", "accepted_at": "...",
  "source": "where it came from, if converted"
} ] }
```

- **Keys are stable OSM things, never unit or road numbers** (those change between runs): a stretch is an OSM way id and a
  distance range along that way **in the way's own node order** (metres); a pin is a way id, a distance along it and a
  height (m, NAVD88, the DEM's datum). `x, z` (game frame) and `lat, lon` are filled in by the server for reading; a pin
  sent with only `x, z` or `lat, lon` is snapped onto its way. `under` / `over` on a pin name the way it is under or over.
- An answer applies to every unit whose unresolved samples its stretches or pins touch; one answer can span several units.
- Kinds:
  - `pins`: heights at points; the road is eased between them and its measured ends. Pins are hard.
  - `level`: one of `{"surface": "deck"|"ground"}` (mixed surfaces: which scan surface is the road's own),
    `{"under": [ways]}` / `{"over": [ways]}` with optional `min_gap_m` (this stretch runs under / over those roads; the scan's
    readings of what is over it inside the stretch stop counting as the road), `{"one_deck": true}` (the stretches are one
    deck: the step between them is reported).
  - `use-dem`: the stretch follows the checked ground (`ground/checked`, NOAA 2017 with the cluster fixes).
  - `defer-to-game`: the stretch keeps today's game geometry; not solved, reported as deferred.
  - `note`: text only.
- Saving is atomic (temp file, rename), and the previous file is kept as `answers.json.bak`. An accepted answer cannot be
  changed or deleted until it is unlocked (set back to draft).

Seeded from `tools/proto/roadmesh/corrections.json` (meaning from `net/HANDOFF-2026-12-13.md`):
`C-gwb-approach-levels` became three accepted answers: `seed-gwb-under-deck` (level: the lower level, its exit ramp and US 9
run under the upper level, the TME and link #46590817, at least 5.2 m), `seed-gwb-one-deck` (the lower level's two
directions are one deck) and `seed-gwb-hhp-ramp` (note: #8119592 eases from its joins). The two `A-bruckner-new-ramps-*`
entries became one note, `seed-bruckner-new-ramps` (they carry no heights; the later owner rule makes post-scan structures
decide again).

## The solve (`solve_unit.py`)

Per unit, nothing outside it. The system holds every line (road piece in the unit's window) with unit samples. Unknowns: the
unit's own unresolved samples, up to 4 measured samples either side, and inserted pin / join stations. Least squares:

- **minimum curvature**: (grade after − grade before) / 0.01 at every interior node, a discrete smoothing spline: between
  fixed points the natural cubic spline, past the last fixed point it carries on at the grade it arrives with;
- **data**: measured samples, "use the DEM" and "surface" targets held to 3 cm; pins to 0.5 mm (hard);
- **joins**: a shared OSM node between two unit lines ties them (same node = same surface); a shared node whose other road is
  measured there pulls to that height ("eased from its join"), unless a pin is within 15 m (the owner decides); a join that
  pulls more than 3 m off the road's own nearest measurement is reported as suspect.

Measured samples keep their measured heights; unit samples take the solved ones. Then, reported, never corrected: per
stretch the steepest grade (warning over 8%), the gap from the road surface to the scan deck surface over it (the top layer;
a lower layer only when it is a separate deck, more than 3 m under the top; warning under 4.3 m), a hump (rising above or
dipping below both measured ends by more than 0.3 m without a pin), stretches with nothing fixed; per crossing (no shared
node) the gap between the two roads and whether the order contradicts OSM; per level answer its own minimum gap and the
one-deck step.

**Locality.** Unit membership is disjoint: each unresolved piece of road has one owner (`data.Data.owner`). A unit's system
holds only the snapshot's measurements in its window plus the effects of answers on its own samples (and on measured samples
next to them that no other unit owns, which an answer may claim). Ties into another unit's unresolved road are dropped and
listed ("continues into ..."). `test_locality.py` gives the neighbour of a unit wild answers (a pin 25 m up on every run, DEM,
defer, surface) and checks the unit's result is identical and the neighbour's is not, for R0040/R0739, R0040/R0720,
R0031/R0032 and R0031/R0030.

## Data it reads

A snapshot made by `snapshot.py` under `<cache>/review/snap/` (APFS clones of `network/`, `observed/`, `queue/`,
`ground/checked`), plus the stage-0 sources through `city/city.py` (points, outlines). The unit's samples, states and
pieces are rebuilt from the snapshot (`queue/view/state.json` for the states) because `units.py` keeps them in memory only.
