# Road traffic and signals (#642 P8; src/gfx/layers/traffic.js, src/gfx/layers/notes/traffic-airports.md). Classic's
# owner is vehicles.js's group (unnamed in the game, one level too deep for gpuBench.js ownerLabels): the prep names it
# 'traffic.vehicles'. The cars and the signals are two parts of it.
#
# The traffic moves on its own clock from the flight's start, and the two launches reach a pose after different frame
# counts, so the prep pins it (both modes, after a pose's streaming): the vehicles made again from the place's seed
# (vehicles.js Vehicles: deterministic), the baked lanes awaited, then window.__p8steps (default 600) fixed steps of
# 0.1 s round the pose's spot (goto.py's window.__gotoT, at the camera's height: poses of one spot share their traffic,
# the cars recycled to the lanes round it, the signals' clock run on), one more from the camera (its levels of detail);
# window.__p8frames (default 0) frames of 1/30 s after that (tools: a sequence of shots at pinned times).
TRAFFIC_PREP = """(async () => { const F = __S.F, cam = __S.rig.cam; if (!F?.traffic) return 0;
  const { Vehicles } = await import(new URL('src/vehicles.js', location.href).href);
  F.traffic.vehicles?.dispose(); const V = (F.traffic.vehicles = new Vehicles(F.scene, F.world)); V.group.name = 'traffic.vehicles';
  F.world.highHideExtra = [F.traffic.group, V.group]; await V.lanesReady;
  const p = cam.position.clone(), t = window.__gotoT, c = t ? p.clone().set(t[0], p.y, t[2]) : p, n = window.__p8steps ?? 600, m = window.__p8frames ?? 0;
  for (let i = 0; i < n; i++) V.update(0.1, c);
  V.update(0.1, p);
  for (let i = 0; i < m; i++) V.update(1 / 30, p);
  return V.cars.length; })()"""
SIG = "((o, F) => { const s = F.traffic.vehicles.signals; return !!s && [s.poles, s.arms, s.heads, s.lamps].includes(o); })"
LAYERS = {
    # (the batch, the blobs, the lights: everything of the group but the signals' meshes)
    'traffic.cars': {'owner': 'traffic.vehicles', 'prep': TRAFFIC_PREP, 'keep': "((o, F) => !" + SIG + "(o, F))"},
    'traffic.signals': {'owner': 'traffic.vehicles', 'prep': TRAFFIC_PREP, 'keep': SIG},
}
