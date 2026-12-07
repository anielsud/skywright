// hangar_perf (#469): how smoothly the hangar draws on this device, as flight_perf does for a flight (main.js).
// The hangar draws only when something changed (Hangar.update), so a window is opened by the player doing something
// (a touch or click, a key) and lasts PERF_WINDOW_MS of frames; at most WINDOWS per hangar visit (back from a flight,
// the wind tunnel or a fresh start: arm()).
// Fields (besides diag.js's frame timeline, vsync histogram, hitches, long animation frames, uploads, GCs):
//  - frames / ms_p50 / ms_p95 / ms_max / over_50 (startStats.js frameStats): the intervals that END a drawn frame's
//    callback's interval, i.e. the frame rate while the hangar is redrawing (orbiting, a part moving); idle frames
//    (nothing to draw) are counted apart: frames_idle. drawn_pct: drawn of all.
//  - js_p50 / render_p50: the drawn frames' JS and the renderer.render call within it (draw submission; the GPU's own
//    time shows as the gap: gap_p50 = interval less JS); calls_p50, tris_k_p50 (every pass: shadow maps when redrawn).
//  - programs, canvas_w/h, dpr, res_setting, res_scale, perf_level, quality_tier, msaa, touch, gpu: the setup it drew with.
//  - rebuild_n / rebuild_quick_n / rebuild_ms_p50 / rebuild_ms_max: vehicle rebuilds in the window (an edit: a part
//    placed, moved, turned, sized), quick = a held step's cheap one (hangar.js rebuild); rebuild_full_n /
//    rebuild_full_ms_p50 / _max and rebuild_quick_ms_p50 apart. move_n / move_ms_p50 / move_ms_max: held steps and slider
//    drags that only moved the built meshes (hangar.js moveParts, #530), no rebuild. rebuild_sliced_n: full rebuilds
//    after an edit spread over frames (hangar.js rebuildSliced, counted in rebuild_n, not in rebuild_full_n):
//    rebuild_sliced_ms_p50 their whole work, rebuild_slice_max_ms the longest piece of any in one frame (the swap
//    included: what a frame of it costs), rebuild_sliced_wall_ms_p50 release to swapped in, rebuild_sliced_frames_p50.
//  - Edit frames (#530): the drawn frames whose interval had an edit (a rebuild or a move) or a held Move / Turn / Size
//    button or slider: edit_frames, edit_ms_p50 / edit_ms_p95 / edit_ms_max, edit_js_p50 (the frame's JS, the edit's
//    work included), edit_up_mb (GPU uploads in those intervals: rebuilt geometry), edit_vs5p (intervals of 5+ vsyncs,
//    >= 55 ms); view_frames / view_ms_p50 / view_ms_p95: the other drawn frames (an orbit, a zoom). up_mb (diag) is the
//    whole window's.
//  - parts, batched (the vehicle drawn as batches, acBatch.js), batch_draws / batch_meshes; trigger (what opened it).
//  - lo_pct: drawn frames drawn on the smaller canvas while the view moved (main.js hangarFrame, Low, #530); canvas_w/h
//    are the full size.
// (diag.js's timeline fields, vs_1..vs_5p and hitches, count every rAF interval of the window, idle ones too: with
// drawn_pct under 100 read them with that in mind.)
import { frameStats, PERF_WINDOW_MS } from './startStats.js';

const WINDOWS = 2;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

export class HangarPerf {
  // diag: main.js's Diag; capture(name, props): analytics; ctx(): the setup fields (quality, canvas, vehicle, ...)
  // editing(): a Move / Turn / Size button or a slider is held (hangar.holding)
  constructor({ diag, capture, ctx, editing = () => false }) { this.diag = diag; this.capture = capture; this.ctx = ctx; this.editing = editing; this.P = null; this.left = WINDOWS; }
  arm() { this.left = WINDOWS; }
  // something the player did: opens a window if none is open and this visit has some left
  poke(trigger) {
    if (this.P || this.left <= 0) return;
    this.left--; this.diag.start();
    this.P = { trigger, ms: [], js: [], rd: [], gap: [], calls: [], tris: [], idle: 0, sum: 0, gaps: 0, rb: [], rbQuick: [], rbFull: [], mv: [], sl: [], slMax: [], slWall: [], slFr: [], lo: 0,
      ems: [], ejs: [], vms: [], eup: 0, edit: false, up0: this.diag.up?.b ?? 0 };
  }
  // every rAF in the hangar: ms, the interval ending now; drew, whether the frame before it drew; fs: that frame's
  // main.js fstat (js, rd, calls, tris)
  frame(ms, drew, fs) {
    const P = this.P; if (!P || document.hidden) return;
    if (ms > 1000) { P.gaps++; return; } // (back from a tab switch)
    P.sum += ms; this.diag.probe();
    const up = this.diag.up?.b ?? 0, dup = up - P.up0, edit = P.edit || this.editing(); P.up0 = up; P.edit = false;
    if (drew) { P.ms.push(ms); P.js.push(fs.js); P.rd.push(fs.rd); P.gap.push(Math.max(0, ms - fs.js)); P.calls.push(fs.calls); P.tris.push(fs.tris); if (fs.lo) P.lo++;
      if (edit) { P.ems.push(ms); P.ejs.push(fs.js); } else P.vms.push(ms); } else P.idle++;
    if (edit) P.eup += dup;
    if (P.sum >= PERF_WINDOW_MS) this.stop(true);
  }
  // kind: 'quick' | 'full' (hangar.js rebuild) | 'sliced' (rebuildSliced; info: slice_max, wall, frames) | 'move' (moveParts)
  rebuild(ms, kind, info = null) {
    const P = this.P; if (!P) return; P.edit = true; if (kind === 'move') { P.mv.push(ms); return; } P.rb.push(ms);
    if (kind === 'sliced') { P.sl.push(ms); if (info) { P.slMax.push(info.slice_max); P.slWall.push(info.wall); P.slFr.push(info.frames); } return; }
    (kind === 'quick' ? P.rbQuick : P.rbFull).push(ms);
  }
  // the window closes: complete, or cut short (the hangar left)
  stop(complete = false) {
    const P = this.P; if (!P) return; this.P = null; const D = this.diag.finish();
    if (!P.ms.length && !P.rb.length && !P.mv.length) return; // (nothing drawn, nothing built: nothing to say)
    const mx = (a) => (a.length ? r1(Math.max(...a)) : null), E = frameStats(P.ems), V = frameStats(P.vms);
    try {
      this.capture('hangar_perf', { ...this.ctx(), trigger: P.trigger, complete, ...frameStats(P.ms), frames_idle: P.idle, drawn_pct: Math.round((100 * P.ms.length) / Math.max(1, P.ms.length + P.idle)), gaps: P.gaps, lo_pct: Math.round((100 * P.lo) / Math.max(1, P.ms.length)),
        js_p50: r1(med(P.js)), render_p50: r1(med(P.rd)), gap_p50: r1(med(P.gap)), calls_p50: med(P.calls), tris_k_p50: P.tris.length ? Math.round(med(P.tris) / 1000) : null,
        rebuild_n: P.rb.length, rebuild_quick_n: P.rbQuick.length, rebuild_ms_p50: r1(med(P.rb)), rebuild_ms_max: mx(P.rb),
        rebuild_full_n: P.rbFull.length, rebuild_full_ms_p50: r1(med(P.rbFull)), rebuild_full_ms_max: mx(P.rbFull), rebuild_quick_ms_p50: r1(med(P.rbQuick)),
        rebuild_sliced_n: P.sl.length, rebuild_sliced_ms_p50: r1(med(P.sl)), rebuild_slice_max_ms: mx(P.slMax), rebuild_sliced_wall_ms_p50: r1(med(P.slWall)), rebuild_sliced_frames_p50: med(P.slFr),
        move_n: P.mv.length, move_ms_p50: r1(med(P.mv)), move_ms_max: mx(P.mv),
        edit_frames: E.frames, edit_ms_p50: E.ms_p50, edit_ms_p95: E.ms_p95, edit_ms_max: E.ms_max, edit_js_p50: r1(med(P.ejs)), edit_up_mb: r1(P.eup / 1048576), edit_vs5p: P.ems.filter((v) => v >= 55).length,
        view_frames: V.frames, view_ms_p50: V.ms_p50, view_ms_p95: V.ms_p95, ...D });
    } catch (err) { console.warn('hangar_perf', err); } // (analytics never breaks the hangar)
  }
}
