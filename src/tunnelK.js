// The wind tunnel's sums, the page's side of kern/tunnel.h: a vehicle held in the wind, or swinging free on its sting; and what its shape will do.
import * as FK from './flightK.js';
import { noWorld } from './worldK.js';
import { owned } from './keptK.js';

// (kern/tunnel.h Tunnel, in its order)
const AT = {}; let _n = 0; for (const [k, n = 1] of [['V'], ['aoa'], ['beta'], ['free'], ['held'], ['wingArea'], ['span'], ['th'], ['ps'], ['thd'], ['psd'], ['F', 3], ['T', 3], ['Fw', 3], ['q', 4], ['mach'], ['stallFrac'], ['stalled'], ['stallAt'], ['liftMax'], ['margin'], ['pitchStiff'], ['yawStiff'], ['stallSharp']]) { AT[k] = _n; _n += n; }
const SWING = ['th', 'ps', 'thd', 'psd'], some = (v) => (Number.isNaN(v) ? null : v);

export class TunnelK {
  constructor(ac, wingArea) { this.ac = ac; this.wingArea = wingArea; this.E = noWorld().E; this.p = owned(this, this.E, this.E.tunNew() >>> 0); }
  get d() { const b = this.E.memory.buffer; return b === this.b ? this._d : ((this.b = b), (this._d = new Float64Array(b, this.p, _n))); }
  // st: the tunnel's state (windTunnel.js st), piv: its swing, span: the wings', across the wind
  tell(st, piv, span) { const d = this.d; d[AT.V] = st.V; d[AT.aoa] = st.aoa; d[AT.beta] = st.beta; d[AT.free] = st.pivot ? 1 : 0; d[AT.held] = piv.held ? 1 : 0; d[AT.wingArea] = this.wingArea; d[AT.span] = span || 1; for (const k of SWING) d[AT[k]] = piv[k]; }
  ask(st, f) { const c = this.ac.ctl; c.pitch = st.elev; c.roll = st.ail; c.yaw = st.rud; FK.inTunnel(this.ac, st.flaps, f); return this.d; }
  // dt s on: the forces and all that's shown, into `to` (the tunnel)
  step(to, dt) {
    const { st, piv } = to; this.tell(st, piv, to.flow.span); const d = this.ask(st, (E, p, n) => E.tunStep(this.p, p, n, dt)), v = (o, k) => o.set(d[AT[k]], d[AT[k] + 1], d[AT[k] + 2]);
    for (const k of SWING) piv[k] = d[AT[k]]; v(to.F, 'F'); v(to.T, 'T'); v(to.Fw, 'Fw'); to.q.set(...d.subarray(AT.q, AT.q + 4)); to.stallFrac = d[AT.stallFrac]; to.stalled = d[AT.stalled] !== 0; to.mach = d[AT.mach];
  }
  // where it stalls (null: nowhere in the range) and how it's balanced
  study(to) { this.tell(to.st, to.piv, to.flow.span); const d = this.ask(to.st, (E, p, n) => E.tunStudy(this.p, p, n)); to.stallAt = some(d[AT.stallAt]); to.liftMax = d[AT.liftMax]; to.pitchMargin = some(d[AT.margin]); to.pitchStiff = d[AT.pitchStiff]; to.yawStiff = d[AT.yawStiff]; }
  // ten numbers a lifting strip, as the last step left them (kern/flight.h aero's probe): the checks
  strips(n) { return new Float64Array(this.E.memory.buffer, this.E.tunStrips(this.p) >>> 0, n * 10); }
}
