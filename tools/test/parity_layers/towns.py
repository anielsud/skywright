# The towns outside a city (#642 towns, src/gfx/layers/towns.js): world.towns.chunks, the towns' buildings (realBuildings.js
# RealScenery's chunk meshes, `chunkList`), and world.towns.rails, the railways (its `railChunks` and the two stand-ins of their
# materials), and world.towns.river, the canyon's Colorado (its `river`), all parts of Classic's world.towns.group. The walls are drawn with facade_lean (New's wall cut: plain pieces), so
# they differ from Classic's composed program by design, as the city's do: judge them by look (windows, shutters, doors,
# shop fronts, roof colours) with Classic's against Classic's noise floor, not by the thresholds alone.
# Poses: towns_poses.json (islands, Lauterbrunnen, the canyon).
CHUNKS = "((o, F) => { const T = F.world.towns, L = T?.chunkList; if (!L) return false; const K = (window.__towns_keep ||= new WeakMap()); let e = K.get(T);" \
    " if (!e || e.n !== L.length) K.set(T, (e = { n: L.length, s: new Set(L.map((c) => c.m)) })); return e.s.has(o); })"
RAILS = "((o, F) => { const M = F.world.towns?.railMats; return !!M && (o.material === M.ballast || o.material === M.steelM || (o.children || []).some((c) => c.material === M.ballast || c.material === M.steelM)); })"
LAYERS = {
    'world.towns.chunks': {'owner': 'world.towns.group', 'keep': CHUNKS},
    'world.towns.rails': {'owner': 'world.towns.group', 'keep': RAILS},
    'world.towns.river': {'owner': 'world.towns.group', 'keep': "((o, F) => o === F.world.towns?.river)"},
}
