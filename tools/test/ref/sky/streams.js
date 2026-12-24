// Rivers and streams (#566): a place's OSM waterways (osm.json streams, bake.py bake_streams) as ribbons of milky
// glacier water laid on the ground, so the Weisse Lütschine and the valley's streams read from the air as bright
// turquoise lines with white water, not lost in the photo's 10 m pixels. One mesh, one draw, one program (compiled with
// the World, as the waterfalls'): MeshBasicMaterial's chunks (the fog every material takes), the water all arithmetic,
// no textures. Each ribbon is at least ~2 pixels wide at any distance (the vertex shader widens it), so a 3 m stream
// still shows from a 350 m flyby without a wider ribbon up close. The ribbon is drawn a little toward the camera
// (its screen position unchanged) so the 20 m ground's triangles don't cut it.
// Under forest (#597): a stream's reach through dense forest isn't drawn (the canopy hides the real one; drawn over the
// trees' ground it read as a thin line through the woods). Forest from the place's mapped cover (RealWorld.forest),
// averaged over ~25 m so a forest's ragged edge doesn't cut the line into dashes; rivers are always drawn.
// Level knob (#584, program-neutral): STREAMS.level 2 rivers and streams, 1 rivers only, 0 none (the index's draw range:
// rivers first). gpu_bench owner: world.streams.
import * as THREE from 'three';
import { Place } from '../../../../src/place.js';
import { FOG } from '../../../../src/shaders.js';
import { placeLook } from '../../../../src/placeLook.js';
import { setLook } from '../../../../src/matLook.js';

export const STREAMS = { level: 2 };
const FOREST_HIDE = 0.5; // (the mapped forest's density over which a stream is under the canopy)

export class Streams {
  // w: the World; list: osm.json streams ([half width m, x, z, x, z, ...] downstream); look: placeLook streams
  constructor(w, list, look) {
    const h = w.cliffLift ? (x, z) => w.sampleToday(x, z) + w.cliffLift(x, z) : (x, z) => w.heightAt(x, z), wl = (w.waterLevel ?? -1e4) + 0.3;
    const P = [], S = [], D = [], I = []; let nRiver = 0;
    const fr = w.real?.forest ? (x, z) => w.real.forest(x, z) ?? 0 : null, openAt = (x, z) => { if (!fr) return true; let t = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) t += fr(x + a * 12, z + b * 12); return t / 9 <= FOREST_HIDE; };
    const order = [...list].sort((a, b) => (b[0] >= 5) - (a[0] >= 5)); // (rivers first: the level knob's draw range)
    for (const r of order) {
      const hw = r[0], n = (r.length - 1) / 2; if (n < 2) continue;
      const X = (i) => r[1 + i * 2], Z = (i) => r[2 + i * 2], Y = []; for (let i = 0; i < n; i++) Y.push(h(X(i), Z(i)));
      let along = 0, prevA = -1;
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X(b) - X(a), dz = Z(b) - Z(a), L = Math.hypot(dx, dz) || 1;
        if (i) along += Math.hypot(X(i) - X(i - 1), Z(i) - Z(i - 1));
        const slope = Math.max(0, (Y[a] - Y[b]) / L), wet = Y[i] > wl && (hw >= 5 || openAt(X(i), Z(i))); // (in a lake: the lake's water draws it; under forest: hidden)
        const base = P.length / 3;
        for (const k of [-1, 1]) { P.push(X(i), Y[i] + 0.5, Z(i)); S.push(k, along, slope, hw); D.push(-dz / L, dx / L); }
        if (prevA >= 0 && wet) I.push(prevA, base, prevA + 1, prevA + 1, base, base + 1);
        prevA = wet ? base : -1;
      }
      if (hw >= 5) nRiver = I.length;
    }
    this.nRiver = nRiver; this.nAll = I.length;
    const g = new THREE.BufferGeometry(); g.setIndex(I); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aSt', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(D, 2)); g.computeBoundingSphere();
    // the water's colour (sRGB as a photo of it shows it in sun: the Lütschine's milky grey-turquoise), the gravel banks'
    const water = new THREE.Color(look.water ?? 0x5aa7a8), bank = new THREE.Color(look.bank ?? 0xa9a79e);
    this.uPx = { value: 0.001 }; this.uK = { value: 1 };
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, side: THREE.DoubleSide }); // (seen from above whichever way it was wound)
    setLook(m, 'streams1', [{ uTime: FOG.uTime, uPx: this.uPx, uK: this.uK, uWater: { value: water }, uBank: { value: bank } }]);
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'streams'; this.mesh.frustumCulled = false;
    this.group = new Place('streams'); this.group.add(this.mesh); w.group.add(this.group);
    this.setLevel(STREAMS.level);
  }
  setLevel(lv) { this.level = lv; this.mesh.geometry.setDrawRange(0, lv >= 2 ? this.nAll : lv >= 1 ? this.nRiver : 0); this.mesh.visible = lv > 0 && this.nAll > 0; }
  // per frame: the light (unlit material, as the waterfalls: w's sun and sky), the pixel size for the least width
  update(w, cam, H) {
    if (this.level !== STREAMS.level) this.setLevel(STREAMS.level);
    if (cam && H) this.uPx.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / H * 1.1;
    const s = w.sun, hm = w.hemi; if (!s || !hm) return;
    const sky = (hm.color.r * 0.2126 + hm.color.g * 0.7152 + hm.color.b * 0.0722) * hm.intensity, sun = (s.color.r * 0.2126 + s.color.g * 0.7152 + s.color.b * 0.0722) * s.intensity * Math.max(w.sunDir?.y ?? 1, 0);
    this.uK.value = Math.min(1, Math.max(0.05, (sky * 1.5 + sun) / 4.5));
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.group.removeFromParent(); }
}

// the World's rivers and streams for its place (placeLook streams and the baked osm.json streams), or null
export function makeStreams(w) { const look = placeLook(w.loc.id).streams, list = w.real?.osm?.streams; return look && list?.length ? new Streams(w, list, look) : null; }
