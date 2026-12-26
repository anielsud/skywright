// Fully synthesized audio (no sample files).
// 3D-positioned engines, location reverb, layered crashes, ambient beds and hangar music.
// Here are the Web Audio nodes only. What the flight sounds like (which loops play, how loud, at what pitch, how far off, what an engine does as it starts, which one-shots fire) is worked out
// by the game (kern/sound.h) and comes over the border (link.js): numbers each frame, one-shots as events. The page's own sounds (menus, the hangar's foley and music) are decided here.
import { isMotor, makeMotor, setMotor } from './motorSound.js';
import { WorldSound } from './worldsound.js';
import { CLIPS, PLAYS, SPACES, VOICES } from './soundClips.js';
// Mixer channels the player can set (0..1 each). Sliders are perceptual: see dbGain.
export const MIX_DEFAULTS = { master: 0.75, engines: 0.9, world: 0.85, fx: 0.9, music: 0.75 };
export const OLD_MIX_DEFAULTS = { master: 0.7, engines: 0.7, world: 0.8, fx: 0.8, music: 0.6 }; // 1.6.1: channels too low, stacked with master
// Slider position -> gain. 0 is silent; otherwise -45 dB at the bottom of the travel up to 0 dB at the top,
// so every step sounds like the same change and the lowest steps are genuinely quiet.
export const dbGain = (v) => (v <= 0.001 ? 0 : 10 ** ((-45 * (1 - v)) / 20));
const HEADROOM = 0.25;
// Recorded engine layers (assets/sfx, built by tools/sfx/process.py). Each engine blends an idle and a high-power loop by revs or spool and pitches them with it; 'cabin' layers replace the
// outside sound in the cockpit view. (The same clips as kern/engines.h ENG_REC, which has their rates and levels.)
export const SAMPLE_ENGINES = {
  piston: { idle: 'eng_piston_idle', high: 'eng_piston_high', cabin: 'eng_piston_cabin' },
  radial: { idle: 'eng_radial_idle', high: 'eng_radial_high' },
  turboprop: { idle: 'eng_turboprop_ext', high: 'eng_turboprop_ext', cabinIdle: 'eng_turboprop_idle', cabin: 'eng_turboprop_high' },
  jet: { idle: 'eng_jet_idle', high: 'eng_jet_high', ab: 'eng_jet_ab' },
  fan: { idle: 'eng_fan_idle', high: 'eng_jet_high', cabin: 'eng_fan_cabin' },
  rocket: { high: 'eng_rocket' },
  rotor: { idle: 'eng_rotor_idle', high: 'eng_rotor_high', cabin: 'eng_rotor_cabin' }, // helicopter: and see rotorParts
};
const ROLES = ['idle', 'high', 'cabinIdle', 'cabin', 'ab']; // (as the game numbers their gains and rates)
// Recorded world/foley levels (linear), balanced with tools/sfx-style weighted measurements.
const MUSIC = { hangar: 0.6, cruise: 0.7, mission: 1.3 }; // weighted avg at music 100%: hangar ≈-35, cruise ≈-38 (under the engine), mission ≈-33 dB
const SHOT = { voice: 1.8 };
// workshop foley (hangar building) levels, and the synth each falls back to while clips load
const WS = { place: 0.48, clunk: 0.37, ratchet: 0.29, tick: 0.25, spray: 0.72, select: 0.25, toolbox: 0.35, button: 0.22, room: 0.23 }; // peaks (weighted, 100%): place ≈-29, remove ≈-28, paint/rotate/flip ≈-31, select/undo ≈-32, ticks ≈-36; room tone ≈-47 avg
const WS_FALLBACK = { place: 'clank', remove: 'clank', paint: 'pop', select: 'click', rotate: 'click', move: 'click', flip: 'click', undo: 'click', redo: 'click', load: 'clank', save: 'clank' };
const DUCK = { voice: 6 }; // music ducking depth (dB; a crash's is the game's)
// the beds the game sets, in its order (2 to 7: the ground's and the water's): clip, bus, time constant
const BEDS = [['wind_ext', 'airBus', 0.15], ['wind_cockpit', 'airBus', 0.15], ['roll_runway', 'rollBus', 0.06], ['roll_grass', 'rollBus', 0.06], ['roll_dirt', 'rollBus', 0.06], ['roll_snow', 'rollBus', 0.06], ['water_taxi', 'rollBus', 0.1], ['float_slap', 'rollBus', 0.3],
  ['rain', 'amb', 0.4], ['amb_sea', 'amb', 0.8], ['amb_lake', 'amb', 0.8], ['amb_night', 'amb', 1], ['amb_day', 'amb', 1], ['fire_loop', 'firePan', 0.4], ['rattle_loop', 'fx', 0.2]];
const TRACKS = [null, 'cruise', 'mission'];
// an engine voice's numbers, as the game sends them (kern/sound.h E_*)
const ROW = 45, HERE = 0, MODE = 1, OPEN = 2, GATE = 3, GATETC = 4, POS = 5, REF = 8, DELAY = 9, AIR = 10, GAIN = 11, RATE = 16, OUT = 21, OUTTC = 22, SYN = 23;
const MODES = ['off', 'start', 'on', 'stop'], FILTERS = ['lowpass', 'highpass', 'bandpass'], NOISES = ['white', 'brown', 'crackle'], WAVES = ['sine', 'triangle', 'square', 'sawtooth'];
const BOOM = { crack: 0.2, rumble: 0.22, cockpit: 1 }; // sonic boom peaks (weighted, 100%): ≈-23 close outside, ≈-36 at 1.5 km, cockpit thump ≈-30; limiter ≥ -2 dB
export class Audio {
  constructor() { this.ctx = null; this.voices = {}; this.mix = { ...MIX_DEFAULTS }; this.space = null; this.buffers = {}; this.link = null; this.flight = 0; this.flights = 0; this.hushes = 0; this.step = 0; this.running = true; this.opened = {}; this.modes = {}; this.waiting = new Set(); }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    // Safety limiter only. (A DynamicsCompressor adds automatic make-up gain, so a low threshold makes everything LOUDER;
    // the old -16 dB / 5:1 setting is why the mix was hot even at low volume.)
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -3; this.comp.knee.value = 0; this.comp.ratio.value = 20; this.comp.attack.value = 0.002; this.comp.release.value = 0.15;
    this.subCut = this.filt('highpass', 40, 0.7); this.subCut.connect(this.comp); // nothing useful lives below 40 Hz
    this.cockpitLP = this.filt('lowpass', 20000, 0.7);
    this.bus = this.gain(1); this.bus.connect(this.cockpitLP); this.cockpitLP.connect(this.subCut);
    // engines: a gentle low shelf keeps recorded engine bass (mostly inaudible on a tablet) from eating the limiter's headroom
    this.engLow = ctx.createBiquadFilter(); this.engLow.type = 'lowshelf'; this.engLow.frequency.value = 140; this.engLow.gain.value = -6;
    this.engBus = this.gain(1); this.engBus.connect(this.engLow); this.engLow.connect(this.bus);
    this.airBus = this.gain(1); this.airBus.connect(this.bus); // wind, buffet, wheels rolling: 'world' channel
    // effects: crashes/explosions were mostly sub-bass that tablet speakers can't play but that slammed the limiter
    this.fxLow = ctx.createBiquadFilter(); this.fxLow.type = 'lowshelf'; this.fxLow.frequency.value = 150; this.fxLow.gain.value = -10;
    this.fx = this.gain(1); this.fx.connect(this.fxLow); this.fxLow.connect(this.subCut);
    this.amb = this.gain(1); this.amb.connect(this.subCut);
    this.musBus = this.gain(1); this.musDuck = this.gain(1); this.musBus.connect(this.musDuck); this.musDuck.connect(this.subCut); // musDuck: dips under voices and big crashes
    // reverb send
    this.verb = ctx.createConvolver(); this.verbOut = this.gain(0.9); this.verb.connect(this.verbOut); this.verbOut.connect(this.subCut);
    this.sendBus = this.gain(0.12); this.bus.connect(this.sendBus); this.sendBus.connect(this.verb);
    this.sendFx = this.gain(0.4); this.fx.connect(this.sendFx); this.sendFx.connect(this.verb);
    this.musSend = this.gain(0.8); this.musDuck.connect(this.musSend); this.musSend.connect(this.verb);
    this.comp.connect(this.master); this.master.connect(ctx.destination);
    // meter for tests / balancing, weighted like a tablet speaker heard by a person: little below ~250 Hz, presence boosted (≈K-weighting)
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 2048;
    const mhp = this.filt('highpass', 250, 0.7), msh = ctx.createBiquadFilter(); msh.type = 'highshelf'; msh.frequency.value = 1500; msh.gain.value = 4;
    this.master.connect(mhp); mhp.connect(msh); msh.connect(this.meter);
    this.applyMix(0);
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate); const w = this.white.getChannelData(0); for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate); const b = this.brown.getChannelData(0); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    // sparse crackle (afterburner, rockets, fire)
    this.crackle = ctx.createBuffer(1, len, ctx.sampleRate); const cr = this.crackle.getChannelData(0); for (let i = 0; i < len; i++) { if (Math.random() < 0.0016) { const a = Math.random() * 2 - 1, n = 20 + Math.random() * 120; for (let k = 0; k < n && i + k < len; k++) cr[i + k] += a * Math.exp(-k / (n * 0.3)) * (Math.random() * 2 - 1); } }
    this.shaper = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; this.shaper[i] = Math.tanh(x * 2.5); }
    this.pistonWave = this.makeWave((n) => (n % 2 === 0 ? 1 : 0.4) / Math.pow(n, 0.75));
    this.radialWave = this.makeWave((n) => (n % 9 === 0 ? 1.4 : n % 3 === 0 ? 0.6 : 0.3) / Math.pow(n, 0.6));
    this.setSpace('hangar');
    this.loadSamples();
  }
  // Fetch + decode the recorded clips. Until they arrive (or if a browser can't decode Opus) voices stay synthesized.
  async loadSamples(base = 'assets/sfx/') {
    this.samplesLoading = true; // (main.js holds the palette's part pictures until this is done: see drawPartThumbs)
    try {
      const index = await (await fetch(base + 'index.json')).json();
      await Promise.all(Object.keys(index).map(async (n) => {
        try { this.buffers[n] = await this.ctx.decodeAudioData(await (await fetch(`${base}${n}.ogg`)).arrayBuffer()); } catch { /* keep the synth fallback */ }
      }));
      // rebuild engine voices that were created as synth while loading
      for (const k of Object.keys(SAMPLE_ENGINES)) if (this.voices[k] && !this.voices[k].sampled && this.canSample(k)) this.dropVoice(k);
      if (this.roomOn) this.roomTone(true); // the hangar opened before its room tone had loaded
    } catch { /* offline first run etc.: synth only */ }
    finally { this.samplesLoading = false; }
  }
  canSample(kind) { const d = SAMPLE_ENGINES[kind]; return !!d && ROLES.every((r) => !d[r] || this.buffers[d[r]]); }
  dropVoice(k) { const v = this.voices[k]; delete this.voices[k]; this.set(v.out.gain, 0, 0.05); setTimeout(() => { try { v.out.disconnect(); v.pan?.disconnect(); v.layers?.forEach((l) => l.src.stop()); } catch { /* gone */ } }, 300); }
  loop(name) { const s = this.ctx.createBufferSource(); s.buffer = this.buffers[name]; s.loop = true; s.start(0, Math.random() * s.buffer.duration); return s; }
  has(name) { return !!this.buffers[name]; }
  // cockpit voice callout (src/callouts.js); goes through the Effects channel, never muffled by the cockpit filter
  say(name) { const ok = !!name && this.callouts !== false && this.shot(name, { gain: SHOT.voice, dest: this.fx }); if (ok) this.duck(DUCK.voice, this.buffers[name].duration + 0.2); return ok; }
  // one-shot recording; returns false (so callers fall back to synthesis) if it isn't loaded
  shot(name, { gain = 1, rate = 1, dest = this.fx, delay = 0 } = {}) {
    const b = this.buffers[name]; if (!b || !this.ctx) return false;
    if (!Number.isFinite(gain * rate * delay)) { console.warn(`sound ${name}: gain ${gain}, rate ${rate}, delay ${delay}`); return true; } /* (a number gone wrong is a sound missed, not a frame stopped: the caller has no stand-in to play either) */
    const src = this.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = this.gain(gain); src.connect(g); g.connect(dest); src.start(this.ctx.currentTime + delay);
    this.keep(src, delay, () => g.disconnect()); return true;
  }
  // a one-shot's source. One set to sound later is kept, so that it can be stopped if its flight ends first
  keep(src, delay, done) { if (delay > 0.3) this.waiting.add(src); src.onended = () => { this.waiting.delete(src); done?.(); }; }
  // looping bed (created once, silent until its gain is set); null if the clip isn't loaded
  bed(name, dest) {
    this.beds ||= {};
    if (!this.beds[name] && this.has(name)) { const src = this.loop(name), g = this.gain(0); src.connect(g); g.connect(dest); this.beds[name] = { src, g }; }
    return this.beds[name] || null;
  }
  bedGain(name, dest, v, t = 0.3, rate) { const b = this.bed(name, dest); if (!b) return false; this.set(b.g.gain, v, t); if (rate) this.set(b.src.playbackRate, rate, 0.1); return true; }
  makeWave(ampFn, N = 64) {
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) { const a = ampFn(n), ph = Math.random() * Math.PI * 2; re[n] = a * Math.cos(ph); im[n] = a * Math.sin(ph); }
    return this.ctx.createPeriodicWave(re, im);
  }
  // impulse response: decaying stereo noise with optional discrete echoes (mountains, canyon walls)
  setSpace(kind) {
    if (!this.ctx || this.space === kind) return; this.space = kind;
    const sr = this.ctx.sampleRate;
    const cfg = { hangar: { t: 2.6, d: 3.2, echoes: [], wet: 0.9 }, alpine: { t: 2.4, d: 5, echoes: [[0.42, 0.35], [0.95, 0.22], [1.6, 0.12]], wet: 0.6 }, canyon: { t: 3.0, d: 4, echoes: [[0.28, 0.45], [0.61, 0.32], [1.05, 0.2], [1.7, 0.12]], wet: 0.7 }, islands: { t: 1.0, d: 7, echoes: [], wet: 0.25 } }[kind] || { t: 1.2, d: 6, echoes: [], wet: 0.3 };
    const n = Math.floor(sr * cfg.t), buf = this.ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, cfg.d) * (i < sr * 0.01 ? i / (sr * 0.01) : 1) * 0.6;
      for (const [t, a] of cfg.echoes) { const s0 = Math.floor((t + ch * 0.013) * sr); for (let k = 0; k < sr * 0.08 && s0 + k < n; k++) d[s0 + k] += (Math.random() * 2 - 1) * a * Math.exp(-k / (sr * 0.02)); }
    }
    this.verb.buffer = buf; this.set(this.verbOut.gain, cfg.wet, 0.3);
  }
  setMix(mix) { Object.assign(this.mix, mix); this.applyMix(); }
  applyMix(t = 0.05) {
    if (!this.ctx) return;
    const m = this.mix, g = (k) => dbGain(m[k] ?? MIX_DEFAULTS[k]), at = (p, v) => (t ? this.set(p, v, t) : (p.value = v));
    at(this.master.gain, g('master') * HEADROOM); at(this.engBus.gain, g('engines')); at(this.airBus.gain, g('world')); at(this.amb.gain, g('world'));
    at(this.fx.gain, g('fx') * 2.5); at(this.musBus.gain, g('music') * 2); // trims from loudness measurements
  }
  // RMS level of the output in dBFS (after master volume), for balancing tests.
  level() { const a = new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData(a); let s = 0; for (const x of a) s += x * x; return 10 * Math.log10(s / a.length + 1e-12); }
  noise(type = 'white') { const s = this.ctx.createBufferSource(); s.buffer = type === 'brown' ? this.brown : type === 'crackle' ? this.crackle : this.white; s.loop = true; s.start(0, Math.random() * 1.5); return s; }
  osc(type, f, wave) { const o = this.ctx.createOscillator(); if (wave) o.setPeriodicWave(wave); else o.type = type; o.frequency.value = f; o.start(); return o; }
  filt(type, f, Q = 1) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = Number.isFinite(v) ? v : 0; return g; }
  shape() { const s = this.ctx.createWaveShaper(); s.curve = this.shaper; return s; }
  // every ramped parameter heads for v; the target is kept on the param (param.goal): what the game asked for, readable
  // at once (the value itself only gets there on the audio clock, which a stalled or slow output device holds back)
  set(param, v, t = 0.06) { if (Number.isFinite(v)) { param.setTargetAtTime(v, this.ctx.currentTime, t); param.goal = v; } }
  panner() {
    const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 12; p.maxDistance = 20000; p.rolloffFactor = 1.1;
    return p;
  }
  wobble(param, cents, rate = 6) { // organic pitch drift via low-passed noise
    const n = this.noise(), f = this.filt('lowpass', rate, 0.5), g = this.gain(cents); n.connect(f); f.connect(g); g.connect(param); return g;
  }

  // ---------- continuous voices ----------
  makeVoice(kind) {
    const v = { kind, out: this.gain(0) };
    const spatial = !['wind', 'roll', 'stall', 'rain', 'buffet', 'whistle', 'skid'].includes(kind);
    // engines: out -> air absorption (distant = duller) -> propagation delay (sound arrives d/343 s late; a changing delay
    // is also physically correct Doppler) -> 3D panner
    if (spatial) { v.pan = this.panner(); v.air = this.filt('lowpass', 22000, 0.5); v.dl = this.ctx.createDelay(4); v.seq = this.gain((this.opened[kind] ?? this.running) ? 1 : 0); v.out.connect(v.seq); v.seq.connect(v.air); v.air.connect(v.dl); v.dl.connect(v.pan); v.pan.connect(this.engBus); } else v.out.connect(kind === 'stall' ? this.fx : kind === 'rain' ? this.amb : this.airBus);
    const to = (node) => node.connect(v.out);
    if (this.canSample(kind)) { // recorded layers
      const d = SAMPLE_ENGINES[kind]; v.sampled = true; v.layers = [];
      for (const role of ROLES) if (d[role]) { const src = this.loop(d[role]), g = this.gain(0); src.connect(g); to(g); v.layers.push({ role, src, g }); }
      return v;
    }
    if (isMotor(kind)) makeMotor(this, v, kind);
    else if (kind === 'piston' || kind === 'radial') {
      const rad = kind === 'radial';
      v.o1 = this.osc(null, 40, rad ? this.radialWave : this.pistonWave); this.wobble(v.o1.detune, rad ? 22 : 12);
      v.sh = this.shape(); v.pre = this.gain(rad ? 1.2 : 0.9); v.o1.connect(v.pre); v.pre.connect(v.sh);
      v.lp = this.filt('lowpass', 600, 1.2); v.sh.connect(v.lp);
      v.body = this.gain(0.8); v.lp.connect(v.body); to(v.body);
      // exhaust breath
      v.n = this.noise('brown'); v.nf = this.filt('bandpass', 180, 0.9); v.ng = this.gain(0.7); v.n.connect(v.nf); v.nf.connect(v.ng); to(v.ng);
      // prop: blade-pass buzz and swish (amplitude-modulated noise)
      v.pb = this.osc('sawtooth', 80); v.pbf = this.filt('bandpass', 240, 2); v.pbg = this.gain(0); v.pb.connect(v.pbf); v.pbf.connect(v.pbg); to(v.pbg);
      v.pn = this.noise(); v.pf = this.filt('bandpass', 900, 0.8); v.pam = this.gain(0); v.pn.connect(v.pf); v.pf.connect(v.pam); to(v.pam);
      v.pl = this.osc('sine', 40); v.plg = this.gain(0); v.pl.connect(v.plg); v.plg.connect(v.pam.gain);
    } else if (kind === 'turboprop' || kind === 'electric') {
      const el = kind === 'electric';
      v.whine = this.osc('sine', 3000); v.wg = this.gain(el ? 0.18 : 0.05); v.whine.connect(v.wg); to(v.wg);
      v.w2 = this.osc('triangle', 1500); v.w2g = this.gain(el ? 0.1 : 0.03); v.w2.connect(v.w2g); to(v.w2g);
      if (el) { v.pwm = this.osc('square', 7800); v.pwmg = this.gain(0.012); v.pwm.connect(v.pwmg); to(v.pwmg); }
      v.buzz = this.osc('sawtooth', 120); this.wobble(v.buzz.detune, 8); v.bf = this.filt('lowpass', 600, 4); v.bg = this.gain(el ? 0.05 : 0.5); v.buzz.connect(v.bf); v.bf.connect(v.bg); to(v.bg);
      v.n = this.noise(); v.nf = this.filt('bandpass', 900, 0.6); v.ng = this.gain(el ? 0.1 : 0.45); v.n.connect(v.nf); v.nf.connect(v.ng); to(v.ng);
      v.rum = this.noise('brown'); v.rf = this.filt('lowpass', 140, 0.7); v.rg = this.gain(el ? 0 : 0.6); v.rum.connect(v.rf); v.rf.connect(v.rg); to(v.rg);
      v.pl = this.osc('sine', 30); v.plg = this.gain(0.3); v.pl.connect(v.plg); v.plg.connect(v.ng.gain);
    } else if (kind === 'jet' || kind === 'fan') {
      const fan = kind === 'fan';
      v.n = this.noise(); v.nf = this.filt('bandpass', 500, 0.5); v.ng = this.gain(1); v.n.connect(v.nf); v.nf.connect(v.ng); to(v.ng);
      v.h = this.noise(); v.hf = this.filt('highpass', 3500, 0.5); v.hg = this.gain(0.2); v.h.connect(v.hf); v.hf.connect(v.hg); to(v.hg);
      v.rum = this.noise('brown'); v.rf = this.filt('lowpass', 110, 0.7); v.rg = this.gain(0.9); v.rum.connect(v.rf); v.rf.connect(v.rg); to(v.rg);
      v.whine = this.osc('sine', 2000); this.wobble(v.whine.detune, 6, 3); v.wg = this.gain(fan ? 0.05 : 0.07); v.whine.connect(v.wg); to(v.wg);
      v.whine2 = this.osc('sine', 2013); v.wg2 = this.gain(fan ? 0.03 : 0.05); v.whine2.connect(v.wg2); to(v.wg2);
      // fan "buzz-saw" (shock tones from supersonic fan tips)
      v.saw = this.osc('sawtooth', 120); v.sawf = this.filt('bandpass', 360, 4); v.sawg = this.gain(0); v.saw.connect(v.sawf); v.sawf.connect(v.sawg); to(v.sawg);
      // afterburner: roar + crackle
      v.ab = this.noise('brown'); v.abf = this.filt('lowpass', 320, 0.7); v.abg = this.gain(0); v.ab.connect(v.abf); v.abf.connect(v.abg); to(v.abg);
      v.cr = this.noise('crackle'); v.crf = this.filt('highpass', 400, 0.7); v.crg = this.gain(0); v.cr.connect(v.crf); v.crf.connect(v.crg); to(v.crg);
    } else if (kind === 'rocket') {
      v.n = this.noise(); v.nf = this.filt('lowpass', 1400, 0.5); v.ng = this.gain(1); v.n.connect(v.nf); v.nf.connect(v.ng); to(v.ng);
      v.b = this.noise('brown'); v.bg = this.gain(2.6); v.b.connect(v.bg); to(v.bg);
      v.cr = this.noise('crackle'); v.crg = this.gain(2.2); v.cr.connect(v.crg); to(v.crg);
    } else if (kind === 'wind') {
      // gusting modulates its own stage (it used to add straight onto out.gain, so wind hissed even when parked)
      v.gust = this.gain(1); to(v.gust);
      v.n = this.noise(); v.nf = this.filt('bandpass', 400, 0.6); v.n.connect(v.nf); v.nf.connect(v.gust);
      v.n2 = this.noise('brown'); v.n2g = this.gain(1.5); v.n2.connect(v.n2g); v.n2g.connect(v.gust);
      v.gl = this.osc('sine', 0.3); v.glg = this.gain(0.25); v.gl.connect(v.glg); v.glg.connect(v.gust.gain);
    } else if (kind === 'whistle') {
      v.n = this.noise(); v.nf = this.filt('bandpass', 1800, 9); v.n.connect(v.nf); to(v.nf);
    } else if (kind === 'buffet') {
      v.n = this.noise('brown'); v.nf = this.filt('lowpass', 90, 1); v.am = this.gain(0.5); v.lfo = this.osc('square', 9); v.lg = this.gain(0.5); v.lfo.connect(v.lg); v.lg.connect(v.am.gain);
      v.n.connect(v.nf); v.nf.connect(v.am); to(v.am);
    } else if (kind === 'skid') { // tyres sliding: a squeal on hard ground (two wavering tones over a hiss), gravel spray on loose ground
      v.s1 = this.osc('triangle', 820); this.wobble(v.s1.detune, 90, 9); v.s2 = this.osc('triangle', 1190); this.wobble(v.s2.detune, 120, 11);
      v.sf = this.filt('bandpass', 1100, 3); v.s1.connect(v.sf); v.s2.connect(v.sf);
      v.sn = this.noise(); v.snf = this.filt('bandpass', 1600, 2.5); v.sn.connect(v.snf);
      v.sq = this.gain(0); v.sf.connect(v.sq); v.snf.connect(v.sq); v.sq.connect(v.out);
      v.gn = this.noise(); v.gf = this.filt('bandpass', 2600, 0.8); v.gr = this.gain(0); v.gn.connect(v.gf); v.gf.connect(v.gr); v.gr.connect(v.out);
      v.gl = this.noise(); v.glf = this.filt('lowpass', 25, 0.5); v.glg = this.gain(0); v.gl.connect(v.glf); v.glf.connect(v.glg); v.glg.connect(v.gr.gain); // crunchy, uneven
    } else if (kind === 'roll') {
      v.n = this.noise('brown'); v.nf = this.filt('lowpass', 160, 1); v.n.connect(v.nf); to(v.nf);
      v.bump = this.noise('crackle'); v.bf = this.filt('lowpass', 300); v.bg = this.gain(1.5); v.bump.connect(v.bf); v.bf.connect(v.bg); to(v.bg);
      v.c = this.noise(); v.cf = this.filt('bandpass', 1200, 1); v.cg = this.gain(0); v.c.connect(v.cf); v.cf.connect(v.cg); v.cg.connect(this.fx);
    } else if (kind === 'stall') { // reed stall-warning horn (like a Cessna's): two slightly beating reeds, a nasal formant, breath and flutter
      v.flt = this.gain(1); v.lfo = this.osc('sine', 6.5); v.lg = this.gain(0.2); v.lfo.connect(v.lg); v.lg.connect(v.flt.gain);
      v.o = this.osc('sawtooth', 660); v.o2 = this.osc('sawtooth', 664.5); this.wobble(v.o.detune, 12, 5); this.wobble(v.o2.detune, 12, 5);
      v.f = this.filt('bandpass', 1900, 0.8); v.lp = this.filt('lowpass', 4500, 0.7); v.og = this.gain(0.5);
      v.o.connect(v.og); v.o2.connect(v.og); v.og.connect(v.f); v.f.connect(v.lp); v.lp.connect(v.flt);
      v.br = this.noise(); v.bf = this.filt('bandpass', 1320, 5); v.bg = this.gain(0.5); v.br.connect(v.bf); v.bf.connect(v.bg); v.bg.connect(v.flt);
      to(v.flt);
    } else if (kind === 'rain') {
      v.n = this.noise(); v.nf = this.filt('highpass', 1500, 0.4); v.n.connect(v.nf); to(v.nf);
      v.d = this.noise('crackle'); v.df = this.filt('bandpass', 3000, 1); v.dg = this.gain(0.6); v.d.connect(v.df); v.df.connect(v.dg); to(v.dg);
    }
    return v;
  }
  voice(kind) { if (!this.voices[kind]) this.voices[kind] = this.makeVoice(kind); return this.voices[kind]; }

  setListener(pos, fwd, up) {
    const L = this.ctx.listener, t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02); L.upY.setTargetAtTime(up.y, t, 0.02); L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  placeVoice(v, p) {
    if (!v.pan || !p) return;
    const t = this.ctx.currentTime;
    if (v.pan.positionX) { v.pan.positionX.setTargetAtTime(p.x, t, 0.02); v.pan.positionY.setTargetAtTime(p.y, t, 0.02); v.pan.positionZ.setTargetAtTime(p.z, t, 0.02); }
    else v.pan.setPosition(p.x, p.y, p.z);
  }

  // ---------- the border: what the game worked out, into the nodes ----------
  // once the link is open
  attach(link) {
    this.link = link; const mine = (of) => (of === this.flight || of === -1) && this.ctx /* (-1: in no flight, as a player joining while you're in the hangar) */, on = (what, f) => link.on(`sound.${what}`, (of, ...a) => { if (mine(of) && this.ctx.state !== 'suspended') f(...a); }); // (a one-shot with the audio held back would only pile up, to go off all at once)
    on('shot', (clip, gain, rate, delay, to) => this.shot(CLIPS[clip], { gain, rate, delay, dest: this.into(to) }));
    on('burst', (noise, filter, f, Q, peak, dur, delay, fEnd, to) => this.burst(NOISES[noise], FILTERS[filter], f, Q, peak, dur, this.into(to), delay, fEnd || null));
    on('tone', (wave, f0, f1, peak, dur, delay, to) => this.tone(WAVES[wave], f0, f1, peak, dur, delay, this.into(to)));
    on('sweep', (wave, f0, f1, peak, a, hold, r, delay, to) => this.sweep(WAVES[wave], f0, f1, peak, a, hold, r, this.into(to), delay));
    on('place', (x, y, z) => { this.here = this.dest({ x, y, z }); });
    on('building', (x, y, z, delay, air, life) => { this.here = this.farDest(x, y, z, delay, air, life); });
    on('duck', (db, hold) => this.duck(db, hold));
    on('say', (clip) => this.say(CLIPS[clip]));
    on('ui', (i, p) => this.play(PLAYS[i], p));
    on('bird', (gull, x, y, z, n, ...notes) => this.bird(!!gull, x, y, z, notes));
    on('boom', (P, x, y, z, delay, cockpit, rate) => this.boom(P, Number.isFinite(x) ? { x, y, z } : null, delay, !!cockpit, rate));
    on('far', (clip, x, y, z, gain, ref, delay, rate, air) => this.worldVoices()?.shot(CLIPS[clip], x, y, z, gain, ref, delay, rate, air));
    // (an engine's gate is set however held back the audio is: it's scheduled on its own clock)
    link.on('sound.start', (of, k, from, to) => { if (!mine(of)) return; const g = this.voice(VOICES[k]).seq.gain, now = this.ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(0, now); g.setValueAtTime(0, now + from); g.linearRampToValueAtTime(1, now + to); this.modes[VOICES[k]] = 'start'; });
    link.on('sound.stop', (of, k, fade) => { if (!mine(of)) return; const v = this.voices[VOICES[k]], now = this.ctx.currentTime; this.modes[VOICES[k]] = 'stop'; if (!v?.seq) return; const g = v.seq.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + fade); });
    link.set.sound.hush = this.hushes;
  }
  // where a one-shot goes (kern/sound.h FX, ENG, HERE, FIRE, ROLL, AIRS + kind)
  into(to) { return to >= 10 ? this.voice(VOICES[to - 10]).air : to === 1 ? this.engBus : to === 2 ? this.here : to === 3 ? this.firePlace() : to === 4 ? this.rolling() : this.fx; }
  // a new flight (its engines running already, or off: on the runway or the water) -> its number, which is all that's listened to from now
  newFlight(running, no = ++this.flights) { this.endFlight(); this.flight = no; this.engineReset(running); return this.flight; }
  // the flight is over: nothing of it sounds any more, and nothing more of it is taken
  endFlight() { this.flight = 0; this.quiet(); for (const s of this.waiting) try { s.stop(); } catch { /* gone */ } this.waiting.clear(); this.world?.dispose(); this.world = null; }
  worldVoices() { return this.flight && this.ctx ? (this.world ||= new WorldSound(this)) : null; }
  // once a frame of the page's, before it crosses: what the game wants to know
  tell() {
    const L = this.link; if (!L) return; const set = L.set.sound; set.on = this.ctx ? 1 : 0; set.calls = this.callouts !== false ? 1 : 0; // (calls: the voice in the cockpit is wanted)
    if (this.ctx && !this.full) { let all = true; for (let w = 0; w * 24 < CLIPS.length; w++) set.has[w] = CLIPS.slice(w * 24, w * 24 + 24).reduce((m, n, k) => { if (!n || this.has(n)) return m | (1 << k); all = false; return m; }, 0); this.full = all; }
  }
  // and after: its events have played; the newest numbers are set
  frame() { if (this.link) this.apply(this.link.P.sound); }
  // the loops, set to a flight's frame's numbers. NaN: leave that one be (set() does). Numbers of another flight, from before a silence, or had already: not taken
  apply(N) {
    if (!this.ctx || !this.flight || N.of !== this.flight || N.hush !== this.hushes || N.step === this.step) return; this.step = N.step;
    const e = N.ear; this.setListener({ x: e[0], y: e[1], z: e[2] }, { x: e[3], y: e[4], z: e[5] }, { x: e[6], y: e[7], z: e[8] });
    this.set(this.cockpitLP.frequency, N.lp, 0.1);
    VOICES.forEach((kind, k) => { const R = N.eng.subarray(k * ROW, (k + 1) * ROW); this.opened[kind] = R[OPEN] !== 0; this.modes[kind] = MODES[R[MODE]]; if (R[HERE]) this.engine(this.voice(kind), R); });
    VOICES.forEach((kind, k) => { if (!N.eng[k * ROW + HERE] && this.voices[kind]) this.set(this.voices[kind].out.gain, 0, 0.15); });
    const x = N.air, bed = (i) => { const [name, bus, t] = BEDS[i], v = N.beds[i * 2]; this.bedGain(name, bus === 'firePan' ? this.firePan : this[bus], v, t, N.beds[i * 2 + 1]); };
    bed(0); bed(1);
    const wv = this.voice('wind'); this.set(wv.nf.frequency, x[0]); this.set(wv.out.gain, x[1]);
    const wh = this.voice('whistle'); this.set(wh.nf.frequency, x[2]); this.set(wh.out.gain, x[3]);
    const bf = this.voice('buffet'); this.set(bf.out.gain, x[4], 0.05); this.set(bf.lfo.frequency, x[5]);
    const rv = this.voice('roll'); this.rolling();
    for (let i = 2; i < 8; i++) if (N.beds[i * 2] > 0 || this.beds?.[BEDS[i][0]]) bed(i); // (a ground's bed starts only the first time it's needed)
    this.set(rv.out.gain, x[6], 0.05); this.set(rv.nf.frequency, x[7]); this.set(rv.bg.gain, x[8]); this.set(rv.cg.gain, x[9], 0.05);
    if (Number.isFinite(x[10])) { const sk = this.voice('skid'); this.set(sk.sq.gain, x[10], 0.05); this.set(sk.gr.gain, x[11], 0.05); this.set(sk.glg.gain, x[12], 0.05); this.set(sk.sf.frequency, x[13]); this.set(sk.out.gain, x[14], 0.05); }
    this.set(this.voice('stall').out.gain, x[15], x[16]);
    bed(8); this.set(this.voice('rain').out.gain, x[17], 0.3);
    this.setSpace(SPACES[N.space]); this.surround(); bed(9); bed(10); this.set(this.surf.gain, x[18], 0.5); bed(11); this.set(this.crickets.gain, x[19], 1); bed(12);
    this.firePlace(); if (Number.isFinite(x[22])) this.placeVoice({ pan: this.firePan }, { x: x[22], y: x[23], z: x[24] }); bed(13); bed(14);
    if (Number.isFinite(x[20])) { const fl = this.flutter(); this.set(fl.out.gain, x[20], 0.2); this.set(fl.lfo.frequency, x[21], 0.2); }
    this.setTrack(TRACKS[N.music], TRACKS[N.music] ? MUSIC[TRACKS[N.music]] : 0, TRACKS[N.music] ? 4 : 2.5);
    this.worldVoices()?.play(N.world);
  }
  engine(v, R) {
    const x = R.subarray(SYN);
    if (v.seq) this.set(v.seq.gain, R[GATE], R[GATETC]);
    if (v.pan) v.pan.refDistance = R[REF];
    this.placeVoice(v, { x: R[POS], y: R[POS + 1], z: R[POS + 2] });
    if (v.dl && Number.isFinite(R[DELAY])) {
      const target = R[DELAY], now = this.ctx.currentTime;
      // a camera cut (chase -> tower) would make the delay sweep and the pitch swoop: jump instead
      if (Math.abs(target - v.dl.delayTime.value) > 0.12) { v.dl.delayTime.cancelScheduledValues(now); v.dl.delayTime.setValueAtTime(target, now); } else v.dl.delayTime.setTargetAtTime(target, now, 0.06);
      this.set(v.air.frequency, R[AIR], 0.1);
    }
    if (v.kind === 'rotor') {
      if (!v.whop) this.rotorParts(v);
      this.set(v.whopOsc.frequency, x[0], 0.05); this.set(v.whop.gain, x[1], 0.12); this.set(v.whopBand.frequency, x[2], 0.2); this.set(v.whine.frequency, x[3], 0.2); this.set(v.whine2.frequency, x[4], 0.2);
      this.set(v.whineG.gain, x[5], 0.2); this.set(v.tailOsc.frequency, x[6], 0.05); this.set(v.tailG.gain, x[7], 0.15);
    }
    if (v.sampled) for (const l of v.layers) { const i = ROLES.indexOf(l.role); this.set(l.g.gain, R[GAIN + i], l.role === 'ab' ? 0.12 : 0.08); this.set(l.src.playbackRate, R[RATE + i], 0.05); }
    else if (v.motor) setMotor(this, v, x);
    else if (v.kind === 'piston' || v.kind === 'radial') [v.o1.frequency, v.lp.frequency, v.pre.gain, v.nf.frequency, v.pb.frequency, v.pbf.frequency, v.pbg.gain, v.pl.frequency, v.plg.gain, v.pf.frequency, v.pam.gain].forEach((p, i) => this.set(p, x[i]));
    else if (v.kind === 'turboprop' || v.kind === 'electric') [v.whine.frequency, v.w2.frequency, v.buzz.frequency, v.pl.frequency, v.nf.frequency].forEach((p, i) => this.set(p, x[i]));
    else if (v.kind === 'jet' || v.kind === 'fan') [v.nf.frequency, v.whine.frequency, v.whine2.frequency, v.saw.frequency, v.sawf.frequency, v.sawg.gain, v.hg.gain, v.rg.gain, v.abg.gain, v.crg.gain].forEach((p, i) => this.set(p, x[i], i >= 8 ? 0.15 : undefined));
    else if (v.kind === 'rocket') this.set(v.ng.gain, x[0], 0.02);
    this.set(v.out.gain, R[OUT], R[OUTTC]);
  }
  // wheels and hull: their recordings share a bus. Tyre and hull rumble below ~160 Hz is inaudible on a tablet but was pushing the limiter (-3 dB on the runway): shelved off
  rolling() { if (!this.rollBus) { this.rollBus = this.gain(1); const ls = this.ctx.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 160; ls.gain.value = -9; this.rollBus.connect(ls); ls.connect(this.airBus); } return this.rollBus; }
  firePlace() { if (!this.firePan) { this.firePan = this.panner(); this.firePan.refDistance = 15; this.firePan.connect(this.fx); } return this.firePan; }
  flutter() {
    let fl = this.voices.flutter; if (fl) return fl;
    fl = this.voices.flutter = { kind: 'flutter', out: this.gain(0) }; fl.out.connect(this.fx);
    const n = this.noise('brown'), bp = this.filt('bandpass', 220, 1.2), am = this.gain(0.5); fl.lfo = this.osc('square', 14); const lg = this.gain(0.5);
    n.connect(bp); bp.connect(am); fl.lfo.connect(lg); lg.connect(am.gain); am.connect(fl.out); return fl;
  }
  // engine gates: an engine's voice has a `seq` gain stage in front of its 3D chain, opened and shut as the game starts and stops it
  engState(kind) { return this.modes[kind] ?? (this.running ? 'on' : 'off'); }
  engineReset(on) {
    this.running = !!on; this.opened = {}; this.modes = {};
    if (this.ctx) for (const k in this.voices) { const v = this.voices[k]; if (v.seq) { v.seq.gain.cancelScheduledValues(this.ctx.currentTime); v.seq.gain.value = on ? 1 : 0; } }
  }
  sweep(type, f0, f1, peak, a, hold, r, dest = this.fx, delay = 0) {
    const o = this.ctx.createOscillator(); o.type = type; const g = this.gain(0); o.connect(g); g.connect(dest);
    const t = this.ctx.currentTime + delay, T = a + hold + r;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + T);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.linearRampToValueAtTime(0, t + T);
    o.start(t); o.stop(t + T + 0.05); this.keep(o, delay);
  }
  // a place far off (a building coming down): heard `delay` s late and dull (the air lets through up to `air` Hz)
  farDest(x, y, z, delay, air, life) {
    const pan = this.panner(); pan.refDistance = 40; pan.rolloffFactor = 1;
    if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; } else pan.setPosition(x, y, z);
    const dl = this.ctx.createDelay(8); dl.delayTime.value = delay;
    const f = this.filt('lowpass', air, 0.5);
    f.connect(dl); dl.connect(pan); pan.connect(this.fx);
    setTimeout(() => { try { pan.disconnect(); dl.disconnect(); f.disconnect(); } catch { /* gone */ } }, life * 1000);
    return f;
  }

  // ---------- sonic boom ----------
  // An N-wave: the pressure jumps up at the bow shock, falls steadily, and snaps back at the tail shock, so it is heard as two
  // sharp cracks 0.14 s apart ("ba-BOOM", the same gap as the two visible shock rings), followed by a recorded rolling rumble
  // (Falcon 9 landing boom, Freesound 668561). `delay`: seconds until it reaches the listener; `rate`: the rumble's (NaN: it isn't loaded, the game makes one).
  // In the cockpit the pilot never hears their own boom, only a muffled thump through the airframe.
  boom(P, pos, delay, cockpit, rate) {
    if (!this.nwave) {
      const sr = this.ctx.sampleRate, T = 0.14, len = Math.floor(sr * (T + 0.05)), b = this.ctx.createBuffer(1, len, sr), x = b.getChannelData(0), rise = sr * 0.0006;
      for (let i = 0; i < len; i++) { const t = i / sr; x[i] = t < T ? 1 - (2 * t) / T : -Math.exp(-(t - T) * 900); }
      for (let i = 0; i < rise; i++) x[i] *= i / rise; // ~0.6 ms shock rise: sharp, but not a digital click
      this.nwave = b;
    }
    const t0 = this.ctx.currentTime + Math.max(0, delay), keep = (Math.max(0, delay) + 6) * 1000;
    let d;
    if (cockpit) { d = this.filt('lowpass', 220, 0.7); d.connect(this.fx); }
    else {
      d = this.panner(); d.refDistance = 400; d.rolloffFactor = 0.8; // a boom carries for miles
      if (pos) { if (d.positionX) { d.positionX.value = pos.x; d.positionY.value = pos.y; d.positionZ.value = pos.z; } else d.setPosition(pos.x, pos.y, pos.z); }
      d.connect(this.fx);
    }
    this.here = d; setTimeout(() => d.disconnect(), keep);
    const src = this.ctx.createBufferSource(); src.buffer = this.nwave;
    // its bass is mostly what a tablet can't play but would slam the limiter: keep the cracks, shelve off the body (except the cockpit thump)
    const hp = this.filt('highpass', cockpit ? 40 : 280, 0.7), hp2 = this.filt('highpass', cockpit ? 40 : 280, 0.7), g = this.gain(BOOM.crack * P * (cockpit ? BOOM.cockpit : 1));
    src.connect(hp); hp.connect(hp2); hp2.connect(g); g.connect(d); src.start(t0); this.keep(src, delay, () => g.disconnect());
    // the rolling rumble after it (fades out over its last second)
    const rb = this.buffers.sonic_rumble;
    if (rb && Number.isFinite(rate)) {
      const r = this.ctx.createBufferSource(); r.buffer = rb; r.playbackRate.value = rate;
      const rg = this.gain(0), L = rb.duration / r.playbackRate.value, v = BOOM.rumble * P * (cockpit ? BOOM.cockpit : 1);
      rg.gain.setValueAtTime(v, t0); rg.gain.setValueAtTime(v, t0 + L - 1.2); rg.gain.linearRampToValueAtTime(0, t0 + L);
      const rh = this.filt('highpass', cockpit ? 40 : 110, 0.7); r.connect(rh); rh.connect(rg); rg.connect(d); r.start(t0); this.keep(r, delay, () => rg.disconnect());
    }
  }

  // ---------- helicopter rotor ----------
  // The recorded idle / hover / cabin loops follow rotor speed; on top of them, synthesized: blade-slap "whop" pulses at the
  // blade-pass rate, the turbine whine underneath, and the tail rotor's buzz.
  rotorParts(v) {
    // a narrow pulse train (cosine series with coherent phases, so it is a pulse, not a buzz) shapes noise into "whop"s
    const N = 32, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) re[n] = Math.exp(-(n * n) / 16);
    let mx = -1e9, mn = 1e9; for (let i = 0; i < 256; i++) { let x = 0; for (let n = 1; n < N; n++) x += re[n] * Math.cos((2 * Math.PI * n * i) / 256); mx = Math.max(mx, x); mn = Math.min(mn, x); }
    v.whopOsc = this.osc(null, 10, this.ctx.createPeriodicWave(re, im));
    const am = this.gain(-mn / mx); v.whopOsc.connect(am.gain); // offset so the gaps between pulses are silent
    const n1 = this.noise(); v.whopBand = this.filt('bandpass', 450, 0.9); n1.connect(v.whopBand); v.whopBand.connect(am);
    const n2 = this.noise('brown'), lp = this.filt('lowpass', 170, 0.8), g2 = this.gain(1.6); n2.connect(lp); lp.connect(g2); g2.connect(am);
    v.whop = this.gain(0); am.connect(v.whop); v.whop.connect(v.out);
    v.whine = this.osc('sine', 4200); v.whine2 = this.osc('sine', 6300); v.whineG = this.gain(0); const w2 = this.gain(0.4);
    v.whine.connect(v.whineG); v.whine2.connect(w2); w2.connect(v.whineG); v.whineG.connect(v.out);
    v.tailOsc = this.osc('sawtooth', 60); const tf = this.filt('bandpass', 520, 1.4); v.tailG = this.gain(0); v.tailOsc.connect(tf); tf.connect(v.tailG); v.tailG.connect(v.out);
  }

  // ---------- ambient world sounds ----------
  surround() {
    if (this.surf) return;
    this.surf = this.gain(0); const n = this.noise('brown'), f = this.filt('lowpass', 700, 0.5), sw = this.gain(0.6), lfo = this.osc('sine', 0.09), lg = this.gain(0.4);
    n.connect(f); f.connect(sw); sw.connect(this.surf); lfo.connect(lg); lg.connect(sw.gain); this.surf.connect(this.amb);
    const h = this.noise(), hf = this.filt('highpass', 2500, 0.3), hg = this.gain(0.15); h.connect(hf); hf.connect(hg); hg.connect(sw);
    this.crickets = this.gain(0); const c = this.osc('sine', 4300), am = this.gain(0), l1 = this.osc('square', 28), l1g = this.gain(0.5), l2 = this.osc('square', 0.7), l2g = this.gain(0.5);
    l1.connect(l1g); l1g.connect(am.gain); l2.connect(l2g); l2g.connect(am.gain); c.connect(am); am.connect(this.crickets); this.crickets.connect(this.amb);
  }
  // birdsong: a few notes from a place. notes: [when, how long, from Hz, to Hz] each
  bird(gull, x, y, z, notes) {
    const t = this.ctx.currentTime;
    const pan = this.panner(); pan.refDistance = 20;
    if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; }
    pan.connect(this.amb);
    for (let i = 0; i < notes.length; i += 4) {
      const [after, dur, f0, f1] = notes.slice(i, i + 4), o = this.ctx.createOscillator(), g = this.gain(0); o.type = gull ? 'sawtooth' : 'sine';
      const f = gull ? this.filt('bandpass', 1400, 3) : null;
      o.connect(f || g); if (f) f.connect(g); g.connect(pan);
      const s0 = t + after;
      o.frequency.setValueAtTime(f0, s0); o.frequency.exponentialRampToValueAtTime(f1, s0 + dur);
      g.gain.setValueAtTime(0.0001, s0); g.gain.linearRampToValueAtTime(gull ? 0.05 : 0.04, s0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, s0 + dur);
      o.start(s0); o.stop(s0 + dur + 0.05); this.keep(o, after);
    }
  }
  // all the loops fall silent (a pause, a report's picture). What the game worked out before it heard of it is not taken (hush)
  silence() { this.hushes++; if (this.link) this.link.set.sound.hush = this.hushes; this.quiet(); }
  quiet() { if (!this.ctx) return; for (const k in this.voices) this.set(this.voices[k].out.gain, 0, 0.05); if (this.surf) { this.set(this.surf.gain, 0, 0.1); this.set(this.crickets.gain, 0, 0.1); } for (const k in this.beds || {}) this.set(this.beds[k].g.gain, 0, 0.1); }

  // ---------- one-shots ----------
  dest(pos) {
    if (!pos || !this.ctx) return this.fx;
    const p = this.panner(); p.refDistance = 25;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(this.fx); setTimeout(() => p.disconnect(), 8000);
    return p;
  }
  burst(type, filter, f, Q, peak, dur, dest = this.fx, delay = 0, fEnd = null) {
    const n = this.ctx.createBufferSource(); n.buffer = type === 'brown' ? this.brown : type === 'crackle' ? this.crackle : this.white;
    const fl = this.filt(filter, f, Q), g = this.gain(0);
    n.connect(fl); fl.connect(g); g.connect(dest);
    const t = this.ctx.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    n.start(t, Math.random()); n.stop(t + dur + 0.1); this.keep(n, delay);
    return fl;
  }
  tone(type, f0, f1, peak, dur, delay = 0, dest = this.fx) {
    const o = this.ctx.createOscillator(); o.type = type; const g = this.gain(0); o.connect(g); g.connect(dest);
    const t = this.ctx.currentTime + delay;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05); this.keep(o, delay);
  }
  // the page's own: the menus' blips and the hangar's foley (and, asked for by the game by name, the repairs' and a player joining)
  play(name) {
    if (!this.ctx) return;
    if (name in WS_FALLBACK) { if (this.workshop(name)) return; name = WS_FALLBACK[name]; }
    switch (name) {
      case 'click': this.tone('triangle', 1700, 1100, 0.07, 0.05); this.burst('white', 'highpass', 4000, 1, 0.05, 0.02); break;
      case 'clank': this.tone('triangle', 620 + Math.random() * 80, 600, 0.12, 0.6); this.tone('sine', 1500, 1450, 0.05, 0.7); this.tone('sine', 2310, 2300, 0.025, 0.5); this.burst('white', 'bandpass', 3000, 2, 0.12, 0.05); this.tone('sine', 90, 60, 0.25, 0.15); break;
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
  roomTone(on) { this.roomOn = on; if (this.ctx) this.bedGain('amb_hangar', this.amb, on ? WS.room : 0, on ? 1.5 : 0.4); }

  // ---------- mix: music ducking, cockpit levers ----------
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
  // ---------- hangar music: recorded track, or the old generative pad + arpeggio if it can't play ----------
  music(on) {
    if (!this.ctx) return;
    this.roomTone(on);
    if (on && this.setTrack('hangar', MUSIC.hangar)) { this.setSpace('hangar'); return; }
    if (!on) this.setTrack(null);
    if (on && !this.mus) {
      this.setSpace('hangar');
      const out = this.gain(0); out.connect(this.musBus);
      const lp = this.filt('lowpass', 900, 0.5); lp.connect(out);
      const delay = this.ctx.createDelay(1); delay.delayTime.value = 0.375; const fb = this.gain(0.38); delay.connect(fb); fb.connect(delay); delay.connect(lp);
      const oscs = [];
      for (let i = 0; i < 4; i++) for (const det of [-6, 6]) { const o = this.osc(i % 2 ? 'triangle' : 'sawtooth', 220); o.detune.value = det; const g = this.gain(0.03); o.connect(g); g.connect(lp); oscs.push(o); }
      const lfo = this.osc('sine', 0.06), lg = this.gain(450); lfo.connect(lg); lg.connect(lp.frequency);
      const chords = [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 62]];
      let ci = 0, step = 0;
      const next = () => {
        const ch = chords[Math.floor(ci / 4) % chords.length]; ci++;
        if (ci % 4 === 1) oscs.forEach((o, i) => o.frequency.setTargetAtTime(440 * 2 ** ((ch[i >> 1] - 69) / 12), this.ctx.currentTime, 0.9));
        for (let k = 0; k < 4; k++) { // arpeggio
          const n = ch[(step++ * 3) % 4] + 24 + (Math.random() < 0.2 ? 12 : 0);
          const f = 440 * 2 ** ((n - 69) / 12);
          this.tone('sine', f, f, 0.02, 1.6, k * 0.375, delay); this.tone('triangle', f, f, 0.012, 0.9, k * 0.375, lp);
        }
      };
      next(); const timer = setInterval(next, 1500);
      this.set(out.gain, 0.55, 1.5);
      this.mus = { out, oscs, timer, lfo };
    } else if (!on && this.mus) {
      const m = this.mus; this.mus = null; clearInterval(m.timer); this.set(m.out.gain, 0, 0.4);
      setTimeout(() => { m.oscs.forEach((o) => o.stop()); m.lfo.stop(); }, 2000);
    }
  }
}
