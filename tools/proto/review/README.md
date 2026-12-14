# Road review: deciding the "decide" places one at a time

The owner's tool for the work units of the New York road rebuild that the rules cannot settle (`PIPELINE.md`; queue in
`~/.cache/skywright-real/nyc/planimetric/city/queue/`). Per unit: what the 2017 scan measured, what is unresolved and why, an
answer authored as a few height pins or a level choice, and the re-solved result at once.

```
V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
$V -I tools/proto/review/serve.py            # http://localhost:8375/   (#u=R0082 opens a unit; #w=68325078 the unit holding OSM way 68325078)
$V -I tools/proto/review/test_locality.py    # proof that one unit's answers never move another unit
$V -I tools/proto/review/test_release.py     # a release frees the readings, moves the fixed end; deleting it restores the solve exactly
REVIEW_ANSWERS=/tmp/scratch.json $V -I tools/proto/review/serve.py 8377     # experiments: another answers file, another port
$V -I tools/proto/review/snapshot.py         # re-snapshot the city products (after the other runs finish), then restart serve.py
./tools/proto/review/shots.sh OUTDIR "R0082&w=68325078&sel=46590816&view=north"   # headless screenshots (PORT=8377 for a scratch server;
                                                                                   # the page's console lines land beside each PNG)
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
- **This reading is wrong here** (a `release` answer): click a road where the scan has a reading (blue seen, teal eased, grey
  ground, purple mixed) and press the button. The stretch from the click to the adjoining unresolved road (the nearest orange
  sample on that road, else the nearest junction with an orange road, else the clicked reading alone) stops counting as this
  road's height: it turns orange, takes pins, and the fixed end moves out to the next reading still trusted. While the mode is
  on, a click on that road (3D or chart) moves the nearer end of the stretch and a drag across the chart sets it; Esc ends it.
  The chart strikes the released readings through. Deleting the answer gives the readings back. A stretch that does not reach
  any unresolved road changes nothing (the page says so).
- **Every place in view is answered here.** The server solves every unit with unresolved road in the current unit's window
  (each on its own, as before) and lays the results onto the page, so every orange road in view takes pins and the other
  answers, and they are saved under that road's way (they then belong to its unit). The result table groups the stretches by
  place (unit id, link to open it alone); the answers list holds the answers touching any of them. "How this place was
  grouped" says in one sentence why these roads are one place (unresolved road within 25 m of other unresolved road in the
  same census structure, units.py `LINK`), which other places are in view (links) and which others share its work item.
  Undo (Ctrl+Z) for the session; Save draft (S); Accept (locks the place's answers; Unlock in the list to change one).
- ← / → step through the queue in the final queue's order of work (`queue.json`: pattern groups, hardest to undo first; open
  units by queue position, then the closed ones). Filters: needs a decision / closed by a default / every place; today's baked
  area / the new area; the kind of place, each with its counts and progress (n accepted / n drafts / n open). The line under
  the filters gives the same for the current place's kind and area. (Progress finds the units an answer touches by its ways,
  without solving: a long answer can count against a neighbour that shares a way.)
- Deep links: `#u=<unit id>` and `#w=<OSM way id>`. Unit ids are now kept across runs where a unit holds the same unresolved
  road (units.py `assign_ids`), but a split or new unit still gets a new id; way ids do not change, so the page writes both
  and resolves `#w=` through the server (`/api/way/<id>`) when the id is stale. Restart the server with its full path
  (`$V -I tools/proto/review/serve.py`) so `pkill -f "[r]eview/serve.py"` finds it.
- Closed by a default: the header says which rule closed the place and what it set (units.py's `resolution`); the roads show
  the default's own profile (green): the DEM for defaults 4 and 6, the straight line between the measured ends for 5 and 8,
  the samples on the line for 2. **Overturn: reopen as decide** writes a `reopen` answer: the place is then solved as an open
  one, with the owner's pins. Deleting the reopen answer restores the default.
- Readings of what is over the road (units.py's `over` flag: 1 the deck of something over the road, found from the evidence
  for any tag class by `city/observed.py` `over_road()` and already hidden upstream, so these samples are unmeasured in the
  snapshot; 2 the street over a bored tunnel; 4 water read as the road under a bridge; 8 the reading of what is over the road
  just past a hidden stretch, found by `city/observed.py` `over_end()` (the street over a tunnel portal, the deck a road dives
  under) and also hidden upstream; and `city/observed.py` `end_fixes()`, also hidden upstream: 16 `under_end`, the ground
  under a road on a deck; 32 `beside_end`, the rim of a cut beside the road; 64 `over_both`, what is over the road where the
  road's own surface is seen on both sides of the stretch; 128 `zone_cut_gap`, the bare-earth DEM past a deck outside the
  scan zone, no-data) are struck through in the chart and
  left out of the solve; the samples join the place's own run. "use flagged readings" puts them back (for bits 1, 8 and
  16-128 there is no reading left to put back; the dropped reading is `h_over` in `queue/review/samples.npz`). The readings
  dropped upstream (bits 1, 8, 16-128) are drawn struck through at their height (dashed orange ring, "reading dropped by
  rule"), and the hover readout names the rule.
- Today's game (origin/main's `net.bin.gz`, matched to the samples by units.py `_game_match`) is a thin green line in the
  chart and the 3D view, for deferred roads and "how does this compare with today". The game keeps no OSM way ids: the match
  follows one game road along the road (a path solve with the sample's own height and the OSM layer), and where another game
  level is about as likely no height is given (`game_conf` 2), so the line has a gap there instead of hopping levels.
- An open-ended run (nothing fixed beyond it) carries on at the grade it arrives with for 30 m and is then left unsolved
  (dark grey, "needs a pin at the far end").
- Unknown sample states (a newer units.py) are drawn as plain ground with a console warning; they never stop the page.

## answers.json

```json
{"format": 1, "answers": [ {
  "id": "a-20261213-3f9c1a",
  "kind": "pins",                                   // pins | level | use-dem | defer-to-game | note | reopen | release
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
  - `release`: the scan's readings on the stretches are not this road (e.g. the street over a tunnel portal). In the solve
    they lose their measured / mixed / eased / ground role and are free like hidden samples; a released measured sample joined
    to a unit's run (along the road, or at an OSM node inside the run on a road with nothing of another unit) becomes the
    unit's own, so it is solved with it and takes pins; the fixed end moves out to the next sample still measured. Deleting
    the answer restores the readings. (Another unit's own hidden or mixed samples stay that unit's: the release reaches them
    through that unit's solve.)
  - `reopen`: the owner overturns the approved default that closed the place (units_all.json `status: closed`): the
    stretches (the place's runs) are solved as an open place and no longer get the default's profile. The units file is never
    edited: the overturn is this answer.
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
  pulls more than 3 m off the road's own nearest measurement is reported as suspect. A chain tied at a node to a chain with
  something fixed counts as held there (the open-end guard below does not cut it);
- **hand-over**: where a run ends at road outside the rebuild (state `out`, e.g. the Lincoln Tunnel on into New Jersey) with
  no measurement there, the first sample beyond is held to today's game height (`game_h`, units.py `_game_match`, where it is
  given). Before this, such an end had nothing fixed: the run held its grade 30 m from the other end and the rest was unsolved.

Measured samples keep their measured heights; unit samples take the solved ones. Then, reported, never corrected: per
stretch the steepest grade (warning over 8%), the gap from the road surface to the scan deck surface over it (the top layer;
a lower layer only when it is a separate deck, more than 3 m under the top; warning under 4.3 m), a hump (rising above or
dipping below both measured ends by more than 0.3 m without a pin), stretches with nothing fixed; per crossing (no shared
node) the gap between the two roads and whether the order contradicts OSM; per level answer its own minimum gap and the
one-deck step.

**Locality.** Unit membership is disjoint: each unresolved piece of road has one owner (`data.Data.owner`). A unit's system
holds only the snapshot's measurements in its window plus the effects of answers on its own samples (and on measured samples
next to them that no other unit owns, which an answer may claim). Ties into another unit's unresolved road are dropped and
listed ("continues into ..."). One exception, on purpose: a pin or a release AT an OSM node inside one of a unit's runs is
seen by that unit even when it is keyed to another unit's way (units that share a node both take it; a pin within 0.5 m
of the node along its way, a released sample within 3 m). `test_locality.py` gives the neighbour of a unit wild answers (a pin 25 m up on every run, DEM,
defer, surface) and checks the unit's result is identical and the neighbour's is not, for pairs found from OSM ways
(the GWB approach, the Sheridan / Bruckner ramps, the Verrazzano approach in Staten Island) and their neighbours.

## Data it reads

`units.py` exports what the tool needs to `queue/review/` (`export_review`; the map's files are unchanged, byte for byte):
`samples.npz` (per sample: state, state before the defaults, owning unit, the over-the-road flags, what each scan deck layer
is: an OSM way or a structure without a road, today's game height and its distance), `units.json` (per unit: pieces by sample
index, runs with their measured end samples, stations and heights), `roads.json` (a usable label for every road, e.g. "ramp
from Riverside Drive to US 9") and `crossings.json` (each crossing with the units it belongs to). Without them the tool falls
back to rebuilding states from `queue/view/state.json` and membership from the unit boxes.


A snapshot made by `snapshot.py` under `<cache>/review/snap/` (APFS clones of `network/`, `observed/`, `queue/`,
`ground/checked`), plus the stage-0 sources through `city/city.py` (points, outlines). The unit's samples, states and
pieces are rebuilt from the snapshot (`queue/view/state.json` for the states) because `units.py` keeps them in memory only.
