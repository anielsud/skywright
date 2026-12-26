// src/page/hangarPage.js as it was while the page held the hangar itself (tools/test/ref/hangar.js), for tools/test/yardk.js.
// The hangar screen: the parts palette, the inspector (move, line up, turn, size, paint), the buttons round the view, saving,
// the Vehicles menu and share codes. The vehicle itself is hangar.js.
import { PARTS, CATEGORIES, PAINTS } from '../../../src/parts.js';
import { encodeDesign, decodeDesign, cloneDesign, analyze, sizeSliders, sizeValue, thrustScale, partPower, partBurn, POWER_RANGE, BURN_RANGE } from '../../../src/design.js';
import { trackHangar, designSummary } from '../../../src/buildStats.js';
import { vehicleKind, words } from '../../../src/vehicleKind.js';
import { clamp } from '../../../src/noise.js';
import { renderThumb, designKey, presetSlug, savedThumbs, storeThumb, stockThumbs, STOCK_SIZE } from '../../../src/thumbs.js';
import { $, esc, ui } from '../../../src/page/ui.js';

// thumbs(): the part pictures there are so far; state(): 'hangar', 'flight', ...
export function hangarPage({ hangar, LS, settings, isTouch, audio, analytics, presets, thumbs, state, flightModal, settingsModal, helpModal, openTunnel }) {
  let activeCat = 'fuselage';

  function buildPalette() {
    $('#cats').innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === activeCat ? 'on' : ''}"><span>${c.icon}</span>${c.name}</button>`).join('');
    $('#cats').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { activeCat = b.dataset.cat; audio.play('click'); buildPalette(); }));
    const list = Object.values(PARTS).filter((p) => p.cat === activeCat);
    $('#part-list').innerHTML = list.map((p) => `<button class="part-card ${hangar.placing === p.id ? 'on' : ''}" data-id="${p.id}"><img ${thumbs()[p.id] ? `src="${thumbs()[p.id]}"` : ''} alt=""><div><b>${p.name}</b><small>${p.desc}</small><em>${p.mass.toLocaleString()} kg${p.engine ? ` · ${Math.round((p.engine.ab || p.engine.thrust) / 1000)} kN` : ''}</em></div></button>`).join('');
    $('#part-list').querySelectorAll('.part-card').forEach((b) => b.addEventListener('click', () => {
      audio.init();
      if (hangar.placing === b.dataset.id) hangar.cancelPlacing(); else { hangar.startPlacing(b.dataset.id); if (hangar.design.parts.length > 1 || hangar.placing) ui.hint(isTouch ? 'Tap on your vehicle to attach' : 'Click on your vehicle to attach (Esc to cancel)'); }
      buildPalette();
    }));
  }

  function fmt(n, d = 0) { return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : '—'; }
  let sizeDrag = false; // a slider drag or button hold is in progress: don't rebuild the panel under the finger
  // Size sliders: an absolute slider for coarse changes and +/- buttons (tap = one fine step, hold = repeat).
  function ctlRows(p) {
    const x = (v) => `${v.toFixed(2)}×`;
    return [
      ['Size', sizeSliders(p.id).map(([a, name, lo, hi]) => ({ k: 's' + a, name, v: sizeValue(p, a), lo, hi, step: 0.01, fine: 0.01, fmt: x }))],
      ['Engine', engineRows(p)],
    ].filter(([, rows]) => rows.length);
  }
  // Power: % of stock thrust, shown with the resulting kN. Rockets also get a burn time.
  function engineRows(p) {
    const e = PARTS[p.id].engine; if (!e) return [];
    const kN = (v) => `${Math.round(v * 100)}% · ${Math.round((e.ab || e.thrust) * thrustScale(p) * v / 1000)} kN`;
    return [
      { k: 'tpower', name: 'Power', v: partPower(p), lo: POWER_RANGE[0], hi: POWER_RANGE[1], step: 0.05, fine: 0.05, fmt: kN, stock: 1 },
      ...(e.type === 'rocket' ? [{ k: 'tburn', name: 'Burn time', v: partBurn(p), lo: BURN_RANGE[0], hi: BURN_RANGE[1], step: 1, fine: 1, fmt: (v) => `${Math.round(v)} s`, stock: e.burn }] : []),
    ];
  }
  function applyCtl(k, v, undo) {
    if (k[0] === 't') { const p = hangar.design.parts[hangar.sel], e = PARTS[p.id].engine; hangar.setTune(k.slice(1), v, k === 'tburn' ? e.burn : 1, undo); }
    else hangar.resizePart(k.slice(1), v, undo);
  }
  // Press-and-hold repeat for a button: tick(first, held, ticks) once on press, then every 60 ms after a short pause.
  // held = seconds since the repeat started and ticks = 60 ms periods since the last call, both from the clock,
  // so a hold moves at the same speed even when a busy tablet fires the timer late.
  function holdRepeat(b, tick, done) {
    let timer = 0, t0 = 0, last = 0;
    const stop = () => { if (!timer) return; clearTimeout(timer); clearInterval(timer); timer = 0; done(); };
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); b.setPointerCapture?.(ev.pointerId);
      tick(true, 0, 1);
      timer = setTimeout(() => {
        t0 = last = performance.now();
        timer = setInterval(() => { const now = performance.now(); tick(false, (now - t0) / 1000, Math.max(1, (now - last) / 60)); last = now; }, 60);
      }, 400);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, stop);
  }
  // Move and Rotate pads: big arrow buttons laid out the way the part will go, so "Up" is up and "Left" is left.
  // Tap = 1 cm / 1°, hold = repeat and speed up (to 10 cm / 6° per step), so no slider is needed.
  const PAD_MOVE = [
    ['m1', 1, '▲', 'Up', 'u'], ['m0', -1, '◀', 'Left', 'l'], ['m0', 1, '▶', 'Right', 'r'], ['m1', -1, '▼', 'Down', 'd'],
    ['m2', -1, '⇑', 'Front', 'f'], ['m2', 1, '⇓', 'Back', 'b'],
  ];
  const PAD_ROT = [
    ['r2', 1, '⟲', 'Roll left', 'tl'], ['r0', 1, '⤴', 'Nose up', 'u'], ['r2', -1, '⟳', 'Roll right', 'tr'],
    ['r1', 1, '↶', 'Turn left', 'l'], ['r1', -1, '↷', 'Turn right', 'r'], ['r0', -1, '⤵', 'Nose down', 'd'],
  ];
  function padHTML(kind, btns, centre = '') {
    return `<div class="pad pad-${kind}">${btns.map(([k, dir, icon, name, at]) =>
    `<button class="at-${at}" data-nudge="${k},${dir}" aria-label="${name}"><i>${icon}</i><small>${name}</small></button>`).join('')}${centre}</div>`;
  }
  function padReadout() {
    const [x, y, z, nose, turn, roll] = hangar.reading(), m = (v) => `${v >= 0 ? '+' : ''}${(Math.abs(v) < 0.005 ? 0 : v).toFixed(2)}`;
    return { m: `Side ${m(x)} · Up ${m(y)} · Back ${m(z)} m`, r: `Nose ${Math.round(nose)}° · Turn ${Math.round(turn)}° · Roll ${Math.round(roll)}°` };
  }
  function wirePads(sp) {
    let raf = 0, pending = null;
    const show = () => { const r = padReadout(); sp.querySelector('[data-ro=m]').textContent = r.m; sp.querySelector('[data-ro=r]').textContent = r.r; };
    const apply = (fn, first) => {
      if (first) { fn(true); show(); return; }
      pending = fn;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; pending(false); show(); }); // at most one rebuild per frame
    };
    sp.querySelectorAll('[data-nudge]').forEach((b) => {
      const [k, d] = b.dataset.nudge.split(','), dir = +d, axis = +k[1];
      holdRepeat(b, (first, held, ticks) => {
        if (first) { sizeDrag = true; hangar.holding = true; audio.play(k[0] === 'm' ? 'move' : 'rotate'); } else audio.tick(k[0] === 'm' ? 'slide' : 'ratchet');
        hangar.nudge(k[0] === 'm', axis, dir, first, held, ticks); apply((un) => hangar.nudged(un), first); // (how far a tick goes: kern/hangar.h)
      }, () => { if (raf) { cancelAnimationFrame(raf); raf = 0; pending(false); } pending = null; sizeDrag = false; hangar.holding = false; renderInspector(); });
    });
    sp.querySelector('[data-reset]').addEventListener('click', () => { audio.play('rotate'); hangar.resetRotation(); });
  }
  function wireCtls(sp, sel) {
    const rows = Object.fromEntries(ctlRows(sel).flatMap(([, r]) => r).map((c) => [c.k, c]));
    let raf = 0, pending = null;
    const show = (k, v) => { sp.querySelector(`[data-cv="${k}"]`).textContent = rows[k].fmt(v); };
    const begin = () => { hangar.holding = true; };
    const step = (k, v, first) => {
      if (first) { applyCtl(k, v, true); return; }
      pending = [k, v];
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; applyCtl(...pending, false); }); // at most one rebuild per frame
    };
    const end = (k, v) => { cancelAnimationFrame(raf); raf = 0; if (sizeDrag) { applyCtl(k, v, false); sizeDrag = false; renderInspector(); } hangar.holding = false; };
    sp.querySelectorAll('[data-ctl]').forEach((r) => {
      const k = r.dataset.ctl;
      r.addEventListener('input', () => { audio.tick('slide', (r.value - r.min) / (r.max - r.min)); const first = !sizeDrag; if (first) begin(); sizeDrag = true; show(k, +r.value); step(k, +r.value, first); });
      r.addEventListener('change', () => end(k, +r.value));
    });
    sp.querySelectorAll('[data-fine]').forEach((b) => {
      const [k, dir] = b.dataset.fine.split(','), c = rows[k], slider = sp.querySelector(`[data-ctl="${k}"]`);
      let timer = 0, v = c.v;
      const tick = (first) => {
        v = Math.min(c.hi, Math.max(c.lo, +(v + dir * c.fine).toFixed(3)));
        slider.value = v; show(k, v); step(k, v, first); audio.tick('slide', (v - c.lo) / (c.hi - c.lo));
      };
      const stop = () => { if (!timer) return; clearTimeout(timer); clearInterval(timer); timer = 0; end(k, v); };
      b.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); b.setPointerCapture?.(ev.pointerId);
        v = +slider.value; begin(); sizeDrag = true; tick(true);
        timer = setTimeout(() => { timer = setInterval(() => tick(false), 60); }, 400); // hold to repeat
      });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, stop);
    });
  }
  function renderInspector() {
    const d = hangar.design, s = hangar.stats || analyze(d);
    $('#plane-name').value = d.name || '';
    const sel = hangar.sel >= 0 ? d.parts[hangar.sel] : null;
    const sp = $('#sel-panel');
    if (sel && sizeDrag) { /* keep the slider being dragged alive: don't rebuild the panel mid-drag */ }
    else if (sel) {
      const def = PARTS[sel.id];
      sp.hidden = false;
      const { sym, copies } = hangar.symSet(hangar.sel), mirrored = sym === 2;
      sp.innerHTML = `<h3>${def.name}${copies.length ? ` <span class="pill">×${copies.length + 1} ${mirrored ? 'mirrored' : 'round'}</span>` : ''}</h3>
      <p class="desc">${def.desc}</p>
      <label class="lbl grp">Move</label>
      ${padHTML('move', PAD_MOVE, '<span class="pad-plane" aria-hidden="true">✈</span>')}
      <p class="pad-ro" data-ro="m">${padReadout().m}</p>
      <label class="lbl grp">Line up</label>
      <div class="align">
        <span>On its part</span><button data-align="0,parent" aria-label="Centre side to side on its part"><i>⇹</i><small>Side</small></button><button data-align="1,parent" aria-label="Centre up and down on its part"><i>⇳</i><small>Up/down</small></button>
        <span>On whole vehicle</span><button data-align="0,all" aria-label="Centre side to side on the whole vehicle"><i>⇹</i><small>Side</small></button><button data-align="1,all" aria-label="Centre up and down on the whole vehicle"><i>⇳</i><small>Up/down</small></button>
      </div>
      <label class="lbl grp">Turn</label>
      ${padHTML('rot', PAD_ROT, '<button class="at-c" data-reset aria-label="Straighten"><i>⊙</i><small>Straight</small></button>')}
      <p class="pad-ro" data-ro="r">${padReadout().r}</p>
      ${ctlRows(sel).map(([group, rows]) => `<label class="lbl grp">${group}</label>` + rows.map((c) => `
          <div class="ctl"><label class="lbl">${c.name} <b data-cv="${c.k}">${c.fmt(c.v)}</b></label>
            <div class="ctl-row"><button data-fine="${c.k},-1" aria-label="${c.name} down">−</button>
            <input type="range" data-ctl="${c.k}" min="${c.lo}" max="${c.hi}" step="${c.step}" value="${c.v}">
            <button data-fine="${c.k},1" aria-label="${c.name} up">+</button></div></div>`).join('')).join('')}
      <button class="wide" data-flip>⇄ Flip</button>
      <label class="lbl">Paint</label>
      <div class="swatches">${PAINTS.map((c) => `<button style="background:#${c.toString(16).padStart(6, '0')}" data-c="${c}" class="${c === sel.color ? 'on' : ''}"></button>`).join('')}</div>
      <button class="danger wide" data-del>🗑 Remove part${hangar.sel === 0 ? ' (and everything)' : ''}</button>`;
      sp.querySelector('[data-flip]').addEventListener('click', () => { hangar.flip(); audio.play('flip'); });
      sp.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => hangar.paint(+b.dataset.c)));
      sp.querySelector('[data-del]').addEventListener('click', () => hangar.deleteSel());
      sp.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => { const [ax, to] = b.dataset.align.split(','); if (hangar.alignSel(+ax, to)) audio.play('move'); else ui.hint('Already lined up'); }));
      wireCtls(sp, sel); wirePads(sp);
    } else sp.hidden = true;
    const marginPct = clamp(s.margin, -0.5, 1);
    const balPos = clamp(50 + marginPct * 60, 4, 96);
    $('#stats').innerHTML = `
    <h3>${d.parts.length ? words(vehicleKind(s)).check : 'Empty hangar'}</h3>
    <div class="stat-grid">
      <div><label>Mass</label><b>${fmt(s.mass)} kg</b></div>
      <div><label>Parts</label><b>${d.parts.length}</b></div>
      ${s.car && !s.heli && s.wingArea < 0.5 ? `<div><label>Power/Weight</label><b>${fmt(s.grip, 2)}</b></div>
        <div><label>Wheels</label><b>${s.wheels} (${s.driveWheels} driven)</b></div>` : s.heli ? `<div><label>Lift/Weight</label><b>${fmt(s.hover, 2)}</b></div>
        <div><label>Rotors</label><b>${s.rotors} + ${s.tailRotors} tail</b></div>` : `<div><label>Thrust/Weight</label><b>${fmt(s.tw, 2)}</b></div>
        <div><label>Engines</label><b>${s.engines}</b></div>
        <div><label>Wing area</label><b>${fmt(s.wingArea, 1)} m²</b></div>
        <div><label>Stall speed</label><b>${Number.isFinite(s.stall) ? fmt(s.stall * (settings.units === 'metric' ? 3.6 : 1.944)) + (settings.units === 'metric' ? ' km/h' : ' kt') : '—'}</b></div>`}
    </div>
    ${s.heli || (s.car && s.wingArea < 0.5) ? '' : `<label class="lbl">Balance <small>(<span style="color:#ffd400">●</span> mass &nbsp;<span style="color:#3ab0ff">●</span> lift)</small></label>
      <div class="balance"><div class="zone"></div><div class="needle" style="left:${balPos}%"></div><span class="l">tail-heavy</span><span class="r">nose-heavy</span></div>`}
    <ul class="warnings">${s.warnings.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>`;
    if (!hangar.symAllowed(hangar.symMode)) hangar.symMode = 2; // 3 / 4 round the body are for rockets only
    for (const b of document.querySelectorAll('#sym-seg [data-sym]')) { b.hidden = !hangar.symAllowed(+b.dataset.sym); const on = +b.dataset.sym === hangar.symMode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    $('#btn-bal').classList.toggle('on', hangar.showBalance); $('#btn-bal').setAttribute('aria-pressed', hangar.showBalance); $('#btn-bal .bal-txt').textContent = hangar.showBalance ? 'Dots on' : 'Dots off';
    $('#btn-fly').disabled = !d.parts.length; $('#btn-tunnel').disabled = !d.parts.length;
    $('#btn-fly').textContent = `${words(vehicleKind(s)).go} ▶`; // FLY, DRIVE (cars and bikes) or SAIL (boats)
    $('#placing-bar').hidden = !hangar.placing;
    if (hangar.placing) $('#placing-bar span').textContent = `Placing: ${PARTS[hangar.placing].name}`;
    LS.set('current', hangar.design);
  }
  hangar.onChange = () => { renderInspector(); };

  $('#plane-name').addEventListener('input', (e) => { hangar.design.name = e.target.value; LS.set('current', hangar.design); });
  const undo = () => { if (hangar.canUndo) audio.play('undo'); hangar.undo(); }, redo = () => { if (hangar.canRedo) audio.play('redo'); hangar.redo(); };
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-redo').addEventListener('click', redo);
  for (const b of document.querySelectorAll('#sym-seg [data-sym]')) b.addEventListener('click', () => { audio.play('select'); hangar.applySymmetry(+b.dataset.sym); renderInspector(); });
  hangar.showBalance = LS.get('showBalance', true); // the balance dots: on unless the player switched them off (remembered)
  $('#btn-bal').addEventListener('click', () => { hangar.showBalance = !hangar.showBalance; LS.set('showBalance', hangar.showBalance); audio.play('click'); hangar.rebuild(); ui.hint(hangar.showBalance ? 'Balance dots on: yellow = weight, blue = lift' : 'Balance dots off'); });
  $('#btn-frame').addEventListener('click', () => hangar.frame());
  $('#placing-bar button').addEventListener('click', () => { hangar.cancelPlacing(); buildPalette(); });
  $('#btn-save').addEventListener('click', () => { audio.init(); saveCurrent(); });
  $('#btn-planes').addEventListener('click', () => { audio.init(); planesModal(); });
  $('#btn-settings').addEventListener('click', () => settingsModal());
  $('#btn-help').addEventListener('click', () => helpModal());
  $('#btn-fly').addEventListener('click', () => { audio.init(); flightModal(); });
  $('#btn-tunnel').addEventListener('click', () => openTunnel());
  $('#btn-toggle-left').addEventListener('click', () => document.body.classList.toggle('hide-left'));
  $('#btn-toggle-right').addEventListener('click', () => document.body.classList.toggle('hide-right'));
  window.addEventListener('keydown', (e) => {
    if (state() !== 'hangar' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'Escape') { hangar.cancelPlacing(); hangar.sel = -1; hangar.updateSelection(); buildPalette(); renderInspector(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && hangar.sel >= 0) hangar.deleteSel();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.shiftKey ? redo() : undo(); e.preventDefault(); }
  });

  // For analytics: preset planes by name; anything built or changed by the player is just 'custom' (their names stay on the device)
  const planeLabel = (d) => presets.find((p) => p.name === d.name && p.parts.length === d.parts.length)?.name || 'custom';
  const buildStats = trackHangar(hangar, planeLabel); // what gets built and how (anonymous; see buildStats.js)
  const planeKind = (st) => (st.heli ? 'helicopter' : st.car && st.wingArea < 0.5 ? 'car' : st.floats ? 'seaplane' : 'plane');
  // Save the vehicle on the hangar floor into "My vehicles" under its name (same name = overwrite that save).
  function saveCurrent() {
    if (!hangar.design.parts.length) { ui.hint('Build something first!'); return; }
    const mine = LS.get('designs', []), name = (hangar.design.name || '').trim() || 'My Vehicle';
    hangar.design.name = name; $('#plane-name').value = name;
    const i = mine.findIndex((d) => d.name === name), c = cloneDesign(hangar.design);
    if (i >= 0) mine[i] = c; else mine.push(c);
    LS.set('designs', mine); audio.play('save');
    const key = designKey(c); // its picture for the Vehicles menu, drawn on the next frame
    if (!savedThumbs()[key]) renderThumb(c).then((url) => url && storeThumb(key, url, LS.get('designs', []).map(designKey)));
    analytics.capture('plane_saved', { parts: c.parts.length, overwrite: i >= 0, saved_planes: mine.length, design: designSummary(hangar.design, analyze(hangar.design), buildStats.base) });
    ui.hint(`Saved “${name}” — find it in Vehicles`);
  }
  function planesModal() {
    const mine = LS.get('designs', []);
    const card = (d, i, kind) => { const s = analyze(d); return `<div class="plane-card"><button class="pc-pic" data-pic="${kind}:${i}" data-load="${kind}:${i}" aria-label="Load"></button><b>${d.name}</b><small>${d.desc || `${d.parts.length} parts · ${fmt(s.mass)} kg`}</small><div class="row2"><button data-load="${kind}:${i}" class="primary">Load</button>${kind === 'mine' ? `<button data-delp="${i}" class="danger">Delete</button>` : ''}</div></div>`; };
    const m = ui.modal(`
    <h2>Vehicles</h2>
    <div class="tabs"><button class="on" data-tab="presets">Hangar classics</button><button data-tab="mine">My vehicles (${mine.length})</button><button data-tab="share">Share / import</button></div>
    <div data-pane="presets" class="plane-grid">${presets.map((d, i) => card(d, i, 'preset')).join('')}<div class="plane-card"><div class="pc-pic blank">＋</div><b>Blank sheet</b><small>Start from nothing.</small><div class="row2"><button data-new class="primary">New</button></div></div></div>
    <div data-pane="mine" class="plane-grid" hidden>${mine.map((d, i) => card(d, i, 'mine')).join('') || '<p>No saved vehicles yet.</p>'}<div class="plane-card"><div class="pc-pic blank">💾</div><b>Save current</b><small>“${hangar.design.name}”</small><div class="row2"><button data-save class="primary">Save</button></div></div></div>
    <div data-pane="share" hidden>
      <p>Copy this code to share <b>${hangar.design.name}</b>:</p>
      <textarea readonly rows="3" id="share-code">${encodeDesign(hangar.design)}</textarea>
      <div class="row2"><button id="copy-code">Copy code</button></div>
      <p>Paste a code to import a vehicle:</p>
      <textarea rows="3" id="import-code" placeholder="paste code here"></textarea>
      <div id="import-preview" class="import-preview" hidden></div>
      <div class="row2"><button id="import-btn" class="primary">Import</button></div>
    </div>
    <div class="modal-foot"><button data-close>Close</button></div>`, 'wide');
    const el = m.el;
    el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); el.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab)); }));
    el.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => { const [k, i] = b.dataset.load.split(':'); hangar.load(k === 'preset' ? presets[+i] : mine[+i]); buildStats.setBase(k === 'preset' ? presets[+i].name : 'saved'); audio.play('load'); m.close(); analytics.capture('plane_loaded', { source: k, plane: k === 'preset' ? presets[+i].name : 'custom' }); }));
    el.querySelectorAll('[data-delp]').forEach((b) => b.addEventListener('click', () => { mine.splice(+b.dataset.delp, 1); LS.set('designs', mine); storeThumb(null, null, mine.map(designKey)); m.close(); planesModal(); }));
    el.querySelector('[data-new]').addEventListener('click', () => { hangar.load({ name: 'My Vehicle', parts: [] }); analytics.capture('plane_loaded', { source: 'blank' }); activeCat = 'fuselage'; buildPalette(); m.close(); ui.hint('Pick a body to start'); });
    el.querySelector('[data-save]').addEventListener('click', () => { saveCurrent(); m.close(); });
    el.querySelector('#copy-code').addEventListener('click', () => { const t = el.querySelector('#share-code'); t.select(); navigator.clipboard?.writeText(t.value).then(() => ui.hint('Copied!'), () => document.execCommand('copy')); });
    let previewT; // a look at a pasted vehicle before loading it
    el.querySelector('#import-code').addEventListener('input', (e) => {
      clearTimeout(previewT); previewT = setTimeout(() => {
        const box = el.querySelector('#import-preview'); let d = null;
        try { d = e.target.value.trim() ? decodeDesign(e.target.value) : null; } catch { /* not a code (yet) */ }
        box.hidden = !d?.parts.length; if (box.hidden) return;
        box.innerHTML = `<div class="pc-pic"></div><div><b>${esc(d.name)}</b><small>${d.parts.length} parts · ${fmt(analyze(d).mass)} kg</small></div>`;
        const pic = box.firstChild; renderThumb(d, { alive: () => pic.isConnected }).then((url) => url && showPic(pic, url));
      }, 250);
    });
    el.querySelector('#import-btn').addEventListener('click', () => { try { hangar.load(decodeDesign(el.querySelector('#import-code').value)); audio.play('load'); m.close(); ui.hint('Imported!'); buildStats.setBase('import'); analytics.capture('plane_loaded', { source: 'import' }); } catch (e) { ui.hint('That code didn’t work'); } });
    // pictures: stock ones from assets/thumbs/ (drawn live if a vehicle changed since they were made), saved ones from
    // localStorage (drawn now if missing). Placeholders shimmer until then; drawing stops when the menu closes.
    const alive = () => el.isConnected, saved = savedThumbs(), keep = mine.map(designKey);
    stockThumbs().then((ix) => presets.forEach((d, i) => {
      const pic = el.querySelector(`[data-pic="preset:${i}"]`), key = designKey(d), slug = presetSlug(d.name);
      if (ix?.[slug] === key) showPic(pic, `assets/thumbs/${slug}.webp`, () => livePreset(d, key, pic, alive));
      else livePreset(d, key, pic, alive);
    }));
    mine.forEach((d, i) => {
      const pic = el.querySelector(`[data-pic="mine:${i}"]`), key = keep[i];
      if (saved[key]) showPic(pic, saved[key]);
      else renderThumb(d, { alive }).then((url) => { if (!url) return; storeThumb(key, url, LS.get('designs', []).map(designKey)); showPic(pic, url); });
    });
  }
  const livePictures = new Map(); // stock vehicles whose pre-made picture is out of date: drawn once a session
  function livePreset(d, key, pic, alive) {
    if (livePictures.has(key)) { showPic(pic, livePictures.get(key)); return; }
    renderThumb(d, { size: STOCK_SIZE, quality: 0.88, alive }).then((url) => { if (!url) return; livePictures.set(key, url); showPic(pic, url); });
  }
  function showPic(pic, url, onError) {
    if (!pic?.isConnected) return;
    const img = new Image(); img.alt = ''; img.decoding = 'async';
    img.onload = () => pic.classList.add('ready');
    img.onerror = () => { img.remove(); onError?.(); };
    img.src = url; pic.replaceChildren(img);
  }
  return { buildPalette, renderInspector, buildStats, planeLabel, planeKind, get activeCat() { return activeCat; } };
}
