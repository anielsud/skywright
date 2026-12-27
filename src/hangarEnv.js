// The hangar's hour, its quality and what stands on its floor (the 3D environment of the build screen), for what of it is still worked out here: its lamps, for the vehicle and the
// floor's picture, and the pictures the floor's is put together from (hangarFloor.js): what is painted on it, the dark under everything, the pools of light on it. The building, its
// props, the view out of the door and the light in the air are C++'s (kern/rooms.h), as are the numbers of an hour (kern/hangar.h).
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { hangarSays } from './rooms.js';
import { roomPicture } from './roomPictures.js';
import { roomProps } from './roomProps.js';
import { floorBands } from './pixelK.js';

export const HW = 48, HD = 40, EAVE = 16, RIDGE = 21; // interior half width (x), half depth (z), eave and ridge heights
export const DOOR = { x0: -20, x1: 28, h: 15 }; // (the open part of the door wall, z = -HD)
export const FIRE_L = [-28.5, 2.0, 10.5, 22], FIRE_R = [-29, -11, 10.5, 20]; // (fire points, extinguisher and sign, along the side walls: what tools/ stores of the room; their hatching: kern/floorPaint.h)
export const roofY = (x) => EAVE + (RIDGE - EAVE) * (1 - Math.abs(x) / HW);

export const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // (tools/)
// what is painted; version: another number each time it is (no two pictures share one)
let paints = 0; class Painted { constructor(image) { this.image = image; this.version = ++paints; } }
export class HangarEnv {
  // scene: whose fog is the hangar's air (what is behind everything)
  constructor(renderer, scene) {
    this.scene = scene; this.tier = null; this.hour = -1; this.loading = 0; this.t = 0; this.props = null; // (t: the dust's clock)
    this.onChange = () => {}; // something visible changed (a picture arrived): redraw
    this.decal = null;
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
  // what is painted on the concrete, and the concrete (kern/floorPaint.h), px across
  paintDecal(px) { const c = document.createElement('canvas'), h = Math.round((px * HD) / HW), g = (c.width = px, c.height = h, c.getContext('2d')); for (const [y, d] of floorBands(px, h)) g.putImageData(new ImageData(d, px), 0, y); this.decal = new Painted(c); }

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
