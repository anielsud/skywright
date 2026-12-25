// Sounds of the living world around you: road traffic, other players' planes, the airfield's circuit plane and helicopter,
// bird flocks, and the sounds of real places (waterfalls, cowbells on the alpine pastures, train horns along the real railways,
// a city's roar and its sirens) and rushing rivers. Which there are, where, how loud and at what pitch: kern/heard.h, in the
// World's module. Here: the audio nodes that play them.
// Everything is positional and goes through the same "far = quieter, duller and later" chain as the engines
// (panner distance roll-off + air-absorption low-pass + propagation delay, which also gives Doppler).
// Cheap on purpose: a few pooled voices for the nearest sources only, ranked a few times a second; everything
// out of earshot has its source stopped, not just muted.
import { SAMPLE_ENGINES, SAMPLE_LEVEL, RPM_RANGE } from './audio.js';
import { isMotor } from './motorSound.js';
import { WorldK } from '../../../../src/worldK.js';
import { KeptK } from '../../../../src/keptK.js';
import { lent } from '../../../../src/flightK.js';
import { putIn } from '../../../../src/kernMod.js';

const KINDS = ['piston', 'radial', 'turboprop', 'jet', 'fan', 'rocket', 'rotor']; // (kern/heard.h Heard::PISTON ...)
const CLIPS = ['amb_airport', 'amb_town', 'amb_city', 'wind_high', 'wind_storm', 'amb_cowbells', 'rain_canopy', 'veh_road', 'amb_waterfall', 'amb_river', 'bird_flock', 'bird_gull', 'bird_crow', 'siren_1', 'siren_2', 'train_horn', ...KINDS.flatMap((k) => [SAMPLE_ENGINES[k].idle?.[0], SAMPLE_ENGINES[k].high?.[0]])];
const PLACES = { lauterbrunnen: 1, alpine: 2, nyc: 3 }, HEAVY = new Set(['tanker', 'garbage', 'citybus', 'schoolbus', 'firetruck', 'towtruck']); // (traffic model ids: vehicles.js)
// its numbers: the voices (3 cars, 3 planes, a waterfall, a river), the beds, the single sounds
const CARS = 3, PLANES = 3, VOICE = 15, VOICES = CARS + PLANES + 2, BEDS = 7, BED = 4, SHOTS = 24, SHOT = 9, BED0 = VOICES * VOICE, NSHOT = BED0 + BEDS * BED, ALL = NSHOT + 1 + SHOTS * SHOT, CANOPY = 6;

// One positional voice: gain -> air absorption -> delay -> panner -> bus. Sources are attached/stopped on demand.
class Spot {
  constructor(A, dest, ref, rolloff = 1) {
    this.A = A; this.out = A.gain(0); this.air = A.filt('lowpass', 22000, 0.5); this.dl = A.ctx.createDelay(6);
    this.pan = A.ctx.createPanner(); this.pan.panningModel = 'equalpower'; // HRTF per voice is too heavy for a tablet
    this.pan.distanceModel = 'inverse'; this.pan.refDistance = ref; this.pan.rolloffFactor = rolloff; this.pan.maxDistance = 1e5;
    this.out.connect(this.air); this.air.connect(this.dl); this.dl.connect(this.pan); this.pan.connect(dest);
    this.layers = []; this.gen = 0;
  }
  // start looping clips (one per layer); returns false if any clip is missing
  start(names) {
    this.kill(); const A = this.A;
    if (!names.every((n) => A.has(n))) return false;
    this.layers = names.map((n) => { const src = A.loop(n), g = A.gain(names.length > 1 ? 0 : 1); src.connect(g); g.connect(this.out); return { src, g }; });
    return true;
  }
  kill() { for (const l of this.layers) { try { l.src.stop(); l.g.disconnect(); } catch { /* gone */ } } this.layers = []; }
  // fade out, then stop the sources (a stopped voice costs nothing)
  release() {
    if (!this.layers.length) return;
    const old = this.layers; this.layers = [];
    for (const l of old) this.A.set(l.g.gain, 0, 0.12); // fade the layers, not `out`: a new owner may start right away
    setTimeout(() => { for (const l of old) { try { l.src.stop(); l.g.disconnect(); } catch { /* gone */ } } }, 600);
  }
  get on() { return this.layers.length > 0; }
  // where it is (x, y, z), its travel time and how dulled it is by the air
  place(x, y, z, target, air) {
    const A = this.A, t = A.ctx.currentTime, pan = this.pan;
    if (pan.positionX) { pan.positionX.setTargetAtTime(x, t, 0.03); pan.positionY.setTargetAtTime(y, t, 0.03); pan.positionZ.setTargetAtTime(z, t, 0.03); } else pan.setPosition(x, y, z);
    // a jump (a camera cut, a new owner): the delay goes there at once, or the pitch would swoop
    if (Math.abs(target - this.dl.delayTime.value) > 0.12) { this.dl.delayTime.cancelScheduledValues(t); this.dl.delayTime.setValueAtTime(target, t); } else this.dl.delayTime.setTargetAtTime(target, t, 0.08);
    A.set(this.air.frequency, air, 0.1);
  }
  level(v, t = 0.08) { this.A.set(this.out.gain, v, t); }
  dispose() { this.kill(); try { this.pan.disconnect(); } catch { /* gone */ } }
}

// a faded sound's node (and its source) ended once it's silent: on its own, so that the timer holds no World meanwhile
function endSoon(node, src) { setTimeout(() => { try { src?.stop(); node.disconnect(); } catch { /* gone */ } }, 300); }

export class WorldSound {
  constructor(audio, world, traffic) {
    this.A = audio; this.world = world; this.traffic = traffic; this.on = !!audio.ctx;
    if (!this.on) return;
    const A = audio;
    // 'world' slider; muffled by the cockpit filter like wind. Low shelf: truck/train bass a tablet can't play only eats limiter headroom
    this.low = A.ctx.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 160; this.low.gain.value = -8;
    this.bus = A.gain(1); this.bus.connect(this.low); this.low.connect(A.airBus);
    this.voices = Array.from({ length: VOICES }, (_, k) => (k < CARS ? new Spot(A, this.bus, 10) : k < CARS + PLANES ? new Spot(A, A.engBus, 14) /* (the engines' slider) */ : k === CARS + PLANES ? new Spot(A, this.bus, 100) : new Spot(A, this.bus, 50, 0.7))); // (gentle roll-off on the river: it's a line of sound, not a point)
    this.beds = []; this.others = new Map(); this.ids = 0; this.clips = 0;
    const W = WorldK.of(world), E = W.E, facts = KINDS.flatMap((k) => { const { idle, high } = SAMPLE_ENGINES[k], r = RPM_RANGE[k]; return [idle ? 1 : 0, idle?.[1] ?? 0, idle?.[2] ?? 0, high ? 1 : 0, high?.[1] ?? 0, high?.[2] ?? 0, SAMPLE_LEVEL[k] || 1, r ? r[0] : NaN, r ? r[1] : NaN]; }), types = traffic?.vehicles?.K.types || [];
    this.S = new KeptK(W, E.hsSize(), (K) => { this.about(K); for (const o of this.others.values()) o.ac = o.kinds = null; }); E.areset(); // (their engines' kinds went with the old module)
    E.hsNew(this.S.p, PLACES[world.loc.id] || 0, (Math.random() * 4294967296) >>> 0, putIn(E, Float64Array.from(facts), E.aalloc), putIn(E, Uint8Array.from(types, (t) => (HEAVY.has(t) ? 1 : 0)), E.aalloc), types.length); this.about(W);
  }
  // what of the place it reads, once: the towns, and the real railways (OSM), but for their tunnels
  about(K) {
    const w = this.world, E = K.E, towns = (w.net?.towns || []).flatMap((t) => [t.c.x, t.c.z, t.size]), pts = [], of = []; (w.real?.osm?.rails || []).forEach(([, , flat, , tun], i) => { if (tun) return; for (let k = 0; k < flat.length; k += 2) { pts.push(flat[k], flat[k + 1]); of.push(i); } });
    E.areset(); E.hsAbout(this.S.p, w.real?.waterAt ? 1 : 0, putIn(E, Float64Array.from(towns), E.aalloc), towns.length / 3, putIn(E, Float64Array.from(pts), E.aalloc), putIn(E, Int32Array.from(of), E.aalloc), of.length);
  }
  // which of the clips have loaded, a bit each (none goes again)
  get loaded() { if (!this.full) { this.clips = CLIPS.reduce((m, n, k) => (!n || this.A.has(n) ? m | (1 << k) : m), 0); this.full = CLIPS.every((n) => !n || this.A.has(n)); } return this.clips; }
  // the other players' vehicles, each lent as it is
  hear(players) {
    const { K, p } = this.S, L = [...(players || [])]; for (const [pl, o] of this.others) if (!L.includes(pl)) { if (o.kinds) K.E.hfree(o.kinds); this.others.delete(pl); }
    for (const pl of L) {
      const ac = pl.remote?.ac; if (!ac) continue; let o = this.others.get(pl); if (!o) this.others.set(pl, (o = { id: ++this.ids }));
      if (o.ac !== ac) { if (o.kinds) K.E.hfree(o.kinds); o.ac = ac; o.kinds = putIn(K.E, Int8Array.from([...ac.parts.filter((q) => q.engine).map((q) => (KINDS.includes(q.engine.sound) ? KINDS.indexOf(q.engine.sound) : isMotor(q.engine.sound) ? 0 : -1)), -1])); } // (a car or a boat: the piston recording stands in)
      lent(ac, K, (d, n) => K.E.hsOther(p, o.id, !ac.dead && ac.root.visible ? 1 : 0, d, n, o.kinds));
    }
  }
  update(f, lp, dt, players, cockpit = false) {
    if (!this.on || !lp) return; const w = this.world, S = this.S.in(w), { E } = S, T = this.traffic, V = T?.vehicles?.K, M = T?.movers; if (V && V.W !== S.K) V.moved(S.K); M?.here(); this.hear(players);
    const G = w.loc.id === 'nyc' && w.towns?.city?.grid, r = G ? E.hsLooks(S.p, dt, lp.x, lp.y, lp.z) : 0, Y = w.W, clips = this.loaded;
    E.hsFrame(S.p, dt, lp.x, lp.y, lp.z, (cockpit ? 1 : 0) | (w.night ? 2 : 0) | (Y?.storm ? 4 : 0), Y?.wind || 0, w.rain?.visible ? Y.rain : 0, clips, r ? G.E.soAround(G.p, lp.x, lp.z, r) : -1, V?.S || 0, M?.p || 0);
    this.play(S.view(ALL));
  }
  play(N) {
    const A = this.A; this.voices.forEach((s, k) => {
      const o = k * VOICE, on = N[o + 1] !== 0; if (s.on && (!on || s.gen !== N[o])) s.release(); if (!on) return;
      if (s.gen !== N[o]) { s.gen = N[o]; s.start([N[o + 2], N[o + 3]].filter((c) => c >= 0).map((c) => CLIPS[c])); s.out.gain.value = 0; }
      s.place(N[o + 4], N[o + 5], N[o + 6], N[o + 7], N[o + 8]); s.layers.forEach((l, i) => { A.set(l.g.gain, N[o + 11 + i], 0.1); A.set(l.src.playbackRate, N[o + 13 + i], 0.1); }); s.level(N[o + 9], N[o + 10]);
    });
    for (let k = 0; k < BEDS; k++) this.bed(k, N[BED0 + k * BED], N[BED0 + k * BED + 1] !== 0, N[BED0 + k * BED + 2], N[BED0 + k * BED + 3]);
    for (let k = 0; k < N[NSHOT]; k++) { const o = NSHOT + 1 + k * SHOT; this.shot(CLIPS[N[o]], N[o + 1], N[o + 2], N[o + 3], N[o + 4], N[o + 5], N[o + 6], N[o + 7], N[o + 8]); }
  }
  // a looping bed that only exists while it's audible: created on fade-in, stopped a few seconds after fading out. The rain on the canopy isn't muffled: it's on the glass right next to you
  bed(k, gen, on, v, rate) {
    const A = this.A; let b = this.beds[k]; if (b && (!on || b.gen !== gen)) { try { b.src.stop(); b.g.disconnect(); } catch { /* gone */ } b = this.beds[k] = null; } if (!on) return;
    if (!b) { const src = A.loop(CLIPS[k]), g = A.gain(0); src.connect(g); g.connect(k === CANOPY ? A.amb : this.bus); b = this.beds[k] = { src, g, gen }; }
    A.set(b.g.gain, v, 1.2); if (rate) A.set(b.src.playbackRate, rate, 0.8);
  }
  // a single sound with distance roll-off, air absorption and travel delay
  shot(name, x, y, z, gain, ref, delay, rate, air) {
    const A = this.A, b = A.buffers[name]; if (!b) return;
    const src = A.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = A.gain(gain), lpf = A.filt('lowpass', air, 0.5);
    const pan = A.ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = ref; pan.rolloffFactor = 1; pan.maxDistance = 1e5;
    if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; } else pan.setPosition(x, y, z);
    src.connect(g); g.connect(lpf); lpf.connect(pan); pan.connect(this.bus);
    src.start(A.ctx.currentTime + delay); src.onended = () => { g.disconnect(); pan.disconnect(); };
  }

  dispose() {
    if (!this.on) return; this.on = false; const { E, p } = this.S;
    for (const s of this.voices) s.dispose();
    for (const b of this.beds) if (b) { this.A.set(b.g.gain, 0, 0.05); endSoon(b.g, b.src); }
    this.A.set(this.bus.gain, 0, 0.05); endSoon(this.bus);
    for (const o of this.others.values()) if (o.kinds) E.hfree(o.kinds); this.others.clear(); E.hsEnd(p); this.S.end();
  }
}
