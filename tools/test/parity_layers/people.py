# The people (#642 P7: src/gfx/layers/people.js). What parity.py needs for them beyond their names.
# Notes: src/gfx/layers/notes/people.md ("Parity set-ups").
#
# F.ac.crew   the crew in and on the player's vehicle: part of the Classic owner F.ac.root. Classic shows the owner,
#             keeps the direct children that hold a figure (crew.js's crewRig), and just before each shot every other
#             drawn thing under the owner (the vehicle's parts, batches, lamps, glass) goes to layer 30, so only the
#             people are drawn. New: the layer alone (the vehicle's own layer, F.ac.root, is hidden by Layers.only).
#             The pose pinned for the shot: the paused flight left the crew mid-sway (their springs, the bike's lean
#             and the rider's reach for the bars, crew.js update from planeDetail.js updateDetail), at a point that
#             depends on how long each side flew in real time; both sides now settle the same rest pose (stopped, no
#             input, 160 visual steps of 1/20 s, from the pose's camera, the arms' remembered answers dropped: crew.js
#             armSol / gripA, which a coarse pose keeps and a fine one only refines) before the shot. And the detail
#             level (planeDetail.js DetailLOD: chosen with a margin either way, so it depends on the views before):
#             reset to the full figure and chosen again from the shot's camera on both sides. A pose's `crewView`
#             then puts the camera round a figure's head.
# walker      the player on foot (walker.js: a scene child named 'walker', which Classic's owner list calls
#             F.walker.root: the part's owner, every child kept). prep (only for a pose with a `walker` field) gets out
#             of the vehicle through the game's own action (main.js getOut) with the flight running in real time for a
#             moment (its exit spot, the walk camera's chase and its fov all depend on how long that took: they differed
#             between the two sides), then puts the pause back. The shot then pins everything from the pose's own `walker` field:
#               walker: { x, z, heading (rad: 0 faces -z), speed (m/s along the heading), phase (0-1 of a stride),
#                         cam: { az (deg round the walker from straight in front, + to its left), d (m), h (m, the eye
#                                over the feet), look (m, the point looked at over the feet) } }
#             the walker placed on the ground there (Walker.place), its velocity and gait phase set and posed
#             (Walker.sync(0): no time passes), and the camera put at that place relative to the walker (fov: the pose's
#             fov, else 60, the walk camera's).
# world.crowd.group  the pedestrians (crowd.js). prep: the layout settled as layout.py does it (fades ended, every chunk
#             at its wanted level), then every chunk's people worked out AGAIN from the settled layout (crowd.js chunkGen
#             reads the layout's kinds and heights, including its neighbours' near the chunk's edges: worked out while
#             the chunks were still arriving, the two sides had different people), then a gather from the camera. The
#             shot pins the people's clock (crowd.js U.uCrT, which frameGlobals.js sends in slot 1's w for New) to the pose's
#             `crowdT` (default 200) and the fade's camera (U.uCrCam) to the shot's camera.
IN_CREW = "((o) => { for (let p = o; p; p = p.parent) if (p.userData?.crewRig) return true; return false; })"

CREW_POSE = """{ const ac = __S.F.ac; ac.v?.set(0, 0, 0); ac.w?.set?.(0, 0, 0); Object.assign(ac.ctl, { pitch: 0, roll: 0, yaw: 0, throttle: 0 });
  ac.root.updateMatrixWorld(true);
  const L = ac.root.userData.detail?.lod, cam = __S.rig.cam, T3 = __S.THREE, cv = (window.__gotoPose || {}).crewView;
  /* (settled from the pose's own camera (crewPose poses near figures finely and far ones coarsely, by the camera DetailLOD
     last saw), with the arms' last answers dropped (crew.js armSol, gripA: a coarse pose keeps them, a fine one refines
     them locally), so the settled pose depends on nothing before the shot. Settling from a crewView's close camera
     instead made the fine search's end state differ between runs of the same side) */
  cam.updateMatrixWorld(true); L?.update(cam); ac.root.traverse((o) => { const R = o.userData.crewRig?.rig; if (R) { delete R.armSol; delete R.gripA; } });
  try { for (let i = 0; i < 160; i++) ac.updateVisuals(1 / 20, __S.F.world); } catch (e) { console.warn('crew pin', e.message); }
  ac.root.updateMatrixWorld(true);
  if (cv) { /* (then the camera round a figure's head: crewView { fig (index), az, el (deg, in the vehicle's frame; az 0 ahead), d (m), up (share of the figure's height above its middle) }) */
    const figs = []; ac.root.traverse((o) => { if (o.userData.crewRig) figs.push(o); }); const f = figs[cv.fig || 0];
    if (f) { const B = new T3.Box3().setFromObject(f), c = B.getCenter(new T3.Vector3()), h = B.getSize(new T3.Vector3()).y; c.y += h * (cv.up ?? 0.3);
      const az = cv.az * Math.PI / 180, el = cv.el * Math.PI / 180, off = new T3.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(cv.d).applyQuaternion(ac.q);
      cam.position.copy(c).add(off); cam.up.set(0, 1, 0); cam.lookAt(c); if (cv.fov) { cam.fov = cv.fov; cam.updateProjectionMatrix(); } } }
  cam.updateMatrixWorld(true);
  if (L?.figs) { for (const f of L.figs) { f.level = 0; for (const x of f.meshes) if (x.geos.includes(x.m.geometry)) x.m.geometry = x.geos[0]; } L.update(cam); } }"""

WALKER_PIN = """{ const F = __S.F, w = F.walker, r = window.__gotoPose || {}, k = r.walker, cam = __S.rig.cam;
  if (w && k) {
    w.place(F.env, k.x, k.z, k.heading ?? 0, k.y ?? 1e4); const sp = k.speed || 0;
    w.v.set(-Math.sin(w.heading) * sp, 0, -Math.cos(w.heading) * sp); w.phase = k.phase || 0; w.onGround = true; w.air = 0; w.down = null;
    w.sync(0); w.root.visible = true; w.root.updateMatrixWorld(true);
    const c = k.cam || { az: 0, d: 3, h: 1.4, look: 1.0 }, a = w.heading + (c.az || 0) * Math.PI / 180, fx = -Math.sin(a), fz = -Math.cos(a), p = w.x;
    cam.position.set(p.x + fx * c.d, p.y + c.h, p.z + fz * c.d); cam.up.set(0, 1, 0); cam.fov = r.fov || 60; cam.updateProjectionMatrix();
    cam.lookAt(p.x, p.y + (c.look ?? 1.0), p.z); cam.updateMatrixWorld(true);
  } }"""

CROWD_PREP = ("(async () => { const W = __S.F.world, C = W.crowd, LY = W.layout, cam = __S.rig.cam; if (!C?.on) return 0;"
              " const SC = await import(new URL('src/stepClock.js', location.href).href);"
              " for (const c of LY.fading || []) c.gf = c.gfDir > 0 ? 1 : 0; LY.fadeOn?.(performance.now());"
              " for (let i = 0; i < 3; i++) { SC.stepping(() => { LY.dueDirty = true; LY.update(cam); }); await new Promise((r) => setTimeout(r, 450)); }"
              # every active chunk's people worked out again, now, from the settled layout (nobody is knocked over in a shot)
              " C.chunks.clear(); for (const c of LY.active?.values?.() || []) C.chunks.set(c.k, { c, cells: null }); C.gen = null; C.genE = null; C.stats.people = 0; C.stats.chunks = 0;"
              " const gy = LY.heightAt(cam.position.x, cam.position.z), up = gy === gy ? cam.position.y - gy : 0; /* (crowd.js update's own test: the chunks it works out) */ SC.stepping(() => { for (let i = 0; i < 4000; i++) { C.update(cam); if (!C.gen && ![...C.chunks.values()].some((e) => !e.cells && (() => { const L = e.c.L, dx = Math.max(Math.abs(cam.position.x - (L.x0 + L.size / 2)) - L.size / 2, 0), dz = Math.max(Math.abs(cam.position.z - (L.z0 + L.size / 2)) - L.size / 2, 0); return Math.hypot(dx, dz, up) < C.L.reach + 60; })())) break; } C.dirty = true; C.update(cam); });"
              " return C.stats.people + ' people in ' + C.stats.chunks + ' chunks, gathered ' + (C.stats.near + C.stats.far); })()")

CROWD_PIN = "{ const C = __S.F.world.crowd, r = window.__gotoPose || {}; if (C?.on) { C.U.uCrT.value = r.crowdT ?? 200; C.U.uCrCam.value.copy(__S.rig.cam.position); } }"

# knocked over (world.crowd.fallers: crowd.js knock, a Walker in the World's group posed by ragdoll.js; Classic names each
# such group by its .name, 'walker', the player's own being F.walker.root): after the crowd's prep, the person walking
# nearest the pose's `faller` spot at the pinned clock is knocked over with the pose's hit and their ragdoll stepped
# `steps` fixed 1/60 s frames (crowd.js people(), nothing else hitting anyone): idempotent (the prep runs twice: the crowd
# is worked out again from scratch first, anyone still down stood up)
#   faller: { x, z, v: [vx, vy, vz] (m/s, the hit), hop (m/s up), steps }
FALLER_PREP = ("(async () => { const F = __S.F, C = F.world.crowd, r = window.__gotoPose || {}, k = r.faller; if (!C?.on || !k) return 'no faller pose'; await " + CROWD_PREP + ";"
               " C.standAllUp(); C.U.uCrT.value = r.crowdT ?? 200; const o = C.around(k.x, k.z, 3).filter((p) => p.sp > 0).sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0]; if (!o) return 'nobody there';"
               " const ok = C.knock(o, { v: new __S.THREE.Vector3(...k.v), y: o.y + 1.1, hop: k.hop ?? 1.2 }, null, F.env);"
               " for (let i = 0; i < (k.steps || 0); i++) C.people(1 / 60, { env: F.env }); C.fallers.forEach((f) => f.w.root.updateMatrixWorld(true));"
               " return 'knocked ' + ok + ', down ' + C.fallers.length + ', ' + (C.fallers[0]?.rd.state || '-'); })()")

LAYERS = {
    'world.crowd.fallers': {'owner': 'walker', 'keep': '(() => true)', 'prep': FALLER_PREP, 'shot': CROWD_PIN},
    'F.ac.crew': {
        'owner': 'F.ac.root',
        'keep': "((o) => { let k = false; o.traverse((x) => { if (x.userData?.crewRig) k = true; }); return k; })",
        'shot': f"(() => {{ {CREW_POSE} const inCrew = {IN_CREW}; __S.F.ac.root.traverse((o) => {{ if ((o.isMesh || o.isSprite || o.isPoints || o.isLine) && !inCrew(o)) o.layers.set(30); }}); }})()",
    },
    'world.crowd.group': {'prep': CROWD_PREP, 'shot': CROWD_PIN},
    'walker': {
        # (Classic's owner name: gpuBench ownerLabels names the walker's group after its F path, F.walker.root, not
        #  after its .name; without this the Classic side showed nothing at all, the first port's "empty sky")
        'owner': 'F.walker.root', 'keep': '(() => true)',
        # (only for a pose that asks for the walker, and the pause put back as it was: the game's renderer comparison,
        #  src/gfxCompare.js, runs every prep in a flying game, where getting out mid-route would change the route)
        'prep': "(async () => { const F = __S.F; if (!window.__gotoPose?.walker) return 'no walker pose'; if (!F.onFoot) { const was = F.paused; F.paused = false; __S.onAction('exit'); for (let i = 0; i < 40 && !(F.onFoot && !F.blink); i++) await new Promise((r) => setTimeout(r, 100)); F.paused = was; } return !!F.walker; })()",
        'shot': WALKER_PIN,
    },
}
