// The wind tunnel's page (the game's side: kern/tunnelRun.h, kern/border/tunnel.h, src/windTunnel.js): its sliders and buttons, the gauges, the lift chart's canvas, the tips and the arrows' labels, the drags on the
// view, the wind's sound, and what is noted of a visit. All the words for its codes are here. draw(), once a frame after the crossing, sets what follows the numbers; the events do the rest.
import { esc } from './ui.js';

const AOA = [-10, 35], BETA = [-25, 25], AIR = ['sim', 'pilot', 'arcade'], SLIDERS = ['V', 'aoa', 'beta', 'elev', 'ail', 'rud'], ARROWS = ['lift', 'drag', 'side', 'weight']; // (in the order kern/tunnelRun.h has them)
const OP = Object.fromEntries('SETUP CAMERA SLIDE ZERO FLAPS AIR MODE SWEEP CLEAR PIVOT NUDGE ROTATE PAN DOLLY'.split(' ').map((k, i) => [k, i])); // (its O_*)
const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
const kg = (n) => `${fmt(Math.abs(n) >= 100 ? Math.round(n / 10) * 10 : n)} kg`;
// ---- the words for its codes (kern/tunnelRun.h)
const SPEED = ['🚀 supersonic!', '🔊 sound barrier', '🍃 breeze', '🚗 car', '🛩️ small plane', '✈️ airliner', '⚡ fast jet'], LOOKS = ['good', 'warn', 'bad'], LD = ['', 'glider-slick!', 'nice and slippery', 'OK', 'draggy', 'no lift'];
const PITCH = [['warn', 'Magic', 'Arcade air keeps it steady'], ['warn', 'Very stable', 'nose-heavy: hard to pull up'], ['good', 'Stable ✓', 'swings back to the wind'], ['warn', 'Wobbly', 'only just stable'], ['warn', 'Wobbly', 'hardly any pull back'], ['bad', 'Will flip! ✗', 'unstable']];
const YAW = [PITCH[0], ['good', 'Stable ✓', 'points into the wind'], PITCH[4], ['bad', 'Will spin! ✗', 'unstable']];
const TIPS = [ // (in T_*'s order)
  ['bad', 'STALL! The wing is tipped up so far that the air can’t follow its top any more: it tumbles off and the lift drops. Lower the nose!'],
  ['warn', 'Supersonic! The air can’t get out of the way in time, so it piles up into shock waves: the cone-shaped lines.'],
  ['warn', 'Near the speed of sound the drag shoots up: this is the sound barrier.'],
  ['bad', (L, W) => `In a real flight this much lift (${fmt(L / W, 0)} times the plane’s weight) would snap the wings off!`],
  ['bad', 'Your tail is too small, the plane wants to flip! Try a bigger tail, move it further back, or move the wings back a bit.'],
  ['bad', 'It wants to flip! Add a tail at the back.'],
  ['warn', 'Only just stable in pitch: it will bob up and down. A bigger tail would help.'],
  ['warn', 'Very nose-heavy: it will be hard to lift the nose. Move the wings forward a little.'],
  ['bad', 'No tail fin! The plane wants to spin round. Add a fin at the back.'],
  ['bad', 'Not enough tail fin: the plane wants to spin round! Add a bigger fin at the back.'],
  ['warn', 'The wing points down, so the lift pushes DOWN. Tip the nose up!'],
  ['info', (L, W) => `Not enough lift to fly at this speed yet: ${kg(L)} of lift for ${kg(W)} of plane. Go faster, tip the nose up a little, or use flaps.`],
  ['good', (L, W) => `Lift ${kg(L)} holds up ${kg(W)} of plane: enough to fly!`],
  ['info', 'Flaps bend the back of the wing down: more lift for slow flying, but more drag too.'],
  ['info', 'Elevator up: the tail pushes down, so the nose wants to go up.'],
  ['info', 'Elevator down: the tail lifts, so the nose wants to go down.'],
  ['info', 'Ailerons: one goes up and one goes down, so one wing lifts more and the plane rolls.'],
  ['info', 'Rudder: the fin pushes the tail sideways, so the nose swings the other way.'],
  ['good', 'Super slippery: lots of lift for very little drag, like a glider.'],
  ['good', 'Free pivot: it keeps swinging back to point into the wind. That’s a stable design!'],
  ['info', 'Try Smoke: Speed. The air over the top of a lifting wing goes faster than under it.'],
  ['info', 'Slide the angle up until the wing stalls, or try the free pivot to see if your design is stable.'],
];

const CSS = `
#tunnel-ui { position: fixed; inset: 0; pointer-events: none; z-index: 5; font-size: 14px; }
#tunnel-ui > * { pointer-events: auto; }
#tunnel-ui .wt-top { position: absolute; top: 0; left: 0; right: 0; min-height: 56px; display: flex; align-items: center; gap: 10px; padding: 6px 12px; padding-top: max(6px, env(safe-area-inset-top));
  background: linear-gradient(180deg, rgba(10, 12, 16, .92), rgba(10, 12, 16, .6)); border-bottom: 1px solid var(--line); flex-wrap: wrap; }
#tunnel-ui .wt-title { font-weight: 800; letter-spacing: .14em; color: var(--accent); display: flex; flex-direction: column; line-height: 1.1; }
#tunnel-ui .wt-title small { letter-spacing: .02em; font-weight: 500; }
#tunnel-ui .wt-chips { display: flex; gap: 4px; align-items: center; color: var(--dim); font-size: 12px; }
#tunnel-ui .wt-chips button { padding: 7px 10px; font-size: 13px; }
#tunnel-ui .wt-exit { margin-left: auto; padding: 10px 18px; }
#tunnel-ui aside { position: absolute; top: 66px; bottom: 10px; width: 290px; background: var(--panel); border: 1px solid var(--line); border-radius: var(--r); overflow-y: auto; padding: 10px 12px; touch-action: pan-y; scrollbar-width: thin; }
#tunnel-ui .wt-left { left: 8px; } #tunnel-ui .wt-right { right: 8px; width: 300px; }
#tunnel-ui .wt-ctl { margin: 0 0 2px; }
#tunnel-ui .wt-ctl label { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; color: var(--dim); }
#tunnel-ui .wt-ctl label b { color: var(--text); font-size: 15px; }
#tunnel-ui .wt-row { display: flex; gap: 6px; align-items: center; }
#tunnel-ui .wt-row button { min-width: 44px; height: 40px; padding: 0 8px; }
#tunnel-ui input.wt-big { -webkit-appearance: none; appearance: none; width: 100%; height: 42px; background: transparent; margin: 0; touch-action: none; }
#tunnel-ui input.wt-big::-webkit-slider-runnable-track { height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(58,176,255,.35), rgba(255,176,32,.45)); }
#tunnel-ui input.wt-big::-moz-range-track { height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(58,176,255,.35), rgba(255,176,32,.45)); }
#tunnel-ui input.wt-big::-webkit-slider-thumb { -webkit-appearance: none; width: 34px; height: 34px; margin-top: -12px; border-radius: 50%; background: var(--accent); border: 3px solid #fff3; box-shadow: 0 2px 6px #0008; }
#tunnel-ui input.wt-big::-moz-range-thumb { width: 30px; height: 30px; border-radius: 50%; background: var(--accent); border: 3px solid #fff3; }
#tunnel-ui input.wt-big.zero::-webkit-slider-runnable-track { background: linear-gradient(90deg, rgba(255,90,79,.4), rgba(255,255,255,.12) 50%, rgba(76,212,134,.4)); }
#tunnel-ui h4 { margin: 8px 0 2px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--dim); }
#tunnel-ui .wt-flaps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
#tunnel-ui .wt-flaps button { height: 40px; padding: 0; }
#tunnel-ui .wt-pivot { display: grid; grid-template-columns: 1fr auto; gap: 6px; margin: 0 0 8px; }
#tunnel-ui .wt-pivot button { height: 48px; font-size: 15px; }
#tunnel-ui .wt-gauges { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#tunnel-ui .wt-g { background: rgba(0,0,0,.25); border: 1px solid var(--line); border-radius: 10px; padding: 6px 8px; min-height: 58px; }
#tunnel-ui .wt-g label { display: block; font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: .06em; }
#tunnel-ui .wt-g b { font-size: 19px; display: block; }
#tunnel-ui .wt-g small { font-size: 11px; display: block; line-height: 1.2; }
#tunnel-ui .wt-g .bar { height: 5px; border-radius: 3px; background: rgba(255,255,255,.1); margin-top: 4px; overflow: hidden; }
#tunnel-ui .wt-g .bar i { display: block; height: 100%; background: var(--good); width: 0; transition: width .15s; }
#tunnel-ui .wt-g.good b { color: var(--good); } #tunnel-ui .wt-g.warn b { color: var(--warn); } #tunnel-ui .wt-g.bad b { color: var(--bad); }
#tunnel-ui canvas.wt-chart { width: 100%; height: 170px; display: block; background: rgba(0,0,0,.3); border-radius: 10px; border: 1px solid var(--line); margin-top: 4px; }
#tunnel-ui ul.wt-tips { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
#tunnel-ui ul.wt-tips li { padding: 8px 10px; border-radius: 9px; background: rgba(58,176,255,.12); border-left: 4px solid var(--accent2); line-height: 1.3; font-size: 13.5px; }
#tunnel-ui ul.wt-tips li.bad { background: rgba(255,90,79,.13); border-color: var(--bad); }
#tunnel-ui ul.wt-tips li.warn { background: rgba(255,207,74,.12); border-color: var(--warn); }
#tunnel-ui ul.wt-tips li.good { background: rgba(76,212,134,.12); border-color: var(--good); }
#tunnel-ui .wt-stall { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); font-size: 54px; font-weight: 900; letter-spacing: .08em; color: #fff; background: var(--bad);
  padding: 4px 26px; border-radius: 14px; box-shadow: 0 0 40px rgba(255,60,40,.7); pointer-events: none; display: none; animation: wtPulse .5s ease-in-out infinite alternate; }
#tunnel-ui .wt-boom { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); font-size: 26px; font-weight: 900; color: #001a2b; background: var(--accent2); padding: 4px 18px; border-radius: 12px; pointer-events: none; display: none; }
@keyframes wtPulse { from { transform: translateX(-50%) scale(1); } to { transform: translateX(-50%) scale(1.08); } }
#tunnel-ui .wt-lab { position: absolute; pointer-events: none; padding: 3px 8px; border-radius: 8px; font-size: 13px; font-weight: 700; white-space: nowrap; background: rgba(10,12,16,.75); border: 1px solid; transform: translate(-50%, -50%); }
#tunnel-ui .wt-legend { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: none; align-items: center; gap: 8px; font-size: 12px; background: rgba(10,12,16,.7); padding: 6px 12px; border-radius: 10px; pointer-events: none; }
#tunnel-ui .wt-legend i { width: 160px; height: 10px; border-radius: 5px; background: linear-gradient(90deg, #1f59ff, #33e6ff, #f2f7ff, #ffd933, #ff3820); }
#tunnel-ui .wt-load { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 20px; background: var(--bg); }
@media (max-width: 900px) { #tunnel-ui aside { width: 240px; } #tunnel-ui .wt-right { width: 250px; } #tunnel-ui .wt-stall { font-size: 38px; } }
`;

// o: link, audio, settings, analytics, canvas (what the drags are on), shown(on): it opens or shuts, leave(): asks to be out of it, design: { name(), about(): a promise of plane, kind, design_hash }, where the game doesn't say them
export function tunnelPage({ link, audio, settings, analytics, canvas, shown = () => {}, leave, design = {} }) {
  let ui = null, el = null, visit = null, tipsHTML = '', stop = null, sounding = false; const W = () => link.P.wind, op = (what, ...a) => link.do('wind.op', OP[what], ...a), slider = (k, v) => { ui.querySelector(`input[data-k="${k}"]`).value = v; };

  link.on('wind.opened', (sliderV, aoa, scale, flaps, text) => {
    const { name = design.name?.(), track } = JSON.parse(text); if (!track.plane) design.about?.().then((a) => Object.assign(track, a), () => {}); /* (the app's game has neither: the page's own words for it) */ visit = { t0: performance.now(), modes: new Set([0]), air: new Set(['sim']), track, scale }; tipsHTML = ''; shown(true);
    if (!document.getElementById('tunnel-css')) { const s = document.createElement('style'); s.id = 'tunnel-css'; s.textContent = CSS; document.head.appendChild(s); }
    ui = document.createElement('div'); ui.id = 'tunnel-ui';
    const ctl = (k, name, lo, hi, step, v, cls = '') => `<div class="wt-ctl"><label>${name} <b data-v="${k}"></b></label>
      <div class="wt-row"><input class="wt-big ${cls}" type="range" data-k="${k}" min="${lo}" max="${hi}" step="${step}" value="${v}">${cls ? `<button data-zero="${k}" aria-label="Centre">0</button>` : ''}</div></div>`;
    ui.innerHTML = `
      <header class="wt-top">
        <div class="wt-title">🌬️ WIND TUNNEL<small>${esc(name || 'My Vehicle')} · ${scale > 1 ? `1:${scale} scale model` : 'full size'}</small></div>
        <div class="wt-chips">Air <button data-air="sim" title="The real thing (Simulator)">Real</button><button data-air="pilot">Pilot</button><button data-air="arcade">Arcade</button></div>
        <div class="wt-chips">Smoke <button data-mode="0">White</button><button data-mode="1">Speed</button><button data-mode="2">Pressure</button></div>
        <button class="primary wt-exit" data-exit>✕ Back to hangar</button>
      </header>
      <aside class="wt-left">
        ${ctl('V', 'Wind speed', 0, 1000, 1, sliderV)}
        ${ctl('aoa', 'Angle of attack', AOA[0], AOA[1], 0.5, aoa)}
        <div class="wt-row" style="margin:-4px 0 6px"><button data-sweep style="flex:1">▶ Sweep the angle</button><button data-clear title="Clear the chart">⟲</button></div>
        <div class="wt-pivot"><button data-pivot title="Let the model turn on its pivot: a stable plane swings back into the wind, an unstable one flips round">🔓 Free pivot</button><button data-nudge disabled>👉 Nudge</button></div>
        ${ctl('beta', 'Sideslip (yaw)', BETA[0], BETA[1], 0.5, 0, 'zero')}
        <h4>Controls</h4>
        ${ctl('elev', 'Elevator', -1, 1, 0.05, 0, 'zero')}
        ${ctl('ail', 'Ailerons', -1, 1, 0.05, 0, 'zero')}
        ${ctl('rud', 'Rudder', -1, 1, 0.05, 0, 'zero')}
        ${flaps ? `<h4>Flaps</h4><div class="wt-flaps">${['Up', '10°', '20°', 'Full'].map((t, i) => `<button data-flaps="${i}">${t}</button>`).join('')}</div>` : ''}
      </aside>
      <aside class="wt-right">
        <div class="wt-gauges">
          <div class="wt-g" data-g="lift"><label>Lift</label><b>—</b><small></small><div class="bar"><i></i></div></div>
          <div class="wt-g" data-g="drag"><label>Drag</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="ld"><label>Lift ÷ drag</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="stall"><label>Stalls at</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="pitch"><label>Pitch</label><b>—</b><small></small></div>
          <div class="wt-g" data-g="yaw"><label>Yaw</label><b>—</b><small></small></div>
        </div>
        <h4>Lift vs angle</h4>
        <canvas class="wt-chart"></canvas>
        <h4>Tips</h4>
        <ul class="wt-tips"></ul>
      </aside>
      <div class="wt-stall">STALL!</div>
      <div class="wt-boom">SUPERSONIC! 💥</div>
      <div class="wt-lab" data-lab="lift" style="color:#4cd486;border-color:#4cd48688"></div>
      <div class="wt-lab" data-lab="drag" style="color:#ff7a70;border-color:#ff5a4f88"></div>
      <div class="wt-lab" data-lab="side" style="color:#d6a8ff;border-color:#c58cff88"></div>
      <div class="wt-lab" data-lab="weight" style="color:#ffd400;border-color:#ffd40088"></div>
      <div class="wt-legend"><span data-leg0>slow</span><i></i><span data-leg1>fast</span></div>
      <div class="wt-load">Opening the wind tunnel…</div>`;
    document.body.appendChild(ui);
    const $ = (s) => ui.querySelector(s), all = (s) => ui.querySelectorAll(s); el = { lab: {}, g: {} };
    for (const k of ARROWS) el.lab[k] = $(`[data-lab="${k}"]`);
    for (const k of ['lift', 'drag', 'ld', 'stall', 'pitch', 'yaw']) { const g = $(`[data-g="${k}"]`); el.g[k] = { box: g, b: g.querySelector('b'), small: g.querySelector('small'), bar: g.querySelector('.bar i') }; }
    el.stall = $('.wt-stall'); el.boom = $('.wt-boom'); el.tips = $('.wt-tips'); el.chart = $('.wt-chart'); el.legend = $('.wt-legend'); el.pivot = $('[data-pivot]'); el.nudge = $('[data-nudge]'); el.sweep = $('[data-sweep]');
    all('input[data-k]').forEach((inp) => {
      const k = inp.dataset.k, i = SLIDERS.indexOf(k); inp.addEventListener('input', () => { const v = +inp.value; op('SLIDE', i, v); audio.tick?.('slide', (v - inp.min) / (inp.max - inp.min)); });
      inp.addEventListener('pointerdown', () => { if (k === 'aoa' || k === 'beta') link.do('wind.held', 1); }); for (const t of ['pointerup', 'pointercancel', 'change']) inp.addEventListener(t, () => link.do('wind.held', 0));
    });
    all('[data-zero]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.zero; slider(k, 0); op('ZERO', SLIDERS.indexOf(k)); }));
    all('[data-flaps]').forEach((b) => b.addEventListener('click', () => { op('FLAPS', +b.dataset.flaps); audio.play?.('select'); }));
    all('[data-air]').forEach((b) => b.addEventListener('click', () => { op('AIR', AIR.indexOf(b.dataset.air)); visit.air.add(b.dataset.air); }));
    all('[data-mode]').forEach((b) => b.addEventListener('click', () => { op('MODE', +b.dataset.mode); visit.modes.add(+b.dataset.mode); }));
    el.sweep.addEventListener('click', () => op('SWEEP')); $('[data-clear]').addEventListener('click', () => op('CLEAR')); el.pivot.addEventListener('click', () => op('PIVOT', 2));
    el.nudge.addEventListener('click', () => { op('NUDGE', Math.random(), Math.random()); audio.play?.('select'); }); $('[data-exit]').addEventListener('click', () => out('hangar'));
    stop = drags(canvas, op); addEventListener('keydown', key);
  });
  const key = (e) => { if (e.key === 'Escape') out('hangar'); }, out = (why) => { if (!visit) return; note(why); leave(); };
  link.on('wind.gone', () => {
    if (!ui) return; note('hangar'); removeEventListener('keydown', key); stop(); ui.remove(); ui = el = visit = null; sounding = false; if (audio.ctx && audio.bedGain) audio.bedGain('wind_ext', audio.airBus, 0, 0.2); shown(false);
  });

  // ---- what the controls say
  link.on('wind.values', (speed, M, said, aoa, beta, free, elev, ail, rud, air, mode, flaps, sweeping) => {
    if (!ui) return; const v = (k, t) => { const e = ui.querySelector(`[data-v="${k}"]`); if (e) e.textContent = t; }, on = (what, is) => ui.querySelectorAll(`[data-${what}]`).forEach((b) => b.classList.toggle('on', is(b.dataset[what])));
    v('V', `${settings.units === 'metric' ? `${fmt(speed * 3.6)} km/h` : `${fmt(speed * 2.237)} mph`} · Mach ${M.toFixed(2)} ${SPEED[said]}`);
    const ang = (x) => `${x > 0 ? '+' : ''}${fmt(x, 1)}°${free ? ' (free)' : ''}`, pc = (x, neg, pos) => (Math.abs(x) < 0.025 ? 'centre' : `${Math.round(Math.abs(x) * 100)}% ${x > 0 ? pos : neg}`);
    v('aoa', ang(aoa)); v('beta', ang(beta)); v('elev', pc(elev, 'nose down', 'nose up')); v('ail', pc(ail, 'roll left', 'roll right')); v('rud', pc(rud, 'nose left', 'nose right'));
    on('air', (k) => k === AIR[air]); on('mode', (k) => +k === mode); on('flaps', (k) => +k === flaps); el.sweep.classList.toggle('on', !!sweeping);
    el.pivot.textContent = free ? '🔒 Lock the sting' : '🔓 Free pivot'; el.pivot.classList.toggle('on', !!free); el.nudge.disabled = !free;
    el.legend.style.display = mode ? 'flex' : 'none'; ui.querySelector('[data-leg0]').textContent = mode === 2 ? 'low pressure (suction)' : 'slower air'; ui.querySelector('[data-leg1]').textContent = mode === 2 ? 'high pressure' : 'faster air';
  });
  link.on('wind.slid', (k, v) => { if (ui) slider(SLIDERS[k], v); });

  // ---- the gauges, verdicts and tips
  link.on('wind.read', (L, D, weight, liftSays, liftLooks, liftBar, dragOver, ld, ldSays, ldLooks, stallAt, stallSharp, liftMax, pitch, yaw, stalled, boom, n, ...tips) => {
    if (!ui) return; const g = el.g, none = Number.isNaN(stallAt), never = stallSharp <= 0;
    g.lift.b.textContent = kg(L); g.lift.small.textContent = ['pushing DOWN!', 'enough to fly! ✓', `needs ${kg(weight - L)} more`][liftSays]; g.lift.box.className = `wt-g ${LOOKS[liftLooks]}`; g.lift.bar.style.width = `${liftBar}%`;
    g.drag.b.textContent = kg(D); g.drag.small.textContent = dragOver ? 'more than it weighs!' : 'pushing back';
    g.ld.b.textContent = Number.isNaN(ld) ? '—' : fmt(ld, 1); g.ld.small.textContent = LD[ldSays]; g.ld.box.className = `wt-g ${['', 'good', 'warn'][ldLooks]}`;
    g.stall.b.textContent = none ? (never ? 'never' : '—') : `${fmt(stallAt, 1)}°`; g.stall.small.textContent = none ? (never ? 'Arcade wings never stall' : 'no stall in range') : `max lift ${kg(liftMax / 9.81)}`;
    for (const [k, v] of [['pitch', PITCH[pitch] ?? [null, null]], ['yaw', YAW[yaw] ?? [null, null]]]) { g[k].b.textContent = v[1]; g[k].small.textContent = v[2]; g[k].box.className = `wt-g ${v[0]}`; }
    el.stall.style.display = stalled ? 'block' : 'none'; el.boom.style.display = boom ? 'block' : 'none';
    const html = tips.slice(0, n).map((i) => { const [k, t] = TIPS[i]; return `<li class="${k}">${typeof t === 'function' ? t(L, weight) : t}</li>`; }).join(''); if (html !== tipsHTML) { tipsHTML = html; el.tips.innerHTML = html; }
  });
  // chart: lift (kg) against angle, drawn as the angle is swept, with the weight line and the stall. P: kern/tunnelRun.h chart
  link.on('wind.chart', (...P) => {
    if (!ui) return; const c = el.chart, dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const [y0, yW] = [P[5], P[6]], pl = 34, pr = 8, pt = 8, pb = 18;
    g.font = '10px system-ui, sans-serif'; g.fillStyle = '#95a1ad'; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const x = P[i]; g.beginPath(); g.moveTo(x, pt); g.lineTo(x, h - pb); g.stroke(); g.fillText(`${-10 + i * 10}°`, x - 8, h - 5); }
    g.beginPath(); g.moveTo(pl, y0); g.lineTo(w - pr, y0); g.strokeStyle = 'rgba(255,255,255,.3)'; g.stroke();
    g.setLineDash([5, 4]); g.strokeStyle = '#ffd400'; g.beginPath(); g.moveTo(pl, yW); g.lineTo(w - pr, yW); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffd400'; g.fillText('weight', pl + 2, yW - 3);
    g.save(); g.translate(10, h / 2); g.rotate(-Math.PI / 2); g.fillStyle = '#95a1ad'; g.fillText('lift', -8, 0); g.restore();
    const n = P[14];
    if (n > 1) {
      g.strokeStyle = '#4cd486'; g.lineWidth = 2.5; g.beginPath();
      for (let i = 0; i < n; i++) g[i ? 'lineTo' : 'moveTo'](P[15 + i * 2], P[16 + i * 2]); g.stroke();
      if (P[10]) { const [x, y, a] = [P[11], P[12], P[13]]; g.fillStyle = '#ff5a4f'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.font = 'bold 11px system-ui, sans-serif'; g.fillText(`stall ${fmt(a, 1)}°`, Math.min(x + 6, w - 62), y + 4); }
    }
    if (P[7]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(P[8], P[9], 4, 0, 7); g.fill(); }
  });

  // ---- a visit, noted as it ends (why: hangar, back, closed)
  function note(exit) {
    if (!visit || visit.told) return; visit.told = true; const S = W();
    analytics.capture('wind_tunnel', {
      ...visit.track, exit, seconds: Math.round((performance.now() - visit.t0) / 1000), max_speed_kmh: S.maxV, max_mach: +S.maxMach.toFixed(2), aoa_min: S.aoaMin < 99 ? S.aoaMin : null, aoa_max: S.aoaMax > -99 ? S.aoaMax : null, stalled: !!S.stalled, free_pivot: !!S.pivot, sweeps: S.sweeps,
      used_controls: !!S.controls, used_flaps: !!S.flaps, smoke_modes: [...visit.modes].map((m) => ['white', 'speed', 'pressure'][m]), air: [...visit.air], pitch: S.studied ? PITCH[S.pitchSays][1] : null, yaw: S.studied ? YAW[S.yawSays][1] : null,
      stall_deg: Number.isNaN(S.stallAt) ? null : +S.stallAt.toFixed(2), scale: visit.scale, lines: S.lines, fps_avg: S.fps || null,
    });
  }

  // the view's size and the chart's, before each crossing; after it: the arrows' labels, the sound
  function tell() { const T = link.set.wind; if (!T || !ui) return; T.wide = canvas.clientWidth; T.high = canvas.clientHeight; T.chartW = el.chart.clientWidth; T.chartH = el.chart.clientHeight; }
  function draw() {
    if (!ui) return; const S = W(); if (!S.open) return; if (S.ready && !sounding) { ui.querySelector('.wt-load')?.remove(); sounding = true; }
    const text = [`Lift: ${kg(S.kg[0])}${['', ' — enough to fly!', ' — pushing down!'][S.labelSays]}`, `Drag: ${kg(S.kg[1])}`, `Side push: ${kg(S.kg[2])}`, `Weight: ${kg(S.kg[3])}`];
    ARROWS.forEach((k, i) => { const e = el.lab[k], B = S.label; if (!B[i * 3]) { e.style.display = 'none'; return; } e.style.display = ''; e.textContent = text[i]; e.style.left = `${B[i * 3 + 1]}px`; e.style.top = `${B[i * 3 + 2]}px`; });
    if (sounding && audio.ctx && audio.bedGain) audio.bedGain('wind_ext', audio.airBus, S.gain, 0.25, S.rate);
  }
  return { tell, draw, note, out, get open() { return !!ui; } };
}

// drags on the view turn the camera round the model, shift it and bring it closer: the mouse, the wheel, one finger and two (as three's orbit controls) -> how to stop listening
function drags(el, op) {
  const P = new Map(), doc = el.getRootNode(); let how = '', x = 0, y = 0, gap = 0, ctrl = false;
  const near = (d) => 0.95 ** Math.abs(d * 0.01), h = () => el.clientHeight, two = () => { const [a, b] = [...P.values()]; return [(a.pageX + b.pageX) / 2, (a.pageY + b.pageY) / 2, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)]; };
  const touch = () => { if (P.size === 1) { const [a] = [...P.values()]; how = 'rotate'; x = a.pageX; y = a.pageY; } else if (P.size === 2) { how = 'two'; [x, y, gap] = two(); } else how = ''; };
  const down = (e) => {
    if (!P.size) { el.setPointerCapture(e.pointerId); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); }
    if (P.has(e.pointerId)) return; P.set(e.pointerId, { pageX: e.pageX, pageY: e.pageY, touch: e.pointerType === 'touch' });
    if (e.pointerType === 'touch') return touch();
    const held = e.ctrlKey || e.metaKey || e.shiftKey; how = e.button === 0 ? (held ? 'pan' : 'rotate') : e.button === 1 ? 'dolly' : e.button === 2 ? (held ? 'rotate' : 'pan') : ''; x = e.clientX; y = e.clientY;
  };
  const move = (e) => {
    const p = P.get(e.pointerId); if (e.pointerType === 'touch') { if (!p) return; p.pageX = e.pageX; p.pageY = e.pageY; }
    const t = e.pointerType === 'touch';
    if (how === 'two') { const [mx, my, g] = two(); op('DOLLY', gap / g, 1); op('PAN', mx - x, my - y, h()); x = mx; y = my; gap = g; return; }
    const nx = t ? e.pageX : e.clientX, ny = t ? e.pageY : e.clientY, dx = nx - x, dy = ny - y;
    if (how === 'rotate') op('ROTATE', dx, dy, h()); else if (how === 'pan') op('PAN', dx, dy, h()); else if (how === 'dolly' && dy) op('DOLLY', dy > 0 ? 1 / near(dy) : near(dy)); else if (how !== 'dolly') return;
    x = nx; y = ny;
  };
  const up = (e) => {
    P.delete(e.pointerId);
    if (!P.size) { el.releasePointerCapture(e.pointerId); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); how = ''; }
    else if (P.size === 1 && [...P.values()][0].touch) touch();
  };
  const wheel = (e) => {
    e.preventDefault(); if (how) return; let d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1); if (e.ctrlKey && !ctrl) d *= 10;
    if (d) op('DOLLY', d < 0 ? near(d) : 1 / near(d));
  };
  const menu = (e) => e.preventDefault(), key = (e) => { if (e.key === 'Control') { ctrl = true; doc.addEventListener('keyup', unkey, { passive: true, capture: true }); } }, unkey = (e) => { if (e.key === 'Control') { ctrl = false; doc.removeEventListener('keyup', unkey, { capture: true }); } };
  el.addEventListener('pointerdown', down); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', menu); el.addEventListener('wheel', wheel, { passive: false }); doc.addEventListener('keydown', key, { passive: true, capture: true }); el.style.touchAction = 'none';
  return () => {
    for (const [t, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['contextmenu', menu], ['wheel', wheel]]) el.removeEventListener(t, f);
    doc.removeEventListener('keydown', key, { capture: true }); doc.removeEventListener('keyup', unkey, { capture: true }); el.style.touchAction = 'auto';
  };
}

