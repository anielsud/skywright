# world.towns.bridges (src/gfx/layers/landmarkBridges.js): New York's landmark bridges at Low (realLandmarks.js: the
# towers, cables and truss sides, 'bridgeLow:<name>', and every bridge's suspenders, 'bridgeHangers'), children of
# Classic's world.towns.group; Medium up also the traced bridges, 'bridge:<name>', and their 'bridgeCables' (bridgeDetail.js)
LANDMARK_KEEP = "((o) => /^bridge(Low)?:/.test(o.name || '') || o.name === 'bridgeHangers' || o.name === 'bridgeCables')"
LAYERS = {
    'world.towns.bridges': {
        'owner': 'world.towns.group',
        'keep': LANDMARK_KEEP,
    },
    'world.towns.bridgeLights': {
        'owner': 'world.towns.group',
        'keep': "((o) => o.name === 'bridgeLights')",
    },
}
