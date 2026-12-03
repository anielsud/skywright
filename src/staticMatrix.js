// Matrices recomposed only when something moved (#388).
// three.js recomposes every auto-updating object's local matrix each frame and flags its world matrix, which then
// recomputes all its descendants too. Nearly all of the World never moves: in New York ~1,400 objects were recomposed
// and ~3,900 world matrices recomputed every frame (12% of a tablet-speed frame). Here updateMatrix composes only when
// position, rotation or scale changed since the last compose, so the world matrices below an unmoved object stay put.
// Results are identical: an unchanged position/quaternion/scale composes the same matrix. Two cases three handled by
// recomposing anyway are flagged explicitly: an object added to a (new) parent recomputes its world matrix, and a
// first compose always happens. (Nothing in src writes .matrix directly on an auto-updating object, which this would
// otherwise stop being overwritten each frame.)
import * as THREE from 'three';

export function installStaticMatrices() {
  const P = THREE.Object3D.prototype;
  if (P.updateMatrix.staticMatrices) return;
  const compose = P.updateMatrix, add = P.add;
  P.updateMatrix = function () {
    const p = this.position, q = this.quaternion, s = this.scale; let c = this._smc;
    if (c && c[0] === p.x && c[1] === p.y && c[2] === p.z && c[3] === q.x && c[4] === q.y && c[5] === q.z && c[6] === q.w && c[7] === s.x && c[8] === s.y && c[9] === s.z) return;
    if (!c) c = this._smc = new Float64Array(10);
    c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q.x; c[4] = q.y; c[5] = q.z; c[6] = q.w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
    compose.call(this);
  };
  P.updateMatrix.staticMatrices = true;
  P.add = function (...objs) {
    const r = add.apply(this, objs);
    for (const o of objs) if (o && o.isObject3D && o !== this) o.matrixWorldNeedsUpdate = true; // (a new parent: its world matrix is new)
    return r;
  };
}
