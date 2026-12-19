# F.ac.root (#642 P6, src/gfx/layers/vehicle.js): the player's vehicle. The paused flight still has the pose the start
# left (the propeller's and rotors' angles, the wheels' roll, the lamps' clock): pinned on both sides before each shot,
# with the crew hidden (a separate port) and the batches synced. A pose whose camera is more than 1.5 m to the
# vehicle's right (+x) also gets the gear down, flaps out and the stick, pedals and roll deflected (the "deflect" view).
# Notes: src/gfx/layers/notes/vehicle.md
#
# What is pinned, and why each is needed (P6b found each one from the pictures):
#   Math.random      0.5 while updateVisuals runs: a fast rotor hides each blade at random (aircraft.js
#                    'Math.random() < 0.3'), and the afterburner flame flickers
#   engines, wheels  e.angle = 0 (a rotor's or propeller's spin, e.prop.userData.spinner.rotation.z); wheels' spin and
#                    suspension compression 0 (the paused car's settle differs launch to launch: Classic against Classic too)
#   ac.time          0.5: the nav-light bulbs' strobe (aircraft.js 'this.time % 1.2')
#   the lamps' clock navLights.js tick() and planeMaterials.js tickFx() read performance.now() when the frame draws (the
#                    strobe and beacon flash, the nav-light meshes' flash): each hook is wrapped so that, while it runs,
#                    performance.now() returns window.__vehT seconds (default 1300.6: strobes off; 1300.02: strobes
#                    mid-flash). Only inside the hooks: freezing the page's clock would stall the game's time-budgeted
#                    loops.
LAYERS = {
    'F.ac.root': {
        'shot': """{ const F = __S.F, ac = F.ac, dfl = __S.rig.cam.position.x - ac.x.x > 1.5;
  ac.gearDown = true; ac.flaps = dfl ? 1 : 0; Object.assign(ac.ctl, dfl ? { pitch: 0.8, roll: 0.8, yaw: 0.8 } : { pitch: 0, roll: 0, yaw: 0 });
  ac.time = 0.5;
  const rnd = Math.random; Math.random = () => 0.5;
  try { for (let i = 0; i < 40; i++) { for (const p of ac.parts) { if (p.engine) p.engine.angle = 0; for (const w of p.gear?.wheels || []) { w.spin = 0; w.comp = 0; } } ac.updateVisuals(1 / 20, F.world); } }
  catch (e) { console.warn('vehicle pin', e.message); } finally { Math.random = rnd; }
  for (const p of ac.parts) { const e = p.engine; if (e?.prop?.userData?.spinner) e.prop.userData.spinner.rotation.z = 0; }
  ac.root.traverse((o) => { if (o.userData.prop) o.userData.prop.quaternion.identity(); if (o.name === 'crew') o.visible = false; });
  const pin = (o, k) => { const f = o[k]; if (!f || f.__vehPin) return; const w = function (...a) { const pn = performance.now; performance.now = () => (window.__vehT ?? 1300.6) * 1000;
      try { return f.apply(this, a); } finally { performance.now = pn; } };
    w.__vehPin = true; o[k] = w; };
  ac.root.traverse((o) => { if (o.isPoints) pin(o, 'onBeforeRender'); const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []; for (const m of ms) if (Object.prototype.hasOwnProperty.call(m, 'onBeforeRender')) pin(m, 'onBeforeRender'); });
  for (const B of ac.batch?.batches || []) if (Object.prototype.hasOwnProperty.call(B.material, 'onBeforeRender')) pin(B.material, 'onBeforeRender');
  ac.root.updateMatrixWorld(true);
  import(new URL('src/acBatch.js', location.href).href).then((m) => m.syncBatch(ac.batch, true)); }""",
    },
}
