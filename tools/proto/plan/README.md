# Stage 4: plan shape (NYC road rebuild)

Per road and station: the carriageway edges and centre, the lane layout across it, and the junction areas. Everything is
derived by rule from measured sources. The city's roadbed polygon *is* the carriageway outline for drawing: this stage
does not redraw kerbs. It derives the per-road quantities that lanes, markings, traffic and hand-overs need, and records
where each value came from. See `../PIPELINE.md`.

## Inputs (read-only)

- Stage 2 network, as a snapshot copied into `plan/snapshot/` at the start of a run (`run.sh` refreshes it):
  `network/roads.json`, `network/levels.pkl` (ways with tags and per-way level stretches), `network/junctions.json`,
  `network/nodes.npz`, `queue/handover.json`.
- Stage 0 sources through `city/city.py`: `roadbed` (sub_code 350010 = the city's intersection pieces, 350020 =
  shoulder), `median`, `sidewalk` (view only), `cscl` (street width in ft, travel and parking lane counts, traffic direction),
  `bike` (NYC DOT routes: current, on-street).

Everything is keyed by OSM way id and station, never by road index. A road is keyed by its first way id, signed by the
direction it is walked (`key`). A station is `(way, s_way)`: the signed way and the distance along that way in its own
stored direction. Station spacing is 2.5 m along the road. Every second station falls on stage 2's 5 m samples.

## Outputs (`~/.cache/skywright-real/nyc/planimetric/city/plan/`)

| file | content |
|---|---|
| `stations.npz` | one row per station: `road` (row in roads.json), `s`, `x`, `z`, `tx`, `tz`, `way`, `s_way`, `level` (0 ground, 1 under a structure, 2 deck, 3 tunnel), `state`, `eL`, `eR` (signed offsets of the left/right carriageway edge from the OSM line along the left normal, m), `src`, `sh_l`, `sh_r` (shoulder widths), `share` (kind of shared roadbed), `flags`, `cL`, `cR` (smoothed edges used for lanes) |
| `roads.json` | per road: `key`, `ways`, `name`, `cls`, `boro`, `oneway`, `i0`, `i1` (station rows), `stretches` (per way: lanes per direction, parking and bike per side, each with its source, the strip template and the rule adjustments) |
| `lines.npz` | lane lines per way stretch: `kind` (centre, lane, parking, bike, edge), `i0`, `i1` (station rows), `off` (offset per station from the OSM line, NaN inside junctions) |
| `junctions.json` | per junction: member nodes (lat/lon), polygon, source (`city intersection piece` or `edge geometry`), arms (road key, mouth station, stop line, heading), continuations, flags |
| `joins.json` | plain joins (two roads end to end): lanes either side, whether the lines continue |
| `handover.json` | width and lane layout at every hand-over crossing |
| `checks.json`, `checks.txt`, `failures.json` | the numbers below, and every failure with its pattern |

`state`: 0 measured, 1 junction (inside a junction area: no edges; nothing is invented), 2 no roadbed (fallback width),
3 structure (deck or tunnel: fallback width, flagged), 4 measured but off the OSM line (line up to 3 m outside the roadbed).
`src`: 0 roadbed, 1 roadbed shared (split by lane count), 2 CSCL street width, 3 class rule, 4 interpolated over a gap <= 10 m.

## Rules

- **Cross-section:** along the road's left normal, +/- 40 m, against roadbed minus median (the median wins where the two
  overlap). The interval containing the station is the carriageway. If the station is off the roadbed, the nearest interval
  within 3 m is used (state 4).
- **Shared roadbed:** other roads' lines crossing the interval at under 30 degrees share it. The interval is split in line
  order, in proportion to each road's travel lanes. Kind: opposite directions (one street mapped as two one-ways), an added
  lane (one of the two is a `_link`), or parallel roads (both are main roads).
- **Median:** a median between two intervals separates two carriageways, so each one-way road gets its own. A two-way way
  drawn on a median takes both intervals, with the median between them.
- **No roadbed:** CSCL street width (if a parallel CSCL segment lies within 10 m), otherwise lanes x 3.3 m + parking
  (2 x 2.4 m on streets, none on links, motorways and trunks). The centre is the OSM line.
- **Lanes:** per way. Travel lanes and one-way come from OSM (`lanes`, `lanes:forward`, `lanes:backward`, `oneway`), then
  CSCL (`number_travel_lanes`, `trafdir`), then the width rule. Parking comes from OSM `parking:*`, then CSCL
  `number_park_lanes`, then the rule. Bike lanes come from OSM `cycleway*`, then NYC DOT bike lanes. Strips are laid from
  each kerb inwards (shoulder, parking 2.4 m, bike 1.5 / 2.1 / 3.0 m); travel lanes share the rest evenly.
- **Width rule (per stretch):** if a travel lane would be wider than 4.6 m, add rule parking (up to one per side), then, if
  the count did not come from data, add travel lanes. If a lane would be narrower than 2.6 m, drop rule parking, then data
  parking, then (if the count came from the rule) lanes, down to 1 per direction.
- **Allocation (per station):** parking strips stretch to 3.0 m or shrink to 2.0 m to keep lanes inside 2.6-4.6 m. With a
  count from data, width still left over goes to a `buffer` strip next to the parking (recorded per station, reported; a
  buffer over 2.5 m is a review pattern, as it usually means a lane, bike lane or parking the sources don't record). Lane
  lines are offsets from the OSM line, from edges smoothed over 5 stations that may only narrow (never past the measured
  edge). No lane lines on decks and tunnels (stage 6).
- **Junction area:** the city's intersection piece (roadbed 350010) at the node; nodes sharing a piece form one junction.
  Per arm, the *mouth* is the first station from which, for 3 stations, both edges change < 0.2 m per station and lie
  within 2 m of the arm's own edges 15-60 m out. At a piece, the kerb flare between the piece's edge and the mouth (up to
  15 m) joins the junction. With no piece, the polygon is the roadbed around the node inside the hull of the mouth lines
  (+ 8 m), cut at every mouth line; nodes reached along an arm before its mouth (15 m if it has none) join the cluster.
  Every ground station inside a final polygon is a junction station. A node whose arms meet at under 20 degrees is a
  merge or diverge (gore): its mouth search stops at 20 m and it is flagged for review.
- **Stop line:** 1.0 m outside the polygon's exit along the arm (on the first station there with edges), across the
  incoming half (the whole width on a one-way road into the junction). Arms pair across a junction by same name/ref
  (at most 60 degrees), then straightest (at most 35 degrees), respecting one-way flow.
- **Plain join, cul-de-sac:** not junctions. Lines continue.

## Checks (deterministic; `checks.py`)

1. Share of ground-road length with a measured edge on both sides (excluding junction stations). Target: >= 90%.
2. Centre offset, OSM line to measured centre: p50 and p95.
3. Width continuity: steps > 1 m between consecutive measured stations outside junctions. Each is listed and sorted into a pattern.
4. Travel lanes outside 2.6-4.6 m after allocation (stations, and length).
5. Junction polygons that failed (no piece and no mouth, empty polygon, node off the roadbed).
6. Roads with no roadbed, by class and borough (length).
7. Lane-line vertices more than 0.1 m outside roadbed minus median. Target: ~0.

## Run

```
V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
tools/proto/plan/run.sh          # snapshot -> stations -> sections -> assemble -> junctions -> checks (3 processes)
$V -I tools/proto/plan/serve.py  # viewer on http://localhost:8376/
```
