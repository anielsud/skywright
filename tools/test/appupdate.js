// Node suite: when the page offers a newer Android app, and what Settings says of one (src/page/appUpdate.js), with a stand-in for the app.
import { appUpdate } from '../../src/page/appUpdate.js';
export const nodeSuite = { files: ['src/page/appUpdate.js', 'tools/test/appupdate.js'], headless: true };
export const cases = () => [{ id: 'app update', cost: 1 }];
export async function runCase() {
  const out = [], ok = (name, v, why = '') => out.push({ name, ok: !!v, why: v ? '' : String(why) }), A = { says: '', did: [], update: () => A.says, install: () => A.did.push('install'), left: () => A.did.push('left') };
  let state = 'hangar', busy = false; const timers = [], was = globalThis.setTimeout, U = appUpdate({ state: () => state, busy: () => busy, app: () => A }), did = () => A.did.splice(0).join(), next = () => timers.splice(0).forEach((f) => f());
  globalThis.setTimeout = (f) => timers.push(f);
  try {
    for (const s of ['', 'looking', 'fetching', 'later']) { A.says = s; U.poll(); } ok('nothing ready, or refused a while ago: not offered', did() === '');
    A.says = 'ready'; state = 'flight'; U.poll(); U.left(true); ok('never in a flight, stayed in or left', did() === '' && !timers.length); state = 'hangar'; U.poll(); ok('offered in the hangar', did() === 'install');
    busy = true; U.poll(); U.poll(); ok('not while they are at something: one wait, not two', did() === '' && timers.length === 1); busy = false; next(); ok('offered once they stop', did() === 'install');
    busy = true; U.poll(); state = 'flight'; busy = false; next(); ok('they flew off instead: not offered', did() === ''); state = 'hangar';
    U.left(true); ok('left from the hangar: the app is told', did() === 'left'); U.left(false); ok('left in the middle of something: not', did() === '');
    const wait = async () => { A.says = 'fetching'; }; A.says = 'looking'; ok('Settings: one is downloading', /downloading/.test(await U.now(wait))); A.says = 'ready'; ok('Settings: one is ready, and asked for', /ready/.test(await U.now(wait)) && did() === 'install');
    state = 'flight'; ok('Settings in a flight: said, not asked', /in the hangar/.test(await U.now(wait)) && did() === ''); A.says = ''; ok('Settings: none newer', (await U.now(wait)) === null); A.says = 'looking'; ok('Settings: no answer', /online/.test(await U.now(async () => {})));
    const B = appUpdate({ state: () => 'hangar', busy: () => false, app: () => undefined }); B.poll(); B.left(true); ok('in a browser: nothing', (await B.now()) === null); const C = appUpdate({ state: () => 'hangar', busy: () => false, app: () => ({ whole() {} }) }); C.poll(); C.left(true); ok('in an app from before this: nothing', (await C.now()) === null);
  } finally { globalThis.setTimeout = was; }
  return out;
}
