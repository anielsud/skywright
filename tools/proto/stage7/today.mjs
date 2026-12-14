// Stage 7 prototype (area B): today's carriageway markings in the chunks, as the shader paints them (layout/runtime.js
// roadMat, from the layout's runs: mesh.js / surfaceWhole.js markCarriageway), as polylines for checks.py's "before".
// Per run (a street: not minor, not a deck or a tube, painted): every 2 m along its line, the paint's offsets across it
// (two-way: the centre at 0, lane lines at k hw / per each side, per = floor(lanes / 2); one-way: -hw + k 2 hw / lanes),
// dropped inside a junction's circle (+0.5 m: dj > 0.5); the rule carriageway edge (+-hw: where today's lanes end, no
// line painted there); the zebra's span across (|v| < hw - 0.3) at each junction mouth.
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/today.mjs OUT.json -12,-5 -12,-6 -11,-5 -11,-6
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeLayout } from '../../../src/layout/format.js';
import { painted, zebra } from '../../../src/layout/rules.js';

const [OUT, ...CH] = process.argv.slice(2), ROOT = new URL('../../../', import.meta.url).pathname, dir = `${ROOT}assets/real/nyc/layout/`, index = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const seen = new Set(), lines = [], zebras = []; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
for (const at of CH) {
  const [IX, IZ] = at.split(',').map(Number), e = index.chunks.find((c) => c.ix === IX && c.iz === IZ), b = gunzipSync(readFileSync(dir + e.file)), L = decodeLayout(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  x0 = Math.min(x0, L.x0); z0 = Math.min(z0, L.z0); x1 = Math.max(x1, L.x0 + L.size); z1 = Math.max(z1, L.z0 + L.size);
  const JN = L.net.junctions.filter((J) => !J.lx);
  for (const r of L.net.runs) {
    if (r.minor || r.off || r.kind === 'rail' || !painted(r, L.city)) continue; const n = r.h.length, k = r.pts.slice(0, 4).join(',') + ':' + n; if (seen.has(k)) continue; seen.add(k);
    const offs = []; if (!r.oneway) { offs.push(['centre', 0]); const per = Math.max(1, Math.floor(r.lanes / 2)); for (let q = 1; q < per; q++) offs.push(['lane', (q * r.hw) / per], ['lane', -(q * r.hw) / per]); } else for (let q = 1; q < Math.max(1, r.lanes); q++) offs.push(['lane', -r.hw + (q * 2 * r.hw) / r.lanes]);
    offs.push(['rule edge', r.hw], ['rule edge', -r.hw]);
    const P = []; for (let s = 0; s + 1 < n; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue; const ux = (bx - ax) / l, uz = (bz - az) / l;
      for (let t = 0; t < l; t += 2) P.push([ax + ux * t, az + uz * t, -uz, ux]); }
    for (const [kind, o] of offs) { let cur = [];
      for (const [x, z, nx, nz] of P) { const px = x + nx * o, pz = z + nz * o, inJ = JN.some((J) => Math.hypot(x - J.x, z - J.z) < J.r + 0.5);
        if (inJ) { if (cur.length > 1) lines.push({ kind, hw: r.hw, pts: cur }); cur = []; continue; } cur.push([+px.toFixed(2), +pz.toFixed(2)]); }
      if (cur.length > 1) lines.push({ kind, hw: r.hw, pts: cur }); }
    if (zebra(r, L.city)) for (const J of JN) for (const [x, z, nx, nz] of P) { const d = Math.hypot(x - J.x, z - J.z) - J.r; if (d > 1.5 && d < 2.5) { zebras.push({ x: +x.toFixed(2), z: +z.toFixed(2), nx, nz, half: r.hw - 0.3 }); break; } }
  }
}
writeFileSync(OUT, JSON.stringify({ set: [x0, z0, x1, z1], lines, zebras }));
console.log(`${lines.length} lines, ${zebras.length} zebra mouths`);
process.exit(0);
