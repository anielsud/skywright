// Shader warm-up stand-ins: an empty mesh per material (roads.js, realBuildings.js's rails, flora.js's impostors; the
// destruction pools' one parked instance, back on the layers when a pool is used: destruction.js), there
// so its shader compiles and is first drawn behind the loading screen, not mid-flight when the first real mesh with that
// material arrives. Each one is still a whole draw call every frame (#474), so once the flight has drawn it for a while
// it is taken out of every camera's layers (as layout/runtime.js does its own). renderer.compile and main.js flushNew
// still reach it: they walk the scene, not the layers.
const live = new Map(); // mesh -> flight frames it is still drawn for
const FRAMES = 60;

export function standIn(mesh) { live.set(mesh, FRAMES); return mesh; }

// once a flight frame, after the loading screen (main.js)
export function retireStandIns() {
  if (!live.size) return;
  for (const [m, n] of live) {
    if (m.isInstancedMesh && m.count > 1) live.delete(m); // (a pool already in use: destruction.js's, past its parked instance)
    else if (n > 0) live.set(m, n - 1); else { m.layers.mask = 0; live.delete(m); }
  }
}

// the stand-ins not yet retired: main.js draws them all once under the loading screen whatever their group's visibility
// (today's roads hidden under the layout round the start: their lean, layout-clipped programs were first drawn on the take-off roll)
export const liveStandIns = () => [...live.keys()];

// the flight's over: its World (and these meshes) goes
export function clearStandIns() { live.clear(); }
