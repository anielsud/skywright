// The view a vehicle's picture was taken from while src/thumbs.js worked it out itself (now kern/thumb.h): the suite yardk compares the two.
import * as THREE from 'three';
const V = () => new THREE.Vector3();
export class Studio {
  constructor() { this.cam = new THREE.PerspectiveCamera(28, 4 / 3, 0.1, 1000); }
  // frame the box from a 3/4 front view (the nose points down -z), filling about 85% of the picture
  frame({ n, p: P }, box) {
    const cam = this.cam, c = box.getCenter(V()), dir = V().set(-0.8, 0.42, -0.95).normalize();
    // fit the real outline, not the box (whose corners stick out well past a plane seen at an angle): a few
    // thousand of its corners
    const corners = [];
    for (let i = 0, step = 3 * Math.max(1, Math.floor((n * 3) / 12000)); i < n * 9; i += step) corners.push(V().set(P[i], P[i + 1], P[i + 2]));
    if (!corners.length) for (let i = 0; i < 8; i++) corners.push(V().set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    let dist = Math.max(1, box.getSize(V()).length() * 1.8);
    const right = V(), up = V(), p = V(), tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    for (let k = 0; k < 4; k++) {
      cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c);
      cam.near = dist / 50; cam.far = dist * 4; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of corners) { p.copy(q).project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      // re-centre on the projected box, then move in/out so it fills the frame
      right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1);
      c.addScaledVector(right, (x0 + x1) / 2 * dist * tanH * cam.aspect).addScaledVector(up, ((y0 + y1) / 2 + 0.04) * dist * tanH);
      dist *= Math.max((x1 - x0) / 2 / 0.86, (y1 - y0) / 2 / 0.8);
    }
    cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c); cam.near = dist / 50; cam.far = dist * 4; cam.updateProjectionMatrix();
  }
}
