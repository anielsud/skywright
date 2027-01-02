// The heights of a place's small streams (osm.json `streams` under 5 m half width), from the ground as it is drawn close by, the squares: laid on the coarse 20 m heights they hung up to 27 m over a slope or lay under it (#1069).
// Again after the squares' ground changes (rivers, roads, shores).
//   node --import ./tools/test/node/setup.mjs tools/realworld/brooks.mjs PLACE W K N      share K of N, into W/K.json: run all N at the same time (3: 2 minutes)
//   node tools/realworld/brooks.mjs PLACE W join N                                       osm.json `brooks`: [half its width, x, z, height, ...] each: a point wherever a straight line would leave the ground by more than OFF m
import { readFileSync, writeFileSync } from 'node:fs';
const [id, W, k, n] = process.argv.slice(2), FILE = new URL(`../../assets/real/${id}/osm.json`, import.meta.url), O = JSON.parse(readFileSync(FILE)), STEP = 2, OFF = 0.3;
if (k === 'join') {
  const all = []; for (let i = 0; i < +n; i++) for (const [q, l] of JSON.parse(readFileSync(`${W}/${i}.json`))) all[q] = l; const want = O.streams.filter((s) => s[0] < 5).length; if (all.filter(Boolean).length !== want) throw new Error(`${all.filter(Boolean).length} of ${want} streams`);
  O.brooks = all; writeFileSync(FILE, JSON.stringify(O)); console.log(all.length, 'streams', all.reduce((s, l) => s + (l.length - 1) / 3, 0), 'points'); process.exit(0);
}
const { worldAt, settle } = await import('../test/node/world.mjs'), { world: w } = await worldAt(id), S = O.streams.filter((s) => s[0] < 5).map((s, q) => [q, s]).sort((a, b) => a[1][1] - b[1][1]), out = [], sum = S.reduce((t, [, s]) => t + s.length, 0); let seen = 0;
for (const [q, s] of S) {
  const mine = Math.min(+n - 1, Math.floor(seen / sum * n)) === +k; seen += s.length; if (!mine) continue; const P = []; let sx = 1e9, sz = 1e9;
  const put = (x, z) => { if (Math.hypot(x - sx, z - sz) > 60) { settle(w, x, z); sx = x; sz = z; } P.push([x, z, w.heightAt(x, z)]); };
  for (let i = 1; i + 3 < s.length; i += 2) { const l = Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]), m = Math.max(1, Math.ceil(l / STEP)); for (let t = 0; t < m; t++) put(s[i] + (s[i + 2] - s[i]) * t / m, s[i + 1] + (s[i + 3] - s[i + 1]) * t / m); } put(s[s.length - 2], s[s.length - 1]);
  const keep = new Set([0, P.length - 1]), todo = [[0, P.length - 1]]; while (todo.length) { const [a, b] = todo.pop(); let far = OFF, at = -1; for (let i = a + 1; i < b; i++) { const t = (i - a) / (b - a), d = Math.hypot(...[0, 1, 2].map((e) => P[a][e] + (P[b][e] - P[a][e]) * t - P[i][e])); if (d > far) { far = d; at = i; } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); } }
  out.push([q, [s[0], ...[...keep].sort((a, b) => a - b).flatMap((i) => P[i].map((v) => +v.toFixed(1)))]]);
}
writeFileSync(`${W}/${k}.json`, JSON.stringify(out)); console.log(k, out.length, 'streams'); process.exit(0);
