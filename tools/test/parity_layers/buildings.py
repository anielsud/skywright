# The city's buildings (#642 P2, P2b; src/gfx/layers/buildings.js, src/gfx/layers/notes/buildings.md): its sub-layers,
# each some of the Classic owner world.towns.group's objects, and the far city (its own Classic owner, farCity)

# (both modes, after a pose's streaming: the tall groups still queued built now (realCity.js tallFlush, as the tests do)
# and every far copy made (farFlush); then frames stepped (the World too, as goto.py stream_round steps it: the low tiles'
# layout chunks) until the far skyline has every block made with all its groups and uploaded, the far city has made
# every mesh it wants (a job each), the low tiles in reach are built and, in New, the layer has every record in the core
# (its uploads are a few MB a frame); last, in Classic, the solid / cut twins given (buildings.js useSolid, which the game
# runs only every 30 updates: meshes just built keep the cut twin until then, and the twins filter the window edges
# differently)
CITY_PREP = """(async () => { const F = __S.F, T = F.world.towns, C = T?.city, cam = __S.rig.cam; if (!C) return 0; C.tallFlush?.(); C.farFlush?.();
  const raf = () => new Promise((r) => requestAnimationFrame(r)), step = () => { C.visAt = null; F.world.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); T.update(1 / 60, F.world.t, null, cam.position); if (C.skyCQ?.length) C.skyStep(1e9); };
  let quiet = 0, last = '';
  for (let n = 0; n < 3000 && quiet < 8; n++) { step(); if (C.far) { C.far.at = null; C.far.update(cam.position, 1e9, C.farVer); }
    const si = C.skyInfo?.(), busy = [...(C.sky?.values() || [])].some((B) => B.job || B.up), fs = C.far?.stats, key = JSON.stringify([si?.pend, si?.formed, fs?.boxes, fs?.reliefs, fs?.blocks, C.farQ?.length, C.core?.made.length]);
    const low = C.queue?.length || C.cwTiles?.size || C.lowArr?.length; /* (low tiles still to come; the far city not fetched yet) */
    quiet = !busy && !low && C.far && !si?.pend && !C.far?.job && !C.farQ?.length && !C.core?.made.length && key === last ? quiet + 1 : 0; last = key; await raf(); }
  if (__S.gfx.renderer === 'classic' && T?.group && T.w?.qName === 'low') (await import(new URL('src/buildings.js', location.href).href)).useSolid(T.group, { ver: -1, n: 0 });
  return quiet; })()"""
# (the city's near wall meshes in Classic: its material or its twins, not instanced)
CITY_NEAR = "(m && !o.isInstancedMesh && (o.material === m || o.material === m.solidTwin || o.material === m.cutTwin))"
LAYERS = {
    # (the near cells, the tall groups' own far level, the low tiles: not the far cells and far sets, roof furniture,
    # skyline blocks or far city)
    'world.towns.city': {'owner': 'world.towns.group', 'prep': CITY_PREP,
        'keep': "((o, F) => { const C = F.world.towns?.city, m = C?.mat; if (!" + CITY_NEAR + " || o.userData.far) return false;"
                " for (const B of C.sky?.values() || []) if (B.mesh === o) return false; return !C.tallGroups.some((g) => g.fa === o); })"},
    # (far cells: a cell's far mesh, realCity.js farCell, and a group's far set, farSet)
    'world.towns.city.far': {'owner': 'world.towns.group', 'prep': CITY_PREP,
        'keep': "((o, F) => { const C = F.world.towns?.city, m = C?.mat; return " + CITY_NEAR + " && (!!o.userData.far || C.tallGroups.some((g) => g.fa === o)); })"},
    # (the far skyline's blocks, skyline.js)
    'world.towns.city.sky': {'owner': 'world.towns.group', 'prep': CITY_PREP,
        'keep': "((o, F) => { for (const B of F.world.towns?.city?.sky?.values() || []) if (B.mesh === o) return true; return false; })"},
    # (roof furniture: the instanced meshes, realCity.js FurnK; not the relief's, Medium up)
    'world.towns.city.furn': {'owner': 'world.towns.group', 'prep': CITY_PREP, 'keep': "((o) => !!o.isInstancedMesh && !o.userData.relief)"},
    # (the far city, farCity.js: its own owner; a part of itself for the prep)
    'farCity': {'owner': 'farCity', 'prep': CITY_PREP, 'keep': "(() => true)"},
}
