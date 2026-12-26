// Node suite: a vehicle held whole in compiled code (kern/vessel.h, src/vesselK.js): every stock vehicle flown from a start, knocked, scorched, a part broken off, its wheels half way; then either
// flown into the ground, or mended in the air and put down in the sea. After every frame its pieces (whole, dented and lying about) are where numbers can be, and it is drawn all the while, as Low and
// Medium have it and as High and Ultra do, by a renderer that refuses what the real one would. In the end nothing is left of it.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { PlayPart as PlayK } from './pieces.js';
import { Effects } from '../../src/effects.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { FLIGHT, Shown } from '../../src/gfx/layers/vehicleShow.js';
import { MATS } from '../../src/gfx/matNames.js';
import { IDS } from '../../src/penIds.js';
import { foldsOf, knocked, shownNow, tableOf } from './knocks.js';
import { rng } from './bench.js';
import { TapeCore } from './tapecore.js';
export const nodeSuite = { files: ['kern/vessel.h', 'kern/play.h', 'kern/craft.h', 'kern/build/seen.h', 'kern/build/motion.h', 'kern/build/show.h', 'src/vesselK.js', 'src/built.js', 'src/aircraft.js', 'src/playK.js', 'src/gfx/layers/vehicleShow.js', 'tools/test/knocks.js', 'tools/test/pieces.js', 'tools/test/vesselk.js'] };
export const cases = ({ presets }) => presets.flatMap((p, k) => ['wrecked', 'mended'].map((how) => ({ id: `${p.name}, ${how}`, k, how, world: 'islands', key: p.name, cost: 4 })));
const DT = [1 / 60, 1 / 60, 0.022, 0.05, 1 / 120], NAMES = MATS.slice(1).filter((n) => /^vehicle_(low|lean|lamp)/.test(n)), N = 170;
function layer() {
  const C = new TapeCore(), c = C.ctx(undefined, true), tex = (o) => C.give('tex', IDS.take(1, 1), o);
  Object.assign(c, { caster: true, scene: {}, own: { texture: [] }, texture: (d) => { const id = tex({ ...d }); c.own.texture.push(id); return id; } }); Object.assign(c.gfx, { core: C, flush() {}, uploadImage() {}, generateMipmaps() {}, textureData(id, d) { C.tex.get(id).data = d; }, destroyTexture(id) { C.given.delete('tex' + id); C.drop('tex', id); } }); return { C, c };
}
// -> what about it is not a number, or ''
function unsound(B, full) {
  const fine = (L) => L.every(Number.isFinite), T = tableOf(B);
  if (!fine([...B.root.matrixWorld.elements])) return 'where it is';
  for (let o = 0; o < B.rows.length * 2 * 16; o += 16) if (T[o + 15] && !fine([...T.slice(o, o + 16)])) return `row ${o / 16}`;
  if (B.solos.some((q) => q.visible && !fine([...q.matrix.elements]))) return 'a loose piece';
  if (foldsOf(B).some((f) => !fine(f.slice(1)))) return 'where a leg folds';
  if (full) for (const k of knocked(B)) for (const l of B.hurtLots(k)) if (!l.geometry.attributes.position.array.every(Number.isFinite)) return `what hurt part ${k} is drawn from`;
  return '';
}
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), design = presets[c.k], out = [], ok = (name, why, said) => out.push({ name: `${c.id}: ${name}`, ok: !why, why: String(why || said || '') }), page = document.getElementById, dice = Math.random; document.getElementById = (k) => (k === 'c' ? { height: 900 } : page.call(document, k));
  const count = () => noWorld().E.vsCount(), n0 = count(), sea = c.how === 'mended', saw = { off: 0, hurt: 0, dead: 0, back: 0 }, M = TapeCore.mats(NAMES), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), cost = [];
  const fly = () => {
    Math.random = rng(5); world.reset(); world.flora?.reset(); world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); let seeds = 7; Math.random = () => 0.5; const ac = new Aircraft(structuredClone(design), REALISM.sim), spot = sea ? wet(world) : new THREE.Vector3(900, 0, 600); Math.random = rng(++seeds);
    ac.spawn(env, spot, 0.6, { air: true, alt: 60, speed: ac.isHeli ? 25 : 55 }); ac.gearT = 1; const effects = new Effects({ flash: false, world }), traffic = { vehicles: { K: { S: 0 }, contacts: () => ({ bump: 0, knocked: false }) }, birdStrikes: () => [] }; let lost = '';
    ac.engineRunning = true; const K = new PlayK({ world, ac, effects, traffic, running: true, started: () => 0.8 });
    const shows = [false, true].map((fine) => { const { C, c: ctx } = layer(); return { C, ctx, S: new Shown(ctx, M, { room: FLIGHT, fine }) }; }), mid = ac.parts.filter((p, k) => k && ac.parts.length > 2)[ac.parts.length >> 1] || null;
    for (let i = 0; i < N; i++) {
      const dt = DT[(i * 7 + (i >> 3)) % 5], a = i > 20 && !sea ? -0.9 : Math.sin(i / 9) * 0.6; const C = { pitch: a, roll: Math.sin(i / 14) * 0.4, yaw: 0.2, throttle: 0.8, gas: i % 40 < 30 ? 0.8 : 0, rev: 0, hand: 0, brake: 0 };
      for (const E of new Set([noWorld().E, WorldK.of(world).E])) E.rdChance(i + 1); /* (how a piece flies off: chance) */ if (i === 5) ac.gearDown = false; if (i === 40) ac.gearDown = true; if (i === 12) ac.flaps = 2;
      if (i === 15) for (const p of ac.parts.filter((q) => q.engine).slice(0, 1)) ac.damage(p, p.hp * 0.75); if (i === 25 && mid?.alive) ac.breakPart(mid.i, 'hit'); if (i === 30) { const p = ac.parts.at(-1); if (p.alive && ac.parts.length > 1) ac.damage(p, p.hp * 1.2); } if (i === 34 && sea) ac.damage(ac.parts[0], ac.parts[0].hp * 0.6);
      if (i === 70 && !sea) { ac.v.set(ac.v.x, -90, ac.v.z); } if (i === 110 && sea) ac.v.set(ac.v.x, -70, ac.v.z);
      const L = K.fly(dt, C, env, { high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: false }), [d] = K.look().out; ac.happened(L); ac.events.length = 0;
      shownNow(ac, d); K.lie(); ac.after(); /* (as src/main.js stepFlight has it) */
      if (sea && i === 80) saw.back = ac.repair();
      { if (ac.vessel.nOff) saw.off++; if (ac.dead) saw.dead++; if (knocked(ac.built).length) saw.hurt++; ac.root.updateMatrixWorld(true); cam.position.copy(ac.x).add(new THREE.Vector3(4, 2, i % 50 > 40 ? 300 : 12)); cam.updateMatrixWorld(true); for (const s of shows) { s.S.is(ac.built, () => ({ built: ac.built })); const w = s.C.words; s.S.now.bareArt = false; /* (in Node a scheme's art never comes, and says it has) */ s.S.frame(true, cam); if (i > 60) cost.push(s.C.words - w); } }
      lost ||= unsound(ac.built, i % 40 === 39 || i === N - 1) && `frame ${i}: ${unsound(ac.built, true)}`;
    }
    let bad = ''; for (const s of shows) { s.S.is(null); s.S.frame(true, cam); s.ctx.pen?.drop(); bad ||= s.C.bad.join('; ') || s.C.left().join(); s.S.end(); } K.end(); effects.dispose(); ac.end(); return { lost, bad, rows: ac.built.rows.length };
  };
  try {
    const Z = fly(); ok('every number of it is finite, every frame', Z.lost, `${N} frames, ${Z.rows} rows; off in ${saw.off}, hurt in ${saw.hurt}, a wreck in ${saw.dead}`);
    ok('it came to what it was to', design.parts.length < 3 || (saw.hurt && saw.off && (sea ? saw.back : 1)) ? '' : JSON.stringify(saw)); ok('nothing the renderer refuses, nothing left with it', Z.bad, `${Math.max(...cost)} words at most in a frame`); ok('nothing left of it', count() === n0 ? '' : `${count() - n0} more vehicles than before`);
  } finally { Math.random = dice; document.getElementById = page; }
  return out;
}
// open water, deep and wide
let sea = null; function wet(w) { if (sea) return sea.clone(); const R = rng(2); for (let i = 0; i < 1e5; i++) { const x = (R() - 0.5) * 8000, z = (R() - 0.5) * 8000; if ([[0, 0], [300, 0], [-300, 0], [0, 300], [0, -300]].every(([a, b]) => w.heightAt(x + a, z + b) < w.waterLevel - 6)) return (sea = new THREE.Vector3(x, 0, z)).clone(); } throw new Error('no open water'); }
