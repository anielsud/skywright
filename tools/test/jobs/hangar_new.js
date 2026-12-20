// The hangar in New mode (#642 H1), run by tools/test/jobs.py at the end of the hangar job, in the page it reloaded with
// Settings > Developer > Renderer set to New (its new_renderer step): the builder's loop against the render core's layers.
//   inHangar()   the hangar's layers are made and none failed, and the core draws them; then, on the Kestrel: a held Move
//                step only rewrites the vehicle's part table (no new records), the release's one rebuild is drawn from
//                new batches, a paint and a part placed and removed each draw, and the core reported no error
//   back()       after a flight: the hangar's layers made again, drawn, no core error
// Each returns { ok, detail, fails: [what failed] }; jobs.py prints them as checks.
const S = () => window.__sky;
const frames = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const LAYERS = ['hangar.globals', 'env.root', 'hangar.designGroup', 'hangar.stand', 'hangar.overlay', 'hangar.crew'];

async function settle(timeout = 60) {
  const h = S().hangar, t0 = performance.now();
  for (;;) {
    const L = S().gfx.core.layers?.report() || {};
    const ready = LAYERS.every((id) => L[id]?.ready || L[id]?.failed);
    if (ready && !h.env.loading && !h.env.restoring && !h.job && !h.oldBatch && !h.crewLodLater && h.env.props) break;
    if (performance.now() - t0 > timeout * 1000) throw new Error('the hangar did not settle in New mode: ' + JSON.stringify(L));
    h.needsRender = true; await frames(1);
  }
  h.needsRender = true; await frames(3);
}
const veh = () => S().gfx.core.layers.live.get('hangar.designGroup')?.ctx.veh;
function common(fails) {
  const c = S().gfx.core, L = c.layers.report();
  for (const id of LAYERS) if (!L[id]) fails.push(`layer ${id} not made`); else if (L[id].failed) fails.push(`layer ${id}: ${L[id].failed}`);
  if (c.errors.length) fails.push('core errors: ' + c.errors.slice(0, 5).map((e) => `${e.code}: ${e.message}`).join('; '));
  if (!(c.stats?.draws > 40)) fails.push(`the core drew ${c.stats?.draws} draws in the hangar`);
  return L;
}

export async function inHangar() {
  const fails = [], s = S(), h = s.hangar, out = {};
  await settle(120);
  h.load(s.presets.find((p) => p.name === 'Kestrel')); await settle();
  const L0 = common(fails); out.draws = s.gfx.core.stats.draws; out.env = L0['env.root']?.drawables;
  // a held Move step: the wing's meshes move (hangar.js moveParts), the batches follow; New only rewrites the part table
  const i = h.design.parts.findIndex((p) => /^w_/.test(p.id)), V = veh(), b0 = V.builds, up0 = V.uploads, p0 = [...h.design.parts[i].pos];
  h.sel = i; h.updateSelection(); h.holding = true;
  for (let k = 1; k <= 3; k++) { h.setPosVec(p0.map((x, n) => (n === 1 ? x + 0.05 * k : x)), k === 1); await frames(1); }
  if (V.builds !== b0) fails.push(`a held Move step made the vehicle's records again (${V.builds - b0} builds)`);
  if (!(V.uploads > up0)) fails.push('a held Move step sent no part table');
  out.held = { builds: V.builds - b0, tableUploads: V.uploads - up0 };
  h.holding = false; await new Promise((r) => setTimeout(r, 500)); await settle(); /* (the release's rebuild starts 200 ms after it: hangar.js fullLater) */
  if (V.builds === b0) fails.push('the release\'s rebuild drew no new batches');
  // paint, place a part on the vehicle (a tap at the screen's centre), remove it
  const b1 = V.builds; h.sel = 0; h.paint(0x2e7d32); await settle();
  if (V.builds === b1) fails.push('a paint drew no new batches');
  const n0 = h.design.parts.length; h.startPlacing('e_piston'); const hit = h.pick(new s.THREE.Vector2(0, 0)); if (hit) h.place(hit); else h.cancelPlacing(); await settle();
  if (hit && h.design.parts.length <= n0) fails.push('placing a part did not add it'); /* (with its mirror copy, off the centreline) */
  if (hit) { h.deleteSel(); await settle(); }
  common(fails);
  out.builds = V.builds - b0; out.placed = !!hit;
  return { ok: !fails.length, fails, detail: `${out.draws} draws (${out.env} for the building), held: ${JSON.stringify(out.held)}, ${out.builds} vehicle builds, placed ${out.placed}` };
}

export async function back() {
  const fails = [], s = S();
  s.endFlight();
  for (let k = 0; k < 600 && (s.F || document.getElementById('hangar-ui').style.display !== ''); k++) await frames(1);
  await settle(120);
  common(fails);
  return { ok: !fails.length, fails, detail: `${s.gfx.core.stats.draws} draws, layers ${Object.keys(s.gfx.core.layers.report()).filter((k) => LAYERS.includes(k)).length}/${LAYERS.length}` };
}
