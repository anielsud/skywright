// The wind tunnel building (visual only): a glass-walled test section with a turntable and the sting that holds the
// model, the contraction with its honeycomb upstream, the diffuser and the big fan behind a grille downstream, light
// strips over the glass, and a control desk with dials beside it. Air blows along +Z (from the contraction to the
// fan); the model's centre of mass sits at (0, Y0, 0). The shapes are a stored model, one per material (tools/models/tunnel.mjs).
// Lights are a fixed set made here once (no light is ever added or removed while the tunnel runs: that would
// recompile every lit shader).
import * as THREE from 'three';
import { tunnelModel } from './shedlayers/hangarPage.js';

export const Y0 = 5; // height of the model's centre (the test section is 10 high)
export const FAN = { y: 6.6, z: 26 }; // the fan's axle: its height, and the wall it stands in
export const SECTION = { x0: -8, x1: 8, y0: 0, y1: 10, z0: -14, z1: 14 };

const std = (color, rough = 0.6, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
// a canvas texture with a painted sign; the caller disposes it with the scene
function signTexture(lines, w = 1024, h = 256, bg = '#11161d', fg = '#ffcf4a') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([t, size, y]) => { g.font = `800 ${size}px system-ui, sans-serif`; g.fillText(t, w / 2, y); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}

export function buildTunnelSet({ shadows = true } = {}) {
  const root = new THREE.Group(); root.name = 'tunnel-set';
  const S = SECTION, mat = {
    floor: std(0x34373c, 0.85), dark: std(0x15181c, 0.7), wall: std(0x262b31, 0.9, 0, { side: THREE.BackSide }), steel: std(0x7d848c, 0.35, 0.85), frame: std(0x3e454d, 0.45, 0.7),
    yellow: std(0xe0a400, 0.5, 0.2), stripe: std(0xd8dde2, 0.6), duct: std(0x4b525a, 0.55, 0.6), blade: std(0x2c3136, 0.45, 0.5), desk: std(0x2a2f36, 0.6, 0.2),
    glass: new THREE.MeshStandardMaterial({ color: 0xd8ecff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.2 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.4) }), screen: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.35, 0.55) }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 0.6) }), red: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.25, 0.15) }),
    dial: std(0xf2efe6, 0.5), needle: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
  };
  const M = tunnelModel(), put = (shapes, at) => { for (const [k, g] of Object.entries(shapes)) at.add(new THREE.Mesh(g, mat[k])); };
  put(M.hall, root);
  root.traverse((o) => { if (o.isMesh && o.material !== mat.lamp) { o.castShadow = shadows && o.material !== mat.wall; o.receiveShadow = shadows; } });
  const glass = new THREE.Group();
  for (const x of [S.x0, S.x1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(28, 10), mat.glass); m.rotation.y = Math.PI / 2; m.position.set(x, 5, 0); m.renderOrder = 6; glass.add(m); }
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 28), mat.glass); m.rotation.x = Math.PI / 2; m.position.set(0, 10, 0); m.renderOrder = 6; glass.add(m); }
  root.add(glass);
  // the fan (spins)
  const fan = new THREE.Group(); fan.position.set(0, FAN.y, FAN.z + 1.2); put(M.fan, fan); root.add(fan);
  // three dials on the desk: lift, drag, speed (needles turn)
  const dials = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.Group(), nd = new THREE.Mesh(M.needle.needle, mat.needle); g.position.set(-12.78, 2.05, 0.8 + k * 2.2); g.rotation.set(0, -Math.PI / 2, 0); g.rotateX(-0.45);
    put(M.dial, g); g.add(nd); root.add(g); dials.push(nd);
  }
  // ---- signs ----
  const signTex = signTexture([['WIND TUNNEL', 120, 105], ['TEST SECTION 1  ·  AIR FLOWS THIS WAY  →', 44, 195]]);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  sign.position.set(-14.5, 13.5, 0); sign.rotation.y = Math.PI / 2; root.add(sign);
  // ---- lights (fixed set) ----
  const hemi = new THREE.HemisphereLight(0xc4d8ff, 0x23262b, 0.9); root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.3); sun.position.set(-9, 22, -10); sun.target.position.set(0, Y0, 0);
  sun.castShadow = shadows;
  if (shadows) { sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera; c.left = -12; c.right = 12; c.top = 14; c.bottom = -14; c.near = 4; c.far = 50; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; }
  root.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x9fc4ff, 0.7); fill.position.set(12, 8, 14); root.add(fill);
  return { root, fan, dials, sun, glass, fanY: FAN.y };
}
