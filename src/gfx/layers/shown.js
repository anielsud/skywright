// What a layer's drawables show, sent when it changes; all of it again when the layer itself was hidden or shown (ctx.on), as
// Layers.show has then set every one of its drawables at once. A frame: begin(ctx), is(item, whether it shows) for each, end(g).
export class Shown {
  constructor() { this.on = null; this.fresh = true; this.ids = []; this.vals = []; }
  begin(ctx) { this.fresh = ctx.on !== this.on; this.on = ctx.on; return this; }
  // item: { d } a drawable, or { R } a lean vehicle's pieces (vehicle.js: one with nothing in it stays hidden); its `sent` is whether it shows
  is(it, v) {
    v = !!(v && this.on); if (v === it.sent && !this.fresh) return; it.sent = v;
    if (it.R) for (const p of it.R.ps) { this.ids.push(p.d); this.vals.push(v && p.n > 0); } else { this.ids.push(it.d); this.vals.push(v); }
  }
  end(g) { if (!this.ids.length) return; g.visibility(this.ids, this.vals); this.ids.length = this.vals.length = 0; }
}
