// The rocket's pitch ladder as the page drew it on a canvas of its own (src/hud.js drawLadder, up to 1.469.0), for tools/test/ladderk.js to hold the C++ (kern/ladder.h) to.
// R: { camQ, proj, vel, fwd, inside } (kern/readouts.h, as they were); g: a canvas's 2d context; W, H: its size in CSS px
const rad = Math.PI / 180;
// v turned by the quaternion x y z w (as three's applyQuaternion)
const turn = ([x, y, z], qx, qy, qz, qw) => { const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx]; };
export function drawLadder(R, g, W, H) {
  const self = { ladderCol: '' }, inside = !!R.inside;
    const [qx, qy, qz, qw] = R.camQ, e = R.proj, cf = turn([0, 0, -1], qx, qy, qz, qw);
    // a world direction -> screen px, or null when it is behind the camera (from the camera: where it stands drops out)
    const P = ([dx, dy, dz]) => { if (dx * cf[0] + dy * cf[1] + dz * cf[2] < 0.05) return null; const [x, y, z] = turn([dx * 1000, dy * 1000, dz * 1000], -qx, -qy, -qz, qw), w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); return [((e[0] * x + e[4] * y + e[8] * z + e[12]) * w + 1) * W / 2, (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) * w) * H / 2]; };
    const dir = (el, az) => [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
    const line = (pts, dash) => { // a polyline, drawn twice (dark halo, then bright) so it reads on cloud and on sky
      for (const [w, c] of [[4, 'rgba(0,0,0,0.45)'], [2, self.ladderCol]]) {
        g.setLineDash(dash ? [7, 5] : []); g.lineWidth = w; g.strokeStyle = c; g.beginPath(); let pen = false;
        for (const p of pts) { if (!p) { pen = false; continue; } if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); pen = true; }
        g.stroke();
      }
      g.setLineDash([]);
    };
    const text = (s, p, align) => { g.textAlign = align; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(s, p[0], p[1]); g.fillStyle = self.ladderCol; g.fillText(s, p[0], p[1]); };
    self.ladderCol = '#8dffb0'; g.font = 'bold 13px system-ui, sans-serif'; g.textBaseline = 'middle';
    const az = Math.atan2(cf[0], -cf[2]), D = rad;
    // horizon: a long line all the way round (in pieces, so it bends with the lens)
    const hz = []; for (let a = -90; a <= 90; a += 6) hz.push(P(dir(0, az + a * D)));
    line(hz, false);
    // rungs every 10° (dashed below the horizon), centred on where the camera looks, with a gap in the middle
    for (let el = -80; el <= 80 && !inside; el += 10) {
      if (!el) continue;
      const e = el * D, wHalf = 9 * D / Math.max(0.2, Math.cos(e)), gap = 3 * D / Math.max(0.2, Math.cos(e));
      for (const s of [-1, 1]) {
        const a = P(dir(e, az + s * gap)), b = P(dir(e, az + s * wHalf));
        if (!a || !b) continue;
        const tip = P(dir(e - Math.sign(el) * 1.2 * D, az + s * wHalf)); // little end ticks point at the horizon
        line([a, b, tip], el < 0);
        if (s > 0) text(String(Math.abs(el)), [b[0] + 8, b[1]], 'left'); else text(String(Math.abs(el)), [b[0] - 8, b[1]], 'right');
      }
    }
    // straight up: a star with UP under it
    const up = P([0, 1, 0]);
    if (up) { g.save(); g.translate(up[0], up[1]); for (const [w, c] of [[4, 'rgba(0,0,0,0.45)'], [2, '#ffd400']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let k = 0; k <= 10; k++) { const r = k % 2 ? 6 : 14, a = (k / 10) * Math.PI * 2 - Math.PI / 2; if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); } g.restore(); self.ladderCol = '#ffd400'; text('UP', [up[0], up[1] + 24], 'center'); self.ladderCol = '#8dffb0'; }
    // flight-path marker: a circle with wings and a fin, where the rocket is actually going
    const [vx, vy, vz] = R.vel, v2 = vx * vx + vy * vy + vz * vz;
    if (v2 > 25) {
      const s = 1 / Math.sqrt(v2), fp = P([vx * s, vy * s, vz * s]);
      if (fp) { const [x, y] = fp; for (const [w, c] of [[4, 'rgba(0,0,0,0.5)'], [2, '#8dffb0']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.moveTo(x - 8, y); g.lineTo(x - 20, y); g.moveTo(x + 8, y); g.lineTo(x + 20, y); g.moveTo(x, y - 8); g.lineTo(x, y - 15); g.stroke(); } }
    }
    // nose cross: where the nose points (steer this onto the UP star to go straight up)
    const nz = !inside && P(R.fwd);
    if (nz) { const [x, y] = nz; for (const [w, c] of [[5, 'rgba(0,0,0,0.5)'], [2.5, '#ffd400']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(x - 12, y); g.lineTo(x - 4, y); g.moveTo(x + 4, y); g.lineTo(x + 12, y); g.moveTo(x, y - 12); g.lineTo(x, y - 4); g.moveTo(x, y + 4); g.lineTo(x, y + 12); g.stroke(); } }
}
