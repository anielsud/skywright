# F.ac.root (#642 P6, src/gfx/layers/vehicle.js): the player's vehicle. The paused flight still has the pose the start
# left (the propeller's angle, the wheels' roll): pinned on both sides before each shot, with the crew hidden (a separate
# port) and the batches synced. A pose whose camera is more than 1.5 m to the vehicle's right (+x) also gets the gear
# down, flaps out and the stick, pedals and roll deflected (the "deflect" view). Notes: src/gfx/layers/notes/vehicle.md
LAYERS = {
    'F.ac.root': {
        'shot': """{ const F = __S.F, ac = F.ac, dfl = __S.rig.cam.position.x - ac.x.x > 1.5;
  ac.gearDown = true; ac.flaps = dfl ? 1 : 0; Object.assign(ac.ctl, dfl ? { pitch: 0.8, roll: 0.8, yaw: 0.8 } : { pitch: 0, roll: 0, yaw: 0 });
  try { for (let i = 0; i < 40; i++) ac.updateVisuals(1 / 20, F.world); } catch (e) { console.warn('vehicle pin', e.message); }
  ac.root.traverse((o) => { if (o.userData.prop) o.userData.prop.quaternion.identity(); if (o.name === 'crew') o.visible = false; });
  ac.root.updateMatrixWorld(true);
  import(new URL('src/acBatch.js', location.href).href).then((m) => m.syncBatch(ac.batch, true)); }""",
    },
}
