NYC streets/tunnels survey and the measured-ground prototype (see the GitHub issue). Scratch scripts, paths hard-coded to a
scratch dir (P): edit before use.
  mosaic.py OUT NAME x0 x1 z0 z1   1 m 3DEP DEM over a game-frame box -> NAME.f32 + NAME.json (lat/lon box)
  sample.mjs                       probe.mjs probe: stratified random sample of road stations (class x terrain), the layout
                                   surface, pavements, physics deck and the traffic car height (Vehicles.pathPoint)
  truth.py / analyse.py            3DEP truth per sample (50 m windows) and the per-stratum error tables
  area.mjs / cmp.py / why.mjs      dense metrics over the two test areas, before/after, and where steep cross-slopes are
Prototype bake: SKY_DEM=lowerman.json,wahts.json node --import ./tools/test/node/setup.mjs tools/bake/layout.mjs nyc:<chunks>
