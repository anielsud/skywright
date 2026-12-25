// Engine voices for things that drive and sail: cars, motorbikes and boats (the 'drive' and 'marine' engines). The plane
// engines use recorded clips (audio.js SAMPLE_ENGINES); a dirt bike through a Cessna recording sounded like a Cessna, so
// these are synthesized from what makes each engine sound the way it does:
//   - the firing rate: rpm / 60 × cylinders / 2 for a four-stroke. A single-cylinder thumper fires 15-90 times a second
//     (each bang is heard: brap-brap), a V8 50-450 (a rumble), an inline-four sport bike up to 450 (a scream);
//   - the real engine's rev range (Motor::KIND), not the physics' rpm (which only says how far along idle..max it is);
//   - a gearbox (audio only) for wheeled vehicles: the revs follow the driven wheels (spinning wheels rev it up, locked
//     ones stall it to idle), climb in each gear and drop at each change up; the clutch slips pulling away, and with the
//     wheels off the ground (jumps) it revs freely up to the rev limiter. Boats: the propeller's load (Motor::rev);
//   - lumpiness at idle (a single's thump, a cross-plane V8's burble), exhaust rasp chopped by the firing pulses, the
//     exhaust/intake resonance (a band that rises with the revs), and the extras: a supercharger whine, an outboard's
//     gearcase whine, a jet ski's impeller rush, the wet-exhaust burble of an engine exhausting into the water.
// What makes each of them sound so in numbers (its revs, gearbox, mix) is in kern/heard.h (Motor), which works the voice out a
// frame at a time; audio.js owns the voice's spatial chain (v.out -> panner), makeMotor builds the source graph into v.out.
// Here, what a voice is built of: its cylinders, its firing pulse's spectrum, how sharp its resonance is, and which extras it has
import { noWorld } from '../../../../src/worldK.js';
import { owned } from '../../../../src/keptK.js';

export const MOTOR = {
  dirtbike: { cyl: 1, wave: 'thump', formQ: 3 },
  sportbike: { cyl: 4, wave: 'four', formQ: 2 },
  v8: { cyl: 8, wave: 'v8', formQ: 1.6, whine: true },
  outboard: { cyl: 6, wave: 'four', formQ: 2, whine: true, water: true },
  inboard: { cyl: 8, wave: 'v8', formQ: 1.5, water: true },
  jetski: { cyl: 3, wave: 'four', formQ: 2.2, whine: true, water: true, rush: true },
};
export const MOTORS = Object.keys(MOTOR); // (their numbers there: Motor::KIND)
export const isMotor = (kind) => kind in MOTOR;

const WAVES = { // harmonic n of the firing rate -> amplitude
  thump: (n) => (n === 1 ? 1 : n === 2 ? 0.9 : n === 3 ? 0.8 : 0.75) / n ** 0.55, // a sharp, barky pulse
  four: (n) => (n % 2 ? 0.8 : 1) / n ** 1.05, // smooth and even
  v8: (n) => (n % 2 ? 0.65 : 1) / n ** 0.8,
};

export function makeMotor(A, v, kind) {
  const M = MOTOR[kind], to = (node) => node.connect(v.out);
  A.motorWaves ||= {};
  const wave = (A.motorWaves[M.wave] ||= A.makeWave(WAVES[M.wave]));
  v.motor = M; v.kind = MOTORS.indexOf(kind);
  // the firing pulses, plus a half-rate thump (the uneven beat at idle), driven through a soft clipper
  v.o1 = A.osc(null, 40, wave); A.wobble(v.o1.detune, M.cyl === 1 ? 30 : 14, M.cyl === 1 ? 9 : 6);
  v.lo = A.osc('triangle', 20); v.log = A.gain(0); v.lo.connect(v.log);
  v.pre = A.gain(1); v.o1.connect(v.pre); v.log.connect(v.pre);
  v.sh = A.shape(); v.pre.connect(v.sh);
  v.lp = A.filt('lowpass', 800, 0.9); v.sh.connect(v.lp);
  v.body = A.gain(0.7); v.lp.connect(v.body); to(v.body);
  v.form = A.filt('bandpass', 600, M.formQ); v.fg = A.gain(0.9); v.sh.connect(v.form); v.form.connect(v.fg); to(v.fg);
  // rasp: noise chopped by the firing pulses (the "brrr" in the exhaust note)
  v.rn = A.noise(); v.rf = A.filt('bandpass', 2000, 0.9); v.rg = A.gain(0); v.rn.connect(v.rf); v.rf.connect(v.rg); to(v.rg);
  v.ram = A.osc('sine', 40); v.ramg = A.gain(0); v.ram.connect(v.ramg); v.ramg.connect(v.rg.gain);
  // exhaust breath
  v.bn = A.noise('brown'); v.bf = A.filt('bandpass', 200, 0.8); v.bg = A.gain(0); v.bn.connect(v.bf); v.bf.connect(v.bg); to(v.bg);
  if (M.whine) { v.wh = A.osc('sine', 1000); v.whg = A.gain(0); v.wh.connect(v.whg); to(v.whg); }
  if (M.water) { // wet exhaust: a low gurgle, wobbling as the outlet dips in and out of the water
    v.wn = A.noise('brown'); v.wf = A.filt('lowpass', 300, 1.5); v.wg = A.gain(0); v.wn.connect(v.wf); v.wf.connect(v.wg); to(v.wg);
    v.wl = A.osc('sine', 5); v.wlg = A.gain(0); v.wl.connect(v.wlg); v.wlg.connect(v.wg.gain);
  }
  if (M.rush) { v.jn = A.noise(); v.jf = A.filt('highpass', 1500, 0.7); v.jg = A.gain(0); v.jn.connect(v.jf); v.jf.connect(v.jg); to(v.jg); }
}

// its nodes set for this frame, from the engine's state ({ rpm, spoolT, vmax, bite }) and the vehicle's ({ onGround, groundSpeed, wheelV, surface }); multi: how much louder for how many of them
export function updateMotor(A, v, e, s, multi) {
  const { E } = noWorld(), p = (v.p ||= owned(v, E, E.moNew(v.kind, globalThis.motorSeed(v.kind)) >>> 0));
  E.moSound(p, A.ctx.currentTime, e.rpm || 0, e.spoolT || 0, e.vmax || 0, e.bite ?? 1, s.groundSpeed || 0, s.wheelV ?? NaN, (s.onGround ? 1 : 0) | (s.surface === 'water' ? 2 : 0), v.rateMul ?? 1, multi);
  const [fire, ease, log, pre, lp, form, rf, rg, ram, bf, bg, wh, whg, wg, wl, wlg, jg, gain, fade, , , n, ...pops] = new Float64Array(E.memory.buffer, p, 22 + 32);
  // (the revs are smoothed already: the oscillators follow closely, so the limiter's bounce and a gear change are heard)
  A.set(v.o1.frequency, fire, ease); A.set(v.lo.frequency, fire / 2, ease); A.set(v.ram.frequency, fire, ease);
  A.set(v.log.gain, log); A.set(v.pre.gain, pre); A.set(v.lp.frequency, lp); A.set(v.form.frequency, form);
  A.set(v.rf.frequency, rf); A.set(v.rg.gain, rg); A.set(v.ramg.gain, ram); A.set(v.bf.frequency, bf); A.set(v.bg.gain, bg);
  if (v.wh) { A.set(v.wh.frequency, wh); A.set(v.whg.gain, whg); }
  if (v.wg) { A.set(v.wg.gain, wg); A.set(v.wl.frequency, wl); A.set(v.wlg.gain, wlg); }
  if (v.jg) A.set(v.jg.gain, jg);
  A.set(v.out.gain, gain, fade);
  for (let k = 0; k < n; k++) A.burst('crackle', 'bandpass', pops[k * 4], 1, pops[k * 4 + 1], pops[k * 4 + 2], A.engBus, pops[k * 4 + 3]);
}
