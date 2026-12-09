// Developer viewer mode (?viewer; loaded by main.js's bootViewer only then, with no hangar built: start() must call startFlight before its first await): boots straight into a place (13:00, clear, trees off,
// paused), a free camera to fly round it, a list of locations from the link to jump between, and pins dropped by clicking
// the surface, saved to the local server (tools/viewer/serve.py POST /pin). For reviewing the road layout (#294/#358):
// the readout says when the chunk under the camera hasn't meshed (what's drawn there is then today's roads, not the
// layout's). See tools/viewer/README.md for the link format and keys. Browser only (no Node: nothing here runs in tests).
//   ?viewer&loc=lauterbrunnen&tier=high&at=-3910,8575&heading=108&dist=55&elev=35
//   &p=x,z,heading,dist,elev,label  (repeatable: the side list; label is the rest, commas and all)
import { KIND } from './layout/format.js';
import { load, setMode } from './viewerSurface.js';

const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : ''); // (browser only; guarded so a Node import (a syntax sweep) doesn't throw)
const num = (v, d) => (v == null || v === '' || isNaN(+v) ? d : +v);
const R = Math.PI / 180, CHUNK = 500;
const KIND_NAME = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [v, k]));
const fmt = (v, n = 1) => (v === v && v != null ? (+v).toFixed(n) : '–');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms, what) { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) throw new Error('viewer: timed out waiting for ' + what); await sleep(100); } }

// a pose from the query (at=x,z&heading&dist&elev) and the link's list (p=x,z,heading,dist,elev,label; repeatable)
function pose(x, z, heading, dist, elev, label) { return { x: +x, z: +z, heading: num(heading, 0), dist: num(dist, 60), elev: num(elev, 35), label: label || '' }; }
function linkItems() {
  return Q.getAll('p').map((s) => { const a = s.split(','); return a.length >= 2 && !isNaN(+a[0]) && !isNaN(+a[1]) ? { ...pose(a[0], a[1], a[2], a[3], a[4], a.slice(5).join(',')), src: 'link' } : null; }).filter(Boolean);
}

const CSS = `
#vw-ov{position:fixed;inset:0;z-index:40;cursor:crosshair;touch-action:none}
#vw-ov.drag{cursor:grabbing}
.vw-box{position:fixed;z-index:42;background:rgba(14,18,24,.86);color:#e8edf2;font:12px/1.45 ui-monospace,Menlo,monospace;border-radius:8px;padding:8px 10px;box-shadow:0 2px 10px rgba(0,0,0,.4)}
.vw-box button{font:inherit;background:#2b3644;color:#e8edf2;border:1px solid #4a5a6e;border-radius:5px;padding:2px 8px;cursor:pointer}
.vw-box button:hover{background:#3a4a5e}
#vw-read{left:10px;bottom:10px;min-width:260px}
#vw-read .bad{color:#ff6b5e;font-weight:bold}#vw-read .warn{color:#ffc857}#vw-read .ok{color:#7ddc8a}
#vw-list{right:10px;top:10px;width:270px;max-height:calc(100vh - 40px);overflow:auto}
#vw-list h4{margin:0 0 4px;font-size:12px;color:#9fb0c3}
#vw-list ol{margin:0;padding:0;list-style:none}
#vw-list li{padding:3px 5px;border-radius:4px;cursor:pointer;display:flex;gap:6px}
#vw-list li:hover{background:#2b3644}#vw-list li.on{background:#34506e}
#vw-list li b{min-width:22px;text-align:right}#vw-list li .tag{font-size:10px;padding:0 4px;border-radius:3px;align-self:center}
#vw-list li .del{margin-left:auto;color:#9fb0c3;padding:0 4px;border-radius:3px}#vw-list li .del:hover{background:#8a3a3a;color:#fff}
.tag.link{background:#3c5a8a}.tag.saved{background:#7a4a8a}.tag.new{background:#8a6a2a}
#vw-pin{left:50%;top:60px;transform:translateX(-50%);width:340px}
#vw-pin textarea{width:100%;box-sizing:border-box;height:60px;background:#0d1117;color:#e8edf2;border:1px solid #4a5a6e;border-radius:4px;font:inherit;margin:4px 0}
#vw-cross{position:fixed;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;z-index:41;pointer-events:none;background:linear-gradient(#fff,#fff) center/1px 100% no-repeat,linear-gradient(#fff,#fff) center/100% 1px no-repeat;opacity:.7;mix-blend-mode:difference}
.vw-mark{position:fixed;z-index:41;pointer-events:none;transform:translate(-50%,-100%);font:bold 11px ui-monospace,Menlo,monospace;color:#fff;padding:1px 5px;border-radius:9px 9px 9px 0;white-space:nowrap}
.vw-mark.link{background:#3c7ad8}.vw-mark.saved{background:#a64ad0}.vw-mark.new{background:#d8962a}
#vw-toast{left:50%;bottom:16px;transform:translateX(-50%);display:none}`;

export async function start(S) {
  const loc = Q.get('loc') || S.flightCfg.location, tier = Q.get('tier') || 'high';
  const at = Q.get('at')?.split(',');
  const items = linkItems(); // (the side list: the link's locations, then the saved pins, then this session's new ones)
  const first = at && at.length >= 2 ? pose(at[0], at[1], Q.get('heading'), Q.get('dist'), Q.get('elev')) : items[0] || null;
  document.getElementById('modal-root').style.display = 'none';
  S.settings.quality = tier; // (in memory only: not saved to the player's settings)
  S.hangar.load(S.presets.find((p) => p.name === Q.get('vehicle')) || S.presets[0]);
  S.startFlight({ location: loc, online: false, mode: 'free', start: 'runway', time: num(Q.get('time'), 13), weather: Q.get('weather') || 'clear' });
  await until(() => S.F && S.F.t > 0.5 && !S.F.warm, 240000, 'the flight to start');
  const F = S.F, w = F.world, ac = F.ac, cam = S.rig.cam, T3 = S.THREE, LY = w.layout;
  F.paused = true; S.audio.silence?.();
  if (!/[?&]trees=1\b/.test(location.search) && w.flora) w.flora.group.visible = false; // (trees off: they hide the ground; &trees=1 keeps them)
  if (ac.root) ac.root.visible = false; // (the vehicle follows the camera's ground spot for streaming: not something to look at)
  for (const id of ['hud', 'touch-root', 'hint']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  document.getElementById('modal-root').style.display = 'none';

  // ---- UI ----
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const n = d.firstChild; document.body.appendChild(n); return n; };
  const ov = el('<div id="vw-ov"></div>'); el('<div id="vw-cross"></div>');
  const read = el('<div id="vw-read" class="vw-box"></div>');
  const list = el('<div id="vw-list" class="vw-box"><h4>Locations <span style="float:right">[ / ]</span></h4><ol></ol></div>');
  const pinBox = el('<div id="vw-pin" class="vw-box" style="display:none"></div>');
  const toastEl = el('<div id="vw-toast" class="vw-box"></div>');
  const marks = new Map(); // item -> { label el, pole mesh }
  const poleGeo = new T3.CylinderGeometry(0.25, 0.25, 8, 6).translate(0, 4, 0), poleMat = { link: 0x3c7ad8, saved: 0xa64ad0, new: 0xd8962a };
  let cur = -1, MS = null; // (MS: the measured-surface prototype's layer, when its files are there)
  const toast = (t, ms = 2500) => { toastEl.textContent = t; toastEl.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (toastEl.style.display = 'none'), ms); };

  // ---- the camera: a position, heading (deg, goto.py's: 0 looks along -z, 90 along +x) and elevation (deg below level) ----
  const V = { p: new T3.Vector3(), heading: 0, elev: 35, settle: null };
  const dirOf = (h, e) => new T3.Vector3(Math.sin(h * R) * Math.cos(e * R), -Math.sin(e * R), -Math.cos(h * R) * Math.cos(e * R));
  const surfY = (x, z) => { const h = LY?.heightAt(x, z); return h === h && h != null ? h : w.heightAt(x, z); }; // (the layout's surface where it's in, today's ground elsewhere)
  const poseY = (x, z) => w.groundAt(x, z, 1e4)?.h ?? w.heightAt(x, z); // (goto.py's: what a pose looks at)
  const applyCam = () => { const l = dirOf(V.heading, V.elev); cam.position.copy(V.p); cam.up.set(0, 1, 0); cam.lookAt(V.p.x + l.x, V.p.y + l.y, V.p.z + l.z); cam.updateMatrixWorld(); };
  const placeAt = (it) => { const y = poseY(it.x, it.z), l = dirOf(it.heading, it.elev); V.heading = it.heading; V.elev = it.elev; V.p.set(it.x - l.x * it.dist, y - l.y * it.dist, it.z - l.z * it.dist); applyCam(); };
  const follow = () => { const x = V.p.x, z = V.p.z; ac.x.set(x, surfY(x, z) + 1, z); ac.v?.set(0, 0, 0); ac.w?.set?.(0, 0, 0); ac.syncVisual?.(); }; // (the paused vehicle under the camera: what streams around it follows)
  // (a jump re-places the camera for a few seconds while the ground there streams in: its height is only right once it has)
  const jump = (it) => { placeAt(it); follow(); V.settle = { it, until: performance.now() + 4000 }; };

  // ---- the surface under a screen point: march the camera ray against it, then bisect ----
  const ray = new T3.Raycaster();
  function surfaceAt(sx, sy) {
    const r = renderer().getBoundingClientRect(); ray.setFromCamera(new T3.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1), cam);
    const o = ray.ray.origin, d = ray.ray.direction, P = (t) => [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t], above = (t) => { const p = P(t), h = surfY(p[0], p[2]); return !(h === h) || p[1] > h; };
    let t0 = 0, t = 0.5;
    for (; t < 30000; t0 = t, t += Math.max(0.5, t * 0.01)) if (!above(t)) break;
    if (t >= 30000) return null;
    for (let i = 0; i < 20; i++) { const m = (t0 + t) / 2; if (above(m)) t0 = m; else t = m; }
    const p = P(t); return { x: p[0], z: p[2], y: surfY(p[0], p[2]), dist: t };
  }
  // (a click: the drawn scene too, so a pin lands on a bridge or deck instead of the ground under it. The nearest mesh
  // hit in front of the ground's, up to 120 m above it (not clouds or sky), on something drawn (not the markers))
  const poles = new Set(), shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function pickAt(sx, sy) {
    const g = surfaceAt(sx, sy); ray.far = g ? g.dist + 0.5 : 5000;
    let hits = []; try { hits = ray.intersectObject(F.scene, true); } catch { /* (a mesh kind three can't raycast: the ground's answer) */ }
    ray.far = Infinity;
    for (const h of hits) {
      if (poles.has(h.object) || !shown(h.object)) continue;
      const base = surfY(h.point.x, h.point.z); if (base === base && h.point.y - base > 120) continue;
      if (g && h.distance >= g.dist - 0.3) break;
      return { x: h.point.x, z: h.point.z, y: h.point.y, dist: h.distance, on: h.object.name || h.object.parent?.name || h.object.type };
    }
    return g;
  }
  const renderer = () => S.renderer.domElement;
  // what the layout says about a point: its surface kind, the nearest ways (kind, metres), the chunk's state
  function chunkState(x, z) {
    const ix = Math.floor(x / (LY?.size || CHUNK)), iz = Math.floor(z / (LY?.size || CHUNK)), k = ix + ',' + iz;
    if (!LY) return { ix, iz, s: 'layout off', cls: 'warn' };
    if (!LY.index.has(k)) return { ix, iz, s: 'not in the layout (today\'s ground)', cls: 'warn' };
    const c = LY.chunks.get(k);
    if (!c) return { ix, iz, s: 'NOT LOADED', cls: 'bad' };
    if (!c.shown) return { ix, iz, s: 'NOT MESHED (old roads drawn)', cls: 'bad', c };
    return { ix, iz, s: 'meshed (' + c.shown + ')', cls: 'ok', c, file: LY.index.get(k)?.file }; /* (file: the bake's chunk file, its hash: which bake is drawn) */
  }
  function about(x, z) {
    const kind = LY ? KIND_NAME[LY.kindAt(x, z)] ?? '–' : '–', ways = [], seen = new Set();
    if (LY) for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const c = LY.chunkAt(Math.floor(x / LY.size) + di, Math.floor(z / LY.size) + dj); if (!c?.L?.net) continue;
      for (const r of c.L.net.runs) { const P = r.pts; let bd = Infinity; if (!P) continue;
        for (let i = 0; i + 3 < P.length; i += 2) { const ax = P[i], az = P[i + 1], ex = P[i + 2] - ax, ez = P[i + 3] - az, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)) : 0; bd = Math.min(bd, Math.hypot(x - ax - ex * t, z - az - ez * t)); }
        const key = r.kind + ':' + bd.toFixed(1); if (bd < 200 && !seen.has(key)) { seen.add(key); ways.push({ kind: r.kind + (r.minor ? ' (minor)' : '') + (r.off ? ' ' + r.off : ''), d: +bd.toFixed(1) }); } } }
    ways.sort((a, b) => a.d - b.d);
    return { kind, ways: ways.slice(0, 4) };
  }
  // the current view as a pose: what the crosshair looks at (or 60 m ahead), from where the camera is
  function viewPose() {
    const r = renderer().getBoundingClientRect(), s = surfaceAt(r.left + r.width / 2, r.top + r.height / 2), l = dirOf(V.heading, V.elev), d = s ? s.dist : 60;
    return { x: +(V.p.x + l.x * d).toFixed(1), z: +(V.p.z + l.z * d).toFixed(1), heading: +(((V.heading % 360) + 360) % 360).toFixed(1), dist: +d.toFixed(1), elev: +V.elev.toFixed(1) };
  }
  function viewLink(v = viewPose()) {
    const q = new URLSearchParams(); for (const [k, val] of Q) if (!['at', 'heading', 'dist', 'elev'].includes(k)) q.append(k, val);
    q.set('loc', loc); q.set('tier', tier); q.set('at', v.x + ',' + v.z); q.set('heading', v.heading); q.set('dist', v.dist); q.set('elev', v.elev);
    return location.origin + location.pathname + '?' + q.toString().replace(/^viewer=&?/, 'viewer&').replace(/&viewer=(&|$)/, '&viewer$1').replace(/%2C/g, ',');
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Link copied'); } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? 'Link copied' : t, ok ? 2500 : 15000); } window.__viewerLink = t; }

  // ---- the list (the link's locations, saved pins, new pins) and their markers ----
  function addMark(it) {
    const lab = document.createElement('div'); lab.className = 'vw-mark ' + it.src; document.body.appendChild(lab);
    const y = it.y ?? poseY(it.x, it.z), pole = new T3.Mesh(poleGeo, new T3.MeshBasicMaterial({ color: poleMat[it.src], fog: false })); pole.position.set(it.x, y, it.z); F.scene.add(pole); poles.add(pole);
    marks.set(it, { lab, pole });
  }
  function renderList() {
    list.querySelector('ol').innerHTML = items.map((it, i) => `<li data-i="${i}" class="${i === cur ? 'on' : ''}"><b>${i + 1}</b><span class="tag ${it.src}">${it.src}</span><span>${esc(it.label || it.note || `${fmt(it.x, 0)}, ${fmt(it.z, 0)}`)}</span>${it.time ? `<span class="del" data-del="${i}" title="Delete this pin">✕</span>` : ''}</li>`).join('') || '<li>No locations (add &amp;p=x,z,heading,dist,elev,label)</li>';
    items.forEach((it, i) => { if (!marks.has(it)) addMark(it); marks.get(it).lab.textContent = i + 1; });
  }
  const goItem = (i) => { if (!items.length) return; cur = (i + items.length) % items.length; const it = items[cur]; jump(it.view ? { ...it.view, x: it.view.x ?? it.x, z: it.view.z ?? it.z } : it); renderList(); };
  // (a saved or new pin's ✕: taken out of the server's file, its marker and its place in the list)
  async function unpin(i) { const it = items[i]; try { const r = await fetch('unpin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ time: it.time, x: it.x, z: it.z }) }); if (!r.ok) throw new Error(r.status); } catch (e) { toast('Delete failed (' + e.message + ')'); return; }
    const m = marks.get(it); if (m) { m.lab.remove(); F.scene.remove(m.pole); m.pole.material.dispose(); marks.delete(it); } items.splice(i, 1); if (cur >= items.length) cur = items.length - 1; else if (i < cur) cur--; renderList(); toast('Pin deleted'); }
  list.addEventListener('click', (e) => { const d = e.target.closest('[data-del]'); if (d) { e.stopPropagation(); unpin(+d.dataset.del); return; } const li = e.target.closest('li[data-i]'); if (li) goItem(+li.dataset.i); });
  try { const saved = await (await fetch('pins?loc=' + encodeURIComponent(loc))).json(); for (const p of saved) if (p.x != null) items.push({ ...pose(p.x, p.z, p.view?.heading, p.view?.dist, p.view?.elev), y: p.y, note: p.note, view: p.view, time: p.time, x: p.x, z: p.z, src: 'saved' }); } catch { /* (no viewer server (another static server): no saved pins) */ }
  renderList();

  // ---- the pin panel ----
  function openPin(s) {
    const cs = chunkState(s.x, s.z), ab = about(s.x, s.z), v = viewPose(), it = { x: +s.x.toFixed(2), z: +s.z.toFixed(2), y: +s.y.toFixed(2), heading: v.heading, dist: v.dist, elev: v.elev, src: 'new', note: '' };
    pinBox.innerHTML = `<b>Pin ${items.length + 1}</b> <span style="float:right;cursor:pointer" data-x>✕</span><br>x ${fmt(s.x, 2)}  z ${fmt(s.z, 2)}  y ${fmt(s.y, 2)}<br>chunk ${cs.ix},${cs.iz} <span class="${cs.cls}">${cs.s}</span>${cs.file ? `<br>bake ${cs.file.split('.')[1] || cs.file}` : ''}<br>surface: ${esc(ab.kind)}${s.on ? ' · clicked: ' + esc(s.on) + ' (' + fmt(s.y - surfY(s.x, s.z), 1) + ' m over the ground)' : ''}<br>ways: ${ab.ways.map((q) => esc(q.kind) + ' ' + q.d + ' m').join(', ') || '–'}<textarea placeholder="Note (what looks wrong)"></textarea><button data-save>Save</button> <button data-x>Cancel</button>`;
    pinBox.style.display = 'block'; addMark(it); marks.get(it).lab.textContent = items.length + 1;
    const close = () => { pinBox.style.display = 'none'; };
    const drop = () => { const m = marks.get(it); if (m && !items.includes(it)) { m.lab.remove(); F.scene.remove(m.pole); marks.delete(it); } };
    pinBox.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { drop(); close(); }));
    pinBox.querySelector('[data-save]').onclick = async () => {
      it.note = pinBox.querySelector('textarea').value; it.view = { ...v, x: it.x, z: it.z, link: viewLink({ ...v, x: it.x, z: it.z }) };
      const body = { loc, x: it.x, z: it.z, y: it.y, chunk: [cs.ix, cs.iz], note: it.note, view: it.view, kind: ab.kind, on: s.on, ways: ab.ways, meshed: cs.cls === 'ok' };
      try { const r = await fetch('pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(r.status); it.time = (await r.json()).time; /* (its id for a delete: the server's stamp) */ items.push(it); cur = items.length - 1; renderList(); close(); toast('Pin saved'); }
      catch (e) { toast('Save failed (is tools/viewer/serve.py serving this?): ' + e.message, 6000); }
    };
    setTimeout(() => pinBox.querySelector('textarea').focus(), 0);
  }

  // ---- input: drag to orbit, click to pin, WASD/QE/pinch/two-finger drag to move, [ ] for the list ----
  const keys = new Set(); let drag = null;
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);
  const onKey = (down) => (e) => {
    if (typing(e)) return; e.stopImmediatePropagation(); // (the game's own keys (Esc pauses, P, C...) don't see the viewer's)
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (down && k === '[') goItem(cur - 1); else if (down && k === ']') goItem(cur + 1);
    if (down && k === 'm' && MS) toast(setMode(MS, (MS.mode + 1) % 3, [LY?.group, LY?.cliffGroup, w.roadGroup])); // (the measured-surface prototype's layer: src/viewerSurface.js)
    if (down) keys.add(k); else keys.delete(k); if (e.key === 'Shift') down ? keys.add('Shift') : keys.delete('Shift');
  };
  addEventListener('keydown', onKey(true), true); addEventListener('keyup', onKey(false), true);
  addEventListener('blur', () => keys.clear());
  const keepAbove = () => { const g = surfY(V.p.x, V.p.z); if (g === g && V.p.y < g + 1.5) V.p.y = g + 1.5; };
  // (what the crosshair looks at, or 60 m ahead over the sky: the point a drag orbits round)
  const pivotOf = () => { const r = renderer().getBoundingClientRect(), s = surfaceAt(r.left + r.width / 2, r.top + r.height / 2), d = s ? s.dist : 60, l = dirOf(V.heading, V.elev); return { c: V.p.clone().addScaledVector(l, d), d }; };
  // drag: orbit round the crosshair's point (right drag or Shift drag: look round from where the camera is)
  ov.addEventListener('contextmenu', (e) => e.preventDefault());
  ov.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0, look: e.button === 2 || e.shiftKey, button: e.button, pv: null }; ov.setPointerCapture(e.pointerId); });
  ov.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved <= 4) return;
    ov.classList.add('drag'); V.settle = null;
    if (drag.look) { V.heading += dx * 0.2; V.elev = Math.max(-89, Math.min(89, V.elev + dy * 0.2)); applyCam(); return; }
    const pv = drag.pv ??= pivotOf();
    V.heading += dx * 0.25; V.elev = Math.max(-30, Math.min(89, V.elev + dy * 0.25));
    V.p.copy(pv.c).addScaledVector(dirOf(V.heading, V.elev), -pv.d); keepAbove(); applyCam(); });
  ov.addEventListener('pointerup', (e) => { const d = drag; drag = null; ov.classList.remove('drag'); if (d && d.moved <= 4 && d.button === 0) { const s = pickAt(e.clientX, e.clientY); if (s) openPin(s); else toast('No surface there'); } });
  // trackpad: pinch (Chrome sends it as a wheel with ctrlKey) zooms toward the point under the cursor; two-finger drag
  // (a plain wheel) moves over the ground like WASD (fingers up: forward). A mouse wheel moves forward/back.
  ov.addEventListener('wheel', (e) => { e.preventDefault(); V.settle = null;
    const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dX = e.deltaX * px, dY = e.deltaY * px;
    if (e.ctrlKey) {
      const s = surfaceAt(e.clientX, e.clientY), d = s ? s.dist : 60, dir = ray.ray.direction.clone();
      const step = Math.min(d - 2, d * (1 - Math.exp(dY * 0.01))); // (deltaY < 0: pinch out, closer; never within 2 m of the point)
      V.p.addScaledVector(dir, step);
    } else {
      const agl = Math.max(5, V.p.y - surfY(V.p.x, V.p.z)), k = Math.max(0.05, agl * 0.004), h = V.heading * R, fw = dY * k, rt = -dX * k;
      V.p.x += Math.sin(h) * fw + Math.cos(h) * rt; V.p.z += -Math.cos(h) * fw + Math.sin(h) * rt;
    }
    keepAbove(); applyCam(); }, { passive: false });
  addEventListener('resize', () => setTimeout(applyCam, 0));

  // ---- the readout ----
  read.innerHTML = '<div data-r></div><button data-copy>Copy link to this view</button>';
  read.querySelector('[data-copy]').onclick = () => copy(viewLink());
  const rd = read.querySelector('[data-r]');
  function readout() {
    const r = renderer().getBoundingClientRect(), s = surfaceAt(r.left + r.width / 2, r.top + r.height / 2), cs = chunkState(V.p.x, V.p.z);
    let unm = 0; if (LY) for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const k = (cs.ix + di) + ',' + (cs.iz + dj); if (LY.index.has(k) && !LY.chunks.get(k)?.shown) unm++; }
    rd.innerHTML = `cam x ${fmt(V.p.x)}  z ${fmt(V.p.z)}  y ${fmt(V.p.y)}<br>hdg ${fmt(((V.heading % 360) + 360) % 360, 0)}°  elev ${fmt(V.elev, 0)}°<br>crosshair ${s ? `${fmt(s.x)}, ${fmt(s.z)}  h ${fmt(s.y, 2)}  (${fmt(s.dist, 0)} m)` : '–'}<br>chunk ${cs.ix},${cs.iz} <span class="${cs.cls}">${cs.s}</span>${cs.file ? `<br>bake ${cs.file.split('.')[1]}` : ''}${unm ? `<br><span class="${cs.cls === 'bad' ? 'bad' : 'warn'}">${unm} of 9 chunks round it not meshed</span>` : ''}${MS ? `<br>measured surface [M]: ${['off', 'ON', 'ON alone'][MS.mode]}` : ''}`;
    window.__viewer.state = { x: V.p.x, z: V.p.z, y: V.p.y, chunk: [cs.ix, cs.iz], meshed: cs.cls === 'ok', status: cs.s, unmeshed: unm, cross: s };
  }

  // ---- each frame: move, keep the world streaming round the camera (paused, the flight loop doesn't), place the markers ----
  let last = performance.now(), lastRoads = 0, lastRead = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (S.F !== F) return; // (the flight was left)
    const dt = Math.min(0.1, (now - last) / 1000); last = now; F.paused = true;
    const fw = (keys.has('w') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('s') || keys.has('ArrowDown') ? 1 : 0), rt = (keys.has('d') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('a') || keys.has('ArrowLeft') ? 1 : 0), up = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
    if (fw || rt || up) {
      const agl = Math.max(5, V.p.y - surfY(V.p.x, V.p.z)), sp = Math.max(15, Math.min(600, agl * 1.2)) * (keys.has('Shift') ? 4 : 1) * dt, h = V.heading * R; // (faster the higher it is)
      V.p.x += (Math.sin(h) * fw + Math.cos(h) * rt) * sp; V.p.z += (-Math.cos(h) * fw + Math.sin(h) * rt) * sp; V.p.y += up * sp * 0.7; V.settle = null;
      const g = surfY(V.p.x, V.p.z); if (g === g && V.p.y < g + 1.5) V.p.y = g + 1.5; applyCam();
    }
    if (V.settle) { if (now > V.settle.until) V.settle = null; else placeAt(V.settle.it); }
    follow();
    w.update(1 / 60, cam, new T3.Vector3(), []); w.towns?.update(1 / 60, w.t, null, cam.position);
    if (now - lastRoads > 500) { lastRoads = now; w.roadGroup?.userData.update?.(cam.position, 0, 1500); } // (the road tiles within 1.5 km built now; the rest as the game builds them, World.update: a few ms a frame, #371. It built every tile in reach at once, ~5 s of New York's load)
    if (now - lastRead > 200) { lastRead = now; readout(); for (const [it, m] of marks) if (it.y == null) m.pole.position.y = poseY(it.x, it.z); } // (a link's location: its ground as it streams in (before, today's: a mountain over a tunnel))
    const r = renderer().getBoundingClientRect(), p = new T3.Vector3();
    for (const [it, m] of marks) { p.set(it.x, m.pole.position.y + 8.5, it.z).project(cam); const vis = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; m.lab.style.display = vis ? 'block' : 'none';
      if (vis) { m.lab.style.left = r.left + (p.x + 1) / 2 * r.width + 'px'; m.lab.style.top = r.top + (1 - p.y) / 2 * r.height + 'px'; } }
  }
  load(T3, F.scene, loc).then((r) => { MS = r; if (r) toast('Measured surface layer loaded: M toggles it', 5000); });
  window.__viewer = { get MS() { return MS; }, items, goItem, jump, surfaceAt, pickAt, viewPose, viewLink, about, chunkState, V, get cur() { return cur; } };
  if (first) { if (first === items[0]) cur = 0; jump(first); renderList(); } else { V.p.set(ac.x.x, ac.x.y + 40, ac.x.z + 60); V.elev = 30; applyCam(); }
  requestAnimationFrame(tick);
  window.__viewer.ready = true;
}
