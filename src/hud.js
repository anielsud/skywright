// Heads-up display (DOM + small canvases). The page's side: what it shows is worked out by the game (kern/readouts.h) and read from the link's packet; here the words, the elements and
// the drawing. toast(), center() and station() are told what to say by who calls them.
import { link } from './link.js';

// readouts.h's units: 0 metric, 1 road units (cars, unless metric: mph / km/h stay km/h), 2 imperial
const UNITS = [{ spdU: 'km/h', altU: 'm', vsU: 'm/s', tempU: '°C' }, { spdU: 'mph', altU: 'ft', vsU: 'fpm', tempU: '°F' }, { spdU: 'kt', altU: 'ft', vsU: 'fpm', tempU: '°F' }];
const MAP_BG = '#1d3b4a'; // where no tile is built yet (kern/minimap.h)
const RINGS = 12, FLAPS = [0, 10, 20, 35], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rad = Math.PI / 180;
// a number sent as whole tenths or hundredths, as toFixed wrote it (-0: it was under 0)
const fixed = (n, d) => (Object.is(n, -0) ? '-' : '') + (n / 10 ** d).toFixed(d);
// v turned by the quaternion x y z w (as three's applyQuaternion)
const turn = ([x, y, z], qx, qy, qz, qw) => { const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx]; };

export class HUD {
  // way: the link to the game (the tests give their own)
  constructor(root, way = link) {
    this.root = root; this.link = way; this.visible = true; this.code = -1; this.slowNo = this.midNo = this.sheetNo = 0; this.sheet = this.next = null;
    way.on('readouts.sheet', (...a) => this.piece(...a));
    root.innerHTML = `
      <canvas id="h-ladder" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none"></canvas>
      <div class="hud-tl">
        <div class="hud-big"><span id="h-spd">0</span><small id="h-spdu">kt</small></div>
        <div class="hud-row"><label>ALT</label><span id="h-alt">0</span><small id="h-altu">ft</small></div>
        <div class="hud-row"><label>V/S</label><span id="h-vs">0</span><small id="h-vsu">fpm</small></div>
        <div class="hud-row"><label>HDG</label><span id="h-hdg">000</span>°</div>
        <div class="hud-row" id="h-machrow" style="display:none"><label>MACH</label><span id="h-mach">0.00</span></div>
        <div class="hud-row" id="h-skinrow" style="display:none"><label>SKIN</label><span id="h-skin">0</span><small id="h-skinu">°C</small></div>
        <canvas id="h-adi" width="120" height="120"></canvas>
      </div>
      <div class="hud-tc"><div id="h-mission"></div><div id="h-station"></div><div id="h-toasts"></div></div>
      <div class="hud-tr">
        <div class="hud-btns"><button id="h-cam" title="Camera (C)">🎥</button><button id="h-bug" title="Report a problem here (F8): a picture and where you are">🐞</button><button id="h-pause" title="Pause (Esc)">❚❚</button></div>
        <canvas id="h-map" width="180" height="180"></canvas>
      </div>
      <div class="hud-bc">
        <span class="lamp" id="l-gear">GEAR</span><span class="lamp" id="l-flaps">FLAPS 0</span><span class="lamp" id="l-brake">BRAKE</span>
        <span class="lamp" id="l-smoke">SMOKE</span><span class="lamp warn" id="l-stall">STALL</span><span class="lamp" id="l-ab">AFTERBURNER</span><span class="lamp" id="l-mach" style="display:none">SUPERSONIC</span><span class="lamp" id="l-g">1.0 G</span>
      </div>
      <div class="hud-ctl" id="h-ctl">
        <div class="ctl-thr"><b id="c-thr-v">0%</b><div class="ctl-thr-bar"><div id="c-thr"></div></div><small id="c-thr-l">THR</small><kbd>⇧ / Ctrl</kbd></div>
        <div class="ctl-stick-col"><div class="ctl-stick"><i></i><div id="c-stick"></div></div><div class="ctl-rud"><i></i><div id="c-rud"></div></div><kbd>W A S D · Q E</kbd></div>
      </div>
      <div id="h-arrow"><div></div></div>
      <div id="h-center"></div>
      <div id="fps-meter" style="display:none"></div>`;
    this.$ = (id) => root.querySelector('#' + id);
    this.adi = this.$('h-adi').getContext('2d'); this.map = this.$('h-map').getContext('2d');
    this.toasts = this.$('h-toasts');
    this.mapRange = 5000;
    this.$('h-map').addEventListener('click', () => { this.mapRange = this.mapRange === 5000 ? 12000 : this.mapRange === 12000 ? 2000 : 5000; });
  }
  toast(text, kind = '') {
    this.onMessage?.('toast', text);
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text;
    this.toasts.prepend(d);
    while (this.toasts.children.length > 3) this.toasts.lastChild.remove();
    setTimeout(() => d.classList.add('fade'), 2600); setTimeout(() => d.remove(), 3400);
  }
  // the cockpit seat just switched to ("Captain", "Nose gunner"): a small label for a moment
  station(name) {
    const e = this.$('h-station'); if (!name) { e.classList.remove('show'); return; }
    e.textContent = '🎥 ' + name; e.classList.add('show'); clearTimeout(this.stT); this.stT = setTimeout(() => e.classList.remove('show'), 1800);
  }
  // Touch layout: the status lamps sit at the top (the bottom belongs to the touch controls). Put them in the same
  // top-centre column as the mission line and toasts, so toasts stack below the lamps instead of on top of them.
  setTouch(on) {
    const bc = this.root.querySelector('.hud-bc'), tc = this.root.querySelector('.hud-tc');
    if (on) tc.insertBefore(bc, this.toasts); else this.root.insertBefore(bc, tc.nextSibling);
  }
  center(text, ms = 1800) { this.onMessage?.('center', text); const c = this.$('h-center'); c.textContent = text; c.classList.add('show'); clearTimeout(this.ct); this.ct = setTimeout(() => c.classList.remove('show'), ms); }
  show(on) {
    const was = this.visible; this.visible = on; this.root.style.display = on ? '' : 'none';
    const to = this.link.set.readouts; if (to) { to.hidden = +!on; if (on && !was) this.link.frame(); } // (back on: told at once, so the next frame's numbers are fresh)
  }

  // once a frame, after link.frame(): what has come is drawn
  draw() {
    const R = this.link.P.readouts, to = this.link.set.readouts; if (!R) return;
    to.pieces = +!this.link.lends; to.hidden = +!this.visible;
    this.takeSheet(R); this.tags(R);
    if (!this.visible) return;
    // Not every frame (#469: the numbers, lamps and the map 10 times a second, the attitude ball, the stick and the
    // target arrow 20; the rocket's pitch ladder, drawn over the moving view, every frame)
    const slow = R.slowNo !== this.slowNo, mid = R.midNo !== this.midNo; this.slowNo = R.slowNo; this.midNo = R.midNo;
    if (slow) this.numbers(R);
    this.drawLadder(R);
    if (slow || mid) { this.drawADI(R); this.updateControls(R); this.arrowTo(R); }
    if (slow) this.drawMap(R);
  }
  units(code) {
    if (code === this.code) return; this.code = code; const U = UNITS[code]; this.altUnit = this.vsUnit = null;
    this.$('h-spdu').textContent = U.spdU; this.$('h-altu').textContent = U.altU; this.$('h-vsu').textContent = U.vsU; this.$('h-skinu').textContent = U.tempU;
  }
  numbers(R) {
    this.units(R.units); const U = UNITS[R.units];
    this.$('h-spd').textContent = R.spd;
    this.$('h-alt').textContent = !R.high ? R.alt + (R.aglOn ? `  (${R.agl} AGL)` : '') : fixed(R.alt, R.altDec);
    this.$('h-vs').textContent = R.vs;
    const au = R.high ? (U.altU === 'm' ? 'km' : 'mi') : U.altU, vu = R.fast ? 'ft/s' : U.vsU;
    if (au !== this.altUnit) { this.altUnit = au; this.$('h-altu').textContent = au; }
    if (vu !== this.vsUnit) { this.vsUnit = vu; this.$('h-vsu').textContent = vu; }
    this.$('h-hdg').textContent = String(R.hdg).padStart(3, '0');
    // Mach number and skin temperature (shown once they get interesting)
    this.$('h-machrow').style.display = R.machOn ? '' : 'none';
    if (R.machOn) { const m = this.$('h-mach'); m.textContent = fixed(R.mach, 2); m.style.color = ['', '#ffd400', '#cfe8ff'][R.machHue]; }
    this.$('h-skinrow').style.display = R.skinOn ? '' : 'none';
    if (R.skinOn) { const t = this.$('h-skin'); t.textContent = R.skin; t.style.color = ['', '#fff4d6', '#ff9a3d', '#ff5a3d'][R.skinHue]; }
    const lit = R.lit, shown = R.shown;
    const L = (id, bit, txt) => { const e = this.$(id); e.classList.toggle('on', !!(lit & bit)); if (txt) e.textContent = txt; };
    const only = (id, bit) => { this.$(id).style.display = shown & bit ? '' : 'none'; };
    L('l-gear', 1, ['GEAR DOWN', 'GEAR UP', 'GEAR ···', 'FIXED GEAR'][R.gear]);
    only('l-gear', 1); // (a car's, bike's or boat's wheels aren't landing gear)
    L('l-flaps', 2, `FLAPS ${FLAPS[R.flaps]}°`); only('l-flaps', 2);
    L('l-brake', 4);
    only('l-smoke', 4); L('l-smoke', 8);
    only('l-stall', 8);
    only('l-ab', 16); L('l-ab', 16, R.rocketLit ? `ROCKET ${fixed(R.burn, 0)}s` : 'AFTERBURNER');
    only('l-mach', 32); L('l-mach', 32);
    const ge = this.$('l-g'); ge.textContent = `${fixed(R.g, 1)} G`; ge.classList.toggle('warn', !!R.gWarn);
    this.$('h-mission').textContent = this.missionLine(R);
  }
  missionLine(R) {
    if (R.mission === 1) return R.mDone ? `Finished! ${fixed(R.mTime, 1)} s` : `Ring ${R.mIdx + 1}/${RINGS} · ${fixed(R.mTime, 1)} s`;
    if (R.mission !== 2) return '';
    return R.mDone ? `Score: ${R.mScore}` : R.mDown ? `Touchdown ${fixed(R.mVs, 1)} m/s — now stop!` : `Land on runway ${String.fromCharCode(...R.rwy.filter((c) => c))} · aim for the big white blocks`;
  }
  // arrow to target
  arrowTo(R) {
    const arrow = this.$('h-arrow');
    arrow.style.display = R.arrow ? '' : 'none';
    if (R.arrow) arrow.style.transform = `translate(-50%,-50%) rotate(${R.angle}rad)`;
  }
  // name tags over the other pilots (remote.js made them): where the game says they stand on the screen
  tags(R) {
    const root = document.getElementById('mp-labels'); if (!root) return; const T = R.tags, n = R.nTags;
    for (const el of root.children) {
      let o = -1; for (let i = 0; i < n; i++) if (String(T[i * 5]) === el.dataset.id) o = i * 5;
      if (o < 0) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.transform = `translate(${T[o + 1] * innerWidth}px, ${T[o + 2] * innerHeight}px) translate(-50%, -100%)`;
      el.querySelector('small').textContent = T[o + 3] === 0 ? ` ${T[o + 4]} m` : ` ${fixed(T[o + 4], 1)} ${T[o + 3] === 1 ? 'km' : 'nm'}`;
    }
  }
  // What the pilot is commanding right now (keyboard / gamepad players have no on-screen stick or throttle).
  // Hidden by CSS while the touch controls are showing, since those already show it.
  updateControls(R) {
    const t = R.thr, P = 26; // stick travel in px
    const v = R.thrShows === 2 ? 'REV' : R.thrShows === 1 ? 'MAX' : `${R.thrPct}%`;
    if (v !== this.ctlV) { this.ctlV = v; this.$('c-thr-v').textContent = v; this.$('c-thr').style.height = `${t * 100}%`; }
    const lbl = ['LIFT', 'GAS', 'THR'][R.thrName];
    if (lbl !== this.ctlL) {
      this.ctlL = lbl; this.$('c-thr-l').textContent = lbl;
      const [kt, ks] = this.root.querySelectorAll('#h-ctl kbd'); // cars: W gas, S brake/reverse, A D steer, Space handbrake
      kt.textContent = R.drives ? 'W / S' : '⇧ / Ctrl'; ks.textContent = R.drives === 1 ? 'A D · Space' : R.drives === 2 ? 'A D' : 'W A S D · Q E';
    }
    this.$('c-stick').style.transform = `translate(${R.stickX * P}px, ${R.stickY * P}px)`;
    this.$('c-rud').style.transform = `translateX(${R.rudder * 34}px)`;
  }
  drawADI(R) {
    const g = this.adi, S = 120, c = S / 2, pitch = R.pitch, bank = R.bank;
    if (Math.abs(pitch - (this.adiP ?? 9)) < 0.002 && Math.abs(bank - (this.adiB ?? 9)) < 0.004) return; // (the ball as it's drawn: under a quarter of a pixel's change, #469)
    this.adiP = pitch; this.adiB = bank;
    g.clearRect(0, 0, S, S);
    g.save(); g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.clip();
    g.translate(c, c); g.rotate(-bank);
    const off = pitch * 120;
    g.fillStyle = '#3c7dd9'; g.fillRect(-S, -S * 2 + off, S * 2, S * 2);
    g.fillStyle = '#8a5a2b'; g.fillRect(-S, off, S * 2, S * 2);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-S, off); g.lineTo(S, off); g.stroke();
    g.lineWidth = 1; g.font = '9px sans-serif'; g.fillStyle = '#fff';
    for (let d = -40; d <= 40; d += 10) { if (!d) continue; const y = off - d * rad * 120; const w = d % 20 ? 10 : 20; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); }
    g.restore();
    g.strokeStyle = '#ffcc00'; g.lineWidth = 3; g.beginPath(); g.moveTo(c - 30, c); g.lineTo(c - 10, c); g.lineTo(c, c + 6); g.lineTo(c + 10, c); g.lineTo(c + 30, c); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.stroke();
  }
  // Rocket mode: a frame of reference drawn over the view, all of it fixed to the world and projected through the camera
  // (a rocket climbing sees only sky, so without it a turn looks like nothing happened once the camera has swung round
  // behind it): a pitch ladder every 10° with the horizon, the straight-up point (UP star), the flight-path marker
  // (where you are going) and the nose cross (where you are pointing).
  drawLadder(R) {
    // only in the views that fly the rocket (chase and cockpit); the orbit, tower and fly-by cameras are for watching
    const cv = this.$('h-ladder'), on = !!R.ladder, inside = !!R.inside; // (inside: the cockpit view (just the horizon, UP and the flight path over the cabin))
    if (on !== this.ladderOn) { this.ladderOn = on; cv.style.display = on ? '' : 'none'; }
    if (!on) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const [qx, qy, qz, qw] = R.camQ, e = R.proj, cf = turn([0, 0, -1], qx, qy, qz, qw);
    // a world direction -> screen px, or null when it is behind the camera (from the camera: where it stands drops out)
    const P = ([dx, dy, dz]) => { if (dx * cf[0] + dy * cf[1] + dz * cf[2] < 0.05) return null; const [x, y, z] = turn([dx * 1000, dy * 1000, dz * 1000], -qx, -qy, -qz, qw), w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); return [((e[0] * x + e[4] * y + e[8] * z + e[12]) * w + 1) * W / 2, (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) * w) * H / 2]; };
    const dir = (el, az) => [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
    const line = (pts, dash) => { // a polyline, drawn twice (dark halo, then bright) so it reads on cloud and on sky
      for (const [w, c] of [[4, 'rgba(0,0,0,0.45)'], [2, this.ladderCol]]) {
        g.setLineDash(dash ? [7, 5] : []); g.lineWidth = w; g.strokeStyle = c; g.beginPath(); let pen = false;
        for (const p of pts) { if (!p) { pen = false; continue; } if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); pen = true; }
        g.stroke();
      }
      g.setLineDash([]);
    };
    const text = (s, p, align) => { g.textAlign = align; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(s, p[0], p[1]); g.fillStyle = this.ladderCol; g.fillText(s, p[0], p[1]); };
    this.ladderCol = '#8dffb0'; g.font = 'bold 13px system-ui, sans-serif'; g.textBaseline = 'middle';
    const az = Math.atan2(cf[0], -cf[2]), D = rad;
    // horizon: a long line all the way round (in pieces, so it bends with the lens)
    const hz = []; for (let a = -90; a <= 90; a += 6) hz.push(P(dir(0, az + a * D)));
    line(hz, false);
    // rungs every 10° (dashed below the horizon), centred on where the camera looks, with a gap in the middle
    for (let el = -80; el <= 80 && !inside; el += 10) {
      if (!el) continue;
      const e = el * D, wHalf = 9 * D / Math.max(0.2, Math.cos(e)), gap = 3 * D / Math.max(0.2, Math.cos(e));
      for (const s of [-1, 1]) {
        const a = P(dir(e, az + s * gap)), b = P(dir(e, az + s * wHalf));
        if (!a || !b) continue;
        const tip = P(dir(e - Math.sign(el) * 1.2 * D, az + s * wHalf)); // little end ticks point at the horizon
        line([a, b, tip], el < 0);
        if (s > 0) text(String(Math.abs(el)), [b[0] + 8, b[1]], 'left'); else text(String(Math.abs(el)), [b[0] - 8, b[1]], 'right');
      }
    }
    // straight up: a star with UP under it
    const up = P([0, 1, 0]);
    if (up) { g.save(); g.translate(up[0], up[1]); for (const [w, c] of [[4, 'rgba(0,0,0,0.45)'], [2, '#ffd400']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let k = 0; k <= 10; k++) { const r = k % 2 ? 6 : 14, a = (k / 10) * Math.PI * 2 - Math.PI / 2; if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); } g.restore(); this.ladderCol = '#ffd400'; text('UP', [up[0], up[1] + 24], 'center'); this.ladderCol = '#8dffb0'; }
    // flight-path marker: a circle with wings and a fin, where the rocket is actually going
    const [vx, vy, vz] = R.vel, v2 = vx * vx + vy * vy + vz * vz;
    if (v2 > 25) {
      const s = 1 / Math.sqrt(v2), fp = P([vx * s, vy * s, vz * s]);
      if (fp) { const [x, y] = fp; for (const [w, c] of [[4, 'rgba(0,0,0,0.5)'], [2, '#8dffb0']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.moveTo(x - 8, y); g.lineTo(x - 20, y); g.moveTo(x + 8, y); g.lineTo(x + 20, y); g.moveTo(x, y - 8); g.lineTo(x, y - 15); g.stroke(); } }
    }
    // nose cross: where the nose points (steer this onto the UP star to go straight up)
    const nz = !inside && P(R.fwd);
    if (nz) { const [x, y] = nz; for (const [w, c] of [[5, 'rgba(0,0,0,0.5)'], [2.5, '#ffd400']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(x - 12, y); g.lineTo(x - 4, y); g.moveTo(x + 4, y); g.lineTo(x + 12, y); g.moveTo(x, y - 12); g.lineTo(x, y - 4); g.moveTo(x, y + 4); g.lineTo(x, y + 12); g.stroke(); } }
  }
  // the minimap's sheet: where the game and the page are in one, read where it lies and only what's new put in the canvas
  takeSheet(R) {
    if (R.sheetNo === this.sheetNo) return; this.sheetNo = R.sheetNo; const img = this.link.borrow('sheet'); if (!img) return; const n = R.side;
    if (this.sheet?.c.width !== n) this.sheet = this.canvas(n); const [x, y, w, h] = R.news;
    this.sheet.g.putImageData(img, 0, 0, x, y, w, h); Object.assign(this.sheet, { x0: R.x0, z0: R.z0, span: R.span });
  }
  // .. and where they aren't, sent a piece at a time (readouts.sheet). One that has moved is put together aside, and shown once it's whole
  piece(gen, x, y, w, h, side, x0, z0, span, last, bytes) {
    let to = this.sheet?.gen === gen ? this.sheet : this.next?.gen === gen ? this.next : null;
    if (!to) to = this.next = Object.assign(this.canvas(side), { gen, x0, z0, span });
    to.g.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.length), w, h), x, y);
    if (last && to === this.next) { this.sheet = to; this.next = null; }
  }
  canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return { c, g: c.getContext('2d') }; }
  drawMap(P) {
    const g = this.map, S = 180, R = this.mapRange, V = this.sheet, px = P.x, pz = P.z;
    g.save(); g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = MAP_BG; g.fillRect(0, 0, S, S);
    g.imageSmoothingEnabled = true;
    // the tiles around the plane, drawn whole at their place on the map (not a source crop: browsers differ on crops
    // that run off the image's edge)
    const k = S / (R * 2); if (V) g.drawImage(V.c, S / 2 + (V.x0 - px) * k, S / 2 + (V.z0 - pz) * k, V.span * k, V.span * k);
    const toMap = (x, z) => [S / 2 + ((x - px) / (R * 2)) * S, S / 2 + ((z - pz) / (R * 2)) * S];
    for (let i = 0; i < P.nRings; i++) {
      const [x, y] = toMap(P.rings[i * 3], P.rings[i * 3 + 1]), next = i === P.ringAt; g.fillStyle = P.rings[i * 3 + 2] ? 'rgba(80,255,120,0.6)' : next ? '#ffb020' : 'rgba(255,176,32,0.5)'; g.beginPath(); g.arc(x, y, next ? 5 : 3, 0, 7); g.fill();
    }
    for (let i = 0; i < P.nOthers; i++) { // multiplayer: other pilots, clamped to the rim when out of range
      const [ox, oz, hdg, color] = P.others.subarray(i * 4, i * 4 + 4); let [x, y] = toMap(ox, oz); const dx = x - S / 2, dy = y - S / 2, d = Math.hypot(dx, dy), rim = S / 2 - 10;
      if (d > rim) { x = S / 2 + (dx / d) * rim; y = S / 2 + (dy / d) * rim; }
      g.save(); g.translate(x, y); g.rotate(hdg); g.fillStyle = '#' + color.toString(16).padStart(6, '0'); g.strokeStyle = '#000'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    g.translate(S / 2, S / 2);
    g.rotate(P.heading);
    g.fillStyle = '#ffd400'; g.strokeStyle = '#000'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 4); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText('N', S / 2, 16);
  }
}
