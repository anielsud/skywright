# The places built into the world (#642 world rest, src/gfx/layers/sites.js): the stunt parks, the water park, Evel's
# jump, the rocket launch complex and the marina (each its own Classic owner: the layer has its name), and the Statue of
# Liberty (realLandmarks.js's 'liberty' objects) and the cable-car cables (realBuildings.js 'cableCars'), part of Classic's
# world.towns.group. New draws a LOD at its nearest
# level and leaves out the parks' additive pool glow (sites.js kindOf).
LAYERS = {
    'world.towns.landmarks': {
        'owner': 'world.towns.group',
        'keep': "((o) => /^liberty/.test(o.name || '') || o.name === 'cableCars')",
    },
}
