// Node suite: New York's subway entrances as they stand in the city (tools/bake/subway.py; how their signs and stairs are drawn: parts.js signs), read from the squares' own files.
//   the files      as many as were put there, each on signs of its own with its station's lines on them
//   in the city    round five stations: whole on the pavement, none in a building or under one's wall, room to walk past; nobody gets over the railings; and nobody of the crowd walks through one
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['tools/bake/subway.py', 'tools/bake/subway.cpp', 'tools/bake/subway/entrances.json', 'tools/bake/parts.cpp', 'tools/bake/parts.txt', 'kern/people.h', 'kern/parts.h', 'src/crowd.js', 'assets/real/nyc/squares.json', 'tools/test/subway.js'], headless: true };
const DIR = fileURLToPath(new URL('../../assets/real/nyc/squares/', import.meta.url));
export function cases() { return existsSync(DIR + 'p') ? [{ id: 'the files', cost: 3 }, { id: 'in the city', world: 'nyc', cost: 8 }] : []; }

// the entrances of a square's file: { part, x, y, z, t (its turn), w (its stretch across) }, and how many discs its signs have
function entrances(a, c, names) {
  const b = gunzipSync(readFileSync(`${DIR}p/${a}_${c}.gz`)), base = b.readFloatLE(12), sets = b.readUInt32LE(16), m = b.readUInt32LE(20), tags = b.readUInt32LE(24), at = 28 + sets * 8, L = []; if (![...Array(sets).keys()].some((k) => names[b.readUInt16LE(28 + k * 8)].startsWith('subway')) && b.readUInt32LE(0) !== 0x32545250) return { L, discs: 0 };
  const q = Array.from({ length: 5 }, (_, k) => { const o = new Uint16Array(m); let v = 0; for (let i = 0; i < m; i++) { const w = b[at + k * 2 * m + i] | b[at + (k * 2 + 1) * m + i] << 8; o[i] = v = (v + ((w >> 1) ^ -(w & 1))) & 65535; } return o; }); let i = 0;
  for (let k = 0; k < sets; k++) { const part = names[b.readUInt16LE(28 + k * 8)], n = b.readUInt32LE(32 + k * 8); for (let j = 0; j < n; j++, i++) if (part.startsWith('subway')) L.push({ part, x: a * 400 + q[0][i] / 160, y: base + q[1][i] / 160, z: c * 400 + q[2][i] / 160, t: q[3][i] / 65536 * 2 * Math.PI, w: q[4][i] / 1000 }); }
  let discs = 0; if (b.readUInt32LE(0) === 0x32545250) { const f = at + m * 16 + tags * 4, nb = b.readUInt32LE(f); for (let k = 0; k < nb; k++) { const o = f + 12 + k * 12, n = b.readUInt16LE(o + 6), first = b.readUInt32LE(o + 8); let c_ = false; for (let j = 0; j < n; j++) c_ ||= b[f + 12 + nb * 12 + (first + j) * 16 + 12] === 99; if (c_) discs++; } }
  return { L, discs };
}
export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(typeof why === 'object' ? JSON.stringify(why) : why) }), ix = JSON.parse(readFileSync(DIR.replace(/\/$/, '.json'), 'utf8')), names = ix.names;
  if (c.id === 'the files') {
    const n = {}; let bare = [], all = 0, told = 0; /* (one by a square's edge has a sign in the next) */ for (const f of readdirSync(DIR + 'p')) { const m = /^(-?\d+)_(-?\d+)\.gz$/.exec(f); if (!m) continue; const { L, discs } = entrances(+m[1], +m[2], names); let want = 0; for (const e of L) { n[e.part] = (n[e.part] || 0) + 1; want += e.part === 'subway_lift' ? 4 : e.part === 'subway_canopy' ? 0 : 3; } all += want; told += discs; if (Math.abs(want - discs) > 9) bare.push([f, want, discs]); }
    ok('over a thousand stairs, and lifts, ways out and canopies', n.subway_stair > 1000 && n.subway_lift > 50 && n.subway_exit > 10 && n.subway_canopy > 5, n); ok('each has its signs, with its lines on them, and no sign is without its entrance', !bare.length && all === told, [all, told, bare.slice(0, 5)]); return out;
  }
  const { worldAt, settle } = await import('./node/world.mjs'), { world: w } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'), THREE = await import('three'), C = new Crowd(w), cam = new THREE.PerspectiveCamera(), E = w.building.E; void E;
  let met = 0; const inside = [], high = [], off = [], over = [], walls = []; let n = 0;
  for (const [at, x0, z0] of [['Times Square', -6700, 6850], ['Union Square', -5530, 9050], ['Grand Central', -5700, 6850], ['Atlantic Avenue', -1700, 13300], ['Fulton Street', -5211, 12152]]) {
    const y0 = settle(w, x0, z0).height(x0, z0); cam.position.set(x0, y0 + 2, z0); for (let i = 0; i < 4000 && C.work(cam.position, Infinity); i++); C.update(cam);
    const L = []; for (let a = Math.floor((x0 - 250) / 400); a <= Math.floor((x0 + 250) / 400); a++) for (let q = Math.floor((z0 - 250) / 400); q <= Math.floor((z0 + 250) / 400); q++) if (existsSync(`${DIR}p/${a}_${q}.gz`)) L.push(...entrances(a, q, names).L.filter((e) => e.part !== 'subway_canopy' && Math.hypot(e.x - x0, e.z - z0) < 250)); if (!L.length) off.push([at, 'none']);
    for (const e of L) {
      n++; const co = Math.cos(e.t), si = Math.sin(e.t), lift = e.part === 'subway_lift', hw = (lift ? 1.05 : 0.95) * e.w, hl = lift ? 1.05 * e.w : 2.45, spot = (u, v) => [e.x + u * co + v * si, e.z - u * si + v * co], land = (u, v) => { const [x, z] = spot(u, v); return w.groundAt(x, z, 1e4)?.h ?? -1e9; };
      for (const u of [-0.95, 0, 0.95]) for (const v of [-0.95, -0.5, 0, 0.5, 0.95]) { const h = land(u * hw, v * hl) - e.y; if (h > (lift ? 3.3 : 1.45)) high.push([at, e.part, +h.toFixed(1)]); if (h < (lift ? 2.7 : 1)) over.push([at, e.part, +h.toFixed(2)]); }
      const past = [-1, 1].map((s) => [-0.9, 0, 0.9].every((v) => Math.abs(land(s * (hw + 0.7), v * hl) - e.y) < 0.4)); if (!past.some(Boolean)) walls.push([at, e.part, Math.round(e.x), Math.round(e.z)]);
      for (let t = 0; t < 90; t += 1.5) { C.t = t; for (const p of C.around(e.x, e.z, 4)) { met++; const dx = p.x - e.x, dz = p.z - e.z, u = dx * co - dz * si, v = dx * si + dz * co; if (Math.abs(u) < hw && Math.abs(v) < hl) inside.push([at, e.part, +u.toFixed(2), +v.toFixed(2)]); } }
    }
  }
  ok('entrances at each of five stations', n > 20 && !off.length, [n, off]); ok('none in a building', !high.length, high.slice(0, 5)); ok('solid all over: nobody walks onto the stairs that aren’t there', !over.length, over.slice(0, 5)); ok('room to walk past each on one side', !walls.length, walls.slice(0, 5)); ok('people walk by, and none of them through one', met > 50 && !inside.length, [met, inside.length, inside.slice(0, 4)]);
  return out;
}
