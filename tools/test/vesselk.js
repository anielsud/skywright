// Node suite: a vehicle held whole in compiled code (kern/vessel.h, src/vesselK.js) against the JavaScript that held it together (tools/test/ref/vessel): every stock vehicle flown twice from the
// same start, by the same hands, and in both: knocked, scorched, a part broken off, its wheels half way; then either flown into the ground, or mended in the air and put down in the sea. After every frame
// where each of its pieces is, whole, dented and lying about; its flames, lamps and discs; its people; where its folding legs are cut; which parts are off and which hurt; and what the hurt ones are drawn
// from. The new one is drawn all the while, as Low and Medium have it and as High and Ultra do, by a renderer that refuses what the real one would. In the end nothing is left of it.
import * as THREE from 'three';
import { OldHits } from './ref/hits.js';
import { Aircraft as Was } from './ref/vessel/aircraft.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { PlayK } from '../../src/playK.js';
import { Effects } from '../../src/effects.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { FLIGHT, Shown } from '../../src/gfx/layers/vehicleShow.js';
import { MATS } from '../../src/gfx/matNames.js';
import { IDS } from '../../src/penIds.js';
import { foldsOf, knocked, shownNow, tableOf } from './knocks.js';
import { rng } from './bench.js';
import { TapeCore } from './tapecore.js';
export const nodeSuite = { files: ['kern/vessel.h', 'kern/play.h', 'kern/craft.h', 'kern/build/seen.h', 'kern/build/motion.h', 'kern/build/show.h', 'src/vesselK.js', 'src/built.js', 'src/aircraft.js', 'src/playK.js', 'src/gfx/layers/vehicleShow.js', 'tools/test/ref/vessel/*', 'tools/test/knocks.js', 'tools/test/vesselk.js'] };
export const cases = ({ presets }) => presets.flatMap((p, k) => ['wrecked', 'mended'].map((how) => ({ id: `${p.name}, ${how}`, k, how, world: 'islands', key: p.name, cost: 4 })));
const DT = [1 / 60, 1 / 60, 0.022, 0.05, 1 / 120], NAMES = MATS.slice(1).filter((n) => /^vehicle_(low|lean|lamp)/.test(n)), N = 170;
function layer() {
  const C = new TapeCore(), c = C.ctx(undefined, true), tex = (o) => C.give('tex', IDS.take(1, 1), o);
  Object.assign(c, { caster: true, scene: {}, own: { texture: [] }, texture: (d) => { const id = tex({ ...d }); c.own.texture.push(id); return id; } }); Object.assign(c.gfx, { core: C, flush() {}, uploadImage() {}, generateMipmaps() {}, textureData(id, d) { C.tex.get(id).data = d; }, destroyTexture(id) { C.given.delete('tex' + id); C.drop('tex', id); } }); return { C, c };
}
// what's drawn of it now, as numbers; hurt: what its hurt parts are drawn from too
function state(B, now, full) {
  const S = {}, T = now ? tableOf(B) : B.craft.table().slice(); S.root = B.root.matrixWorld.elements.slice(); S.T = T; S.solo = B.solos.map((q) => [q.visible, q.visible ? [...q.matrix.elements, ...q.colour ?? [], q.clear ?? 0] : null]); S.crew = B.crew.map((c) => [c.root.visible, c.root.visible ? c.root.matrixWorld.elements.slice() : null]);
  S.off = B.tops.map((_, k) => +(now ? B.vessel.off(k) : B.off.has(k))).join(''); S.hurt = now ? knocked(B).join() : [...B.hurt.keys()].sort((a, b) => a - b).join(); S.folds = now ? foldsOf(B) : B.legs.map(({ part, plane: p }) => [part, ...p.normal.toArray(), p.constant]);
  if (full) S.lots = (now ? knocked(B) : [...B.hurt.keys()].sort((a, b) => a - b)).map((k) => { return [k, ...B.hurtLots(k).flatMap((l) => { const P = l.geometry.attributes.position.array; let a = 0, b = 0; for (let i = 0; i < P.length; i++) { a += Math.abs(P[i]); b += P[i] * ((i % 97) + 1); } return [P.length, a, b]; })]; }); return S;
}
const near = (a, b, tol) => a === b || Math.abs(a - b) <= tol;
function apart(a, b, rows) {
  const at = (M, p, o = 0) => [0, 1, 2].map((k) => M[o + k] * p[0] + M[o + 4 + k] * p[1] + M[o + 8 + k] * p[2] + M[o + 12 + k]); if (a.off !== b.off) return `off: ${b.off}, not ${a.off}`; if (a.hurt !== b.hurt) return `hurt: ${b.hurt}, not ${a.hurt}`;
  for (let i = 0; i < 16; i++) if (!near(a.root[i], b.root[i], 1e-4)) return `where it is, ${i}: ${b.root[i]}, not ${a.root[i]}`; if (a.T.length !== b.T.length) return `a table of ${b.T.length}, not ${a.T.length}`;
  for (let r = 0; r < rows * 2; r++) { const o = r * 16, on = a.T[o + 15]; if (on !== b.T[o + 15]) return `row ${r} of ${rows}: ${b.T[o + 15] ? 'there' : 'not there'}`; if (!on) continue; const far = 2e-4 + 1e-5 * Math.hypot(a.T[o + 12], a.T[o + 13], a.T[o + 14]); for (let i = 0; i < 15; i++) if (!near(a.T[o + i], b.T[o + i], far)) return `row ${r}, ${i}: ${b.T[o + i]}, not ${a.T[o + i]}`; }
  for (const [what, A, Z] of [['loose piece', a.solo, b.solo], ['person', a.crew, b.crew]]) for (let k = 0; k < A.length; k++) { if (A[k][0] !== Z[k][0]) return `${what} ${k}: ${Z[k][0] ? 'seen' : 'not seen'}`; if (!A[k][1]) continue; const far = 2e-4 + 1e-5 * Math.hypot(...A[k][1].slice(12, 15)); for (let i = 0; i < A[k][1].length; i++) if (!near(A[k][1][i], Z[k][1][i], far)) return `${what} ${k}, ${i}: ${Z[k][1][i]}, not ${A[k][1][i]}`; }
  for (let k = 0; k < a.folds.length; k++) for (let i = 0; i < 5; i++) if (!near(a.folds[k][i], b.folds[k][i], 2e-3)) return `leg ${k}, ${i}: ${b.folds[k]}, not ${a.folds[k]}`;
  if (a.lots) for (let k = 0; k < Math.max(a.lots.length, b.lots.length); k++) for (let i = 0; i < Math.max(a.lots[k]?.length || 0, b.lots[k]?.length || 0); i++) if (!near(a.lots[k]?.[i], b.lots[k]?.[i], 1e-3 + 1e-6 * Math.abs(a.lots[k]?.[i]))) return `what hurt part ${a.lots[k]?.[0]} is drawn from, ${i}: ${b.lots[k]?.[i]}, not ${a.lots[k]?.[i]}`; return '';
}
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), design = presets[c.k], out = [], ok = (name, why, said) => out.push({ name: `${c.id}: ${name}`, ok: !why, why: String(why || said || '') }), page = document.getElementById, dice = Math.random; document.getElementById = (k) => (k === 'c' ? { height: 900 } : page.call(document, k));
  const count = () => noWorld().E.vsCount(), n0 = count(), sea = c.how === 'mended', saw = { off: 0, hurt: 0, dead: 0, back: 0 }, M = TapeCore.mats(NAMES), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), cost = [];
  const fly = (now) => {
    Math.random = rng(5); world.reset(); world.flora?.reset(); OldHits.of(world).reset(); world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); let seeds = 7; Math.random = () => 0.5; const ac = new (now ? Aircraft : Was)(structuredClone(design), REALISM.sim), spot = sea ? wet(world) : new THREE.Vector3(900, 0, 600); Math.random = rng(++seeds);
    ac.spawn(env, spot, 0.6, { air: true, alt: 60, speed: ac.isHeli ? 25 : 55 }); ac.gearT = 1; const effects = new Effects({ flash: false, world }), traffic = { vehicles: { K: { S: 0 }, contacts: () => ({ bump: 0, knocked: false }) }, birdStrikes: () => [] }; const said = [];
    const f = { debris: [] }; ac.engineRunning = true; if (!now) ac.vessel = { p: 0 }; const K = new PlayK({ world, ac, effects, traffic, running: true, started: () => 0.8 });
    const shows = now ? [false, true].map((fine) => { const { C, c: ctx } = layer(); return { C, ctx, S: new Shown(ctx, M, { room: FLIGHT, fine }) }; }) : [], mid = ac.parts.filter((p, k) => k && ac.parts.length > 2)[ac.parts.length >> 1] || null;
    for (let i = 0; i < N; i++) {
      const dt = DT[(i * 7 + (i >> 3)) % 5], a = i > 20 && !sea ? -0.9 : Math.sin(i / 9) * 0.6; const C = { pitch: a, roll: Math.sin(i / 14) * 0.4, yaw: 0.2, throttle: 0.8, gas: i % 40 < 30 ? 0.8 : 0, rev: 0, hand: 0, brake: 0 };
      for (const E of new Set([noWorld().E, WorldK.of(world).E])) E.rdChance(i + 1); /* (how a piece flies off: chance) */ if (i === 5) ac.gearDown = false; if (i === 40) ac.gearDown = true; if (i === 12) ac.flaps = 2;
      if (i === 15) for (const p of ac.parts.filter((q) => q.engine).slice(0, 1)) ac.damage(p, p.hp * 0.75); if (i === 25 && mid?.alive) ac.breakPart(mid.i, 'hit'); if (i === 30) { const p = ac.parts.at(-1); if (p.alive && ac.parts.length > 1) ac.damage(p, p.hp * 1.2); } if (i === 34 && sea) ac.damage(ac.parts[0], ac.parts[0].hp * 0.6);
      if (i === 70 && !sea) { ac.v.set(ac.v.x, -90, ac.v.z); } if (i === 110 && sea) ac.v.set(ac.v.x, -70, ac.v.z);
      const L = K.fly(dt, C, env, { high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: false }), [d] = K.look().out; ac.happened(L); if (!now) for (const e of ac.events) if (e.type === 'debris') { f.debris.push(e.debris); if (f.debris.length > 40) f.debris.shift().drop(); } ac.events.length = 0;
      if (now) { shownNow(ac, d); K.lie(); ac.after(); } else { ac.seen(d); K.pieces().forEach((q, k) => { const g = f.debris[k].group; g.position.copy(q.x); g.quaternion.copy(q.q); }); ac.built.lie(); } /* (as src/main.js stepFlight had it) */
      if (sea && i === 80) { if (now) saw.back = ac.repair(); else { ac.repair(); for (const d of f.debris) if (!d.parts.size) d.drop(); } }
      if (now) { if (ac.vessel.nOff) saw.off++; if (ac.dead) saw.dead++; if (knocked(ac.built).length) saw.hurt++; ac.root.updateMatrixWorld(true); cam.position.copy(ac.x).add(new THREE.Vector3(4, 2, i % 50 > 40 ? 300 : 12)); cam.updateMatrixWorld(true); for (const s of shows) { s.S.is(ac.built, () => ({ built: ac.built })); const w = s.C.words; s.S.now.bareArt = false; /* (in Node a scheme's art never comes, and says it has) */ s.S.frame(true, cam); if (i > 60) cost.push(s.C.words - w); } }
      if (!now) ac.root.updateMatrixWorld(true); said.push(state(ac.built, now, i % 40 === 39 || i === N - 1));
    }
    let bad = ''; for (const s of shows) { s.S.is(null); s.S.frame(true, cam); s.ctx.pen?.drop(); bad ||= s.C.bad.join('; ') || s.C.left().join(); s.S.end(); } K.end(); effects.dispose(); ac.end(); return { said, bad, rows: ac.built.rows.length };
  };
  try {
    const A = fly(false), Z = fly(true); let bad = ''; for (let i = 0; i < N && !bad; i++) { const w = apart(A.said[i], Z.said[i], Z.rows); if (w) { bad = `frame ${i}: ${w}`; if (process.env.DBG) { const L = []; for (let j = i - 3; j < Math.min(N, i + 6); j++) { const a = A.said[j], b = Z.said[j], d = []; for (let r = 0; r < Z.rows * 2; r++) if (a.T[r * 16 + 15] !== b.T[r * 16 + 15]) d.push(`${r}:${a.T[r * 16 + 15]}/${b.T[r * 16 + 15]}`); L.push(`${j} off ${a.off} ${b.off} hurt ${a.hurt} / ${b.hurt} rows ${d}`); } L.push('rows ' + [3, 58].map((r) => [A, Z].map((S) => S.said.slice(i - 25, i + 12).map((q) => q.T[r * 16 + 15]).join('')).join(' ')).join(' | '));console.log(L.join('\n')); } } } ok('every frame as it was', bad, `${N} frames, ${Z.rows} rows; off in ${saw.off}, hurt in ${saw.hurt}, a wreck in ${saw.dead}, ${saw.back} parts put back`);
    ok('it came to what it was to', design.parts.length < 3 || (saw.hurt && saw.off && (sea ? saw.back : 1)) ? '' : JSON.stringify(saw)); ok('nothing the renderer refuses, nothing left with it', Z.bad, `${Math.max(...cost)} words at most in a frame`); ok('nothing left of it', count() === n0 ? '' : `${count() - n0} more vehicles than before`);
  } finally { Math.random = dice; document.getElementById = page; }
  return out;
}
// open water, deep and wide
let sea = null; function wet(w) { if (sea) return sea.clone(); const R = rng(2); for (let i = 0; i < 1e5; i++) { const x = (R() - 0.5) * 8000, z = (R() - 0.5) * 8000; if ([[0, 0], [300, 0], [-300, 0], [0, 300], [0, -300]].every(([a, b]) => w.heightAt(x + a, z + b) < w.waterLevel - 6)) return (sea = new THREE.Vector3(x, 0, z)).clone(); } throw new Error('no open water'); }
