// The hangar in New mode (#642 H1), run by tools/test/jobs.py at the end of the hangar job, in the page it reloaded with
// Settings > Developer > Renderer set to New (its new_renderer step): the builder's loop against the render core's layers.
//   inHangar()   the hangar's layers are made and none failed, and the core draws them; then, on the Kestrel: a held Move
//                step only rewrites the vehicle's part table (no new records), the release's one rebuild is drawn from
//                new batches, a paint and a part placed and removed each draw, and the core reported no error
//                then the pictures (#642 H1): a Vehicles-window picture and a part picture drawn by the core (an image,
//                not blank); the wind tunnel: its layers made and drawn (smoke and, above Mach 1, the shock cones), closed
//                back to the hangar; and no WebGL context made on any canvas but the game's (three's own renderer, which
//                New mode must not make: jobs.py records every context from the page's start)
//   back()       after a flight: the hangar's layers made again, drawn, no core error
// Each returns { ok, detail, fails: [what failed] }; jobs.py prints them as checks.
const S = () => window.__sky;
const undrawn = async (fn) => (await import('./harness.js')).undrawn(fn); // (a wait nobody looks at)
const frames = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const LAYERS = ['env.root', 'hangar.props', 'hangar.designGroup', 'hangar.stand', 'hangar.crew'];

async function settle(timeout = 60) {
  const h = S().hangar, t0 = performance.now();
  for (;;) {
    const L = S().gfx.core.layers?.report() || {};
    const ready = LAYERS.every((id) => L[id]?.ready || L[id]?.failed);
    if (ready && !h.env.loading && !h.job && h.env.props) break;
    if (performance.now() - t0 > timeout * 1000) throw new Error('the hangar did not settle in New mode: ' + JSON.stringify(L));
    h.needsRender = true; await frames(1);
  }
  h.needsRender = true; await frames(3);
}
const veh = () => S().gfx.core.layers.live.get('hangar.designGroup')?.ctx.veh;
function common(fails) {
  const c = S().gfx.core, L = c.layers.report();
  for (const id of LAYERS) if (!L[id]) fails.push(`layer ${id} not made`); else if (L[id].failed) fails.push(`layer ${id}: ${L[id].failed}`);
  if (c.errors.length) fails.push('core errors: ' + c.errors.slice(0, 5).map((e) => `${e.code}: ${e.message}`).join('; '));
  if (!(c.stats?.draws > 40)) fails.push(`the core drew ${c.stats?.draws} draws in the hangar`);
  return L;
}

// a tap at a canvas's middle, as the browser sends one (made up here, it can't be captured)
function tap(el) { const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; el.setPointerCapture = () => {}; try { for (const k of ['pointermove', 'pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(k, o)); } finally { delete el.setPointerCapture; } }
export async function inHangar() {
  const fails = [], s = S(), h = s.hangar, out = {};
  await settle(120);
  h.load(s.presets.find((p) => p.name === 'Kestrel')); await settle();
  const L0 = common(fails); out.draws = s.gfx.core.stats.draws; out.env = L0['env.root']?.drawables;
  // a held Move step: the wing's meshes move (hangar.js moveParts), the batches follow; New only rewrites the part table
  const i = h.design.parts.findIndex((p) => /^w_/.test(p.id)), V = veh(), b0 = V.builds, up0 = V.stats.uploads, p0 = [...h.design.parts[i].pos];
  h.sel = i; h.holding = true;
  for (let k = 1; k <= 3; k++) { h.setPosVec(p0.map((x, n) => (n === 1 ? x + 0.05 * k : x)), k === 1); await frames(1); }
  if (V.builds !== b0) fails.push(`a held Move step made the vehicle's records again (${V.builds - b0} builds)`);
  if (!(V.stats.uploads > up0)) fails.push('a held Move step sent no part table');
  out.held = { builds: V.builds - b0, tableUploads: V.stats.uploads - up0 };
  h.holding = false; for (const t0 = performance.now(); !h.job && V.builds === b0; await frames(1)) if (performance.now() - t0 > 60000) { fails.push('the release started no rebuild in 60 s'); break; } await settle(); /* (the release's rebuild starts 200 ms after it, kern/hangar.h later: waited on, not slept for) */
  if (V.builds === b0) fails.push('the release\'s rebuild drew no new batches');
  // paint, place a part on the vehicle (a tap at the screen's centre), remove it
  const b1 = V.builds; h.sel = 0; h.paint(0x2e7d32); await settle();
  if (V.builds === b1) fails.push('a paint drew no new batches');
  const n0 = h.design.parts.length; h.startPlacing('e_piston'); await frames(2); tap(h.renderer.domElement); await frames(2); /* (what the page hears goes over the link with the next frame) */ const hit = !h.placing; if (!hit) { h.cancelPlacing(); fails.push('a tap at the middle of the screen met no vehicle'); } await settle();
  if (hit && h.design.parts.length <= n0) fails.push('placing a part did not add it'); /* (with its mirror copy, off the centreline) */
  if (hit) { h.deleteSel(); await settle(); }
  common(fails);
  out.builds = V.builds - b0; out.placed = !!hit;
  out.pics = await pictures(fails);
  out.tunnel = await tunnel(fails);
  await settle(); common(fails);
  const other = (window.__glMade || []).filter((m) => m.c !== document.getElementById('c'));
  if (!window.__glMade) fails.push('no record of the WebGL contexts made (jobs.py installs it)');
  else if (other.length) fails.push(`${other.length} WebGL context(s) made besides the game's: ${other.map((m) => m.stack).join('; ').slice(0, 300)}`);
  return { ok: !fails.length, fails, detail: `${out.draws} draws (${out.env} for the building), held: ${JSON.stringify(out.held)}, ${out.builds} vehicle builds, placed ${out.placed}; pictures ${out.pics}; tunnel ${out.tunnel}; WebGL contexts ${(window.__glMade || []).length}` };
}

// The restart test in New mode (restart.js's memory checks, the canyon-lauterbrunnen job's in Classic): n Fly agains in
// the running flight keep one World, and what listens to it (the squares' subscribers), the scene's children and the
// core's layers stay as many; no layer failed, no core error. Counts only. Also keeps the World's prototype (not the World)
// for jobs.py's reachability check in the hangar after it (Runtime.queryObjects).
// #642 keep meshes: the World's layers (layers.js life 'world') are kept over the restarts, not made again: none of them
// is made again (Layers.sentReport made), and from the second flight on, its streaming gone quiet at the start, the
// World's layers make no drawable and send the core no mesh or texture bytes over the remaining Fly agains (the same
// start: nothing new to stream). Counts, from the layers' counted view of the core (layers.js gxOf). Two things wait for
// frames drawn, not for the streaming: the far squares are joined, a mesh and at most two draws a joint, once they have cost so
// many draws on their own (kern/sheets.h WORTH), and their banks to the old ground come a square a frame (rim). A slow machine
// draws few frames, so that can fall into any Fly again: the joints and the banks laid in it are counted (joints, a mesh and at
// most two draws each) and are no remaking; a mesh or a draw of the squares past those is.
export async function restarts(n = 2) {
  const s = S(), fails = [], snaps = [], H = await import('/tools/test/jobs/harness.js');
  window.__jobWorldProto = Object.getPrototypeOf(s.F.world);
  const take = () => { const F = s.F, L = s.gfx.core.layers.report(); return { world: F.world, subs: F.world.squares?.subs.length ?? 0, kids: F.scene.children.length, layers: Object.keys(L).length, failed: Object.entries(L).filter(([, v]) => v.failed).map(([k]) => k) }; };
  const K = ['made', 'resumed', 'drawables', 'meshes', 'textures', 'meshBytes', 'meshWrites', 'texBytes'];
  const world = () => { const r = s.gfx.core.layers.sentReport(), o = { ids: [], by: {} }; for (const k of K) o[k] = 0; for (const [id, v] of Object.entries(r)) if (v.life === 'world') { for (const k of K) o[k] += v[k] || 0; o.ids.push(id); o.by[id] = v; } return o; };
  const delta = (a, b) => { const d = Object.fromEntries(K.map((k) => [k, b[k] - a[k]])); d.by = Object.fromEntries(Object.entries(b.by).map(([id, v]) => [id, Object.fromEntries(K.filter((k) => k !== 'resumed').map((k) => [k, (v[k] || 0) - (a.by[id]?.[k] || 0)]).filter(([, x]) => x))]).filter(([, x]) => Object.keys(x).length)); return d; };
  const joints = () => { const C = s.gfx.core.layers.live.get('world.squares')?.ctx.C; return C?.p ? C.E.shJoints(C.p, 0) + C.E.shJoints(C.p, -1) : 0; };
  const w0 = world(), win = [];
  snaps.push(take());
  for (let k = 0; k < n; k++) {
    const a = world(), j = joints(), old = s.F; s.restartFlight();
    await undrawn(async () => { for (let i = 0; i < 6000 && !(s.F && s.F !== old && s.F.t > 0.3 && !s.F.warm); i++) await frames(1); });
    if (!s.F || s.F === old) { fails.push(`Fly again ${k + 1} did not start`); break; }
    win.push({ ...delta(a, world()), joints: joints() - j }); /* (the restart itself: from Fly again to the new flight up) */
    s.F.world.finishLater?.(); await frames(3); snaps.push(take());
    try { await H.settle(); } catch (e) { fails.push('streaming did not settle after Fly again ' + (k + 1) + ': ' + e.message); } /* (the start streamed in: the next restart starts from it) */
  }
  const dAll = delta(w0, world()), made = (d) => { const q = d.by['world.squares'] || {}; return d.drawables - Math.min(q.drawables || 0, 2 * d.joints) + d.meshes - Math.min(q.meshes || 0, d.joints) + d.textures; };
  if (dAll.made) fails.push(`the World's layers were made again over ${n} Fly agains: ${dAll.made} creates (${JSON.stringify(dAll.by)})`);
  if (dAll.resumed !== n * w0.ids.filter((id) => w0.by[id].live).length) fails.push(`the World's layers taken back ${dAll.resumed} times over ${n} Fly agains, not ${n} x ${w0.ids.filter((id) => w0.by[id].live).length}`);
  win.forEach((d, k) => { if (k > 0 && made(d)) fails.push(`Fly again ${k + 1} (from a streamed start) made ${d.drawables} drawables, ${d.meshes} meshes and ${d.textures} textures in the World's layers (${d.joints} joints and banks of squares laid): ${JSON.stringify(d.by)}`); });
  const row = (key) => snaps.map((q) => q[key]).join(' ');
  if (!snaps.every((q) => q.world === snaps[0].world)) fails.push('a Fly again built a new World');
  /* (from the first restart on, as restart.js memoryChecks: before it the flight still has what it did, its effects' and
     break-up's meshes in the scene) */
  const tail = snaps.slice(1);
  for (const key of ['subs', 'kids', 'layers']) if (tail.some((q) => q[key] !== tail[0][key])) fails.push(`${key} changed over the restarts: ${row(key)}`);
  const bad = [...new Set(snaps.flatMap((q) => q.failed))]; if (bad.length) fails.push('failed layers: ' + bad.join(', '));
  if (s.gfx.core.errors.length) fails.push('core errors: ' + s.gfx.core.errors.slice(0, 3).map((e) => e.message).join('; '));
  const kb = (x) => (x / 1e3).toFixed(0), wl = (d) => `${d.drawables} drawables, ${d.meshes} meshes, ${d.textures} textures made (${d.joints ?? 0} joints and banks laid); ${kb(d.meshBytes - d.meshWrites)} KB new mesh data, ${kb(d.meshWrites)} KB mesh and ${kb(d.texBytes)} KB texture writes`;
  return { ok: !fails.length, fails, kept: { all: dAll, windows: win, layers: w0.ids.length },
    detail: `${snaps.length - 1} restarts: subs ${row('subs')}, scene children ${row('kids')}, layers ${row('layers')}; the World's ${w0.ids.length} layers made again ${dAll.made}, taken back ${dAll.resumed}; ${win.map((d, k) => `Fly again ${k + 1}: ${wl(d)}`).join('; ')} (Fly again 1 starts from the crash: what streams back at the start; writes: per-frame tables and ranges of meshes already made)` };
}
// back in the hangar after restarts(): nothing keeps that World (__sky.kept, the stream pool, flora: restart.js worldHolds);
// jobs.py then counts the live Worlds itself after a forced collection
export async function holds() {
  const R = await import('../restart.js');
  return { kept: !!S().kept, holds: await R.worldHolds() };
}

export async function back() {
  const fails = [], s = S();
  s.endFlight();
  for (let k = 0; k < 600 && (s.F || document.getElementById('hangar-ui').style.display !== ''); k++) await frames(1);
  await settle(120);
  common(fails);
  return { ok: !fails.length, fails, detail: `${s.gfx.core.stats.draws} draws, layers ${Object.keys(s.gfx.core.layers.report()).filter((k) => LAYERS.includes(k)).length}/${LAYERS.length}` };
}

// a picture's pixels: not one flat colour (the backdrop alone, or nothing drawn)
async function spread(url) {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let lo = 765, hi = 0, a = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 128) { const v = d[i] + d[i + 1] + d[i + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); a++; } }
  return { range: hi - lo, opaque: a / (d.length / 4) };
}
async function pictures(fails) {
  const s = S(), T = await import('/src/thumbs.js'), H = await import('/src/partPictures.js'), t0 = performance.now();
  const v = await T.renderThumb(s.presets.find((p) => p.name === 'Kestrel'), { size: T.SAVED_SIZE }), t1 = performance.now();
  const dr = H.thumbnailDrawer(96, s.gfx.core), p = await dr.draw('w_trainer'), t2 = performance.now(); dr.dispose();
  if (!v) fails.push('the Vehicles window picture was not drawn'); else { const q = await spread(v); if (q.range < 120) fails.push(`the vehicle picture is flat (range ${q.range})`); }
  if (!p) fails.push('the part picture was not drawn'); else { const q = await spread(p); if (!(q.opaque > 0.02 && q.opaque < 0.9)) fails.push(`the part picture covers ${(q.opaque * 100).toFixed(0)}% of its square`); }
  return `vehicle ${(t1 - t0).toFixed(0)} ms, part ${(t2 - t1).toFixed(0)} ms`;
}
const TUNNEL = ['tunnel-set', 'tunnel.model', 'tunnel.crew'];
async function tunnel(fails) {
  const s = S(), c = s.gfx.core;
  s.hangar.load(s.presets.find((p) => p.name === 'Kestrel')); await settle();
  s.openTunnel();
  try {
    for (let k = 0; k < 1200 && !s.tunnel?.ready; k++) await frames(1);
    const t = s.tunnel; if (!t?.ready) { fails.push('the tunnel did not open'); return 'not open'; }
    for (let k = 0; k < 600; k++) { const L = c.layers.report(); if (TUNNEL.every((id) => L[id]?.ready || L[id]?.failed)) break; await frames(1); }
    t.st.V = 100; await frames(6); const slow = c.stats?.draws;
    t.st.V = 700; t.st.mode = 2; t.flow.setMode(2); await frames(6); /* (Mach 2: the cones; the pressure colours) */
    const L = c.layers.report();
    for (const id of TUNNEL) if (!L[id]) fails.push(`tunnel layer ${id} not made`); else if (L[id].failed) fails.push(`tunnel layer ${id}: ${L[id].failed}`);
    if (!(t.flow.active > 8) || t.flow.dirty) fails.push(`the smoke: ${t.flow.active} lines${t.flow.dirty ? ', not all traced' : ''}`);
    if (!(c.stats?.draws >= slow + 2)) fails.push(`the shock cones are not drawn above Mach 1: ${c.stats?.draws} draws, ${slow} below it`);
    if (!(c.stats?.draws > 50)) fails.push(`the core drew ${c.stats?.draws} draws in the tunnel`); /* (75 with the vehicle in batches) */
    if (c.errors.length) fails.push('core errors in the tunnel: ' + c.errors.slice(0, 3).map((e) => e.message).join('; '));
    return `${c.stats?.draws} draws, ${L['tunnel.model']?.drawables} for the vehicle`;
  } finally {
    s.tunnel?.exit();
    for (let k = 0; k < 300 && (s.tunnel || document.getElementById('tunnel-ui')); k++) await frames(1);
  }
}

// #642 Medium 3: every tier's lean facade codes against Classic's cells at that tier (ids and numbers, not pixels). Classic
// has its building atlas at a cell size per tier (src/buildings.js buildingAtlas: 128 at Low, 192 at Medium, 256 at High,
// 384 at Ultra, as realCity.js / realBuildings.js / towns.js pick it); New's lean bake (kern/atlas.cpp, src/gfx/walls.js) reads
// that same atlas into its 112 x 112 layers. Before #642 Medium 3 the bake read every tier's atlas as Low's 128-texel cells,
// so above Low each code's layer held another cell's texels (a stone block drawn as a glass wall). Per code: its kind (uCP z,
// the lcodes' row 0 x against codeTable's), its window share (the lcodes' w against Classic's cellAverages, the bands
// weighted by the window rect's height) and its wall colour (the layer's wall texels, the bake's darkening undone, against
// cellAverages' wall colour, linear; not on the glass codes, uCP z > 3.5, whose wall is a pane's mullions). Thresholds well clear of the worst code at Low (the reference: the tiers agree there)
// and of a wrong cell.
export const ATLAS_TIERS = { low: 128, medium: 192, high: 256, ultra: 384 };
export async function atlasTiers(tiers = Object.keys(ATLAS_TIERS)) {
  const [{ buildingAtlas, codeTable }, { NCELL }, { wallsOf, bakeWalls }] = await Promise.all(['/src/buildings.js', '/src/facades.js', '/src/gfx/walls.js'].map((m) => import(m)));
  const s2l = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), codes = codeTable(), fails = [], worst = {};
  for (const tier of tiers) {
    const A = buildingAtlas(ATLAS_TIERS[tier]); if (!(await A.ready)) fails.push(`${tier}: its pictures did not load`);
    const { lean: arr, codes: lc, n: N } = bakeWalls(await wallsOf(tier)), NN = N * N, av = A.avg.image.data, w = { col: 0, win: 0, kind: 0, colAt: -1, winAt: -1 };
    for (let c = 0; c < NCELL; c++) {
      const r = codes.subarray(c * 4, c * 4 + 4), h = r[2] > r[0] ? Math.max(0, Math.min(1, r[3] - r[1])) : 0, cz = codes[(NCELL + c) * 4 + 2], cw = codes[(NCELL + c) * 4 + 3];
      const row = (k) => av.subarray((k * NCELL + c) * 4, (k * NCELL + c) * 4 + 4), r0 = row(0), r2 = row(2);
      const u0 = (r0[3] >> 4) / 15, u2 = (r2[3] >> 4) / 15, cWin = (1 - h) * u0 + h * u2, w0 = (1 - h) * (1 - u0), w2 = h * (1 - u2), wall = w0 + w2 > 0.02 ? w0 + w2 : 0; /* (each band by how much wall it has: a band nearly all glass has little to say) */
      const cCol = [0, 1, 2].map((j) => (wall ? w0 * r0[j] + w2 * r2[j] : (1 - h) * r0[j] + h * r2[j]) / (wall || 1) / 255);
      const k = (1 - 0.7 * cw) * 0.96, sum = [0, 0, 0]; let n = 0;
      for (let q = 0; q < NN; q++) { const o = (c * NN + q) * 4; if (arr[o + 3] < 127) continue; for (let j = 0; j < 3; j++) sum[j] += s2l(arr[o + j] / 255); n++; }
      const nCol = sum.map((x) => (n ? x / n / k : 0)), dCol = n && cz < 3.5 ? Math.max(...nCol.map((x, j) => Math.abs(x - cCol[j]))) : 0, dWin = Math.abs(lc[c * 4 + 3] - cWin), dKind = Math.abs(lc[c * 4] - cz);
      if (dCol > w.col) { w.col = dCol; w.colAt = c; } if (dWin > w.win) { w.win = dWin; w.winAt = c; } w.kind = Math.max(w.kind, dKind);
    }
    for (const x of ['col', 'win', 'kind']) w[x] = Math.round(w[x] * 1000) / 1000;
    worst[tier] = { cellPx: A.cellPx, ...w };
    if (w.kind > 0) fails.push(`${tier}: a code's kind differs from Classic's`);
    if (w.col > ATLAS_COL_TOL) fails.push(`${tier}: code ${w.colAt}'s wall colour is ${w.col} off Classic's cell (linear)`);
    if (w.win > ATLAS_WIN_TOL) fails.push(`${tier}: code ${w.winAt}'s window share is ${w.win} off Classic's cell`);
  }
  return { ok: !fails.length, fails, worst, detail: Object.entries(worst).map(([t, x]) => `${t} (${x.cellPx}): colour ${x.col}, windows ${x.win}`).join('; ') };
}
const ATLAS_COL_TOL = 0.12, ATLAS_WIN_TOL = 0.15; /* (the fixed bake's worst: 0.06 / 0.07 at any tier; the bake that read Low's cells above Low: 0.58 .. 0.79 / 0.5 .. 0.82) */

// #642 Medium: a flight at Medium in New mode (the first tier above Low): its layers made, none failed; the sun's shadow
// map on (src/gfx/quality.js), casters in it, the ground drawn by its shadow twins; the run-time switch off and on again
// (Layers.setShadows: the core's SHADOW_CONFIG, the other state's programs warm-drawn in the frame it takes effect); then
// back to the tier it was. The job's ledger check after it covers this flight and both toggles.
// #642 Medium 2: post-processing on at Medium (quality.js POST: Layers.setPost off and on, the core's POST_CONFIG); the
// vehicle, facade and tree receivers' twins loaded (the player's vehicle drawn by a vehicle_lean *_sh twin); both
// switches toggled together too; the ledger check after the job covers every state.
// where a flight's time went, stage by stage: [what, frames, seconds], in window.__stages (jobs.py prints it when a step runs out of time)
const stages = () => { const L = (window.__stages = []), loop = S().gfx.core.loop; let n = loop.frames, t = performance.now(); return (what) => { L.push([what, loop.frames - n, Math.round((performance.now() - t) / 100) / 10]); n = loop.frames; t = performance.now(); return L; }; };
// n frames, the last one drawn (the first only let a switch take effect)
const shown = (n) => undrawn(() => frames(n - 1));
export async function high(loc = 'islands') {
  const fails = [], s = S(), was = s.settings.quality, out = {}, stage = stages();
  try {
    s.settings.quality = 'high'; /* (nothing else told: a quality set just before the start is this flight's, its photographs too) */
    Object.assign(s.flightCfg, { location: loc, online: false, mode: 'free', start: 'runway' }); s.hangar.load(s.presets[0]); s.startFlight();
    for (let k = 0; k < 6000 && !(s.F && !s.F.warm); k++) await frames(1); stage('loading');
    await undrawn(async () => { for (let k = 0; k < 6000 && !(s.F && s.F.t > 3 && !s.F.warm); k++) await frames(1); }); stage('3 s flown');
    if (!(s.F && s.F.t > 3)) { fails.push('the High flight did not fly 3 s'); return { ok: false, fails, detail: '' }; }
    const c = s.gfx.core, L = c.layers, rep = L.report(), st0 = c.stats;
    for (const [k, v] of Object.entries(rep)) if (v.failed) fails.push(`layer ${k}: ${v.failed}`);
    if (s.F.world.qName !== 'high') fails.push(`the flight's tier is ${s.F.world.qName}`);
    { const w = s.F.world.terrainMat.userData.U.satHi?.value?.image?.width; if (!(w > 2048)) fails.push(`the place's photograph is ${w} across, Low's and Medium's: it was loaded for another quality than High`); }
    if (!st0?.shadowOn) fails.push('the shadow map is off at High');
    if (!(st0?.shadowCasters > 0)) fails.push('nothing casts at High');
    const TL = L.live.get('world.towns.chunks')?.ctx?.S, TA = s.F.world.towns?.mat?._A; /* (#642 Medium 3: the towns' lean bake reads the atlas Classic's town material draws at this tier) */
    if (TL && TA && TL.A !== TA) fails.push(`the towns layer bakes the ${TL.A?.cellPx}-texel atlas, Classic's towns draw the ${TA.cellPx}`);
    const twins = [...L.warmed.keys()].filter((u) => /_sh\.filamat$/.test(u)).length; if (!twins) fails.push('no shadow twin was loaded');
    if (!st0?.postOn) fails.push('post-processing is off at High');
    const vehTwin = [...L.warmed.keys()].some((u) => /vehicle_lean_[a-z0-9]+_sh\.filamat$/.test(u)); if (!vehTwin) fails.push('no vehicle shadow twin was loaded');
    /* (#642 Medium 3: bloom: the glow twins (materials.json hdrTwin) in their bases' place, their gain on while post is on and
       0 while it is off (quality.js HDR, global slot 27); the sun's flare layer made) */
    const Q = await import('/src/gfx/quality.js'), hdrTwins = [...L.warmed.keys()].filter((u) => /_hdr\.filamat$/.test(u)).length;
    if (!hdrTwins) fails.push('no glow twin (_hdr) was loaded');
    if (!(Q.HDR.gain > 0)) fails.push(`the glow twins' gain is ${Q.HDR.gain} with post on`);
    if (!L.live.get('post.flare')?.ctx?.C) fails.push('the flare layer (post.flare) was not made at High');
    out.on = { hdrTwins, draws: st0?.draws, casters: st0?.shadowCasters, casterTris: st0?.shadowCasterTriangles, mapBytes: st0?.shadowMapBytes, twins, vehTwin, post: st0?.postOn, postBytes: st0?.postTargetBytes };
    L.setPost(false); await shown(6);
    if (c.stats?.postOn) fails.push('Layers.setPost(false) left post-processing on');
    if (Q.HDR.gain !== 0) fails.push(`the glow twins' gain is ${Q.HDR.gain} with post off`);
    L.setPost(true); await shown(6);
    if (!c.stats?.postOn) fails.push('Layers.setPost(true) did not turn it back on');
    L.setPost(false); L.setShadows(false); await shown(6);
    L.setShadows(true); L.setPost(true); await shown(6);
    if (!c.stats?.postOn || !c.stats?.shadowOn) fails.push('both switches off and on together did not end on');
    L.setShadows(false); await shown(6);
    if (c.stats?.shadowOn) fails.push('Layers.setShadows(false) left the shadow map on');
    L.setShadows(true); await shown(6);
    if (!c.stats?.shadowOn) fails.push('Layers.setShadows(true) did not turn it back on');
    /* (#642 Medium content: the ground cover drawn (world.flora.group's cover: src/flora.js GroundCover's tufts through veg_low),
       then the content switches off and on: the cover (flora.js COVER), the buildings' relief (buildings.js RELIEF), the signs'
       layer; the ledger check after the job covers every state) */
    stage('switches'); const FL = await import('/src/gfx/layers/flora.js'), BL = await import('/src/gfx/layers/buildings.js'), cov = () => L.live.get('world.flora.group')?.ctx?.flora?.cover;
    for (let k = 0; k < 600 && !(cov()?.n > 0); k++) await frames(1);
    stage('cover'); out.cover = cov()?.n ?? null; if (!(cov()?.n > 0)) fails.push('the ground cover drew no tufts at High');
    FL.COVER.on = false; BL.RELIEF.on = false; L.show('world.towns.signs', false); await shown(6);
    FL.COVER.on = true; BL.RELIEF.on = true; L.show('world.towns.signs', true); await shown(6);
    /* (#642 keep meshes: a Fly again at High: the World's layers kept (none made again), the shadow map on and casting,
       the ground cover still drawn) */
    { const made0 = Object.values(L.sentReport()).filter((v) => v.life === 'world').reduce((n, v) => n + v.made, 0), old = s.F; stage('its switch'); s.restartFlight();
      await undrawn(async () => { for (let k = 0; k < 6000 && !(s.F && s.F !== old && s.F.t > 1 && !s.F.warm); k++) await frames(1); });
      stage('again'); if (!s.F || s.F === old) fails.push('the Fly again at High did not start');
      else {
        await shown(6); const st = c.stats, made = Object.values(L.sentReport()).filter((v) => v.life === 'world').reduce((n, v) => n + v.made, 0) - made0;
        if (made) fails.push(`the Fly again at High made ${made} of the World's layers again`);
        if (!st?.shadowOn || !(st?.shadowCasters > 0)) fails.push(`after the Fly again at High: shadow map ${st?.shadowOn ? 'on' : 'off'}, ${st?.shadowCasters} casters`);
        if (!(cov()?.n > 0)) fails.push('after the Fly again at High the ground cover drew no tufts');
        out.again = { casters: st?.shadowCasters, casterTris: st?.shadowCasterTriangles, cover: cov()?.n ?? null, made };
      } }
    if (c.errors.length) fails.push('core errors: ' + c.errors.slice(0, 5).map((e) => `${e.code}: ${e.message}`).join('; '));
  } finally {
    s.endFlight(); await undrawn(async () => { for (let k = 0; k < 600 && (s.F || document.getElementById('hangar-ui').style.display !== ''); k++) await frames(1); });
    s.settings.quality = was; s.applyQuality?.();
  }
  return { ok: !fails.length, fails, detail: `High ${loc}: ${JSON.stringify(out.on)}, cover ${out.cover} tufts; shadows, post and both switched off and on; the cover, relief and signs off and on; after a Fly again ${JSON.stringify(out.again)}; [stage, frames, s] ${JSON.stringify(stage('back'))}` };
}

// #642 tiers: Medium is made for the tablet: a flight there has no shadow map and no post-processing, none of their twins or
// screen effects loaded; the walls' sky light, the relief's switch and the ground cover are there; no core error.
export async function medium(loc = 'islands') {
  const fails = [], s = S(), was = s.settings.quality; let detail = '';
  try {
    s.settings.quality = 'medium'; s.applyQuality?.();
    Object.assign(s.flightCfg, { location: loc, online: false, mode: 'free', start: 'runway' }); s.hangar.load(s.presets[0]); s.startFlight();
    for (let k = 0; k < 6000 && !(s.F && s.F.t > 1 && !s.F.warm); k++) await frames(1);
    const c = s.gfx.core, L = c.layers, st = c.stats, Q = await import('/src/gfx/quality.js');
    if (s.F?.world.qName !== 'medium') fails.push(`the flight's tier is ${s.F?.world.qName}`);
    for (const [k, v] of Object.entries(L.report())) if (v.failed) fails.push(`layer ${k}: ${v.failed}`);
    if (st.shadowOn || L.sh) fails.push('Medium has a shadow map'); if (st.postOn || L.pp) fails.push('Medium has post-processing');
    if (L.live.get('post.screen')?.ctx?.C?.p) fails.push('Medium made the screen effects');
    if (!(Q.LOOK.on && Q.LOOK.env > 0)) fails.push("the walls' sky light is off at Medium");
    if (Q.PTS.k !== 1) fails.push(`the lamp points are sized for FXAA at Medium (${Q.PTS.k})`);
    { /* (the painted shadow, layers/softShadow.js: drawn on the runway under the vehicle, its patch the ground's height, its outline not empty) */
      const c = L.live.get('F.ac.softShadow')?.ctx?.C, at = c?.p ? c.E.shadeLies(c.p) >>> 0 : 0, P = at ? new Float32Array(c.E.memory.buffer, at, 243).slice(120, 123) : null, B = s.F.ac.built, O = B.shop.outline(B.V, () => 0, 96), gy = P && s.F.world.groundAt(P[0], P[2], s.F.ac.x.y).h; /* (its middle corner) */
      if (!P) fails.push('no painted shadow under the vehicle at Medium');
      else { if (!O?.data.some((v) => v > 200)) fails.push("the painted shadow's outline is empty"); if (Math.abs(P[1] - gy) > 0.5) fails.push(`the painted shadow is ${(P[1] - gy).toFixed(1)} m off the ground`); if (Math.hypot(P[0] - s.F.ac.x.x, P[2] - s.F.ac.x.z) > 40) fails.push('the painted shadow is not by the vehicle'); }
    }
    if (c.errors.length) fails.push('core errors: ' + c.errors.slice(0, 5).map((e) => `${e.code}: ${e.message}`).join('; '));
    detail = `Medium ${loc}: ${st.draws} draws, ${Math.round(st.triangles / 1000)}k triangles, no shadow map, no post`;
  } finally { s.endFlight(); await shown(6); s.settings.quality = was; s.applyQuality?.(); }
  return { ok: !fails.length, fails, detail };
}
