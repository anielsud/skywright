# Air and water traffic (#642 P8b; src/gfx/layers/airWater.js, src/gfx/layers/notes/airport-area.md). Classic's owner
# is traffic.js's group (F.traffic.group); each layer is a part of it (the birds' InstancedMesh, the boats' batch and
# sails, the balloons, the pattern plane's FarLOD, the helicopter's FarLOD).
#
# They all move on the flight's clock, which the two launches reach at different times, so the shot pins them (both
# modes): Math.random and performance.now seeded / fixed while traffic.js's own update functions run once, the flocks,
# boats, pattern plane and helicopter put in fixed states, the lamps' draw-time tick run at a fixed clock (as
# vehicle.py does). No location has balloons today (loc.balloons): the shot builds them (traffic.js buildBalloons) so
# they can be compared. Then it AIMS THE CAMERA at its subject, chosen by the pose: a pose with at = [1000 + k, d]
# looks at subject k (1 a flock, 2 a boat, 3 a balloon, 4 the pattern plane, 5 the helicopter) from d metres.
PIN = """{ const F = __S.F, T = F.traffic, W = F.world, T3 = __S.THREE, cam = __S.rig.cam; if (T) {
  let s = 777; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const rnd = Math.random, pn = performance.now; Math.random = R; performance.now = () => 1300600;
  try {
    if (!T.balloons) T.buildBalloons();
    T.balloons.forEach((b, i) => { b.userData.t = i * 3; b.rotation.y = i; }); T.updateBalloons(0);
    const P = T.pattern; if (P) { P.t = 0.15; P.nav.land = 1; T.updatePattern(0); for (const pr of P.obj.userData.props) pr.userData.spinner.rotation.z = 0; }
    const H = T.heli; if (H) { H.t = 25; H.nav.land = 0; T.updateHeli(0); H.rotor.rotation.y = 0; H.tail.rotation.x = 0; }
    T.flocks.forEach((f, i) => { const gh = Math.max(W.heightAt(i * 900 - 2700, 300), W.waterLevel); f.c.set(i * 900 - 2700, gh + 120, 300); f.heading = i; f.t = i * 7;
      for (const b of f.birds) { b.p.copy(f.c).add(new T3.Vector3((R() - 0.5) * 30, (R() - 0.5) * 10, (R() - 0.5) * 30)); b.v.set(R() - 0.5, 0, R() - 0.5); b.phase = R() * 6.28; b.alive = true; } });
    (T.boats || []).forEach((b, i) => { b.userData.a = i * 0.8; b.userData.acc = 0; });
    const g = window.__gotoT || [0, 0, 0], k = Math.round(g[0]) - 1000, d = Math.abs(g[2]) || 60;
    const tgt = k === 1 ? T.flocks[3].c.clone() : k === 2 ? null : k === 3 ? T.balloons[0].position.clone().add(new T3.Vector3(0, 12, 0)) : k === 4 ? P.obj.position.clone() : k === 5 ? H.g.position.clone() : null;
    const boats = !!T.boats?.length; /* (a place with no boats: canyon, Lauterbrunnen. Traffic.updateBoats iterates T.boats) */
    if (k === 2 && boats) { T.updateBoats(0.3, null, null); }
    const t2 = k === 2 ? (boats ? T.boats[0].position.clone() : null) : tgt;
    if (t2) { cam.position.copy(t2).add(new T3.Vector3(0.6, 0.25, 0.75).normalize().multiplyScalar(d)); cam.up.set(0, 1, 0); cam.lookAt(t2); cam.updateMatrixWorld(); }
    if (k !== 2 && boats) T.updateBoats(0.3, null, cam.position);
    T.updateBirds(0.05, cam.position);
    const pin = (o, key) => { const f = o[key]; if (!f || f.__a377) return; const w = function (...a) { const q = performance.now; performance.now = () => 1300600; try { return f.apply(this, a); } finally { performance.now = q; } }; w.__a377 = true; o[key] = w; };
    for (const n of [P?.nav, H?.nav]) if (n?.points) pin(n.points, 'onBeforeRender');
  } finally { Math.random = rnd; performance.now = pn; }
  T.group.updateMatrixWorld(true); } }"""
O = 'F.traffic.group'
LAYERS = {
    'traffic.birds': {'owner': O, 'keep': "((o, F) => o === F.traffic.birdMesh)", 'shot': PIN},
    'traffic.boats': {'owner': O, 'keep': "((o, F) => o === F.traffic.boatBatch || o === F.traffic.boatSails)", 'shot': PIN},
    'traffic.balloons': {'owner': O, 'keep': "((o, F) => (F.traffic.balloons || []).includes(o))", 'shot': PIN},
    'traffic.pattern': {'owner': O, 'keep': "((o, F) => o === F.traffic.pattern?.obj)", 'shot': PIN},
    'traffic.heli': {'owner': O, 'keep': "((o, F) => o === F.traffic.heli?.g)", 'shot': PIN},
}
