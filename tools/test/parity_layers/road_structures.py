# world.roadGroup.structures (#642 P3, src/gfx/layers/roadStructures.js): the road network's bridges, tunnels and street
# lamps, part of Classic's world.roadGroup (src/roads.js buildRoadMeshes: every road tile's meshes). Classic keeps only
# the children drawn with the structures' materials (roads.js group.userData.structs: the concrete, the tube's lining, its
# light strip, the lamp posts and their glow); the road ribbons in the same tiles are not ported yet
# (src/gfx/layers/notes/road-structures.md).
KEEP = ("((o, F) => { const S = F.world.roadGroup?.userData.structs; if (!S) return false;"
        " return [S.concrete, S.tubeMat, S.tubeLight, S.poleMat, S.lampMat].includes(o.material); })")
# world.towns.bridges (src/gfx/layers/landmarkBridges.js): New York's landmark bridges at Low (realLandmarks.js: the
# towers, cables and truss sides, 'bridgeLow:<name>', and every bridge's suspenders, 'bridgeHangers'), children of
# Classic's world.towns.group; Medium up also the traced bridges, 'bridge:<name>', and their 'bridgeCables' (bridgeDetail.js)
LANDMARK_KEEP = "((o) => /^bridge(Low)?:/.test(o.name || '') || o.name === 'bridgeHangers' || o.name === 'bridgeCables')"
# world.layout.structures (src/gfx/layers/layoutStructures.js): the baked layout's retaining walls and railways, objects of
# Classic's world.layout.group (parity.py 'objects': drawn when this layer is wanted, whatever layout.py's prep took off
# the camera; taken off where the layout is shown without it)
LAYOUT_OBJS = ("((F) => (F.world.layout?.group?.children || []).filter((o) => o.isMesh &&"
               " /^layout (walls \\S+|block \\S+ walls|rails \\S+ (near|ballast|deck|tube))$/.test(o.name || '')))")
LAYERS = {
    'world.layout.structures': {
        'objects': LAYOUT_OBJS,
    },
    'world.roadGroup.structures': {
        'owner': 'world.roadGroup',
        'keep': KEEP,
    },
    'world.towns.bridges': {
        'owner': 'world.towns.group',
        'keep': LANDMARK_KEEP,
    },
    'world.towns.bridgeLights': {
        'owner': 'world.towns.group',
        'keep': "((o) => o.name === 'bridgeLights')",
    },
}
