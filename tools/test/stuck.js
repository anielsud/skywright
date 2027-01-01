// Node suite: the runner itself (node/run.mjs). Cases that never end, one after another in one worker: each is named and failed, and the run goes on to its end (#894: after the second it stood still for good).
// The runner is started on this same suite with STUCK_TRY set, where its cases are the ones that hang.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const TRY = process.env.STUCK_TRY;
export const nodeSuite = { files: ['tools/test/node/run.mjs', 'tools/test/stuck.js'], headless: true };
export const cases = () => (TRY ? ['a loop', 'a loop in a module', 'an answer'] : ['cases that never end']).map((id) => ({ id, cost: TRY ? 1 : 10 }));
// (a module with one function, f: a loop without an end)
const LOOP = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 7, 5, 1, 1, 102, 0, 0, 10, 9, 1, 7, 0, 3, 64, 12, 0, 11, 11);
export async function runCase(c) {
  if (TRY) { if (c.id === 'a loop') for (;;); if (c.id === 'a loop in a module') new WebAssembly.Instance(new WebAssembly.Module(LOOP)).exports.f(); return [{ name: c.id, ok: true }]; }
  const P = spawn(process.execPath, [fileURLToPath(new URL('./node/run.mjs', import.meta.url)), 'stuck', '--jobs', '1'], { env: { ...process.env, STUCK_TRY: '1', TEST_STUCK_S: '2' } }); let said = ''; for (const s of [P.stdout, P.stderr]) s.on('data', (b) => { said += b; });
  const late = setTimeout(() => P.kill('SIGKILL'), 150000), code = await new Promise((r) => P.on('close', r)); clearTimeout(late); /* (it takes about 12 s; one that stands still never ends) */
  const last = said.trim().split('\n').slice(-3).join(' | '), named = (id) => said.includes(`FAIL  stuck: ${id}: never ended`);
  return [{ name: 'the run comes to its end, and fails', ok: code === 1 && / checks in /.test(said), why: `${code}: ${last}` }, { name: 'each that never ended is named', ok: named('a loop') && named('a loop in a module'), why: last }];
}
