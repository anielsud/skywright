// The airport as the page made and dressed it before the C++ did (kern/airside.h; src/world.js of release 579d65166, and what sitesK.js, airportGround.js, airportKit.js and airfieldPaint.js gave it): its meshes, its materials, its
// lights, given to a World of the old JavaScript (place/world.js) or built beside a World as it is now (oldField), for the layers as they were (airlayers/). What stands where is the module's list (kern/airport.h apBuild), which
// tools/test/airportcheck.js holds to the first JavaScript; the pictures here are only as big and as read as they were: what is on them is tools/test/airpaint.js.
import * as THREE from 'three';
import { Place } from '../../../src/place.js';
import { glowTexture, M } from '../../../src/materials.js';
import { Builder, buildingMaterial, C, wallPx } from '../../../src/buildings.js';
import { FarLOD, standInInto } from '../../../src/farLod.js';
import { batchParked } from '../../../src/parkedBatch.js';
import { ALS } from '../../../src/airportKit.js';
import { STANDS } from '../../../src/airportPlan.js';
import { RWY, RUNWAYS } from '../../../src/world.js';
import { airportModel } from '../../../src/placeModels.js';
import { airport } from '../../../src/sitesK.js';
import { outOf } from '../../../src/kernMod.js';
import { textAt } from '../../../src/placeK.js';
import { tarmacMaterial, REGION } from '../../../src/roadSurface.js';
import { copyLook, setLook } from '../../../src/matLook.js';
import { mulberry32 } from '../../../src/noise.js';

const CONNECTORS = [{ z: 880, name: 'B' }, { z: 0, name: 'C' }, { z: -880, name: 'D' }], TAXI = { x0: 62, x1: 98 };
const AIRPORT_FAR = 2500, PARKED_FAR = 800; let NOISE_MAP = null;
// ---- pictures
export function tilePixels(seed, s, octs, tint, base, amp) {
  const d = new Uint8ClampedArray(s * s * 4), r = mulberry32(seed);
  const oct = octs.map(([P, a]) => { const L = new Float32Array(P * P); for (let i = 0; i < L.length; i++) L[i] = r(); return { P, a, L }; });
  const val = (o, x, y) => { const fx = (x / s) * o.P, fy = (y / s) * o.P; const i = Math.floor(fx), j = Math.floor(fy); const u = fx - i, v = fy - j; const P = o.P;
    const at = (a, b) => o.L[((b % P + P) % P) * P + ((a % P + P) % P)]; const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv; };
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let v = 0; for (const o of oct) v += val(o, x, y) * o.a;
    const k = base + v * amp + (r() - 0.5) * 24;
    const i = (y * s + x) * 4; d[i] = k * tint[0]; d[i + 1] = k * tint[1]; d[i + 2] = k * tint[2]; d[i + 3] = 255;
  }
  return d;
}
const texture = (w, h, anisotropy) => { const t = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t; };
const runwayTexture = () => texture(512, 4096, 16), apronTexture = () => texture(1024, 2048, 8), apronGlow = () => texture(256, 512, 1);
const taxiTexture = (kind, len) => { const conn = kind === 'conn', t = texture(128, conn ? 512 : 256, 8); t.wrapT = THREE.RepeatWrapping; if (!conn) t.repeat.set(1, len / 40); return t; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// blast pad: yellow chevrons pointing at the runway (towards -v), on dark asphalt
function blastTexture() {
  const [c, g] = canvas(256, 256);
  if (g?.fillRect) {
    g.fillStyle = '#3e3f42'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#e2b52a'; g.lineWidth = 9;
    for (let y = -64; y < 300; y += 64) { g.beginPath(); g.moveTo(0, y + 60); g.lineTo(128, y); g.lineTo(256, y + 60); g.stroke(); }
  }
  return tex(c);
}
// chain-link: diamond mesh with see-through holes (alpha-tested), posts drawn separately
function chainTexture() {
  const [c, g] = canvas(64, 64);
  if (g?.clearRect) {
    g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(170,174,176,1)'; g.lineWidth = 2.2;
    for (let k = -64; k < 128; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke(); }
    g.fillStyle = 'rgba(150,154,156,1)'; g.fillRect(0, 0, 64, 3); // top wire
  }
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}
// what lies flat on the airfield or is seen through, as the World draws it: S, its shapes (sitesK.js airport)
function groundMeshes(W, S) {
  const mesh = (name, geometry, material, up = 0) => { const m = new THREE.Mesh(geometry, material); m.name = name; m.position.y = up; m.receiveShadow = true; return m; }, over = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
  const shTex = FIELD.detailTexture(); shTex.repeat.set(2, 120);
  const L = [mesh('runway shoulders', S.edge, new THREE.MeshStandardMaterial({ color: 0x77777a, map: shTex, roughness: 0.95, ...over }), 0.025), mesh('blast pads', S.blast, new THREE.MeshStandardMaterial({ map: blastTexture(), roughness: 0.9, ...over }), 0.03),
    mesh('perimeter fence', S.fence, new THREE.MeshStandardMaterial({ map: chainTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }))]; // (map + alphaTest + double-sided: the same shader as flora's impostor cards, compiled anyway)
  L[2].receiveShadow = false; if (S.road) L.push(mesh('landside road', S.road, tarmacMaterial(roadRegion(W)))); return L;
}
const roadRegion = (W) => REGION[W.loc.id] || 'ch';
// ---- the signs: a face is panels side by side, each a kind (kern/airport.h's order) and its words
const PX = 96, FONT = `bold ${Math.round(PX * 0.62)}px Arial, Helvetica, sans-serif`; // (pixels a metre)
const KINDS = ['hold', 'loc', 'dir', 'dist', 'info'];
const STYLE = [{ bg: '#c51f2a', fg: '#ffffff', border: '#ffffff' }, { bg: '#141414', fg: '#f2c318', border: '#f2c318' }, { bg: '#f2c318', fg: '#141414' }, { bg: '#141414', fg: '#ffffff' }, { bg: '#1f4f9a', fg: '#ffffff' }]; // (info: the terminal's wayfinding, departures and gates)
class SignPicture {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 2048; this.g = this.c.getContext('2d'); if (this.g) this.g.font = FONT; }
  // how wide words are, px
  wide(t) { return this.g?.measureText?.(t)?.width || t.length * PX * 0.38; }
  // the panels ({ kind, text, x, y, w }) painted, the picture h high: the signs' material
  paint(panels, h) {
    const { c, g } = this; c.height = h;
    if (g?.fillRect) {
      g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const { kind, text, x, y, w } of panels) {
        const s = STYLE[kind]; g.fillStyle = s.bg; g.fillRect(x, y, w, PX);
        if (s.border) { g.strokeStyle = s.border; g.lineWidth = PX * 0.05; g.strokeRect(x + PX * 0.09, y + PX * 0.09, w - PX * 0.18, PX * 0.82); }
        g.fillStyle = s.fg; g.fillText(text, x + w / 2, y + PX * 0.53);
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0x3a3a3a, emissiveMap: tex, emissiveIntensity: 0 });
  }
}

// ---- what stands, copied out of the module
const built = (E, [pos, nor, uv, col, atl, idx, n, ni]) => { const B = new Builder(), m = E.memory.buffer; B.n = n; B.ni = ni; B.pos = new Float32Array(m, pos, n * 3); B.nor = new Int8Array(m, nor, n * 3); B.uv = new Float32Array(m, uv, n * 2); B.col = new Uint8Array(m, col, n * 3); B.atl = new Uint8Array(m, atl, n * 4); B.idx = new Uint32Array(m, idx, ni); return B.toGeometry(); };
export function airportWas(W, A = W) {
  const { E, at } = A.air, o = new Uint32Array(E.memory.buffer, at, 49).slice(), pic = new SignPicture(), f = (q, k) => outOf(E, Float32Array, o[q], k);
  const flat = (q, more = null) => { const m = o[q + 3], g = new THREE.BufferGeometry(), set = (name, a, w) => g.setAttribute(name, new THREE.BufferAttribute(a, w)); set('position', f(q, m * 3), 3); set('normal', f(q + 1, m * 3), 3); set('uv', f(q + 2, m * 2), 2); if (more) set('rinfo', f(more, m * 3), 3); return g; };
  const quads = (q) => { const g = flat(q), I = []; for (let v = 0; v < o[q + 3]; v += 4) I.push(v, v + 2, v + 1, v + 2, v + 3, v + 1); g.setIndex(I); return g; };
  const mat = pic.paint([], o[46]), signs = new THREE.Mesh(flat(35), mat); signs.name = 'airport signs';
  return { near: built(E, o.subarray(0, 8)), far: built(E, o.subarray(8, 16)), lamps: [f(16, o[18]), f(17, o[18])], kit: { ...A.airfield, signs, signMat: mat }, ground: { ...A.airportGround, meshes: groundMeshes(W, { edge: quads(19), blast: quads(23), fence: flat(27), road: W.gate ? flat(31, 39) : null }) } };
}
const buildAirport = (W, TA, rwy) => { if (!W.air) { const A = airport(W, TA, rwy); W.air = A.air; W.airfield = A.kit; W.airportGround = A.ground; } return airportWas(W); };
export function rwyLamps() { const m = new THREE.PointsMaterial({ size: 4.5, sizeAttenuation: false, color: new THREE.Color(3, 3, 3), vertexColors: true, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }); setLook(m, 'rwy-lights', []); return m; }
export const FIELD = {
  detailTexture() { return this.tileNoise(99, [[8, 0.45], [16, 0.25], [32, 0.15], [64, 0.1], [128, 0.05]], [1, 1.01, 0.96], 150, 120); },
  // (the picture made once a session, each caller's texture its own)
  tileNoise(seed, octs, tint, base, amp) {
    const s = 256, tex = (c) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }; if (NOISE_MAP) return tex(NOISE_MAP);
    const c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'), img = g.createImageData(s, s);
    img.data.set(tilePixels(seed, s, octs, tint, base, amp));
    g.putImageData(img, 0, 0); NOISE_MAP = c;
    return tex(c);
  },
  // one runway: painted asphalt texture (numbers at both ends: airfieldPaint.js) on a flat strip at x = r.x
  buildRunwayStrip(r) {
    const t = runwayTexture(RWY, r.name, r.back, 101 + Math.abs(r.x));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(RWY.width, RWY.len), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(r.x, this.loc.rwyH + 0.05, 0); mesh.receiveShadow = true; this.group.add(mesh);
  },

  buildRunway() {
    // a turned world (real places) names its runways by their real heading: 050 -> 05R / 23L ...
    const n = Math.round((this.loc.north || 0) / 10), nm = (k) => String(((k + 35) % 36) + 1).padStart(2, '0');
    const rwys = n ? RUNWAYS.map((r) => ({ ...r, name: nm(n) + r.name.slice(2), back: nm(n + 18) + r.back.slice(2) })) : RUNWAYS;
    for (const r of rwys) this.buildRunwayStrip(r);
    // shoulders, taxiway, apron
    const asph = new THREE.MeshStandardMaterial({ color: 0x55565a, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, map: this.detailTexture() });
    asph.map.repeat.set(20, 20);
    const add = (w2, l, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w2, l), asph); m.rotation.x = -Math.PI / 2; m.position.set(x, this.loc.rwyH + 0.03, z); m.receiveShadow = true; this.group.add(m); };
    // taxiway (centreline + edge lines), connectors with hold-short bars (to both runways), concrete apron with stand markings
    const paved = (tex, w2, l, x, z, rotZ = false, glow = null) => { const geo = new THREE.PlaneGeometry(w2, l); if (rotZ) geo.rotateZ(Math.PI / 2); const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, ...(glow ? { emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0 } : {}) }); if (glow) this.apronMat = mat; const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, this.loc.rwyH + 0.03, z); m.receiveShadow = true; this.group.add(m); };
    paved(taxiTexture('taxi', RWY.len), 36, RWY.len, 80, 0);
    const conn = taxiTexture('conn'); for (const z of [RWY.len / 2 - 20, -RWY.len / 2 + 20, 0]) { paved(conn, 22, 60, 50, z, true); add(160, 22, -100, z); }
    paved(apronTexture(), 232, 400, 214, 0, false, apronGlow()); // (glow: the floodlights' pools at night)
    this.runways = rwys.map((r) => ({ x: r.x, z: 0, h: this.loc.rwyH, len: RWY.len, width: RWY.width, name: r.name, back: r.back, threshold: new THREE.Vector3(r.x, this.loc.rwyH, RWY.len / 2 - 60), heading: 0 }));
    this.runway = this.runways[0];
    // runway & approach lights (points shown at night)
    const lp = [], lc = [];
    const push = (x, z, c, y = 0.4) => { lp.push(x, this.loc.rwyH + y, z); const cc = new THREE.Color(c); lc.push(cc.r, cc.g, cc.b); };
    for (const { x: rx } of RUNWAYS) {
      for (let z = -RWY.len / 2; z <= RWY.len / 2; z += 60) { push(rx - RWY.width / 2 - 1, z, 0xfff0c0); push(rx + RWY.width / 2 + 1, z, 0xfff0c0); }
      for (let x = -RWY.width / 2; x <= RWY.width / 2; x += 4) { push(rx + x, RWY.len / 2 + 2, 0x30ff60); push(rx + x, -RWY.len / 2 - 2, 0xff3030); }
    }
    for (let z = -RWY.len / 2; z <= RWY.len / 2; z += 40) if (!CONNECTORS.some((c) => Math.abs(z - c.z) < 16)) push(TAXI.x0, z, 0x3070ff); // (on airportKit.js's fixtures; none on the apron side)
    for (const c of CONNECTORS) for (const s of [-1, 1]) for (let x = RWY.width / 2 + 8; x < TAXI.x0; x += 14) push(x, c.z + s * 12, 0x3070ff);
    // in-pavement lights: runway centreline (white, the last 300 m red), touchdown zone bars over the first 900 m of
    // each 36, taxiway centreline (green) along A and out over the connectors
    for (const { x: rx } of RUNWAYS) {
      for (let z = -RWY.len / 2 + 7.5; z < RWY.len / 2; z += 15) push(rx, z, z < -RWY.len / 2 + 300 ? 0xff4030 : 0xfff6e8, 0.06);
      for (let z = RWY.len / 2 - 60; z > RWY.len / 2 - 900; z -= 30) for (const s of [-1, 1]) for (const dx of [9, 10.5, 12]) push(rx + s * dx, z, 0xfff6e8, 0.06);
    }
    for (let z = -RWY.len / 2; z <= RWY.len / 2; z += 15) push((TAXI.x0 + TAXI.x1) / 2, z, 0x30ff70, 0.06);
    for (const c of CONNECTORS) for (let x = RWY.width / 2 + 3; x < TAXI.x0; x += 7.5) push(x, c.z, 0x30ff70, 0.06);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    this.lightsMat = new THREE.PointsMaterial({ size: 3.2, color: new THREE.Color(3, 3, 3), vertexColors: true, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
    // the airfield's own lights: a fixed few pixels across, like the point sources they are (lightsMat's are metres
    // across: right for floodlights, but runway lights became glowing balls up close and vanished far off)
    this.rwyLightsMat = rwyLamps();
    // far rows of fixed-size lights pile up in a few pixels and, added together, bloom into blobs: dim each with
    // distance (a real light's share of the eye falls off too), never below a sixth
    this.group.add(new THREE.Points(lg, this.rwyLightsMat));
    // sequenced flashing lights ('the rabbit'): one per approach light row, flashing in turn towards each threshold
    { const sp = [], n = ALS.rows; for (const { x: rx } of RUNWAYS) for (let k = n; k >= 1; k--) sp.push(rx, this.loc.rwyH + 1.6, RWY.len / 2 + ALS.start + k * ALS.step);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(sp.length), 3));
      this.rabbitMat = this.rwyLightsMat.clone(); this.rabbitMat.size = 6; copyLook(this.rabbitMat, this.rwyLightsMat); 
      this.rabbit = new THREE.Points(g, this.rabbitMat); this.rabbit.frustumCulled = false; this.group.add(this.rabbit); }
    // PAPI (4 lights left of runway near threshold): colour depends on viewer angle, seen from papiAt (kern/airfield.h)
    this.papiAt = new THREE.Vector3(-RWY.width / 2 - 25, this.loc.rwyH, RWY.len / 2 - 300);
    const pg = new THREE.BufferGeometry();
    const pp = []; for (let k = 0; k < 4; k++) pp.push(-RWY.width / 2 - 12 - k * 9, this.loc.rwyH + 1, RWY.len / 2 - 300);
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
    this.papi = new THREE.Points(pg, new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, color: new THREE.Color(3, 3, 3), vertexColors: true, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); // (visible by day too, like the real ones)
    this.group.add(this.papi);
  },

  buildAirport() {
    // the buildings and what stands on the apron: a stored model (tools/models/airport.mjs) with its far stand-in (AIRPORT_FAR); the airfield round them: kern/airport.h
    const y = this.loc.rwyH, TA = airportModel(), AP = buildAirport(this, TA, RWY);
    const mat = buildingMaterial({ cellPx: wallPx(this.qName), interiors: this.qName !== 'low', lean: this.qName === 'low' }); // same atlas as the towns
    this.windowMats = [mat]; if (this.apronMat) this.windowMats.push(this.apronMat);
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), M.light(0x40ff80).clone()); this.beacon.position.fromArray(TA.beacon); this.beacon.position.y += y; this.group.add(this.beacon);
    { const B = new Builder(); B.append(TA.radar.shape); this.radar = new THREE.Mesh(B.toGeometry(), mat); this.radar.position.fromArray(TA.radar.at); this.radar.position.y += y; this.radar.castShadow = true; this.radar.name = 'airport radar'; this.group.add(this.radar); }
    // name board on the terminal roof, lit at night
    {
      const c = document.createElement('canvas'); c.width = 1536; c.height = 64; const g = c.getContext('2d');
      g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, 1536, 64); g.fillStyle = '#1f4f9a'; const txt = (this.loc.name || 'Skywright').toUpperCase() + ' AIRPORT'; g.font = 'bold 50px Arial'; const fs = Math.min(50, 50 * 1480 / g.measureText(txt).width); g.font = `bold ${fs | 0}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 768, 34);
      const ce = document.createElement('canvas'); ce.width = 1536; ce.height = 64; const ge = ce.getContext('2d'); ge.fillStyle = '#000'; ge.fillRect(0, 0, 1536, 64); ge.font = g.font; ge.textAlign = 'center'; ge.textBaseline = 'middle'; ge.fillStyle = '#fff'; ge.fillText(txt, 768, 34);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0x9cc8ff, emissiveMap: new THREE.CanvasTexture(ce), emissiveIntensity: 0 }); this.windowMats.push(sm);
      const nb = TA.nameBoard, sign = new THREE.Mesh(new THREE.PlaneGeometry(nb.w, nb.h), sm); sign.rotation.y = -Math.PI / 2; sign.position.set(nb.x, nb.y + y, nb.z); this.group.add(sign); // (lettering on the roof slab's fascia, facing the apron)
    }
    // the apron's light masts' lamps join the night lights
    const fp = TA.lamps.p.map((v, i) => (i % 3 === 1 ? v + y : v)), fc = TA.lamps.c;
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    this.group.add(new THREE.Points(fg, this.lightsMat));
    // the airfield's ground: shoulders, blast pads, perimeter fence, landside road; its furniture: signs, light fixtures, approach lights, PAPI housings, the instrument landing's masts
    this.airportGround = AP.ground; for (const m of AP.ground.meshes) this.group.add(m);
    this.apronLife = TA.apronLife; // (the ground equipment's footprints)
    this.airfield = AP.kit; this.windowMats.push(AP.kit.signMat); AP.kit.signs.receiveShadow = true; this.group.add(AP.kit.signs);
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(AP.lamps[0], 3)); g.setAttribute('color', new THREE.BufferAttribute(AP.lamps[1], 3)); this.group.add(new THREE.Points(g, this.rwyLightsMat)); }
    const shell = new THREE.Mesh(AP.near, mat); shell.castShadow = shell.receiveShadow = true;
    const lod = (this.airportLOD = new FarLOD(AIRPORT_FAR, new THREE.Vector3(270, y + 10, 0))); lod.near.add(shell); this.group.add(lod);
    const far = new THREE.Mesh(AP.far, mat); far.receiveShadow = true; far.name = 'airport far'; lod.far.add(far); this.airportMat = mat;
    // windsock
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 8, 8), M.paint(0xdddddd)); pole.position.set(-45, y + 4, 600); this.group.add(pole);
    const sockG = new THREE.ConeGeometry(0.7, 4, 12, 5, true); sockG.rotateX(-Math.PI / 2); sockG.translate(0, 0, 2);
    const cols = []; const sp = sockG.attributes.position; for (let i = 0; i < sp.count; i++) { const band = Math.floor(sp.getZ(i) / 0.81) % 2; cols.push(1, band ? 1 : 0.35, band ? 1 : 0.05); }
    sockG.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.sock = new THREE.Mesh(sockG, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); this.sock.position.set(-45, y + 7.6, 600); this.group.addMoving(this.sock);
  },
  addParked(objs) { // place parked aircraft meshes on the apron stands (painted on the apron: airfieldPaint.js)
    const spots = STANDS, lod = this.airportLOD, B = new Builder(); // (B: their far stand-ins, traffic.js parkedStatic, in one mesh)
    const placed = spots.map((s, i) => {
      const o = objs[i % objs.length].clone(); // (a clone shares its original's geometry and materials; only its pose is new)
      o.position.x += s[0]; o.position.y += this.loc.rwyH; o.position.z += s[1]; o.rotation.y = s[2];
      if (o.userData.far) standInInto(B, o.userData.far, o.position.x, o.position.y, o.position.z, s[2]);
      return o;
    });
    this.parked = batchParked(placed); // (as few draw calls as their materials allow: scenery.js)
    const g = lod && B.n ? B.toGeometry() : null;
    if (g) { // (past PARKED_FAR the parked planes too are their far stand-ins, as the pattern plane's from PATTERN_FAR: ~30 draws as 1, #474)
      const c = new THREE.Vector3(); for (const o of placed) c.add(o.position); c.divideScalar(placed.length);
      const pl = (this.parkedLOD = new FarLOD(PARKED_FAR, c)); lod.near.add(pl);
      const m2 = new THREE.Mesh(g, this.airportMat); m2.receiveShadow = true; m2.name = 'parked mid'; pl.far.add(m2);
    }
    if (g) { const m = new THREE.Mesh(g, this.airportMat); m.receiveShadow = true; m.name = 'parked far'; lod.far.add(m); }
  },
  // the light has changed: the airport's part of World.relit
  relitField() {
    const s = this.wx, f = (k) => s.heap[s.at(k, 1)], on = f('lights'); this.lightsMat.opacity = this.rwyLightsMat.opacity = this.rabbitMat.opacity = on;
    for (const m of [this.lightsMat, this.rwyLightsMat, this.rabbitMat]) m.visible = m.opacity > 0;
    for (const m of this.windowMats) m.emissiveIntensity = 3.5 * f('windows');
  },
};
// W as it was: a World like it (its clock, its wind, its weather: W's), the airport's things its own, in a group of its own; objs: the planes parked there. sync(): as the page had it, each frame
export function oldField(W, objs) {
  const own = {}; for (const k of ['group', 'runways', 'runway', 'parked', 'parkedLOD', 'airfield', 'airportGround', 'windowMats', 'lightsMat', 'apronMat']) own[k] = { value: undefined, writable: true, configurable: true, enumerable: true };
  const O = Object.create(W, { ...own, ...Object.fromEntries(Object.entries(FIELD).map(([k, value]) => [k, { value }])) }); O.group = new Place('airfield'); O.airfield = W.airfield; O.airportGround = W.airportGround; O.buildRunway(); O.buildAirport(); if (objs) O.addParked(objs);
  const lamps = airportParts(O).lights; O.sync = () => { O.group.visible = W.group.visible; for (const o of lamps) o.visible = W.group.visible; /* (the lights go with the rest now) */ O.relitField(); }; O.sync(); return O;
}

// ---- the old layers' ways to what a World holds (src/gfx/layers/airport.js, airportArea.js)
export function airportParts(W) {
  const R = W?.runways; if (!R?.length || !W.group) return { ground: [], lights: [] };
  const len = R[0].len, x0 = Math.min(...R.map((r) => r.x)) - 400, x1 = Math.max(...R.map((r) => r.x)) + 500, z0 = -len / 2 - 300, z1 = len / 2 + 300;
  const inside = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld); return c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1; };
  const lm = new Set([W.rwyLightsMat, W.rabbitMat, W.lightsMat, W.papi?.material].filter(Boolean)), out = { ground: [], lights: [] }; W.group.updateMatrixWorld(true);
  for (const o of W.group.children) {
    if (o.isMesh && !o.isInstancedMesh && o.material?.isMeshStandardMaterial && o.material.polygonOffset && !o.material.look && o.geometry?.attributes.position && inside(o)) out.ground.push(o);
    else if (o.isPoints && lm.has(o.material) && inside(o)) out.lights.push(o);
  }
  return out;
}
const child = (W, f) => W.group.children.find(f);
export const nameBoard = (W) => { const sm = W.windowMats?.find((m) => m !== W.airportMat && m !== W.apronMat && m !== W.airfield?.signMat); return sm && child(W, (o) => o.isMesh && o.material === sm); };
export const sockPole = (W) => child(W, (o) => o.isMesh && o.geometry?.type === 'CylinderGeometry' && Math.abs(o.position.x + 45) < 0.01 && Math.abs(o.position.z - 600) < 0.01);
