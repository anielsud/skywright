/* Skywright N0 bridge test: runs the whole sequence on load, then shows a table and uploads JSON. */
'use strict';
const B = window.Bridge;
const SIZES = [1024, 16384, 65536, 262144];
const WARM = 30, N = 240;
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const r3 = (x) => Math.round(x * 1000) / 1000;
const R = { started: new Date().toISOString(), errors: [] };
let off = 0;          /* native ms = page ms + off */
let period = 16.67;   /* display refresh period, measured */
let gseq = 1;         /* packet sequence, never reused */
let port = null, ws = null, sabU8 = null, sabI32 = null;
let curSeq = 0;
let errs = 0;
let ONLY = null; /* debug subset from the launch intent */
const want = (x) => !ONLY || ONLY.includes(x);

function status(s) { $('status').firstChild.nodeValue = s + ' '; B.log(s); }
function st(a) {
  if (!a || !a.length) return null;
  const s = Float64Array.from(a).sort();
  const q = (p) => s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))];
  return { n: s.length, p50: r3(q(0.5)), p90: r3(q(0.9)), max: r3(s[s.length - 1]) };
}
function frames(n, fn) {
  return new Promise((res) => {
    let i = 0;
    function f(ts) {
      try { fn(i, ts); } catch (e) { R.errors.push(String(e)); }
      i++;
      if (i < n) requestAnimationFrame(f); else res();
    }
    requestAnimationFrame(f);
  });
}

/* ---- clock sync over the synchronous JS interface (min-RTT sample) ---- */
function syncClock() {
  let best = 1e9, o = 0;
  for (let i = 0; i < 400; i++) {
    const t0 = now(); const n = B.nowMs(); const t1 = now();
    if (t1 - t0 < best) { best = t1 - t0; o = n - (t0 + t1) / 2; }
  }
  return { off: o, rtt: r3(best) };
}
function timerRes() {
  let m = 1e9, last = now();
  for (let i = 0; i < 20000; i++) { const t = now(); if (t > last) { m = Math.min(m, t - last); last = t; } }
  return r3(m);
}

/* ---- payload encodings ---- */
function toLatin1(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return s;
}
const toB64 = (u8) => btoa(toLatin1(u8));
const toB64url = (u8) => toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* ---- transports (page -> native) ---- */
const T = {
  jsi_latin1: { ok: () => true, send: (u8) => B.sendStr(toLatin1(u8)) },
  jsi_b64: { ok: () => true, send: (u8) => B.sendB64(toB64(u8)) },
  jsi_typed: { ok: () => true, send: (u8) => B.sendBytes(u8) },
  wml_ab: { ok: () => !!window.nativeBridge, send: (u8) => window.nativeBridge.postMessage(u8.buffer) },
  wmp_ab: { ok: () => !!port, send: (u8) => port.postMessage(u8.buffer) },
  ws: { ok: () => ws && ws.readyState === 1, send: (u8) => ws.send(u8.buffer) },
  http_post: { ok: () => true, send: (u8) => { fetch('http://127.0.0.1:' + R.localPort + '/p', { method: 'POST', body: u8.buffer }).catch(() => errs++); } },
  intercept_get: { ok: () => true, send: (u8) => { fetch('/x/pkt?d=' + toB64url(u8)).catch(() => errs++); } },
  sab: {
    ok: () => !!sabU8,
    send: (u8) => { sabU8.set(u8, 16); Atomics.store(sabI32, 1, u8.length); Atomics.store(sabI32, 0, curSeq); },
  },
};

function makePacket(size) {
  const u8 = new Uint8Array(size);
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(u8.subarray(i, Math.min(size, i + 65536)));
  return u8;
}
function stamp(u8, dv, seq) { dv.setInt32(0, seq, true); dv.setInt32(u8.length - 4, seq, true); }

/* Native rows -> stats. sendT maps seq -> page send start; only seqs in [lo, hi) are measured. */
function analyse(rows, sendT, lo, hi) {
  const lat = [], dec = [];
  let maxSeen = -1, reordered = 0, corrupt = 0, got = 0;
  const seen = new Set();
  for (const [seq, recvMs, decUs, ok] of rows) {
    if (seq < maxSeen) reordered++;
    maxSeen = Math.max(maxSeen, seq);
    if (seq < lo || seq >= hi) continue;
    if (!ok) corrupt++;
    if (seen.has(seq)) continue;
    seen.add(seq); got++;
    const t = sendT.get(seq);
    if (t !== undefined) lat.push(recvMs - off - t);
    dec.push(decUs);
  }
  return { received: got, dropped: hi - lo - got, reordered, corrupt, lat, dec };
}

async function runSend(name, size) {
  const tr = T[name];
  if (!tr.ok()) return { transport: name, size, unsupported: true };
  const u8 = makePacket(size), dv = new DataView(u8.buffer);
  const base = gseq; gseq += WARM + N + 10;
  const sendT = new Map(), cost = [], raf = [];
  let lastTs = 0;
  errs = 0;
  B.beginRun(name, size);
  await sleep(50);
  await frames(WARM + N, (i, ts) => {
    const seq = base + i; curSeq = seq;
    stamp(u8, dv, seq);
    const t0 = now();
    tr.send(u8);
    const t1 = now();
    if (i >= WARM) { sendT.set(seq, t0); cost.push(t1 - t0); raf.push(ts - lastTs); }
    lastTs = ts;
    moveBar(seq);
  });
  await sleep(size >= 65536 ? 1500 : 600);
  const rows = JSON.parse(B.endRun()).rows;
  const a = analyse(rows, sendT, base + WARM, base + WARM + N);
  return {
    transport: name, size, frames: N, sendMs: st(cost), latencyMs: st(a.lat), nativeDecodeUs: st(a.dec),
    received: a.received, dropped: a.dropped, reordered: a.reordered, corrupt: a.corrupt, fetchErrors: errs,
    rafIntervalMs: st(raf), longFrames: raf.filter((x) => x > period * 1.5).length,
    latRaw: a.lat.map((x) => Math.round(x * 100) / 100),
  };
}

/* ---- native -> page replies (1 KB) ---- */
const replies = {};
window.__rx = (ch, seq, sendMs) => onReply(ch, seq, sendMs, now());
function onReply(ch, seq, sendMs, t) {
  const r = replies[ch]; if (!r) return;
  r.oneWay.push(t - (sendMs - off));
  const q = r.req.get(seq); if (q !== undefined) r.rtt.push(t - q);
  r.got++;
}
function onReplyBuffer(ch, buf, t) {
  const dv = new DataView(buf);
  onReply(ch, dv.getInt32(0, true), dv.getFloat64(8, true), t);
}
async function runReply(ch) {
  if (ch === 'proxy_ab' && !window.nativeBridge) return { channel: ch, unsupported: true };
  if (ch === 'port_ab' && !port) return { channel: ch, unsupported: true };
  if (ch === 'ws' && !(ws && ws.readyState === 1)) return { channel: ch, unsupported: true };
  const r = replies[ch] = { req: new Map(), oneWay: [], rtt: [], got: 0 };
  const n = 120;
  await frames(n, (i) => {
    if (ch === 'poll') {
      const s = B.poll();
      if (s) { const p = s.split(','); onReply(ch, +p[0], +p[1], now()); }
    }
    const seq = gseq++;
    r.req.set(seq, now());
    B.requestReply(ch, seq);
  });
  await sleep(500);
  if (ch === 'poll') { const s = B.poll(); if (s) { const p = s.split(','); onReply(ch, +p[0], +p[1], now()); } }
  return { channel: ch, sent: n, received: r.got, oneWayMs: st(r.oneWay), roundTripMs: st(r.rtt) };
}

/* ---- frame alignment ---- */
function moveBar(c) { $('bar').style.transform = 'translateX(' + ((((c % 120) + 120) % 120) / 120 * innerWidth) + 'px)'; }
async function runAlign(name) {
  const tr = T[name];
  if (!tr.ok()) return { transport: name, unsupported: true };
  const u8 = makePacket(64), dv = new DataView(u8.buffer);
  const n = 360, base = gseq; gseq += n + 40;
  const rafTs = new Map();
  B.beginRun(name, 64);
  B.beginFrames();
  await frames(WARM + n, (i, ts) => {
    const seq = base + i; curSeq = seq;
    moveBar(seq);
    stamp(u8, dv, seq);
    rafTs.set(seq, ts);
    tr.send(u8);
  });
  await sleep(300);
  const log = JSON.parse(B.endFrames());
  B.endRun();
  const hist = {}, histPresent = {}, vsDelta = [];
  let repeats = 0, skips = 0, prev = null, counted = 0, beforeNative = 0;
  const lastRaf = rafTs.get(base + WARM + n - 1);
  for (const [vs, exp, ds, se, c] of log.frames) {
    /* Skip warm-up and the native frames after the page stopped sending (they repeat the last counter). */
    if (vs - off > lastRaf + 1.5 * period) break;
    if (c < base + WARM || c >= base + WARM + n) { prev = c; continue; }
    const t = rafTs.get(c);
    if (t === undefined) continue;
    counted++;
    const d = (vs - off - t) / period;
    vsDelta.push(d);
    const k = Math.round(d);
    if (k < 0) beforeNative++;
    hist[k] = (hist[k] || 0) + 1;
    if (exp > 0) { const kp = Math.round((exp - off - t) / period); histPresent[kp] = (histPresent[kp] || 0) + 1; }
    if (prev !== null) { if (c === prev) repeats++; else if (c > prev + 1) skips++; }
    prev = c;
  }
  return {
    transport: name, nativeFrames: counted,
    vsyncsFromPageRafToNativeVsync: hist, vsyncsFromPageRafToNativeExpectedPresent: histPresent,
    rawDelta: st(vsDelta), nativeRepeatedCounter: repeats, nativeSkippedCounters: skips,
  };
}

/* ---- compositing / pacing ---- */
let hudOn = false;
function hudLoop(send) {
  const hud = $('hud'), spin = $('spin');
  let k = 0;
  function f(ts) {
    if (!hudOn) return;
    k++;
    if (send) send(k);
    let s = '';
    for (let i = 0; i < 18; i++) s += 'ALT ' + ((ts * 0.37 + i * 911) % 40000).toFixed(0).padStart(5, ' ') + '  SPD ' + ((k * 3 + i) % 500) + '\n';
    hud.textContent = s;
    spin.style.transform = 'rotate(' + (k * 2) + 'deg) scale(' + (1 + 0.2 * Math.sin(k / 20)) + ')';
    moveBar(k);
    requestAnimationFrame(f);
  }
  requestAnimationFrame(f);
}
function rafProbe(ms) {
  return new Promise((res) => {
    const iv = []; let last = 0; const end = now() + ms;
    function f(ts) { if (last) iv.push(ts - last); last = ts; if (now() < end) requestAnimationFrame(f); else res(iv); }
    requestAnimationFrame(f);
  });
}
function pacingStats(log) {
  const iv = [], swap = [];
  const fr = log.frames;
  for (let i = 1; i < fr.length; i++) iv.push(fr[i][0] - fr[i - 1][0]);
  for (const f of fr) swap.push(f[3] - f[2]);
  return {
    nativeFrames: fr.length, nativeVsyncIntervalMs: st(iv), nativeMissed: iv.filter((x) => x > period * 1.5).length,
    nativeDrawPlusSwapMs: st(swap), windowFrames: log.windowFrameMs.length, windowFrameTotalMs: st(log.windowFrameMs),
  };
}
async function runPacing(container) {
  B.setContainer(container);
  await sleep(1500);
  const out = { container };
  $('hud').style.display = 'block'; $('hud').textContent = 'HUD idle'; $('spin').style.display = 'block';
  status('Compositing: ' + container + ', page idle (5 s)');
  B.beginFrames(); await sleep(5000);
  out.idle = pacingStats(JSON.parse(B.endFrames()));
  status('Compositing: ' + container + ', page animating HUD (5 s)');
  hudOn = true; hudLoop();
  B.beginFrames();
  const iv = await rafProbe(5000);
  out.hud = pacingStats(JSON.parse(B.endFrames()));
  out.hud.pageRafIntervalMs = st(iv);
  out.hud.pageLongFrames = iv.filter((x) => x > period * 1.5).length;
  hudOn = false;
  await sleep(100);
  /* Same HUD plus a 64 KB packet per frame over the best available transport, as the game would. */
  const tn = T.sab.ok() ? 'sab' : T.wmp_ab.ok() ? 'wmp_ab' : 'jsi_b64';
  const u8 = makePacket(65536), dv = new DataView(u8.buffer), base = gseq; gseq += 100000;
  status('Compositing: ' + container + ', HUD + 64 KB packets over ' + tn + ' (5 s)');
  B.beginRun(tn, 65536);
  hudOn = true; hudLoop((k2) => { curSeq = base + k2; stamp(u8, dv, curSeq); T[tn].send(u8); });
  B.beginFrames();
  const iv2 = await rafProbe(5000);
  out.hudPackets = pacingStats(JSON.parse(B.endFrames()));
  out.hudPackets.transport = tn;
  out.hudPackets.pageRafIntervalMs = st(iv2);
  out.hudPackets.pageLongFrames = iv2.filter((x) => x > period * 1.5).length;
  hudOn = false;
  B.endRun();
  $('hud').style.display = 'none'; $('spin').style.display = 'none';
  return out;
}

/* ---- setup of the message channels ---- */
async function setupChannels() {
  if (window.nativeBridge) {
    window.nativeBridge.onmessage = (e) => {
      const t = now();
      if (typeof SharedArrayBuffer !== 'undefined' && e.data instanceof SharedArrayBuffer) {
        sabU8 = new Uint8Array(e.data); sabI32 = new Int32Array(e.data);
        R.sabReceived = true;
      } else if (e.data instanceof ArrayBuffer) onReplyBuffer('proxy_ab', e.data, t);
    };
  }
  window.addEventListener('message', (e) => {
    if (e.data === 'port' && e.ports && e.ports[0]) {
      port = e.ports[0];
      port.onmessage = (m) => { if (m.data instanceof ArrayBuffer) onReplyBuffer('port_ab', m.data, now()); };
    }
  });
  if (window.nativeBridge) window.nativeBridge.postMessage('hello');
  try {
    ws = new WebSocket('ws://127.0.0.1:' + R.localPort + '/ws');
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (m) => { if (m.data instanceof ArrayBuffer) onReplyBuffer('ws', m.data, now()); };
    ws.onerror = () => R.errors.push('websocket error');
  } catch (e) { R.errors.push('websocket: ' + e); }
  const end = now() + 3000;
  while (now() < end && !(port && ws && ws.readyState === 1 && (sabU8 || !R.info.features.WEB_MESSAGE_SHARED_ARRAY_BUFFER))) await sleep(50);
  R.channels = { listener: !!window.nativeBridge, port: !!port, ws: ws ? ws.readyState : -1, sab: !!sabU8 };
}

/* ---- results UI ---- */
function fmt(s, k) { return s ? s[k].toFixed(k === 'n' ? 0 : 2) : '–'; }
function renderTables() {
  let h = '<h2>Device</h2><div>' + [R.info.manufacturer, R.info.model, 'Android ' + R.info.release + ' (SDK ' + R.info.sdk + ')',
    'WebView ' + R.info.webviewVersion, R.info.glRenderer, R.info.refreshHz.toFixed(1) + ' Hz', 'crossOriginIsolated=' + R.crossOriginIsolated,
    'timer res ' + R.timerResMs + ' ms', 'clock rtt ' + R.clock.rtt + ' ms'].join(' · ') + '</div>';
  h += '<h2>Page → native, per-frame packet (ms: send p50/p90/max · latency p50/p90/max · lost/reordered/corrupt)</h2><table><tr><th>transport</th>';
  for (const s of SIZES) h += '<th>' + (s / 1024) + ' KB</th>';
  h += '</tr>';
  for (const name of Object.keys(T)) {
    h += '<tr><td>' + name + '</td>';
    for (const s of SIZES) {
      const r = R.sends.find((x) => x.transport === name && x.size === s);
      if (!r || r.unsupported) { h += '<td>unsupported</td>'; continue; }
      if (r.error) { h += '<td>' + r.error + '</td>'; continue; }
      h += '<td>' + fmt(r.sendMs, 'p50') + '/' + fmt(r.sendMs, 'p90') + '/' + fmt(r.sendMs, 'max') + ' · ' +
        fmt(r.latencyMs, 'p50') + '/' + fmt(r.latencyMs, 'p90') + '/' + fmt(r.latencyMs, 'max') + ' · ' +
        r.dropped + '/' + r.reordered + '/' + r.corrupt + '</td>';
    }
    h += '</tr>';
  }
  h += '</table><h2>Native → page, 1 KB reply (ms p50/p90/max)</h2><table><tr><th>channel</th><th>one-way</th><th>request→reply</th><th>got</th></tr>';
  for (const r of R.replies) {
    h += r.unsupported ? '<tr><td>' + r.channel + '</td><td colspan=3>unsupported</td></tr>'
      : '<tr><td>' + r.channel + '</td><td>' + fmt(r.oneWayMs, 'p50') + '/' + fmt(r.oneWayMs, 'p90') + '/' + fmt(r.oneWayMs, 'max') +
        '</td><td>' + fmt(r.roundTripMs, 'p50') + '/' + fmt(r.roundTripMs, 'p90') + '/' + fmt(r.roundTripMs, 'max') + '</td><td>' + r.received + '/' + r.sent + '</td></tr>';
  }
  h += '</table><h2>Frame alignment: vsyncs from page rAF (packet made) to the native vsync that drew it</h2><table><tr><th>transport</th><th>histogram {vsyncs: frames}</th><th>to expected present</th><th>repeat/skip</th></tr>';
  for (const a of R.align) {
    h += a.unsupported ? '<tr><td>' + a.transport + '</td><td colspan=3>unsupported</td></tr>'
      : '<tr><td>' + a.transport + '</td><td>' + JSON.stringify(a.vsyncsFromPageRafToNativeVsync) + '</td><td>' +
        JSON.stringify(a.vsyncsFromPageRafToNativeExpectedPresent) + '</td><td>' + a.nativeRepeatedCounter + '/' + a.nativeSkippedCounters + '</td></tr>';
  }
  h += '</table><h2>Compositing: native frame pacing (ms p50/p90/max, missed vsyncs) and window frames</h2><table><tr><th>container / page</th><th>native interval</th><th>missed</th><th>draw+swap</th><th>window frame</th><th>page rAF</th></tr>';
  for (const p of R.pacing) {
    for (const k of ['idle', 'hud', 'hudPackets']) {
      const x = p[k];
      if (!x) continue;
      h += '<tr><td>' + p.container + ' / ' + k + '</td><td>' + fmt(x.nativeVsyncIntervalMs, 'p50') + '/' + fmt(x.nativeVsyncIntervalMs, 'p90') + '/' + fmt(x.nativeVsyncIntervalMs, 'max') +
        '</td><td>' + x.nativeMissed + '/' + x.nativeFrames + '</td><td>' + fmt(x.nativeDrawPlusSwapMs, 'p50') + '/' + fmt(x.nativeDrawPlusSwapMs, 'p90') +
        '</td><td>' + x.windowFrames + ' fr, ' + fmt(x.windowFrameTotalMs, 'p50') + '/' + fmt(x.windowFrameTotalMs, 'p90') + '</td><td>' +
        (x.pageRafIntervalMs ? fmt(x.pageRafIntervalMs, 'p50') + '/' + fmt(x.pageRafIntervalMs, 'max') + ' (' + x.pageLongFrames + ' long)' : '–') + '</td></tr>';
    }
  }
  h += '</table><h2>Touch</h2><div>' + JSON.stringify(R.touch) + '</div>';
  if (R.errors.length) h += '<h2>Errors</h2><pre>' + R.errors.join('\n') + '</pre>';
  $('tables').innerHTML = h;
}
function upload() {
  $('up').textContent = 'sending…';
  B.upload($('host').value.trim(), JSON.stringify(R));
}
window.__uploaded = (m) => { $('up').textContent = m === 'ok' ? 'uploaded ✓' : 'upload failed: ' + m + ' (results are also saved on the device)'; };

/* ---- the sequence ---- */
async function main() {
  R.info = JSON.parse(B.info());
  R.localPort = R.info.localPort;
  ONLY = R.info.only ? R.info.only.split(',') : null;
  R.crossOriginIsolated = self.crossOriginIsolated === true;
  R.userAgent = navigator.userAgent;
  R.timerResMs = timerRes();
  const c = syncClock(); off = c.off; R.clock = { rtt: c.rtt };
  status('Measuring display period…');
  const iv = await rafProbe(1500);
  period = st(iv).p50; R.periodMs = period;
  await setupChannels();
  R.notes = B.notes();
  R.info = JSON.parse(B.info());

  status('Touch check');
  let pageDowns = 0;
  const pd = () => pageDowns++;
  window.addEventListener('pointerdown', pd);
  const nt0 = B.nativeTouches();
  B.touchTest();
  await sleep(600);
  window.removeEventListener('pointerdown', pd);
  R.touch = { injectedTaps: 1, pagePointerDowns: pageDowns, nativeViewTouches: B.nativeTouches() - nt0 };

  R.sends = [];
  const names = Object.keys(T).filter(want);
  let k = 0;
  for (const name of names) {
    for (const size of SIZES) {
      k++;
      status('Page → native ' + k + '/' + names.length * SIZES.length + ': ' + name + ' ' + size / 1024 + ' KB');
      try { R.sends.push(await runSend(name, size)); } catch (e) { R.sends.push({ transport: name, size, error: String(e) }); }
      const o2 = syncClock(); R.clock.driftMs = r3(o2.off - off); off = o2.off;
    }
  }
  R.replies = [];
  for (const ch of ['evaljs', 'proxy_ab', 'port_ab', 'ws', 'poll'].filter((c) => want('replies') || want(c))) {
    status('Native → page: ' + ch);
    try { R.replies.push(await runReply(ch)); } catch (e) { R.replies.push({ channel: ch, error: String(e) }); }
  }
  R.align = [];
  for (const name of ['wml_ab', 'wmp_ab', 'jsi_typed', 'sab'].filter((n) => want('align') || want(n))) {
    status('Frame alignment: ' + name);
    try { R.align.push(await runAlign(name)); } catch (e) { R.align.push({ transport: name, error: String(e) }); }
  }
  R.pacing = [];
  for (const cont of ['surface', 'texture'].filter(() => want('pacing'))) {
    try { R.pacing.push(await runPacing(cont)); } catch (e) { R.errors.push('pacing ' + cont + ': ' + e); }
  }
  B.setContainer('surface');
  R.finished = new Date().toISOString();
  status('DONE');
  $('host').value = R.info.macHost || '';
  $('done').style.display = 'block';
  try { renderTables(); } catch (e) { $('tables').textContent = 'render error ' + e; }
  $('send').onclick = upload;
  upload();
}
main().catch((e) => { R.errors.push('fatal: ' + e.stack); status('FAILED: ' + e); B.log('fatal ' + e.stack); try { upload(); } catch (_) { /* ignore */ } });
