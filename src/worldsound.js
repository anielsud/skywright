// Sounds of the living world around you: road traffic, other players' planes, the airfield's circuit plane and helicopter,
// bird flocks, and the sounds of real places (waterfalls, cowbells on the alpine pastures, train horns along the real railways,
// a city's roar and its sirens) and rushing rivers. Which there are, where, how loud and at what pitch: kern/heard.h, in the
// game. Here: the audio nodes that play them, set to what comes over the border (audio.js apply).
// Everything is positional and goes through the same "far = quieter, duller and later" chain as the engines
// (panner distance roll-off + air-absorption low-pass + propagation delay, which also gives Doppler).
// Cheap on purpose: a few pooled voices for the nearest sources only, ranked a few times a second; everything
// out of earshot has its source stopped, not just muted.
import { CLIPS } from './soundClips.js';

// its numbers: the voices (3 cars, 3 planes, a waterfall, a river), the beds (kern/heard.h Voice, Bed)
const CARS = 3, PLANES = 3, VOICE = 15, VOICES = CARS + PLANES + 2, BEDS = 7, BED = 4, BED0 = VOICES * VOICE, CANOPY = 6;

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
  constructor(audio) {
    this.A = audio; const A = audio;
    // 'world' slider; muffled by the cockpit filter like wind. Low shelf: truck/train bass a tablet can't play only eats limiter headroom
    this.low = A.ctx.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 160; this.low.gain.value = -8;
    this.bus = A.gain(1); this.bus.connect(this.low); this.low.connect(A.airBus);
    this.voices = Array.from({ length: VOICES }, (_, k) => (k < CARS ? new Spot(A, this.bus, 10) : k < CARS + PLANES ? new Spot(A, A.engBus, 14) /* (the engines' slider) */ : k === CARS + PLANES ? new Spot(A, this.bus, 100) : new Spot(A, this.bus, 50, 0.7))); // (gentle roll-off on the river: it's a line of sound, not a point)
    this.beds = [];
  }
  play(N) {
    const A = this.A; this.voices.forEach((s, k) => {
      const o = k * VOICE, on = N[o + 1] !== 0; if (s.on && (!on || s.gen !== N[o])) s.release(); if (!on) return;
      if (s.gen !== N[o]) { s.gen = N[o]; s.start([N[o + 2], N[o + 3]].filter((c) => c >= 0).map((c) => CLIPS[c])); s.out.gain.value = 0; }
      s.place(N[o + 4], N[o + 5], N[o + 6], N[o + 7], N[o + 8]); s.layers.forEach((l, i) => { A.set(l.g.gain, N[o + 11 + i], 0.1); A.set(l.src.playbackRate, N[o + 13 + i], 0.1); }); s.level(N[o + 9], N[o + 10]);
    });
    for (let k = 0; k < BEDS; k++) this.bed(k, N[BED0 + k * BED], N[BED0 + k * BED + 1] !== 0, N[BED0 + k * BED + 2], N[BED0 + k * BED + 3]);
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
    for (const s of this.voices) s.dispose();
    for (const b of this.beds) if (b) { this.A.set(b.g.gain, 0, 0.05); endSoon(b.g, b.src); }
    this.A.set(this.bus.gain, 0, 0.05); endSoon(this.bus);
  }
}
