# Road review: deciding the "decide" places one at a time

The owner's tool for the work units of the New York road rebuild that the rules cannot settle (`PIPELINE.md`; queue in
`~/.cache/skywright-real/nyc/planimetric/city/queue/`). Per unit: what the 2017 scan measured, what is unresolved and why, an
answer authored as a few height pins or a level choice, and the re-solved result at once.

```
V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
$V -I tools/proto/review/serve.py            # http://localhost:8375/   (#u=R0082 opens a unit; #w=68325078 the unit holding OSM way 68325078)
$V -I tools/proto/review/test_locality.py    # what a change can and cannot move (groups, parts, pins, meeting points)
$V -I tools/proto/review/test_groups.py      # places solved together, through the server (scratch answers copy)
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
| `test_locality.py`, `test_groups.py`, `test_release.py`, `snapshot.py`, `shots.sh` | as above |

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
  (each with the places it is solved together with, below) and lays the results onto the page, so every orange road in view takes pins and the other
  answers, and they are saved under that road's way (they then belong to its unit). The result table groups the stretches by
  place (unit id, link to open it alone); the answers list holds the answers touching any of them. "How this place was
  grouped" says in one sentence why these roads are one place (unresolved road within 25 m of other unresolved road in the
  same census structure, units.py `LINK`), which other places are in view (links) and which others share its work item.
  "Solved together with ..." (above the result table) names the places solved as one system with this one (links); while a
  change is unsaved, any of their stretches it moves by more than 5 cm is marked "moved 0.14 m by this change" (also when that
  place is outside the view).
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

**Places that meet are solved together.** Two places TOUCH where one's unresolved road reaches the other's with no trusted
reading between: along a road (one's run ends where the other's starts, or only set-aside readings lie between: released
ones, and ones units.py flags as what is over the road unless "use flagged readings" is on), or at an OSM node inside one's
run where the other road carries the other's run (`solve_unit.reach` / `touching`, symmetric). A place's **group** is the
closure of that (`group_of`); it changes with release answers and the toggle, never with pins. On the 2026-12-13 snapshot
1084 groups for 1121 road places: 1063 alone, 14 pairs, 3 of 3, 2 of 4, 1 of 5 (Bruckner ramps), 1 of 7 (LaGuardia
Terminal B); e.g. R0340 (Lincoln Tunnel north tube) + R0501 (the ramp at its portal node), R0082 + R0083 + R0332 (GWB lower
level). A group is one system (`solve_group`, cached on the answers that touch it; about 50 ms for the largest once its
window is loaded), so every place in it agrees where they meet, and an answer saved (draft or accepted) in any member
changes the others when they are opened, whichever is open. The page says "Solved together with ..." (links) and, while a
change is unsaved, marks every stretch of another place that it moves by more than 5 cm (also members outside the view).

The system holds every line (road piece in the members' windows) with their samples. Unknowns: the members' own unresolved
samples (and the readings their answers claim), up to 4 trusted readings either side, and inserted pin / join stations.

- **pieces**: a stretch of the places' own samples on one line plus its own copies of the trusted readings either side.
  Pieces meet only at an OSM node where both roads are the places' own there: **one unknown for the node** (same node = same
  surface, exactly; before, a soft tie let roads at one node differ, e.g. the Lincoln portal ramps by 5 cm and R0339's two
  ramps by 25 cm). A node at a trusted reading is a data row to that reading and never joins two pieces, so the system falls
  apart into independent **parts** bounded by trusted readings, each solved on its own;
- **minimum curvature**: (grade after − grade before) / 0.01 at every interior node, a discrete smoothing spline: between
  fixed points the natural cubic spline, past the last fixed point it carries on at the grade it arrives with;
- **data**: trusted readings, "use the DEM" and "surface" targets held to 3 cm; pins to 0.5 mm (hard). Two pins at one node
  that ask different heights cannot both hold: the node takes between them and the page warns ("pins at one junction ask for
  different heights");
- **joins**: a shared node whose other road is measured there pulls to that height ("eased from its join"), unless a pin is
  within 15 m (the owner decides); a join that pulls more than 3 m off the road's own nearest measurement is reported as
  suspect. A chain tied at a node to a chain with something fixed counts as held there (the open-end guard does not cut it);
- **hand-over**: where a run ends at road outside the rebuild (state `out`, e.g. the Lincoln Tunnel on into New Jersey) with
  no measurement there, the first sample beyond is held to today's game height (`game_h`, units.py `_game_match`, where it is
  given).

Measured samples keep their measured heights; the places' samples take the solved ones. Then, reported, never corrected: per
stretch the steepest grade (warning over 8%), the gap from the road surface to the scan deck surface over it (the top layer;
a lower layer only when it is a separate deck, more than 3 m under the top; warning under 4.3 m), a hump (rising above or
dipping below both measured ends by more than 0.3 m without a pin), stretches with nothing fixed; per crossing (no shared
node) the gap between the two roads and whether the order contradicts OSM; per level answer its own minimum gap and the
one-deck step.

**Locality**, in its right form now that touching places are one system: a change moves only the part it is in, the
unresolved road it reaches without crossing a trusted reading, across every place in it; nothing in another part or another
group moves, bit for bit. Pins and accepted answers' heights hold (they do not move), but the curve is smooth through them,
so a change on one side of a pin still bends the other side as far as the next trusted reading (a few cm in the checks).
`test_locality.py` checks: other groups untouched by wild answers (pairs from OSM ways: GWB approach, Sheridan / Bruckner,
Grand Concourse tunnel, Verrazzano approach, Lincoln Tunnel); parts bounded by trusted readings untouched by a wild pin in
another part; saved pins held; one height at every node where places meet; a pin 15 m inside the Lincoln tube moves R0501.
`test_groups.py` runs the server on a free port against a temporary copy of answers.json and checks, through the page's own
calls: a saved draft and a saved accepted pin inside A change B when B is opened later; a pin put from A's page on a place
in view that shares no node with A is saved, listed and used when that place is opened; an unsaved change (live solve)
reports the knock-on and changes nothing else.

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
