// The hangar's hour, its quality and what stands on its floor (the 3D environment of the build screen), for what of it is still worked out here: its lamps, for the vehicle and the
// floor's picture, and the pictures the floor's is put together from (hangarFloor.js): what is painted on it, the dark under everything, the pools of light on it. The building, its
// props, the view out of the door and the light in the air are C++'s (kern/rooms.h), as are the numbers of an hour (kern/hangar.h).
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { hangarSays } from './rooms.js';
import { roomPicture } from './roomPictures.js';
import { roomProps } from './roomProps.js';

export const HW = 48, HD = 40, EAVE = 16, RIDGE = 21; // interior half width (x), half depth (z), eave and ridge heights
export const DOOR = { x0: -20, x1: 28, h: 15 };
export const FIRE_L = [-28.5, 2.0, 10.5, 22], FIRE_R = [-29, -11, 10.5, 20]; // fire points (extinguisher, sign, red hatching) along the side walls // the open part of the door wall (z = -HD)
export const roofY = (x) => EAVE + (RIDGE - EAVE) * (1 - Math.abs(x) / HW);

export const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
// what is painted; version: another number each time it is (no two pictures share one)
let paints = 0; class Painted { constructor(image) { this.image = image; this.version = ++paints; } }
export class HangarEnv {
  // scene: whose fog is the hangar's air (what is behind everything)
  constructor(renderer, scene) {
    this.scene = scene; this.tier = null; this.hour = -1; this.loading = 0; this.t = 0; this.props = null; // (t: the dust's clock)
    this.onChange = () => {}; // something visible changed (a picture arrived): redraw
    this.decal = null; this.floorColor = new THREE.Color(0xc4c4c4);
    const V = (x, y, z) => new THREE.Vector3(x, y, z), lamp = (color, intensity, position, more) => ({ color: new THREE.Color(color), intensity, position, target: { position: V(0, 0, 0) }, visible: true, ...more });
    this.hemi = { color: new THREE.Color(0xdfe8f2), groundColor: new THREE.Color(0x6b655d), intensity: 0.5, position: V(0, 1, 0) }; this.sun = lamp(0xfff1dc, 3, V(0, 1, 0));
    this.key = lamp(0xfff4e6, 650, V(3, EAVE - 1.5, 5), { angle: 0.95, penumbra: 1 }); // over the build bay (a cluster of high-bay lamps): soft, wide
  }
  // (once there is a memory for the game to live in: main.js boot)
  begin() { if (this.ao) return; const { feet, lamps } = hangarSays(noWorld().E); this.footprints = feet; this.lamps = lamps; this.paintBake(); }
  // AO (under props, along walls) and light (lamp pools, door spill) maps for the floor
  paintBake() {
    const S = 1024, H = Math.round((S * HD) / HW), mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = H; return c; };
    const toC = (g) => g.setTransform(S / (2 * HW), 0, 0, H / (2 * HD), S / 2, H / 2);
    const lm = mk(), lg = lm.getContext('2d'); lg.fillStyle = '#000'; lg.fillRect(0, 0, S, H); toC(lg);
    lg.globalCompositeOperation = 'lighter';
    for (const [x, z] of this.lamps) { const gr = lg.createRadialGradient(x, z, 0, x, z, 9); gr.addColorStop(0, 'rgba(255,236,205,0.55)'); gr.addColorStop(0.5, 'rgba(255,230,195,0.22)'); gr.addColorStop(1, 'rgba(255,230,190,0)'); lg.fillStyle = gr; lg.fillRect(x - 9, z - 9, 18, 18); }
    { const gr = lg.createRadialGradient(4, 26, 0, 4, 26, 12); gr.addColorStop(0, 'rgba(255,220,170,0.25)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); lg.fillStyle = gr; lg.fillRect(-10, 14, 30, 20); }
    this.doorSpill = (() => { const c = mk(), g2 = c.getContext('2d'); toC(g2); const gr = g2.createLinearGradient(0, -HD, 0, -HD + 22); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.beginPath(); g2.moveTo(DOOR.x0, -HD); g2.lineTo(DOOR.x1, -HD); g2.lineTo(DOOR.x1 + 8, -HD + 22); g2.lineTo(DOOR.x0 - 8, -HD + 22); g2.fill(); return c; })();
    this.lampLight = lm;
    this.ao = new Painted(mk()); this.light = new Painted(mk()); this.repaintAO();
  }
  // light map = lamp pools (scaled for day / night) + sky light spilling in through the door
  composeLight(lampK, spill) {
    const c = this.light.image, g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, lampK); g.drawImage(this.lampLight, 0, 0);
    g.globalAlpha = 1; g.fillStyle = `rgb(${spill.r * 255 | 0},${spill.g * 255 | 0},${spill.b * 255 | 0})`;
    const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height; const t = tmp.getContext('2d');
    t.drawImage(this.doorSpill, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = g.fillStyle; t.fillRect(0, 0, c.width, c.height);
    g.drawImage(tmp, 0, 0); g.globalCompositeOperation = 'source-over';
    this.light.version = ++paints;
  }
  // painted lines, hatching, stains, tyre marks, joints and drains (alpha = coverage)
  paintDecal(px) {
    const W = px, H = Math.round((px * HD) / HW), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), r = rng(21), k = W / (2 * HW);
    g.setTransform(k, 0, 0, H / (2 * HD), W / 2, H / 2);
    const lw = (m) => { g.lineWidth = m; };
    // large-scale tonal variation, so the tiled concrete doesn't repeat visibly
    for (let i = 0; i < 260; i++) {
      const x = (r() - 0.5) * 2 * HW, z = (r() - 0.5) * 2 * HD, rad = 2 + r() * 7, dark = r() < 0.6;
      const gr = g.createRadialGradient(x, z, 0, x, z, rad); const v = dark ? '70,68,64' : '205,205,200';
      gr.addColorStop(0, `rgba(${v},${0.05 + r() * 0.07})`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; g.fillRect(x - rad, z - rad, 2 * rad, 2 * rad);
    }
    // saw-cut expansion joints every 6 m
    g.strokeStyle = 'rgba(28,27,26,0.75)'; lw(0.035);
    for (let x = -HW + 6; x < HW; x += 6) { g.beginPath(); g.moveTo(x, -HD); g.lineTo(x, HD); g.stroke(); }
    for (let z = -HD + 6; z < HD; z += 6) { g.beginPath(); g.moveTo(-HW, z); g.lineTo(HW, z); g.stroke(); }
    // tyre marks curving in from the door
    g.strokeStyle = 'rgba(25,24,24,0.10)'; lw(0.22);
    for (let i = 0; i < 9; i++) {
      const sx = -14 + r() * 34, ex = -6 + r() * 12, ez = -8 + r() * 14, tw = 1.6 + r() * 2.2;
      for (const o of [-tw / 2, tw / 2]) { g.beginPath(); g.moveTo(sx + o, -HD); g.bezierCurveTo(sx + o, -HD + 14, ex + o + (r() - 0.5) * 8, ez - 12, ex + o, ez); g.stroke(); }
    }
    // oil stains (several overlapping blots, darker in the middle)
    const stain = (x, z, s, a = 0.45) => { for (let i = 0; i < 7; i++) { const ox = x + (r() - 0.5) * s, oz = z + (r() - 0.5) * s, rr = s * (0.25 + r() * 0.5); const gr = g.createRadialGradient(ox, oz, 0, ox, oz, rr); gr.addColorStop(0, `rgba(22,18,14,${a})`); gr.addColorStop(0.7, `rgba(30,26,20,${a * 0.5})`); gr.addColorStop(1, 'rgba(30,26,20,0)'); g.fillStyle = gr; g.fillRect(ox - rr, oz - rr, 2 * rr, 2 * rr); } };
    stain(-34, 1.5, 1.6, 0.6); stain(35, -31, 2.2, 0.5); stain(44, -8, 1.4, 0.5); stain(-3, 2.5, 1.2, 0.18); stain(6, -6, 0.9, 0.15); stain(-46, -11, 1.2, 0.4); stain(-14, -30, 1, 0.3); stain(33, 12, 1.4, 0.3);
    for (let i = 0; i < 30; i++) stain((r() - 0.5) * 2 * HW * 0.9, (r() - 0.5) * 2 * HD * 0.9, 0.3 + r() * 0.6, 0.12 + r() * 0.15);
    // hatched zones: yellow / black, or red / white for fire points
    const hatch = (x0, z0, x1, z1, a = '#f2b01e', b = '#1b1b1b', w = 0.3) => {
      g.save(); g.beginPath(); g.rect(x0, z0, x1 - x0, z1 - z0); g.clip(); g.fillStyle = b; g.globalAlpha = 0.92; g.fillRect(x0, z0, x1 - x0, z1 - z0);
      g.fillStyle = a; for (let t = x0 - (z1 - z0); t < x1; t += w * 2) { g.beginPath(); g.moveTo(t, z0); g.lineTo(t + w, z0); g.lineTo(t + w + (z1 - z0), z1); g.lineTo(t + (z1 - z0), z1); g.fill(); }
      g.restore(); g.globalAlpha = 1;
    };
    hatch(-HW, -HD, HW, -HD + 1.2); // under the door tracks
    hatch(9.4, 24.8, 17.5, 26.3); hatch(-HW + 0.2, -25, -HW + 1.4, -22); // stair foot, electrical panel
    for (const z of FIRE_L) hatch(-HW, z - 0.6, -HW + 1, z + 0.6, '#e8e8e8', '#c8102e', 0.15); for (const z of FIRE_R) hatch(HW - 1, z - 0.6, HW, z + 0.6, '#e8e8e8', '#c8102e', 0.15);
    // yellow lines: walkways along the walls, the build bay, a lead-in line from the door
    g.strokeStyle = 'rgba(242,176,30,0.95)'; lw(0.12);
    const line = (pts, w = 0.12) => { lw(w); g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); };
    line([[-42.6, -38.5], [-42.6, 24]]); line([[39.5, -38.5], [39.5, 24.5]]); line([[-42.6, 24], [8.5, 24]]);
    line([[-24, -22], [24, -22], [24, 22], [-24, 22], [-24, -22]], 0.15);
    g.setLineDash([1.2, 0.8]); line([[-23.4, -21.4], [23.4, -21.4], [23.4, 21.4], [-23.4, 21.4], [-23.4, -21.4]], 0.06); g.setLineDash([]);
    line([[0, -38.6], [0, -22]], 0.15);
    g.fillStyle = 'rgba(242,176,30,0.95)'; g.beginPath(); g.moveTo(0, -24); g.lineTo(-0.7, -26); g.lineTo(0.7, -26); g.fill();
    for (const [x, z] of [[-24, -22], [24, -22], [24, 22], [-24, 22]]) { g.fillRect(x - 0.6, z - 0.6, 1.2, 1.2); }
    // stencilled text
    const words = (t, x, z, size, rot = 0, color = 'rgba(242,176,30,0.92)') => { g.save(); g.translate(x, z); g.rotate(rot); g.scale(1, 1); g.fillStyle = color; g.font = `900 ${size}px system-ui, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
    words('BUILD BAY 1', 0, 23.4, 1.6, Math.PI); words('KEEP CLEAR', -32, -37.6, 0.9, Math.PI); words('KEEP CLEAR', 34, -37.6, 0.9, Math.PI); words('MAX SPAN 46 m', 0, -20.2, 0.8, Math.PI);
    words('NO SMOKING', -30, 27, 0.7, Math.PI);
    // trench drain along the door, round floor drains
    g.fillStyle = 'rgba(20,20,22,0.95)'; g.fillRect(-HW + 1, -HD + 1.6, 2 * HW - 2, 0.3);
    g.fillStyle = 'rgba(150,150,150,0.9)'; for (let x = -HW + 1; x < HW - 1; x += 0.08) g.fillRect(x, -HD + 1.62, 0.03, 0.26);
    for (const [x, z] of [[-30, -10], [30, -10], [-30, 14], [12, 14], [-12, -14]]) {
      g.fillStyle = 'rgba(70,70,72,0.95)'; g.beginPath(); g.arc(x, z, 0.28, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(15,15,15,0.95)'; for (let i = -2; i <= 2; i++) g.fillRect(x - 0.2, z + i * 0.08 - 0.02, 0.4, 0.035);
    }
    this.decal = new Painted(c);
  }

  // ---------- time of day ----------
  // (all of it worked out in kern/hangar.h hgHour: here it's put on the lamps and the floor's pictures)
  setHour(h) {
    h = ((+h % 24) + 24) % 24; if (Math.abs(h - this.hour) < 0.01) return false; this.hour = h; this.begin();
    const E = noWorld().E; E.areset(); const D = new Float64Array(E.memory.buffer, E.hgHour(h) >>> 0, 48).slice(), at = (k, o) => o.fromArray(D, k), { sun, hemi } = this; // (Daylight's, in order)
    at(0, (this.sunDir = new THREE.Vector3())); sun.position.copy(this.sunDir).multiplyScalar(160); at(3, sun.color); sun.intensity = D[6]; sun.visible = D[7] !== 0; this.scene.fog = { color: at(21, new THREE.Color()), near: 300, far: 1700 };
    at(27, hemi.color); at(30, hemi.groundColor); hemi.intensity = D[33]; this.key.intensity = D[34]; this.composeLight(D[36], at(37, new THREE.Color())); return true;
  }

  // ---------- quality ----------
  setTier(tier) {
    if (this.tier === tier) return; this.tier = tier; const hi = tier === 'high' || tier === 'ultra'; this.paintDecal(hi ? 3072 : tier === 'medium' ? 2048 : 1536); this.fetch(hi); this.furnish(hi ? 512 : 256, tier === 'low');
  }
  get animating() { return this.tier === 'ultra' && this.sun.visible && this.sunDir?.y > 0.05; } // (the dust in the sun's shafts)
  update(dt) { this.t += dt; }
  // its photographed pictures (kern/stage.h PICT), sent for ahead of the renderer's asking
  fetch(hi) {
    for (const [name, small, big] of [['floor', 1024, 2048], ['cladding', 512, 1024], ['door', 512, 1024], ['plate', 256, 512], ['plywood', 256, 512], ['block', 512, 1024], ['apron', 512, 1024], ['rubber', 256, 512]]) for (const px of hi ? [small, big] : [small]) {
      this.loading++; roomPicture(`assets/hangar/${name}_${px}_${name === 'floor' ? 'c' : 'w'}.webp`).catch(() => {}).then(() => { this.loading--; this.onChange('tex'); }); }
  }

  // what stands about in it (kern/props.h): props, once it is all there; what was there for another quality stays till then
  furnish(px, few) { const want = (this.wants = {}); this.loading++; roomProps(px, few).then((P) => { if (this.wants === want) this.props = P; }, (e) => console.warn('what stands in the hangar failed to load', e)).then(() => { this.loading--; this.onChange('props'); }); }

  // a soft darkening on the floor under the plane: [x, z, w, d, turn, how dark], or null (kern/hangar.h footing)
  setPlaneFootprint(f) { this.planeFoot = f; if (this.ao) this.repaintAO(); }
  // the dark along the walls and under all that stands there
  repaintAO() {
    const img = this.ao.image, ag = img.getContext('2d'), S = img.width, H = img.height;
    ag.setTransform(1, 0, 0, 1, 0, 0); ag.fillStyle = '#fff'; ag.fillRect(0, 0, S, H); ag.setTransform(S / (2 * HW), 0, 0, H / (2 * HD), S / 2, H / 2);
    const edge = (x0, z0, x1, z1, gx0, gz0, gx1, gz1) => { const gr = ag.createLinearGradient(gx0, gz0, gx1, gz1); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ag.fillStyle = gr; ag.fillRect(x0, z0, x1 - x0, z1 - z0); };
    edge(-HW, -HD, -HW + 2.5, HD, -HW, 0, -HW + 2.5, 0); edge(HW - 2.5, -HD, HW, HD, HW, 0, HW - 2.5, 0); edge(-HW, HD - 2.5, HW, HD, 0, HD, 0, HD - 2.5);
    for (const [x, z, w, d, rot, k] of this.planeFoot ? [...this.footprints, this.planeFoot] : this.footprints) {
      ag.save(); ag.translate(x, z); ag.rotate(-rot);
      for (let i = 0; i < 6; i++) { const e = 0.08 + i * 0.16; ag.fillStyle = `rgba(0,0,0,${0.1 * k})`; ag.beginPath(); ag.roundRect(-w / 2 - e + 0.1, -d / 2 - e + 0.1, Math.max(0.05, w + 2 * e - 0.2), Math.max(0.05, d + 2 * e - 0.2), e); ag.fill(); }
      ag.restore();
    }
    this.ao.version = ++paints;
  }
}
