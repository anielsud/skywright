# The airfield's paint and lights (#642 P8, part; src/gfx/layers/airport.js, src/gfx/layers/notes/traffic-airports.md).
# Their Classic objects are unnamed direct children of the World's group (misc_Mesh, misc_Points): the prep names the
# ones the layers draw (airport.js airportParts, the same choice in both modes), so each layer is a set of owners of one
# name; the PAPI and the rabbit are World properties (world.papi, world.rabbit: layers of their own). The rabbit's run (World.update by the World's clock, which the two launches reach at different times) is pinned
# off for the shot.
AIRPORT_PREP = """(async () => { const { airportParts } = await import(new URL('src/gfx/layers/airport.js', location.href).href);
  const W = __S.F.world, P = airportParts(W); for (const o of P.ground) o.name = 'airport.ground'; for (const o of P.lights) o.name = 'airport.lights';
  return P.ground.length + P.lights.length; })()"""
RABBIT_OFF = """{ const W = __S.F.world; if (W.rabbit) { const c = W.rabbit.geometry.attributes.color; c.array.fill(0); c.needsUpdate = true; } }"""
LAYERS = {
    'airport.ground': {'prep': AIRPORT_PREP},
    'airport.lights': {'prep': AIRPORT_PREP},
    'world.papi': {},  # (a World property: Classic's tools name it already)
    'world.rabbit': {'shot': RABBIT_OFF},
}
