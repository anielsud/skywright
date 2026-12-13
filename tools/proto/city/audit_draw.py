#!/usr/bin/env python3
"""Draw the audit of the approved defaults (units.py audit(): queue/audit/<id>.npz) with Pillow, which the city venv lacks:
run with the system python3.

    python3 audit_draw.py            # -> queue/view/audit/<id>.png (one panel per audited unit, shown by the map on click)
                                     #    and queue/audit/sheet_<pattern>.png (the 10 panels of each default)
Panel: left, the profile along the road (height against distance): measured samples as dots coloured by state, the DEM as a
thin grey line, the unit's stretch shaded, the RESOLUTION the default sets as a thick green line (mixed: the samples it keeps
as the road's own ringed); ground patches: a section through the patch, NOAA (white) and the other ground (orange: the game
inside hi, raw 3DEP outside), plus the road's scan-ground samples against NOAA. Right, the map: road samples by state, the
unit's outline in white, a 50 m bar.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

Q = Path.home() / '.cache/skywright-real/nyc/planimetric/city/queue'
STC = {0: (60, 60, 58), 1: (120, 120, 112), 2: (90, 160, 235), 3: (110, 200, 140), 4: (235, 80, 70), 5: (180, 110, 230), 6: (245, 160, 50), 7: (240, 220, 70)}
STN = {1: 'ground', 2: 'seen', 3: 'eased', 4: 'hidden', 5: 'no-data', 6: 'mixed', 7: 'post-scan'}
RC = [(240, 240, 235), (250, 190, 120), (170, 210, 250)]
GREEN = (60, 230, 110)


def font(sz):
    for p in ('/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf'):
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()


F1, F2, F3 = font(14), font(12), font(11)


def wrap(t, n):
    out, cur = [], ''
    for w in str(t).split():
        if len(cur) + len(w) + 1 > n: out.append(cur); cur = w
        else: cur = (cur + ' ' + w).strip()
    if cur: out.append(cur)
    return out


def panel(p):
    d = np.load(p); meta = json.loads(bytes(d['meta']).decode())
    W, H = 980, 400; im = Image.new('RGB', (W, H), (20, 20, 19)); dr = ImageDraw.Draw(im)
    dr.text((10, 6), f"{meta['id']}  {meta['title']}  ({meta['boro']}, {'new area' if meta['area'] == 'new' else 'baked area'})  {' / '.join(meta['names'])}", fill=(240, 240, 235), font=F1)
    y = 26
    for ln in wrap('check: ' + meta['check'], 150)[:2]: dr.text((10, y), ln, fill=(200, 200, 190), font=F3); y += 14
    for ln in wrap(meta['rule'] or '', 150)[:1]: dr.text((10, y), ln, fill=GREEN, font=F3); y += 14
    PX0, PY0, PW, PH = 50, 80, 600, 290
    dr.rectangle((PX0, PY0, PX0 + PW, PY0 + PH), outline=(70, 70, 66))
    series = []   # (xs, ys, kind, colour)
    ground = meta['pattern'].startswith('ground')
    if not ground:
        off = 0.0; seps = []   # (several roads side by side along x, each from its own start, a gap between)
        for k in range(3):
            if f's{k}' not in d.files: continue
            s0 = float(d[f's{k}'].min()); sh = lambda v: np.asarray(v, float) - s0 + off
            s, h, dm, st, u = sh(d[f's{k}']), d[f'h{k}'], d[f'd{k}'], d[f'st{k}'], d[f'u{k}']
            series.append(('shade', s, u)); series.append(('line', s, dm, (95, 95, 90), 1)); series.append(('dots', s, h, st, RC[k]))
            if f'rs{k}' in d.files: series.append(('line', sh(d[f'rs{k}']), d[f'rh{k}'], GREEN, 3))
            if k == 0 and 'own_s' in d.files: series.append(('ring', sh(d['own_s']), d['own_h']))
            span = float(s.max() - s.min()); seps.append(off + span); off += span + max(30.0, 0.08 * span)
        series.append(('seps', seps[:-1]))
    else:
        if 'x_t' in d.files:
            series.append(('line', d['x_t'], d['x_N'], (240, 240, 235), 2)); series.append(('line', d['x_t'], d['x_G'], (250, 160, 60), 2))
        if 's0' in d.files:
            s = d['s0']; s = s - s[len(s) // 2]
            series.append(('line', s, d['d0'], (150, 150, 255), 1)); series.append(('dots', s, np.where(np.isin(d['src0'], (1, 2)), d['h0'], np.nan), d['st0'], (150, 150, 255)))
    xs = np.concatenate([q[1] for q in series if q[0] not in ('shade', 'seps') and len(q[1])]) if series else np.zeros(0)
    ys = np.concatenate([np.asarray(q[2], float) for q in series if q[0] in ('line', 'dots', 'ring') and len(q[2])]) if series else np.zeros(0)
    ys = ys[np.isfinite(ys)]
    if len(xs) and len(ys):
        x0, x1 = float(np.nanmin(xs)), float(np.nanmax(xs)); y0, y1 = float(np.percentile(ys, 1)), float(np.percentile(ys, 99))
        if y1 - y0 < 4: m = (y0 + y1) / 2; y0, y1 = m - 2, m + 2
        pad = 0.08 * (y1 - y0); y0 -= pad; y1 += pad
        if x1 - x0 < 1: x1 = x0 + 1
        X = lambda v: PX0 + (np.asarray(v, float) - x0) / (x1 - x0) * PW; Y = lambda v: PY0 + PH - (np.asarray(v, float) - y0) / (y1 - y0) * PH
        for q in series:
            if q[0] == 'shade':
                s, u = q[1], q[2]
                for a, b in zip(s[:-1][u[:-1]], s[1:][u[:-1]]): dr.rectangle((float(X(a)), PY0 + 1, float(X(b)), PY0 + PH - 1), fill=(42, 38, 30))
        # grid: 1 m ticks label every few
        step = [0.5, 1, 2, 5, 10, 20, 50][int(np.searchsorted([3, 6, 12, 30, 60, 120], y1 - y0))]
        for v in np.arange(np.ceil(y0 / step) * step, y1, step):
            yy = float(Y(v)); dr.line((PX0, yy, PX0 + PW, yy), fill=(38, 38, 36)); dr.text((6, yy - 6), f'{v:.1f}', fill=(150, 150, 140), font=F3)
        sx = [10, 20, 50, 100, 200, 500][int(np.searchsorted([60, 150, 400, 800, 2000], x1 - x0))]
        for v in np.arange(np.ceil(x0 / sx) * sx, x1, sx):
            xx = float(X(v)); dr.line((xx, PY0 + PH, xx, PY0 + PH + 4), fill=(120, 120, 110)); dr.text((xx - 10, PY0 + PH + 6), f'{v:.0f}', fill=(150, 150, 140), font=F3)
        for q in series:
            if q[0] == 'line':
                xx, yy = X(q[1]), Y(q[2]); ok = np.isfinite(yy)
                if len(xx) == 1 and ok[0]: dr.line((float(xx[0]) - 6, float(yy[0]), float(xx[0]) + 6, float(yy[0])), fill=q[3], width=q[4] + 1)
                for a in range(len(xx) - 1):
                    if ok[a] and ok[a + 1]: dr.line((float(xx[a]), float(yy[a]), float(xx[a + 1]), float(yy[a + 1])), fill=q[3], width=q[4])
            elif q[0] == 'dots':
                xx, yy = X(q[1]), Y(q[2])
                for a in range(len(xx)):
                    if np.isfinite(yy[a]): c = STC.get(int(q[3][a]), (200, 200, 200)); dr.ellipse((float(xx[a]) - 2.5, float(yy[a]) - 2.5, float(xx[a]) + 2.5, float(yy[a]) + 2.5), fill=c)
            elif q[0] == 'seps':
                for v in q[1]: xx = float(X(v + 15)); dr.line((xx, PY0, xx, PY0 + PH), fill=(110, 110, 100), width=1)
            elif q[0] == 'ring':
                xx, yy = X(q[1]), Y(q[2])
                for a in range(len(xx)): dr.ellipse((float(xx[a]) - 5, float(yy[a]) - 5, float(xx[a]) + 5, float(yy[a]) + 5), outline=GREEN, width=2)
    else:
        dr.text((PX0 + 20, PY0 + 20), 'no profile data', fill=(200, 120, 120), font=F2)
    leg = ('dots: measured (colour = state); grey line: DEM; green: the resolution; shaded: the unit; x: m along each road (roads side by side, split by a line)' if not ground else
           'white: NOAA section; orange: ' + str((meta.get('res') or {}).get('compared_with') or 'the other ground') + '; blue: the road (line NOAA, dots scan ground)')
    dr.text((PX0, H - 16), leg, fill=(160, 160, 150), font=F3)
    # map
    MX0, MY0, MS = 670, 80, 290
    dr.rectangle((MX0, MY0, MX0 + MS, MY0 + MS), outline=(70, 70, 66))
    mx, mz, mst = d['mx'], d['mz'], d['mst']
    o = d['o']; ol = d['olen']
    pts = []
    k = 0
    for n in ol: pts.append(o[k:k + n].reshape(-1, 2)); k += n
    allp = np.concatenate(pts) if pts else np.c_[mx, mz]
    if len(allp):
        cx, cz = allp[:, 0].mean(), allp[:, 1].mean(); R = max(np.ptp(allp[:, 0]), np.ptp(allp[:, 1]), 60) * 0.75
        T = lambda x, z: (MX0 + (x - (cx - R)) / (2 * R) * MS, MY0 + (z - (cz - R)) / (2 * R) * MS)
        m = (mx > cx - R) & (mx < cx + R) & (mz > cz - R) & (mz < cz + R)
        for a in np.flatnonzero(m):
            px, py = T(mx[a], mz[a]); c = STC.get(int(mst[a]), (60, 60, 58)); dr.rectangle((px - 1, py - 1, px + 1, py + 1), fill=c)
        for r in pts:
            if len(r) >= 2: dr.line([T(a, b) for a, b in r] + [T(*r[0])], fill=(250, 250, 250), width=1)
        bar = 50 / (2 * R) * MS; dr.line((MX0 + 10, MY0 + MS - 12, MX0 + 10 + bar, MY0 + MS - 12), fill=(230, 230, 220), width=2); dr.text((MX0 + 14 + bar, MY0 + MS - 19), '50 m', fill=(230, 230, 220), font=F3)
    lx = MX0; ly = MY0 + MS + 6
    for kk, nm in STN.items(): dr.rectangle((lx, ly + 3, lx + 7, ly + 10), fill=STC[kk]); dr.text((lx + 10, ly), nm, fill=(170, 170, 160), font=F3); lx += 44 if len(nm) < 6 else 62
    return im, meta


def main():
    V = Q / 'view' / 'audit'; V.mkdir(parents=True, exist_ok=True)
    A = json.load(open(Q / 'audit.json')); ver = json.load(open(Q / 'audit_verdicts.json')) if (Q / 'audit_verdicts.json').exists() else {}
    for pat, r in A.items():
        ims = []
        for uid in r['sampled']:
            im, meta = panel(Q / 'audit' / f'{uid}.npz'); im.save(V / f'{uid}.png'); ims.append(im)
        if not ims: continue
        cols = 2; rows = (len(ims) + 1) // 2; w, h = ims[0].size
        sh = Image.new('RGB', (cols * w + 10, rows * h + 40), (12, 12, 11)); dr = ImageDraw.Draw(sh)
        dr.text((10, 10), f"Audit: {r['rule'][0]}: {r['rule'][1]}  ({len(ims)} of {r['closed']} closed units)", fill=(240, 240, 235), font=F1)
        for k, im in enumerate(ims): sh.paste(im, (5 + (k % cols) * w, 35 + (k // cols) * h))
        sh.save(Q / 'audit' / f'sheet_{pat}.png'); print(Q / 'audit' / f'sheet_{pat}.png', len(ims))


if __name__ == '__main__':
    main()
