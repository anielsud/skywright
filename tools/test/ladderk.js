// Node suite: the rocket's pitch ladder in C++ (kern/ladder.h, src/gfx/layers/ladder.js) beside the page's own drawing of it (ref/ladder.js): a rocket flown upright, tilted,
// inverted and past the vertical, seen from behind, from the seat and from askew, on screens of several shapes; every frame, where every line, circle, star and number goes, its
// width, colour, dashes and order. Then the triangles made of them lie on those lines, and it shows in the views and states it did.
import * as THREE from 'three';
import { noWorld } from '../../src/worldK.js';
import { ladderNumbers } from '../../src/gfx/layers/ladder.js';
import { drawLadder } from './ref/ladder.js';

export const nodeSuite = { files: ['kern/ladder.h', 'kern/ink.h', 'kern/pen.h', 'kern/game.cpp', 'src/gfx/layers/ladder.js', 'tools/test/ref/ladder.js', 'tools/test/ladderk.js'] };
const SCREENS = [{ id: 'a laptop', w: 1280, h: 720, dpr: 1 }, { id: 'a phone held up', w: 390, h: 844, dpr: 2 }, { id: 'a wide window', w: 2560, h: 1080, dpr: 1 }, { id: 'a tablet, drawn smaller', w: 1180, h: 820, dpr: 0.7 }];
export function cases() { return [...SCREENS.map((s) => ({ ...s, cost: 2 })), { id: 'when it shows' }, { id: 'the screen changing' }]; }

// a canvas that keeps what is drawn on it, in the form of the C++'s list
function canvas() {
  const L = [], s = { w: 0, style: '', dash: false, align: '', fill: '', tx: 0, ty: 0 }; let path = [], halo = null;
  const at = (x, y) => [x + s.tx, y + s.ty], col = (c) => parseInt(c.slice(1), 16);
  const g = {
    set lineWidth(v) { s.w = v; }, set strokeStyle(v) { s.style = v; }, set fillStyle(v) { s.fill = v; }, set textAlign(v) { s.align = v; }, set font(v) { s.font = v; }, set textBaseline(v) { s.base = v; },
    setLineDash(d) { s.dash = d.length > 0; if (d.length && String(d) !== '7,5') throw new Error('dashes ' + d); }, save() {}, restore() { s.tx = s.ty = 0; }, translate(x, y) { s.tx += x; s.ty += y; },
    beginPath() { path = []; }, moveTo(x, y) { path.push([at(x, y)]); }, lineTo(x, y) { path.at(-1).push(at(x, y)); }, arc(x, y, r, a, b) { if (a !== 0 || b !== Math.PI * 2) throw new Error('part of a circle'); path.push({ circle: [...at(x, y), r] }); },
    stroke() {
      const black = /^rgba\(0,0,0,([\d.]+)\)$/.exec(s.style);
      if (black) { halo = { a: +black[1], w: s.w, path: JSON.stringify(path) }; return; }
      if (!halo || halo.path !== JSON.stringify(path)) throw new Error('a bright line with no dark one under it');
      L.push({ halo: [halo.a, halo.w], col: col(s.style), w: s.w, dash: s.dash, lines: JSON.parse(halo.path).map((p) => (p.circle ? p : [...p])) }); halo = null;
    },
    strokeText(t) { if (s.w !== 3 || s.style !== 'rgba(0,0,0,0.6)') throw new Error('a label edged ' + s.w + ' ' + s.style); },
    fillText(t, x, y) { L.push({ text: t === 'UP' ? -1 : +t, col: col(s.fill), side: { left: 1, right: -1, center: 0 }[s.align], x, y }); },
  };
  return { g, L };
}
// the C++'s list read back
function read(a) {
  const L = []; for (let k = 0; k < a.length;) {
    if (a[k] === 1) { L.push({ text: a[k + 5], col: a[k + 1], side: a[k + 2], x: a[k + 3], y: a[k + 4] }); k += 6; continue; }
    const e = { halo: [a[k + 1], a[k + 2]], col: a[k + 3], w: a[k + 4], dash: a[k + 5] !== 0, lines: [] }, n = a[k + 6]; k += 7;
    for (let i = 0; i < n; i++) { if (a[k] < 0) { e.lines.push({ circle: [a[k + 1], a[k + 2], a[k + 3]] }); k += 4; continue; } const m = a[k++], p = []; for (let j = 0; j < m; j++, k += 2) p.push([a[k], a[k + 1]]); e.lines.push(p); }
    L.push(e);
  }
  return L;
}
// the first place two lists differ (px to a millionth, and in proportion far off the screen), or ''
function differ(a, b, where = 'list') {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-6 + 1e-9 * Math.abs(a) ? '' : `${where}: ${a} then, ${b} now`;
  if (a === null || typeof a !== 'object') return a === b ? '' : `${where}: ${a} then, ${b} now`;
  if (Array.isArray(a) && a.length !== b?.length) return `${where}: ${a.length} things then, ${b?.length} now`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b || {})])) { const d = differ(a[k], b?.[k], `${where}.${k}`); if (d) return d; }
  return '';
}
// how far p is from what a list's strokes and labels cover
function off(p, L) {
  let best = 1e9; const [x, y] = p;
  for (const e of L) {
    if ('text' in e) { const wide = 40, mid = e.x + e.side * 10; best = Math.min(best, Math.hypot(Math.max(0, Math.abs(x - mid) - wide / 2), Math.max(0, Math.abs(y - e.y) - 11))); continue; }
    for (const l of e.lines) {
      if (l.circle) { best = Math.min(best, Math.abs(Math.hypot(x - l.circle[0], y - l.circle[1]) - l.circle[2])); continue; }
      for (let i = 0; i + 1 < l.length; i++) { const [ax, ay] = l[i], ex = l[i + 1][0] - ax, ey = l[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t)); }
    }
  }
  return best;
}
function tell(E, V, scale) {
  E.areset(); const at = E.aalloc(31 * 8) >>> 0; new Float64Array(E.memory.buffer, at, 31).set(V);
  const o = E.ladderTold(at, scale) >>> 0, B = E.memory.buffer, O = new Float64Array(B, o, 6).slice(); /* (read after the call: it may grow the memory) */
  return { list: read(new Float64Array(B, O[0], O[1])), verts: O[3], xy: new Float32Array(B, O[2], O[3] * 8).slice(), ix: new Uint16Array(B, O[4], O[5]).slice() };
}

export async function runCase(c) {
  const out = [], ok = (name, bad, note = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  if (c.id === 'when it shows') return shows(ok), out; if (c.id === 'the screen changing') return await changing(ok), out;
  const E = noWorld().E, W = c.w, H = c.h, camera = new THREE.PerspectiveCamera(60, W / H, 0.2, 60000), size = { clientWidth: W, clientHeight: H, width: Math.round(W * c.dpr), height: Math.round(H * c.dpr) };
  const q = new THREE.Quaternion(), v = new THREE.Vector3(), nose = new THREE.Vector3(), lag = new THREE.Vector3(0, 0, -1), up = new THREE.Vector3(), V = new Float64Array(31), F = { onFoot: false, ac: { isRocket: true, rocketK: 1, dead: false, q, v } };
  const STEP = 720, saw = {}, see = (k, n = 1) => { saw[k] = (saw[k] || 0) + n; }; let bad = '', far = '', torn = '';
  for (let i = 0; i < STEP; i++) {
    // upright, over the top, onto its back and round: the pitch goes all the way round twice, the roll and the heading wander
    const pitch = (i / STEP) * 4 * Math.PI - 0.4, roll = Math.sin(i / 41) * 1.4 + (i % 240 > 200 ? Math.PI : 0), head = Math.sin(i / 97) * 3 + i / 300;
    q.setFromEuler(new THREE.Euler(pitch, head, roll, 'YXZ')); nose.set(0, 0, -1).applyQuaternion(q);
    v.copy(nose).multiplyScalar(i % 180 < 12 ? 2 : 40 + 300 * Math.abs(Math.sin(i / 67))).add(up.set(Math.sin(i / 13) * 8, Math.cos(i / 17) * 8, 3)); if (i % 180 < 6) v.set(0, 0, 0);
    // the camera: trailing behind, in the seat, off to one side looking anywhere
    const view = Math.floor(i / 80) % 3; camera.userData.cockpit = view === 1; camera.userData.ladder = true; camera.position.set(100, 500, -40);
    lag.lerp(nose, 0.15).normalize();
    if (view === 0) { up.set(0, 1, 0).applyQuaternion(q); camera.up.copy(up); camera.lookAt(camera.position.clone().add(lag)); }
    else if (view === 1) camera.quaternion.copy(q);
    else camera.quaternion.setFromEuler(new THREE.Euler(Math.sin(i / 23) * 1.6, i / 31, Math.sin(i / 29) * 0.8, 'YXZ'));
    camera.fov = 55 + 25 * Math.sin(i / 50); camera.updateProjectionMatrix();
    if (!ladderNumbers(F, camera, size, false, V)) { bad ||= `frame ${i}: not shown`; continue; }
    const was = canvas(); drawLadder({ camQ: camera.quaternion.toArray(), proj: camera.projectionMatrix.elements, vel: v.toArray(), fwd: nose.toArray(), inside: view === 1 }, was.g, W, H);
    const now = tell(E, V, c.dpr);
    if (!bad) { const d = differ(was.L, now.list); if (d) bad = `frame ${i} (view ${view}): ${d}`; }
    for (const e of was.L) { if ('text' in e) see(e.text < 0 ? 'UP' : 'numbers'); else if (e.dash) see('dashed'); else if (e.lines[0]?.circle) see('marker'); else if (e.w === 2.5) see('nose cross'); }
    if (nose.y < -0.5) see('nose down'); if (nose.y > 0.995) see('straight up'); if (up.set(0, 1, 0).applyQuaternion(q).y < -0.5) see('on its back');
    // the triangles: on the lines and the labels (a cell's corners stand off a label's middle), and each line has some along it
    if (i % 9) continue;
    const pts = []; for (let k = 0; k < now.verts; k++) pts.push([((now.xy[k * 8] + 1) * W) / 2, ((1 - now.xy[k * 8 + 1]) * H) / 2]);
    if (!torn && (now.ix.length % 3 === 2 || now.ix.some((k) => k >= now.verts) || pts.some((p) => !Number.isFinite(p[0] + p[1])))) torn = `frame ${i}: ${now.ix.length} indices, ${now.verts} corners`;
    const onScreen = ([x, y]) => x > 0 && y > 0 && x < W && y < H, pad = Math.max(1, 1 / c.dpr);
    for (const p of pts) if (!far && onScreen(p) && off(p, now.list) > (2.5 + pad) * 4 + 4) far = `frame ${i}: a corner ${off(p, now.list).toFixed(1)} px off every line at ${p.map((n) => n.toFixed(0))}`;
    for (const e of now.list) if (e.lines && !e.dash) for (const l of e.lines) for (const p of l.circle ? [[l.circle[0] + l.circle[2], l.circle[1]]] : l.length > 1 ? l : []) if (!far && onScreen(p)) { see('corners looked for'); const near = pts.filter((k) => Math.hypot(k[0] - p[0], k[1] - p[1]) < (e.halo[1] / 2 + pad) * 4), wide = e.halo[1] + 2 * pad - 0.2; /* (as wide as the dark under it, and its soft edge) */ if (!near.some((m) => near.some((n) => Math.hypot(m[0] - n[0], m[1] - n[1]) >= wide))) far = `frame ${i}: no triangle as wide as the line at ${p.map((n) => n.toFixed(0))}`; }
  }
  ok('every line and number where the page drew it, as wide, as coloured, in its order', bad);
  ok('its triangles lie on those lines, and every line has them', far || torn);
  const want = { numbers: 500, UP: 100, dashed: 100, marker: 100, 'nose cross': 100, 'nose down': 50, 'straight up': 3, 'on its back': 50, 'corners looked for': 500 }, short = Object.entries(want).filter(([k, m]) => !((saw[k] || 0) >= m));
  ok('it came by all it was to', short.map(([k, m]) => `${k}: ${saw[k] || 0}, not ${m}`).join('; '), JSON.stringify(saw));
  return out;
}

// as kern/readouts.h had it, and the page: a rocket in rocket mode, not wrecked, in a view that flies it, the HUD on, not on foot
function shows(ok) {
  const camera = new THREE.PerspectiveCamera(), size = { clientWidth: 800, clientHeight: 600, width: 800, height: 600 }, V = new Float64Array(31); let bad = '', n = 0;
  for (let m = 0; m < 128; m++) {
    const [rocket, lit, dead, hidden, foot, away, seat] = [1, 2, 4, 8, 16, 32, 64].map((b) => !!(m & b));
    camera.userData = { cockpit: seat, ...(away ? { ladder: false } : m % 3 ? { ladder: true } : {}) };
    const on = ladderNumbers({ onFoot: foot, ac: { isRocket: rocket, rocketK: lit ? 0.8 : 0.3, dead, q: new THREE.Quaternion(), v: new THREE.Vector3(1, 2, 3) } }, camera, size, hidden, V), want = rocket && lit && !dead && !hidden && !foot && !away;
    if (want) n++; if (!bad && (on !== want || (on && V[0] !== +seat))) bad = `case ${m}: ${on}, not ${want}`;
  }
  ok('shows only where it did', bad || (n !== 2 ? `${n} cases show` : ''));
}

// the picture made sharper and coarser in flight (Auto quality does): its numbers are drawn again at each size, one picture of them at a time, and the renderer refuses nothing
async function changing(ok) {
  const { pageCore } = await import('./node/pagecore.mjs'), { layerDefs } = await import('../../src/gfx/layers.js'), { Effects } = await import('../../src/effects.js'), { canvasOf } = await import('../../src/gfx/canvasSize.js');
  const get = document.getElementById, page = { clientWidth: 800, clientHeight: 600, width: 0, height: 0 }; document.getElementById = (id) => (id === 'c' ? page : get.call(document, id));
  const canvas = canvasOf(), was = Object.getOwnPropertyDescriptors(canvas), X = new Effects({ flash: true }); /* (another suite's may be the one remembered) */
  try {
    for (const k of ['clientWidth', 'clientHeight', 'width', 'height']) Object.defineProperty(canvas, k, { value: page[k], writable: true, configurable: true, enumerable: true });
    const P = await pageCore(), camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.2, 60000), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0)); camera.userData.ladder = true; camera.quaternion.copy(q); camera.updateMatrixWorld();
    const L = await P.layer(layerDefs().find((d) => d.id === 'F.ladder'), { onFoot: false, effects: X, ac: { isRocket: true, rocketK: 1, dead: false, q, v: new THREE.Vector3(0, 60, -90) } }, {}), sizes = []; let n = 0;
    for (const k of [1, 1, 0.7, 2, 1, 1]) { canvas.width = 800 * k; canvas.height = 600 * k; L.frame({ camera, n: ++n }); sizes.push([...P.C.tex.values()].map((t) => t.w).join('+')); }
    ok('its numbers drawn at each size, one picture at a time', sizes.join() === '32,32,23,64,32,32' ? '' : `widths ${sizes}`); ok('nothing refused', P.C.bad.join('; ')); L.end(); ok('nothing left of it', P.C.tex.size || P.C.mi.size || P.C.view.size ? `${P.C.tex.size} textures, ${P.C.mi.size} instances, ${P.C.view.size} views` : '');
  } finally { document.getElementById = get; for (const k in was) Object.defineProperty(canvas, k, was[k]); X.dispose?.(); }
}
