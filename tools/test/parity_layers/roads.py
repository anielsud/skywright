# world.roadGroup.ribbons (#642 world rest, src/gfx/layers/roads.js): the road tiles' tarmac, decks' carriageway,
# shoulders, pavements with their kerbs and the paths and plazas, part of Classic's world.roadGroup (src/roads.js
# buildRoadMeshes; its structures are world.roadGroup.structures, road_structures.py). Classic keeps only the children
# drawn with the ribbons' materials (roads.js group.userData.ribbonMats; the skirts off a city).
KEEP = ("((o, F) => { const R = F.world.roadGroup?.userData.ribbonMats; if (!R) return false;"
        " return [R.tarmac, R.deck, R.shoulder, R.walk, R.path, F.world.loc.city ? null : R.skirt].filter(Boolean).includes(o.material); })")
# airport.road (roads.js): the airport's landside road, an unnamed child of the World's group in Classic (airportGround.js
# 'landside road'): named here by 'objects'
ROAD = "((F) => (F.world.airportGround?.meshes || []).filter((m) => m.name === 'landside road'))"
LAYERS = {
    'airport.road': {
        'objects': ROAD,
    },
    'world.roadGroup.ribbons': {
        'owner': 'world.roadGroup',
        'keep': KEEP,
    },
}
