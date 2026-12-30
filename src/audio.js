// The page's side of all that sounds. The samples are made by kern/speaker.cpp: on the website in the page's audio thread (speakerWorklet.js), in the app in a thread of its own, straight from the game's C++
// (tools/native/app/speakerHost.cpp: only what the page itself has to say goes there from here). What a flight sounds like (which loops play, how loud, at what pitch, how far off, which one-shots fire) is worked out
// by the game (kern/sound.h) and comes over the border (link.js): a row of numbers each frame (kern/soundRow.h), one-shots as events. Decided here: the page's own sounds (menus, the hangar's foley), the music, the volumes.
import { CLIPS, OWN_CLIPS, PLAYS } from './soundClips.js';
// Mixer channels the player can set (0..1 each). Sliders are perceptual: see dbGain.
export const MIX_DEFAULTS = { master: 0.75, engines: 0.9, world: 0.85, fx: 0.9, music: 0.75 };
export const OLD_MIX_DEFAULTS = { master: 0.7, engines: 0.7, world: 0.8, fx: 0.8, music: 0.6 }; // 1.6.1: channels too low, stacked with master
// Slider position -> gain. 0 is silent; otherwise -45 dB at the bottom of the travel up to 0 dB at the top,
// so every step sounds like the same change and the lowest steps are genuinely quiet.
export const dbGain = (v) => (v <= 0.001 ? 0 : 10 ** ((-45 * (1 - v)) / 20));
const HEADROOM = 0.3, BUFFER = 0.06; // (BUFFER: s of sound made ahead: a frame that is late, or a busy processor, isn't heard)
const MUSIC = { hangar: 0.6, cruise: 0.7, mission: 1.3 }; // weighted avg at music 100%: hangar ≈-35, cruise ≈-38 (under the engine), mission ≈-33 dB
// workshop foley (hangar building) levels, and the made sound each falls back to while clips load
const WS = { place: 0.48, clunk: 0.37, ratchet: 0.29, tick: 0.25, spray: 0.72, select: 0.25, toolbox: 0.35, button: 0.22, room: 0.23 }; // peaks (weighted, 100%): place ≈-29, remove ≈-28, paint/rotate/flip ≈-31, select/undo ≈-32, ticks ≈-36; room tone ≈-47 avg
const WS_FALLBACK = { place: 'clank', remove: 'clank', paint: 'pop', select: 'click', rotate: 'click', move: 'click', flip: 'click', undo: 'click', redo: 'click', load: 'clank', save: 'clank' };
const DUCK = 6; // how far the music dips under a voice (dB; under a crash: the game says)
const TRACKS = [null, 'cruise', 'mission'];
const FILTERS = ['lowpass', 'highpass', 'bandpass'], NOISES = ['white', 'brown', 'crackle'], WAVES = ['sine', 'triangle', 'square', 'sawtooth'];
const TELLS = ['shot', 'burst', 'tone', 'sweep', 'place', 'building', 'duck', 'say', 'ui', 'start', 'stop', 'boom', 'far']; // (border/sound.h SOUND_TELLS: a message's kind is its place there, from 1)
const FRAME = 0, SHOT = 1, BURST = 2, TONE = 3, MIX = 20, QUIET = 21, FLIGHT = 22, OVER = 23, BED = 24, SPACE = 25; // (kern/speaker.cpp Post)
export const NAMES = [...CLIPS, ...Array(OWN_CLIPS.at - CLIPS.length).fill(''), ...OWN_CLIPS.names]; // (every recording by its number there)
const NO = new Map(); NAMES.forEach((n, i) => { if (n && !NO.has(n)) NO.set(n, i); });

// the website's speaker: a node whose thread makes the samples
class Worklet {
  constructor(ctx, out) { this.queue = []; this.node = null; this.ready = this.open(ctx, out).catch((e) => console.warn('no sound:', e)); }
  async open(ctx, out) {
    const [{ WASM }] = await Promise.all([import('../vendor/kern/speaker.js'), ctx.audioWorklet.addModule(new URL('./speakerWorklet.js', import.meta.url))]), s = atob(WASM), code = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) code[i] = s.charCodeAt(i);
    this.node = new AudioWorkletNode(ctx, 'speaker', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { code, seed: (Math.random() * 4294967296) >>> 0 } }); this.node.connect(out);
    this.node.port.onmessage = ({ data }) => { this.said = data; this.asked?.(data); }; for (const [m, t] of this.queue) this.node.port.postMessage(m, t); this.queue = null;
  }
  send(m, t = []) { if (this.node) this.node.port.postMessage(m, t); else this.queue?.push([m, t]); }
  tell(...m) { this.send(Float32Array.from(m)); }
  row(a) { const m = new Float32Array(a.length + 1); m[0] = FRAME; m.set(a, 1); this.send(m, [m.buffer]); }
  // a recording: 16 bits a sample is all it has
  clip(numbers, buffer) { const x = buffer.getChannelData(0), p = new Int16Array(x.length); for (let i = 0; i < x.length; i++) p[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))); this.send({ clip: numbers, p }, [p.buffer]); }
  ask() { return new Promise((f) => { this.asked = f; this.send({ ask: 1 }); }); } // (the tests': what it plays)
}
// the app's: what the page has to say, handed to the C++
class Native {
  constructor(bridge) { this.bridge = bridge; bridge.soundOpen(NAMES.join(' ')); }
  tell(...m) { this.bridge.sound(m); } row() { /* it has them already */ }
  loaded() { return this.bridge.soundReady(); }
}

export class Audio {
  constructor(bridge = globalThis.copied) { this.ctx = null; this.out = null; this.bridge = bridge?.soundOpen ? bridge : null; this.mix = { ...MIX_DEFAULTS }; this.space = null; this.buffers = {}; this.link = null; this.flight = 0; this.flights = 0; this.hushes = 0; this.step = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: BUFFER, sampleRate: 48000 })); // (the recordings' own rate)
    this.master = this.gain(1); this.master.connect(ctx.destination); this.musBus = this.gain(1); this.musDuck = this.gain(1); this.musBus.connect(this.musDuck); this.musDuck.connect(this.master); // musDuck: dips under voices and big crashes
    this.out = this.bridge ? new Native(this.bridge) : new Worklet(ctx, this.master); this.applyMix(0); this.setSpace('hangar'); if (this.flight) this.out.tell(FLIGHT, this.running ? 1 : 0); this.loadSamples();
  }
  // Fetch + decode the recorded clips. Until each arrives, what it is for is silent (or, for some one-shots, made up: kern/sound.h)
  async loadSamples(base = 'assets/sfx/') {
    this.samplesLoading = true; // (main.js holds the palette's part pictures until this is done: see drawPartThumbs)
    const all = [...new Set(NAMES.filter(Boolean))], came = (n) => { this.buffers[n] = true; };
    try {
      if (this.bridge) { while (!this.out.loaded()) await new Promise((f) => setTimeout(f, 200)); all.forEach(came); }
      else {
        const todo = [...all], one = async () => { for (let n; (n = todo.shift());) try { const b = await this.ctx.decodeAudioData(await (await fetch(`${base}${n}.ogg`)).arrayBuffer()); this.out.clip(NAMES.flatMap((m, i) => (m === n ? [i] : [])), b); came(n); } catch { /* offline, or a browser that can't read Opus */ } };
        await Promise.all(Array.from({ length: 6 }, one)); // (a few at a time: their samples as numbers take ten times the room they end up in)
      }
      if (this.roomOn) this.roomTone(true); // the hangar opened before its room tone had loaded
    } finally { this.samplesLoading = false; }
  }
  has(name) { return !!this.buffers[name]; }
  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  // every ramped parameter heads for v; the target is kept on the param (param.goal): what was asked for, readable at once
  set(param, v, t = 0.06) { if (Number.isFinite(v)) { param.setTargetAtTime(v, this.ctx.currentTime, t); param.goal = v; } }

  // ---------- what the page plays itself ----------
  shot(name, { gain = 1, rate = 1, delay = 0 } = {}) { if (!this.has(name) || !this.ctx) return false; if (Number.isFinite(gain * rate * delay)) this.out.tell(SHOT, NO.get(name), gain, rate, delay, 0); return true; }
  burst(noise, filter, f, Q, peak, dur, delay = 0, fEnd = 0) { this.out.tell(BURST, NOISES.indexOf(noise), FILTERS.indexOf(filter), f, Q, peak, dur, delay, fEnd, 0); }
  tone(type, f0, f1, peak, dur, delay = 0) { this.out.tell(TONE, WAVES.indexOf(type), f0, f1, peak, dur, delay, 0); }
  // a loop of the page's own: the hangar's room (0), the wind tunnel's wind (1)
  bedGain(name, v, t = 0.3, rate = 1) { if (!this.has(name)) return false; this.out.tell(BED, NO.get(name), v, t, rate, name === 'amb_hangar' ? 0 : 1); return true; }
  setSpace(kind) { if (!this.ctx || this.space === kind) return; this.space = kind; this.out.tell(SPACE, 4); } // (the hangar's echo; a flight's comes with its numbers)
  setMix(mix) { Object.assign(this.mix, mix); this.applyMix(); }
  applyMix(t = 0.05) {
    if (!this.ctx) return; const m = this.mix, g = (k) => dbGain(m[k] ?? MIX_DEFAULTS[k]), at = (p, v) => (t ? this.set(p, v, t) : (p.value = p.goal = v));
    this.out.tell(MIX, g('master') * HEADROOM, g('engines'), g('world'), g('fx') * 2.5); at(this.musBus.gain, g('music') * 2 * g('master') * HEADROOM); // trims from loudness measurements
  }

  // ---------- the border: what the game worked out, on to what sounds ----------
  // once the link is open
  attach(link) {
    this.link = link; const mine = (of) => (of === this.flight || of === -1) && this.ctx; /* (-1: in no flight, as a player joining while you're in the hangar) */
    TELLS.forEach((what, i) => link.on(`sound.${what}`, (of, ...a) => {
      if (!mine(of)) return; if (what === 'duck') { this.duck(...a); return; } if (what === 'ui') { if (this.ctx.state !== 'suspended') this.play(PLAYS[a[0]], a[1]); return; }
      if (what === 'say') { if (this.callouts === false || !this.has(CLIPS[a[0]])) return; this.duck(DUCK, 1.4); } if (this.bridge) return; /* (the C++ has told it itself) */
      if (this.ctx.state === 'suspended' && what !== 'start' && what !== 'stop') return; /* (with the audio held back they would only pile up, to go off all at once) */ this.out.tell(i + 1, ...a);
    }));
    link.set.sound.hush = this.hushes;
  }
  // a new flight (its engines running already, or off: on the runway or the water) -> its number, which is all that's listened to from now
  newFlight(running, no = ++this.flights) { this.endFlight(); this.flight = no; this.space = null; this.running = running; if (!this.bridge) this.out?.tell(FLIGHT, running ? 1 : 0); return this.flight; }
  // the flight is over: nothing of it sounds any more, and nothing more of it is taken
  endFlight() { if (this.flight && !this.bridge) this.out?.tell(OVER); this.flight = 0; }
  // once a frame of the page's, before it crosses: what the game wants to know
  tell() {
    const L = this.link; if (!L) return; const set = L.set.sound; set.on = this.ctx ? 1 : 0; set.calls = this.callouts !== false ? 1 : 0; // (calls: the voice in the cockpit is wanted)
    if (this.ctx && !this.full) { let all = true; for (let w = 0; w * 24 < CLIPS.length; w++) set.has[w] = CLIPS.slice(w * 24, w * 24 + 24).reduce((m, n, k) => { if (!n || this.has(n)) return m | (1 << k); all = false; return m; }, 0); this.full = all; }
  }
  // and after: its events have played; the newest numbers go on. Of another flight, from before a silence, or had already: not taken
  frame() {
    const N = this.link?.P.sound; if (!N || !this.ctx || !this.flight || N.of !== this.flight || N.hush !== this.hushes || N.step === this.step) return; this.step = N.step;
    this.setTrack(TRACKS[N.music], TRACKS[N.music] ? MUSIC[TRACKS[N.music]] : 0, TRACKS[N.music] ? 4 : 2.5); if (this.bridge || this.ctx.state === 'suspended') return;
    const e = N.ear, z = N.near; /* (a row's first and last: kern/soundRow.h) */ this.out.row(new Float32Array(e.buffer, e.byteOffset, (z.byteOffset - e.byteOffset) / 4 + z.length));
  }
  // all the loops fall silent (a pause, a report's picture). What the game worked out before it heard of it is not taken (hush)
  silence() { this.hushes++; if (this.link) this.link.set.sound.hush = this.hushes; this.out?.tell(QUIET); }

  // the menus' blips and the hangar's foley (and, asked for by the game by name, the repairs' and a player joining)
  play(name) {
    if (!this.ctx) return;
    if (name in WS_FALLBACK) { if (this.workshop(name)) return; name = WS_FALLBACK[name]; }
    switch (name) {
      case 'click': this.tone('triangle', 1700, 1100, 0.07, 0.05); this.burst('white', 'highpass', 4000, 1, 0.05, 0.02); break;
      case 'clank': this.tone('triangle', 620 + Math.random() * 80, 600, 0.12, 0.6); this.tone('sine', 1500, 1450, 0.05, 0.7); this.tone('sine', 2310, 2300, 0.025, 0.5); this.burst('white', 'bandpass', 3000, 2, 0.12, 0.05); this.tone('sine', 90, 60, 0.25, 0.15); break;
      case 'feat': [523, 659, 784, 1047].forEach((f, k) => { this.tone('triangle', f, f, 0.16, k === 3 ? 0.9 : 0.22, k * 0.11); this.tone('sine', f * 2, f * 2, 0.05, k === 3 ? 0.7 : 0.18, k * 0.11); }); break; // (something achieved: page/feats.js)
      case 'step': this.tone('triangle', 659, 659, 0.13, 0.2); this.tone('triangle', 784, 784, 0.13, 0.35, 0.12); break; // (one more of a set)
      case 'pop': this.tone('sine', 400, 900, 0.1, 0.08); break;
    }
  }

  // ---------- workshop (hangar building) sounds ----------
  // Recorded tool foley for building actions, with several takes and random pitch so repeats never sound identical.
  // play('place'|'remove'|...) routes here; false (clips not loaded) lets play() fall back to the old synth blips.
  wsShot(base, n, gain, lo = 0.92, hi = 1.1, delay = 0) {
    this.wsLast ||= {};
    let i = 1 + Math.floor(Math.random() * n); if (n > 1 && i === this.wsLast[base]) i = (i % n) + 1; // never the same take twice running
    this.wsLast[base] = i;
    return this.shot(n > 1 ? `${base}_${i}` : base, { gain, rate: lo + Math.random() * (hi - lo), delay });
  }
  workshop(action) {
    switch (action) {
      case 'place': // impact-wrench "brrt" bolting the part on, then a little metal settle
        if (!this.wsShot('ws_place', 3, WS.place, 0.95, 1.12)) return false;
        this.wsShot('ws_select', 2, WS.select * 0.5, 0.7, 0.85, 0.12); return true;
      case 'remove': return this.wsShot('ws_clunk', 3, WS.clunk, 0.9, 1.12); // metal dropped on the concrete floor
      case 'paint': return this.wsShot('ws_spray', 2, WS.spray, 0.9, 1.15);
      case 'select': return this.wsShot('ws_select', 2, WS.select, 0.95, 1.15);
      case 'rotate': return this.wsShot('ws_ratchet', 2, WS.ratchet, 0.9, 1.15);
      case 'move': return this.wsShot('ws_tick', 2, WS.tick, 1.3, 1.6);
      case 'flip': if (!this.wsShot('ws_ratchet', 2, WS.ratchet, 1.15, 1.3)) return false; this.wsShot('ws_select', 2, WS.select * 0.6, 1.0, 1.1, 0.25); return true;
      case 'undo': return this.wsShot('ws_button', 1, WS.button, 0.8, 0.86);
      case 'redo': return this.wsShot('ws_button', 1, WS.button, 1.1, 1.18);
      case 'load': return this.wsShot('ws_toolbox', 1, WS.toolbox, 0.92, 1.08); // toolbox clatter as the plane rolls in
      case 'save': if (!this.wsShot('ws_button', 1, WS.button, 0.7, 0.75)) return false; this.wsShot('ws_clunk', 3, WS.clunk * 0.35, 1.3, 1.45, 0.06); return true;
    }
    return false;
  }
  // Repeating ticks while a slider is dragged or a move/turn button is held, rate-limited so a fast drag doesn't machine-gun.
  // v (0..1, optional) raises the pitch with the slider value.
  tick(kind = 'slide', v = 0.5) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, gap = kind === 'ratchet' ? 0.3 : 0.075;
    this.wsTick ||= {}; if (now - (this.wsTick[kind] || 0) < gap) return; this.wsTick[kind] = now;
    if (kind === 'ratchet') { if (!this.workshop('rotate')) this.play('click'); return; }
    if (!this.wsShot('ws_tick', 2, WS.tick * 0.8, 1.2 + v * 0.6, 1.3 + v * 0.6)) this.tone('triangle', 1500 + v * 800, 1100, 0.03, 0.03);
  }
  // quiet room tone under the hangar music: a big workshop with tools going far off ('world' channel)
  roomTone(on) { this.roomOn = on; if (this.ctx) this.bedGain('amb_hangar', on ? WS.room : 0, on ? 1.5 : 0.4); }

  // ---------- mix: music ducking ----------
  // Dip the music by `db` for `hold` seconds (voice callouts, big crashes), then bring it back smoothly. Overlapping ducks extend the hold.
  duck(db, hold) {
    if (!this.musDuck) return;
    const g = this.musDuck.gain, now = this.ctx.currentTime;
    const active = now < (this.duckEnd || 0);
    this.duckDb = active ? Math.max(this.duckDb, db) : db; this.duckEnd = Math.max(active ? this.duckEnd : 0, now + hold);
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else { g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); }
    g.setTargetAtTime(10 ** (-this.duckDb / 20), now, 0.06); // ~150 ms down
    g.setTargetAtTime(1, this.duckEnd, 0.35); // ~1 s back up
  }
  // ---------- music: streamed tracks (assets/music, Kevin MacLeod, CC BY 4.0), crossfaded by context ----------
  // Streamed through a media element rather than decoded: a decoded 3-minute track would take ~70 MB on a tablet.
  track(key) {
    this.trk ||= {};
    if (key in this.trk) return this.trk[key];
    const el = document.createElement('audio');
    if (!el.canPlayType('audio/ogg; codecs=opus')) return (this.trk[key] = null);
    el.src = `assets/music/${key}.ogg`; el.loop = true; el.preload = 'auto';
    const g = this.gain(0); this.ctx.createMediaElementSource(el).connect(g); g.connect(this.musBus);
    return (this.trk[key] = { el, g, on: false, level: 0 });
  }
  // fade `key` in to `level` and everything else out (key null: all out). false if the track can't play here.
  setTrack(key, level = 1, fade = 2.5) {
    if (!this.ctx) return false;
    for (const [k, t] of Object.entries(this.trk || {})) if (t && k !== key && t.on) {
      t.on = false; t.level = 0; this.set(t.g.gain, 0, fade / 3); clearTimeout(t.stop); t.stop = setTimeout(() => { if (!t.on) t.el.pause(); }, fade * 1000 + 600);
    }
    if (!key) return true;
    const t = this.track(key); if (!t) return false;
    if (!t.on) { t.on = true; clearTimeout(t.stop); t.el.play().catch(() => {}); }
    if (Math.abs(t.level - level) > 0.01) { t.level = level; this.set(t.g.gain, level, fade / 3); }
    return true;
  }
  // ---------- hangar music ----------
  music(on) { if (!this.ctx) return; this.roomTone(on); if (on) this.setSpace('hangar'); this.setTrack(on ? 'hangar' : null, MUSIC.hangar); }
}
