// The shader program pool (src/programPool.js, #501) on a fake WebGL2 context: a program three.js links with pooled
// sources stands on the pooled program (no compile, no link of its own; every program call goes to the pooled one),
// one three.js program per pooled program at a time, back to the pool when three.js deletes its own; anything else
// compiles and links as before. Counts and identities only, no clock.
import * as PP from '../../src/programPool.js';

export const nodeSuite = { files: ['src/programPool.js', 'tools/test/programpool.js'] };
export function cases() { return [{ id: 'program pool' }]; }

class FakeGL {
  constructor() { this.log = []; this.n = 0; this.canvas = { addEventListener() {} }; Object.assign(this, { VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, SYNC_STATUS: 4, SIGNALED: 5 }); }
  getExtension() { return null; }
  createShader(t) { return { sh: ++this.n, t }; } shaderSource() {} compileShader(s) { this.log.push(['compile', s.sh]); } deleteShader() {}
  createProgram() { return { prog: ++this.n }; } attachShader() {} bindAttribLocation() {} linkProgram(p) { this.log.push(['link', p.prog]); }
  deleteProgram(p) { this.log.push(['delete', p.prog]); } useProgram(p) { this.used = p; } getUniformLocation(p, n) { return { p, n }; }
  getProgramParameter(p) { return p; } fenceSync() { return {}; } getSyncParameter() { return this.SIGNALED; } deleteSync() {} flush() {}
}

export async function runCase(c) {
  const out = [], check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  globalThis.WebGL2RenderingContext ??= FakeGL;
  const gl = new FakeGL(); PP.install({ getContext: () => gl }, () => true);
  // three.js's way of making a program
  const make = (vs, fs) => { const p = gl.createProgram(), a = gl.createShader(gl.VERTEX_SHADER), b = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(a, vs); gl.compileShader(a); gl.shaderSource(b, fs); gl.compileShader(b); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return p; };
  const T = PP._test;
  T.add('vsA', 'fsA', ''); T.add('vsB', 'fsA', '');
  T.setMode('load'); T.pump(); T.setMode('off');
  const pooled = [...T.pool.get('vsA').values()][0].prog;
  check('pooled programs compiled and linked ahead', pooled && gl.log.filter((x) => x[0] === 'link').length === 2, JSON.stringify(gl.log));
  PP.starting('x'); gl.log.length = 0;
  const p1 = make('vsA', 'fsA');
  check('a pooled pair: no compile, no link', gl.log.length === 0, JSON.stringify(gl.log));
  gl.useProgram(p1); check('its calls go to the pooled program', gl.used === pooled && gl.getUniformLocation(p1, 'u').p === pooled && gl.getProgramParameter(p1) === pooled);
  const p2 = make('vsA', 'fsA');
  check('the same pair again while held: compiled and linked itself', gl.log.filter((x) => x[0] === 'compile').length === 2 && gl.log.some((x) => x[0] === 'link' && x[1] === p2.prog), JSON.stringify(gl.log));
  gl.useProgram(p2); check('and not aliased', gl.used === p2);
  gl.log.length = 0; gl.deleteProgram(p1);
  check('three.js deleting its program keeps the pooled one', gl.log.length === 1 && gl.log[0][1] === p1.prog, JSON.stringify(gl.log));
  const p3 = make('vsA', 'fsA'); gl.useProgram(p3);
  check('released: the next one stands on it again', gl.used === pooled);
  gl.log.length = 0; const p4 = make('vsA', 'fsX');
  check('a pooled vertex shader with a new fragment shader: both compiled at the link', gl.log.filter((x) => x[0] === 'compile').length === 2 && gl.log.at(-1)[0] === 'link', JSON.stringify(gl.log));
  gl.useProgram(p4); check('unpooled: its own program', gl.used === p4);
  const st = PP.take(); check('counts: 2 hits, 2 misses', st.pool_hit === 2 && st.pool_miss === 2, JSON.stringify(st));
  return out;
}
