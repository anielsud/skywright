# Stage browser: dump format

The road pipeline (rm9 -> rm29 -> rm33 -> net/build.py) writes what each stage produced into
`tools/proto/stages/out/<AREA>/`. The browser (`tools/proto/stages/view/`) renders whatever the manifest lists; it knows
nothing about the pipeline. Coordinates are game metres: x, z in plan, y up. Round to cm.

## manifest.json

```json
{ "area": "B", "box": [x0, z0, x1, z1],
  "stages": [ { "id": "s2-levels", "title": "Levels from the scan", "script": "rm29_coverage.py",
                "what": "One plain sentence: what this stage takes and what it changes.",
                "layers": [ { "id": "...", "title": "...", "type": "...", "file": "...", "on": true, ...type fields } ] } ],
  "roads": "roads.json" }
```

Stages are listed in pipeline order, raw sources first, final mesh last. `on` = shown when the stage is selected.

## Layer types

- `lines`: `{items: [{id, name?, road?, xz: [[x,z],...], y?: [...], cat?: [...] | "name", val?: [...]}], cats?: {name: "#hex"}, unit?}`.
  `cat` is one category for the line or one per vertex; `val` a number per vertex (coloured on a ramp). No `y` = draped at
  the layer's `y0` or on the final mesh.
- `polys`: `{items: [{id, cat, rings: [[[x,z],...], ...holes], y?}], cats}`.
- `points`: `{xz: [[x,z],...], y?: [...], cat?: [...], val?: [...], cats?}`.
- `whiskers`: `{items: [{road?, from: [x,y,z], to: [x,y,z], d: metres, rule: "short name of the rule that moved it"}], rules: {name: "#hex"}}`.
  One per sample that a stage moved by more than the layer's `min` (give `min` in the manifest entry). Plan moves and
  height moves are separate layers.
- `image`: a PNG over `box: [x0, z0, x1, z1]` in the manifest entry (north-up in game axes: +x right, +z down), with
  `legend: [{label, color}]` or `ramp: {min, max, unit}`.
- `mesh`: header JSON `{nv, nt, v: "x.f32" (x,y,z per vertex), t: "x.u32", tricat?: "x.u8", cats?: {"0": {label, color}, ...}}`,
  raw little-endian files beside it.

## roads.json (the per-road table; drives the profile charts)

```json
{ "roads": [ { "id": 12, "name": "...", "cls": "motorway", "wids": [osm way ids],
    "s": [station m per sample], "xz": [[x,z] per sample],
    "y": { "<series id>": [per sample, null where none] },
    "w": { "<series id>": {"L": [...], "R": [...]} },
    "src": ["measured" | "eased" | "pinned" | "clearance" | "gradecap" | "junction" per sample],
    "deck": [0|1 per sample], "bounds": {"clear_max": [...]?} } ],
  "series": { "<series id>": {"title": "...", "stage": "<stage id>", "color": "#hex"} },
  "src": { "measured": {"label": "...", "color": "#hex"}, ... } }
```

Series are in pipeline order, so a chart reads left-to-right as the road's history: scan samples, smoothed, solved, after
junctions, the final mesh sampled back on the centre line.

## Source categories (final mesh `tricat`, road `src`)

`measured` (scan within tolerance), `smoothed` (measured, moved by smoothing), `eased` (unmeasured, interpolated from
measured ends), `pinned` (set by corrections.json), `invented` (a rule's guess: fills, corners, defaults), `terrain` (DEM).

## Extensions written by the dumps (tools/proto/stages/dump.py; everything above is unchanged)

All optional; a viewer that ignores them still works.

- Stage entry `stats`: free-form numbers for the stage. `stats.moves` = `{"<what moved>": {samples, moved, min_m, p50, p95,
  max}}`: how many samples the stage moved by more than `min_m`, and p50/p95/max (m) of those moves.
- `lines` items may carry `wid` (an OSM way id) or `lines` (the road lines a way went into); `lines` and `points` files may
  carry `unit` (for `val`). `points` files may carry `label: [...]` (hover text per point).
- Mesh `cats` can be any categories (the scan mesh uses ground/deck sheet materials); the final mesh uses the source
  categories with one more: `6` = `face` (kerb faces, walls, barriers: vertical, placed by rule).
- roads.json: `wseries` = titles for the `w` series (`{"<w id>": {title, stage, color}}`, same shape as `series`); per road
  `layer` (OSM layer per sample), `flags: {hidden, pscan, corrected}` (0/1 per sample), `bounds.clear_min` (a road over a
  cover must stay above it), `xz_built` (build.py's centre line: same samples as `xz`, moved in plan). `w` offsets are from
  the centre line named in the series title (rm33's for `section`/`model`/`kerb_meas`, build.py's for `kerb_built`).
- Road `src` adds `smoothed` (measured, moved > 5 cm) and `overridden` (measured, but the area-wide solve let the scan go as a
  drape); `junction` = moved > 5 cm by build.py's junction agreement (it overrides the model's source).
