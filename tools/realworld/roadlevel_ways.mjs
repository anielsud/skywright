// The lanes of roadlevel.py's spots: `tell` writes W/ways.json, every line of the squares round them; `make` puts W/ways2.json's heights in and takes its `gone` lanes out (and the turns to and from them), into W/s/t.
//   node tools/realworld/roadlevel_ways.mjs W SQ tell|make
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { read, pack } from '../test/fixtures/ways.js';
const [W, SQ, how] = process.argv.slice(2), b = readFileSync(`${W}/list.bin`), S = Array.from({ length: b.length / 8 }, (_, i) => [b.readInt32LE(i * 8), b.readInt32LE(i * 8 + 4)]), name = ([a, c]) => `${a}_${c}`, file = (s) => `${SQ}/t/${name(s)}.gz`;
if (how === 'tell') { const o = {}; for (const s of S) if (existsSync(file(s))) { const r = read(readFileSync(file(s))); o[name(s)] = { l: r.lanes, t: r.turns, w: r.walks }; } writeFileSync(`${W}/ways.json`, JSON.stringify(o)); }
else {
  const N = JSON.parse(readFileSync(`${W}/ways2.json`)), R = new Map(), wide = new Set(); for (const s of S) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) wide.add(name([s[0] + i, s[1] + j]));
  for (const k of wide) { const s = k.split('_').map(Number); if (existsSync(file(s))) R.set(k, { s, r: read(readFileSync(file(s))) }); }
  const gone = (k, i) => !!N[k]?.gone.includes(i), moved = (k, i) => i - (N[k]?.gone || []).filter((g) => g < i).length, of = (s, sq) => name([s[0] + (sq % 3) - 1, s[1] + Math.floor(sq / 3) - 1]);
  mkdirSync(`${W}/s/t`, { recursive: true }); let wrote = 0;
  for (const [k, { s, r }] of R) {
    const { v, h } = r, was = JSON.stringify(Object.fromEntries(Object.entries(v).map(([q, a]) => [q, [...a]]))), o = Object.fromEntries(Object.keys(v).filter((q) => q !== 'l_len').map((q) => [q, [...v[q]]])), at = { l: [], t: [], w: [] };
    for (const q of 'ltw') { let p = 0; for (const n of v[q + '_n']) { at[q].push(p); p += n; } }
    // heights: each point's step from the one before it, cm
    if (N[k]) for (const q of 'ltw') N[k][q].forEach((P, i) => { let y = 0; P.forEach((p, j) => { const c = Math.round(p[1] * 100) - h.base; o[q + '_y'][at[q][i] + j] = c - y; y = c; }); });
    // what is gone: lanes, the turns that lead to or from them, and every number of those after
    const L = v.l_n.length, T = v.t_n.length, lost = new Set(); for (let i = 0; i < T; i++) if (gone(of(s, v.t_from_sq[i]), v.t_from[i]) || gone(of(s, v.t_to_sq[i]), v.t_to[i])) lost.add(i);
    const keepL = [...Array(L).keys()].filter((i) => !gone(k, i)), keepT = [...Array(T).keys()].filter((i) => !lost.has(i)), tNew = (i) => i - [...lost].filter((g) => g < i).length, lanesIn = (s_, i) => moved(of(s, s_), i);
    if (keepL.length < L || lost.size || [...R.keys()].some((q) => N[q]?.gone.length)) {
      const nx = { n_sq: [], n_lane: [], n: [] }; let p = 0; for (let i = 0; i < L; i++) { let n = 0; for (let e = 0; e < v.l_nnext[i]; e++, p++) { const sq = v.n_sq[p], ln = v.n_lane[p]; if (gone(k, i) || gone(of(s, sq), ln)) continue; nx.n_sq.push(sq); nx.n_lane.push(lanesIn(sq, ln)); n++; } if (!gone(k, i)) nx.n.push(n); }
      const meets = []; p = 0; for (let i = 0; i < T; i++) { const m = []; for (let e = 0; e < v.t_nmeet[i]; e++, p++) { const t = v.m_turn[p] & 0x7fff; if (!lost.has(t)) m.push(tNew(t) | (v.m_turn[p] & 0x8000)); } meets.push(m); }
      const points = (q, keep) => { for (const e of ['x', 'z', 'y']) o[`${q}_${e}`] = keep.flatMap((i) => o[`${q}_${e}`].slice(at[q][i], at[q][i] + v[q + '_n'][i])); };
      points('l', keepL); points('t', keepT); for (const q of Object.keys(o)) if (/^l_(?![xzy]$)/.test(q)) o[q] = keepL.map((i) => v[q][i]); else if (/^t_(?![xzy]$)/.test(q)) o[q] = keepT.map((i) => v[q][i]);
      o.l_nnext = nx.n; o.n_sq = nx.n_sq; o.n_lane = nx.n_lane; o.l_twin = o.l_twin.map((i) => (i < 0 ? i : gone(k, i) ? -1 : moved(k, i))); o.t_nmeet = keepT.map((i) => meets[i].length); o.m_turn = keepT.flatMap((i) => meets[i]); o.t_from = o.t_from.map((l, i) => lanesIn(o.t_from_sq[i], l)); o.t_to = o.t_to.map((l, i) => lanesIn(o.t_to_sq[i], l));
      for (let j = 0; j < v.j_x.length; j++) { const a = v.j_turn0[j], n = v.j_nturns[j], out = [...lost].filter((t) => t >= a && t < a + n).length; o.j_turn0[j] = tNew(a); o.j_nturns[j] = n - out; }
    }
    if (JSON.stringify(Object.fromEntries(Object.keys(v).map((q) => [q, o[q] || [...v[q]]]))) === was) continue;
    const z = pack(s[0], s[1], o, { names: h.names.length ? h.names : [''], base: h.base }); read(Buffer.from(z)); writeFileSync(`${W}/s/t/${k}.gz`, z); wrote++;
  }
  console.log(wrote, 'squares\' lanes written');
}
