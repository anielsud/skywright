# City sources (stage 0 of the NYC roads rebuild)

`fetch_city.py` fetches the citywide inputs once. After that, later stages read them from disk through `city.py` and never use the network.
Everything is stored under `~/.cache/skywright-real/nyc/planimetric/city/` and is never committed.

The scope is the five boroughs, with no New Jersey. The scope polygon is NYC Open Data *Borough Boundaries (water areas included)*
(`wh2p-dxnf`). The water-included version is used so that bridges, piers and ferry slips count as inside the city.
`scope_land.json` is the shoreline-clipped version (`gthc-hcne`). Both files are GeoJSON Features in the game frame.

## Running it

```
V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python   # numpy shapely scipy pyproj laspy lazrs tifffile imagecodecs
$V -I tools/proto/city/fetch_city.py vectors        # 1. NYC Open Data layers
$V -I tools/proto/city/fetch_city.py dem            # 2. 2017 bare-earth DEM, 4 ft overview
$V -I tools/proto/city/fetch_city.py points-sample  # 3a. 5 random 1 km blocks: measured size and time
$V -I tools/proto/city/fetch_city.py points         # 3b. EPT points near structures
$V -I tools/proto/city/fetch_city.py status
```

- **Resuming:** every command can be re-run. Anything already on disk is skipped, and every file is written to a temp name and then renamed.
- **Logs:** `city/logs/*.log`. The points run prints one `PROGRESS` line per block.
- **Manifest:** `manifest.json` records, for each layer: source URL, dataset id and name, the dataset's `rows_updated_at`, fetch time, counts and bytes.
- **Network etiquette:** downloads use curl with a generic User-Agent. At most 4 connections go to data.cityofnewyork.us and 8 to the NOAA S3 bucket. Failed requests are retried with backoff.

## Reading it (`city.py`)

```python
import sys; sys.path.insert(0, 'tools/proto/city'); import city
bb = (x0, z0, x1, z1)                       # game frame, m (x east-ish, z south-ish: tools/proto/surface/common.py)
city.layer('roadbed', bb)   # [{'fid', 'geom': [('poly', [outer, *holes]) | ('line', [pts]), ...], 'props': {...}}]
city.shapes('roadbed', bb)  # [(shapely geometry, props)]
city.scope()                # shapely MultiPolygon, the five boroughs (water included); scope(False) = land only
h, g = city.dem(bb)         # float32 [nz, nx] m NAVD88, NaN = no data; g = {'x0', 'z0', 'res'}; cell centre x0 + (i + .5) res
city.dem_at(x, z)           # bilinear samples
city.points(bb, classes=None)  # {'x','z','y' float32 m, 'cls','ret','nret' uint8}
city.points_done()          # the point tiles already fetched (a fetched tile with no file had no points in a zone)
```

- `layer()` returns every feature whose bbox meets the query box, each once, in the order of the source.
- Geometry is not clipped to the box. The `geom` format is the same as `common.rings()`, so per-area code can switch over directly.
- Coordinates are rounded to 1 cm.
- Properties are kept exactly as Socrata serves them: strings, with `None` where empty.

## Layers (`vec/<name>/t_<i>_<j>.npz`: 2 km tiles, `i = floor(x / 2000)`, `j = floor(z / 2000)`)

A feature is written into every tile its bbox meets, and the reader removes the duplicates by `fid`. The two borough layers are
stored whole, as `all.npz`.

The arrays in each tile file are:
- `xy`: float32 coordinates;
- `ring`, `part_ring`, `feat_part`: CSR offsets;
- `fid`, `kind` (0 = polygon, 1 = line), `bbox`;
- `props`: a JSON list.

| name | NYC Open Data id | kept fields |
|---|---|---|
| roadbed, sidewalk, curb, retaining_wall, railroad_struct | i36f-5ih7, 52n9-sdep, 5xvt-8cbk, s2pi-ccum, dwer-xbgx | source_id, feat_code, sub_code, status |
| median | ees7-4ufv | the same + street_nam |
| transport_struct | r9cu-9r7b | the same + name |
| pavement_edge | vs44-rznx | the same + blockf_id, conflated |
| cscl | inkn-q76z | physicalid, names, rw_type, from/to_level_code, lane counts, trafdir, segment_type, widths, speed, ... (see `CSCL` in fetch_city.py) |
| bike | mzxg-pwib | segmentid, status, onoffst, facility classes, ft/tf_facilit, lanecount, dates |
| borough, borough_water | gthc-hcne, wh2p-dxnf | borocode, boroname |

- **Planimetrics:** the 2022 planimetric update, from imagery flown in March 2022 (published April 2024).
- **CSCL:** a live dataset, updated weekly. Its `rows_updated_at` in the manifest gives the version fetched.
- **NBI:** NY 2025 is not copied. It stays at `~/.cache/skywright-real/nyc/planimetric/nbi/NY2025.txt`, which the manifest records.
- **Raw pages:** the original Socrata pages are kept, gzipped, in `raw/<name>/`. A layer can be rebuilt from them without the network.

## DEM (`dem/t_<i>_<j>.npz`: 2 km tiles, 1600 × 1600 px at 1.25 m)

- **Source:** NOAA Digital Coast 9307, *2017 NYC topobathy bare-earth DEM*. It comes as 31 COGs, 1 ft, EPSG:6539, NAVD88 ftUS.
- **Level used:** the 4 ft overview (COG page 2). Files too small to have one use their finest overview at 4 ft or coarser.
- **Resampling:** bilinear onto the global 1.25 m game grid. The result is stored as `h` int16 cm, with -32768 for no data.
- **Clipping:** clipped to the scope plus 100 m. A tile with no data at all is stored as an empty `.empty` file.
- **Raw tiles:** the native-frame overview tiles stay in `raw/dem/ovr/`, so a game tile can be rebuilt offline (about 1.3 GB).

## Points (`pts/t_<i>_<j>.npz`: 500 m tiles)

- **Source:** NOAA 9306, the EPT of the 2017 classified points, EPSG:6347 UTM 18N m, NAVD88 (GEOID18) m.
- **Classes kept:** 1 (unclassified), 2 (ground) and 17 (bridge deck).
- **Where:** only inside the *structure zones*, which are cached in `pts/zones.json`:
  - OSM driveable ways (`highway` = motorway … living_street, service, road, busway) tagged bridge, tunnel or covered, or with a non-zero layer, buffered 30 m;
  - all planimetric transportation-structure polygons;
  - both clipped to the scope.
- **Fetching:** in 1 km blocks (2 × 2 tiles), so that each EPT node is downloaded once per block.
  - Nodes at depth ≤ 7 (≥ 371 m wide) are shared by many blocks, so they are cached class-filtered in `raw/ept/n/`.
  - Deeper nodes are not kept.
  - The LAZ files that the per-area fetches downloaded (`2017/ept/n/`) are reused.
- **Plan:** `pts/plan.json` holds every block's node list. It is computed from the EPT hierarchy alone, before any point download.
- **Stored per point:** x and z as uint16 cm from the tile origin, y as int16 cm, `cls` uint8, and `rn` uint8 (return | nret << 4).

## The new area (scope = all five boroughs, owner 2026-12-13)

```
$V -I tools/proto/city/osm_ext.py fetch          # OSM ways outside the game's cache box (cache untouched) -> city/osm_ext/
$V -I tools/proto/city/zones_new.py plan         # point zones for them (projected size first), then:
$V -I tools/proto/city/fetch_city.py points; $V -I tools/proto/city/zones_new.py record
$V -I tools/proto/city/dem3dep.py fetch          # raw USGS 3DEP outside the hi square -> city/dem3dep/ (main cache reused read-only)
```
`network.py`, `levels.py`, `observed_coverage.py` and `ground_diff.py` read the game's cache merged with the extension
(`osm_ext.elements()`, by way id). Then, in order: `network.py`, `levels.py`, `crosscheck.py`, `census.py`, `observed.py`,
`observed_coverage.py`, `RULES=v1 observed_groups.py` (copied to `observed/rules_v1/`), `observed_groups.py`, `scope_city.py`,
`ground_grids.py out`, `GROUND_GRID=out ground_diff.py evidence|classify|view`, `ground_checked.py build`, `units.py`, then
`python3 audit_draw.py` (system python: Pillow). The previous (baked-area) outputs are in `city/prev_baked/`.

## Scope and review queue (stages 1-3)

```
$V -I tools/proto/city/scope_city.py       # scope = the five boroughs; today's baked area and the new game map area recorded; hand-overs at the city line
$V -I tools/proto/city/observed_groups.py  # stage 1 dispositions; RULES=v2 (default) or v1; the v1 outputs are kept in observed/rules_v1/
$V -I tools/proto/city/units.py            # per-sample states, work units, approved defaults applied, audit, final queue.json / queue.md
python3 tools/proto/city/audit_draw.py     # the audit panels (queue/audit/sheet_*.png, queue/view/audit/<id>.png)
```
`scope_baked.py` is the earlier scope (five boroughs inside today's baked area); `scope_city.py` reuses its extent reader.
Outputs in `queue/`; `units.py` also writes `queue/review/` for the review tool (`tools/proto/review/README.md`: per-sample
states and unit membership, run ends, over-the-road reading flags, deck layer identities, road labels, today's game heights
from `origin/main`'s `net.bin.gz` read with `git show`, crossings by unit). The census map (`census_view/`, port 8372) opens in "What needs doing" mode, which reads `queue/view/`.

## Data-quality fixes (2026-12-13, late)

- **Post-scan is judged from the scan, per deck run** (`observed_groups.py` `post_scan_check`). The census `post_scan` kind
  (NBI year built >= 2017, never the reconstruction year, or OSM construction tags) is only a candidate. Each deck-tagged
  run of a candidate group is `contradicted` (the road model says deck; the 2017 points show none over >= 25 m or >= 30% of
  it: the old ground at the DEM, points but no deck, or a > 1 m jump), `seen` (the scan sees the deck along it: not
  post-scan, whatever NBI says) or `unclear` (scan points on < 50% of it; stays open). Fragments < 15 m take the verdict of
  their way. Only contradicted and unclear runs are post-scan (`observed/post_scan.npy`); a cleared group takes
  `kind_if_not_post_scan` (census). A contradicted run is never a v2b tag correction. Groups record `post_scan` (per-run
  evidence, incl. the share inside the 2022 structure polygons).
- **The reading of what is over the road** (`observed.py` `over_road()`, any tag class, applied in the verdict before the
  zone-cut walk): a run of deck readings > 3 m over the DEM, <= 120 m, that the road's own profile cannot reach from either
  side (each side's own reading within 40 m more than 1 m + 8% x distance below, the run > 2.5 m over the line between them),
  with something over it (a crossing within 15 m, another way's deck or a railway bridge, a city structure polygon, or the
  reading matching a higher road's deck within 1 m). With no own reading on a side, only samples matching the road over it;
  on a deck-tagged road only an island <= 15 m amid hidden road. The samples become hidden; `h_over` keeps the reading;
  `observed/over_road.json` lists the runs. Run: `observed.py --verdict-only`.
- **Today's game height** (`units.py` `_game_match`): per sample the game roads within 8 m, scored by plan distance, height
  against the sample's own (measured, else eased) and OSM layer; a min-sum path along each road with a multi-level
  neighbourhood keeps one game road unless switching pays; `game_conf` 2 (no height given) where another level's best path
  is within 3 of the chosen one. Ramp labels: nearest named road (way-level name) by path distance through unnamed roads,
  against / with the traffic, within 400 m (1,200 m if none).
- **Unit ids are stable** (`assign_ids`): matched by shared unresolved samples to the previous run's `queue/review/units.json`
  (or `UNITS_PREV`); new units numbered after the highest old id. `AUDIT_FRESH=pattern,...` (with `UNITS_PREV`, `AUDIT_PREV`)
  draws a fresh audit for defaults whose inputs changed; the others keep their earlier draw and verdicts.
- Order after a verdict change: `observed.py --verdict-only`, `RULES=v1 observed_groups.py` (copy to `observed/rules_v1/`),
  `observed_groups.py`, `observed_check.py`, `units.py`, `python3 audit_draw.py`. The outputs before these fixes are in
  `city/prev_quality/`.
