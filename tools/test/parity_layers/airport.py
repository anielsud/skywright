# The airfield's paint and lights (#642 P8, part; src/gfx/layers/airport.js, src/gfx/layers/notes/traffic-airports.md).
# Their Classic objects are unnamed direct children of the World's group (misc_Mesh, misc_Points): the prep names the
# ones the layers draw (airport.js airportParts, the same choice in both modes), so each layer is a set of owners of one
# name; the PAPI and the rabbit are World properties (world.papi, world.rabbit: layers of their own). The rabbit's run (World.update by the World's clock, which the two launches reach at different times) is pinned
# off for the shot. Note: world.js paints the taxiway's and apron's textures with Math.random (grain, slabs, oil stains),
# so they differ from launch to launch in Classic too: the noise floor (--b classic) is not zero there.
AIRPORT_PREP = """(async () => { const { airportParts } = await import(new URL('src/gfx/layers/airport.js', location.href).href);
  const W = __S.F.world, T3 = __S.THREE, P = airportParts(W); for (const o of P.ground) o.name = 'airport.ground'; for (const o of P.lights) o.name = 'airport.lights';
  /* (the painted textures made again from one seed, the same in both launches: world.js's own painters, Math.random seeded meanwhile) */
  let s = 12345; const R0 = Math.random; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  try {
    const g0 = W.group;
    for (const r of W.runways) { W.group = new T3.Group(); try { W.buildRunwayStrip({ x: r.x, name: r.name, back: r.back }); } finally { const t = W.group.children[0]?.material.map; W.group = g0;
      const m = P.ground.find((o) => o.material.map?.image?.height === 4096 && Math.abs(o.position.x - r.x) < 1); if (m && t) m.material.map = t; } }
    const tex = { '128x256': W.taxiTexture('taxi'), '128x512': W.taxiTexture('conn'), '1024x2048': W.apronTexture() };
    for (const o of P.ground) { const im = o.material.map?.image, t = im && tex[im.width + 'x' + im.height]; if (t && o.material.map !== t) o.material.map = t; }
  } finally { Math.random = R0; }
  return P.ground.length + P.lights.length; })()"""
RABBIT_OFF = """{ const W = __S.F.world; if (W.rabbit) { const c = W.rabbit.geometry.attributes.color; c.array.fill(0); c.needsUpdate = true; } }"""
LAYERS = {
    'airport.ground': {'prep': AIRPORT_PREP},
    'airport.lights': {'prep': AIRPORT_PREP},
    'world.papi': {},  # (a World property: Classic's tools name it already)
    'world.rabbit': {'shot': RABBIT_OFF},
}
