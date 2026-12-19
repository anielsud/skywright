# The people (#642 P7: src/gfx/layers/people.js). What parity.py needs for them beyond their names.
#
# F.ac.crew   the crew in and on the player's vehicle: part of the Classic owner F.ac.root. Classic shows the owner,
#             keeps the direct children that hold a figure (crew.js's crewRig), and just before each shot every other
#             drawn thing under the owner (the vehicle's parts, batches, lamps, glass) goes to layer 30, so only the
#             people are drawn. New: the layer alone (the vehicle's own layer, F.ac.root, is hidden by Layers.only).
# walker      the player on foot (walker.js: a scene child named 'walker'): an owner of its own, nothing to add here
#             but the pose: tools/test/parity_people.md's poses get the walker out with __S.F.walker (see the notes).
# world.crowd.group  the pedestrians (crowd.js): an owner of its own (gpuBench names it so). Its time is pinned for
#             the shot (crowd.js U.uCrT: the people's walk is worked out from it) on both sides.
IN_CREW = "((o) => { for (let p = o; p; p = p.parent) if (p.userData?.crewRig) return true; return false; })"

LAYERS = {
    'F.ac.crew': {
        'owner': 'F.ac.root',
        'keep': "((o) => { let k = false; o.traverse((x) => { if (x.userData?.crewRig) k = true; }); return k; })",
        'shot': f"(() => {{ const inCrew = {IN_CREW}; __S.F.ac.root.traverse((o) => {{ if ((o.isMesh || o.isSprite || o.isPoints || o.isLine) && !inCrew(o)) o.layers.set(30); }}); }})()",
    },
    # the walker: got out of the vehicle (main.js getOut, through the game's own action) after the pose's streaming, the
    # flight paused again; the shot's pose is then pinned with --js, e.g. mid-stride:
    #   --js "const w = __sky.F.walker; w.v.set(-Math.sin(w.heading) * 1.6, 0, -Math.cos(w.heading) * 1.6); w.phase = 0.25; w.sync(0)"
    # the crowd: every chunk within 400 m of the camera worked out now (crowd.js chunkGen, as tools/test/crowd.js does), a
    # gather from the camera, and the people's clock pinned (their walk is worked out from it in the vertex stage)
    'world.crowd.group': {
        'prep': "(async () => { const W = __S.F.world, C = W.crowd, cam = __S.rig.cam; if (!C?.on) return 0; for (const k of W.layout.active?.keys?.() || []) if (!C.chunks.has(k)) C.chunks.set(k, { c: W.layout.active.get(k), cells: null }); const far = (e) => Math.hypot(e.c.L.x0 + e.c.L.size / 2 - cam.position.x, e.c.L.z0 + e.c.L.size / 2 - cam.position.z) > 400; for (let i = 0; i < 2000 && (C.gen || [...C.chunks.values()].some((e) => !e.cells && !far(e))); i++) C.update(cam); C.dirty = true; C.update(cam); return C.stats.people; })()",
        'shot': "(() => { const C = __S.F.world.crowd; if (C?.on) C.U.uCrT.value = 200; })()",
    },
    'walker': {
        'prep': "(async () => { const F = __S.F; if (!F.onFoot) { F.paused = false; __S.onAction('exit'); for (let i = 0; i < 40 && !(F.onFoot && !F.blink); i++) await new Promise((r) => setTimeout(r, 100)); F.paused = true; } return !!F.walker; })()",
    },
}
