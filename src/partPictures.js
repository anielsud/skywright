import * as THREE from 'three';
import { PARTS } from './parts.js';
import { picturesReady } from './pictures.js';

// Part pictures for the palette, drawn one at a time by the render core (layers/pictures.js; main.js draws them after the
// hangar is up, a few per frame, and keeps them per build): draw(id) answers a promise of the picture. The hangar's
// frame-wide light plus this ambient
const PART_PIC = { ambient: 0.55, exposure: 1 };
export function thumbnailDrawer(size, core) {
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 500), dir = new THREE.Vector3(3, 5, 4).normalize();
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  return {
    async draw(id) {
      await picturesReady({ parts: [{ id }] });
      const o = PARTS[id].build(PARTS[id].color, { detail: 2 }), box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
      cam.position.copy(c).add(new THREE.Vector3(0.9, 0.55, 0.8).normalize().multiplyScalar(s * 1.75)); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      let px = null;
      try { px = await core.picture({ root: o, camera: cam, width: size, height: size, samples: 4, sun: { dir: [dir.x, dir.y, dir.z], color: [2, 2, 2] }, ambient: PART_PIC.ambient, exposure: PART_PIC.exposure }); }
      finally { o.traverse((m) => m.geometry?.dispose()); }
      if (!px) return '';
      const g = cv.getContext('2d'), img = g.createImageData(size, size); unpremultiply(px.data, img.data); g.putImageData(img, 0, 0);
      const url = cv.toDataURL('image/webp', 0.9);
      return url.startsWith('data:image/webp') ? url : cv.toDataURL(); // (no WebP encoder: PNG)
    },
    dispose() {},
  };
}
// the core's pixels (premultiplied by alpha over a clear of 0) as a canvas's (straight alpha)
export function unpremultiply(src, out) {
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3], k = a ? 255 / a : 0;
    out[i] = Math.min(255, src[i] * k); out[i + 1] = Math.min(255, src[i + 1] * k); out[i + 2] = Math.min(255, src[i + 2] * k); out[i + 3] = a;
  }
}
