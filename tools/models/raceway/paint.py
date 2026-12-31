"""What the race circuit's buildings wear (#1003): each surface painted in metres, after photographs of the Circuit of the Americas (its pit building and its main grandstand). kit.py (tools/models/trains) says what an Art is."""
import numpy as np
import kit
from kit import Art, rgb

TEAMS = ['FALCON', 'COMET', 'THUNDER', 'NOVA', 'TURBO', 'RAPTOR', 'BOLT', 'ORBIT', 'BLAZE', 'STORM']   # (kern/raceway.h TEAM: their colours, in this order)
NAME_W, NAME_DOTS, DIGIT_DOTS = 2.9, 400, 25   # (a name's sign, m; from one name to the next, one figure to the next, dots: kern/raceway.h)
WHITE, CONCRETE, STEEL, DARK, RED = 0xe4e4df, 0xa9a59b, 0x9aa0a4, 0x25282b, 0xb3221c

def plain():
    """stretches of what beams, posts and rails are made of"""
    for n, c, r, m in (('steel', STEEL, .4, .7), ('white', WHITE, .5, 0), ('grey', 0x74787a, .6, .2), ('dark', DARK, .7, .1), ('red', RED, .45, 0), ('alu', 0xb9bdbf, .38, .75), ('yellow', 0xd8a81e, .6, 0), ('rubber', 0x161718, .85, 0), ('blue', 0x27508f, .5, 0)): Art(n, 0, 0, 3, .5, c, r, m, .7)
    a = Art('lamp', 0, 0, 1, .5, 0xf4f2ea, .3, 0, 0); a.light[:] = 1

def panes(a, x0, x1, y0, y1, wide, bar=.07, inside=0x8a8172, light=.8, split=None):
    """a wall of glass: panes `wide` across between dark bars, lit from inside by night; split: a bar across at this height"""
    a.put(a.box(x0, y0, x1, y1), 0x2c3033, .4, .5, .03); n = max(1, round((x1 - x0) / wide)); w = (x1 - x0) / n
    for k in range(n):
        for lo, hi in (((y0, split), (split, y1)) if split else ((y0, y1),)):
            m = a.box(x0 + k * w + bar / 2, lo + bar / 2, x0 + (k + 1) * w - bar / 2, hi - bar / 2); a.h[m] = 0; a.glass(m, inside, light * a.rnd.uniform(.55, 1) if a.rnd.random() > .12 else .09, .03)
            # blinds, some way down
            if a.rnd.random() < .3: d = a.rnd.uniform(.15, .5) * (hi - lo); b = a.box(x0 + k * w + bar / 2, hi - bar / 2 - d, x0 + (k + 1) * w - bar / 2, hi - bar / 2); a.put(b, 0x67655e, .8, 0, None, .2)
    return a

def panels(a, x0, x1, y0, y1, w, h, col=WHITE):
    """cladding: sheets w x h with a dark joint between, no two quite the same white"""
    a.put(a.box(x0, y0, x1, y1), col, .5, .05)
    for i in range(round((x1 - x0) / w)):
        for j in range(max(1, round((y1 - y0) / h))): a.put(a.box(x0 + i * w, y0 + j * h, x0 + (i + 1) * w, y0 + (j + 1) * h), rgb(col) * a.rnd.uniform(.94, 1.03))
    for i in range(1, round((x1 - x0) / w)): a.seam((x0 + i * w, y0), (x0 + i * w, y1), w=.025, d=.012)
    for j in range(1, max(1, round((y1 - y0) / h))): a.seam((x0, y0 + j * h), (x1, y0 + j * h), w=.025, d=.012)
    return a

def concrete(a, form=1.2):
    """cast against boards: joints, tie holes, clouds"""
    a.col *= (.86 + .22 * a.noise(1.3) + .08 * a.noise(.18))[..., None]
    for x in np.arange(a.x0 + form, a.x1 - .01, form): a.seam((x, a.y0), (x, a.y1), w=.02, d=.006)
    for x in np.arange(a.x0 + form / 2, a.x1, form):
        for y in np.arange(a.y0 + .6, a.y1 - .2, 1.2): a.put(a.disc(x, y, .025), 0x5b5952, .9, 0, -.015)
    return a

def pits():
    a = Art('pier', 0, 0, .8, 4.4, CONCRETE, .8, 0, 1.2); concrete(a, 2.4); a.put(a.box(0, .15, .8, .32), RED, .5); a.put(a.box(0, .32, .8, .49), WHITE, .5); a.put(a.box(0, .49, .8, .66), RED, .5); a.put(a.box(.18, 2.05, .62, 2.55, .04), 0x15181b, .4, 0, .02)
    a = Art('door', 0, 0, 5.3, 3.5, 0xb7babb, .45, .3, 1.1); a.beads(.12, 3.5, .11, .012); a.put(a.box(0, 0, 5.3, .12), 0x3a3d40, .7, .2, .03); a.put(a.box(2.45, .16, 2.85, .24), 0x2b2d2f, .5, .4, .04); a.touched(2.65, .22, .5, .2)
    for x in (.9, 1.95, 3.0, 4.05): m = a.box(x, 1.55, x + .75, 1.9, .05); a.glass(m, 0x9c937f, .5, .02)
    a = Art('lintel', 0, 0, 12, .85, WHITE, .5, .05, .9); panels(a, 0, 12, 0, .85, 1.5, .85); a.put(a.box(0, 0, 12, .07), RED, .5)
    n = len(TEAMS); a = Art('names', 0, 0, n * NAME_DOTS / 100, .55, 0xffffff, .4, 0, .3, 100 / kit.S); a.paint[:] = 1; a.light[:] = .35
    for k, t in enumerate(TEAMS): m = a.text(NAME_DOTS / 100 * k + NAME_W / 2, .27, .33, t); a.put(m, 0xffffff, .4, 0, None, .8, 0)
    a = Art('digits', 0, 0, 1, .2, 0x15181b, .45, 0, .3, 250 / kit.S); [a.put(a.text(.05 + .1 * k, .1, .155, str(k)), 0xf4f4f4, .45, 0, None, .4) for k in range(10)]
    # the garages' insides: white walls with a coloured band, a painted floor, strip lights
    a = Art('inwall', 0, 0, 10, 3.55, 0xdcdeDC, .55, 0, .7); panels(a, 0, 10, 0, 3.55, 1.25, 3.55, 0xd9dbd9); a.paint[a.box(0, .9, 10, 2.0)] = 1; a.put(a.box(0, .9, 10, 2.0), 0xffffff, .5); a.put(a.box(0, 0, 10, .12), 0x2a2c2e, .7); a.light[:] = np.linspace(.42, .16, a.H)[:, None]
    for x in (1.5, 4, 6.5, 9): a.put(a.box(x - .12, 1.0, x + .12, 1.35, .02), 0xeeeeea, .5, 0, .03); a.put(a.box(x - .25, 2.3, x + .25, 2.75, .02), 0xb01f1b if x == 4 else 0xc9ccca, .5, .2, .06)
    a = Art('inback', 0, 0, 12, 3.55, 0xd6d8d6, .55, 0, .7); panels(a, 0, 12, 0, 3.55, 1.5, 3.55, 0xd9dbd9); a.paint[a.box(0, 2.35, 12, 3.2)] = 1; a.put(a.box(0, 2.35, 12, 3.2), 0xffffff, .5); a.light[:] = np.linspace(.36, .14, a.H)[:, None]
    for x in (1.2, 9.8): a.put(a.box(x, 0, x + 1, 2.1), 0x7f878b, .5, .3, -.03); a.put(a.disc(x + .85, 1.05, .05), 0xd0d0d0, .3, .8, .03)
    for x in (3.0, 4.3, 6.4, 7.7):   # (screens: lines of times, a map of the lap)
        a.put(a.box(x, 1.2, x + 1.15, 1.95, .02), 0x0b0d10, .2, 0, .04, .05); a.put(a.box(x + .04, 1.25, x + 1.11, 1.91), 0x102033, .2, 0, None, .3)
        for j in range(6): a.put(a.box(x + .1, 1.32 + j * .09, x + .1 + a.rnd.uniform(.3, .9), 1.36 + j * .09), (0x35d06a, 0xffd23a, 0xffffff, 0x4aa3ff)[(j + round(x)) % 4], .2, 0, None, .9)
    a = Art('infloor', 0, 0, 12, 10, 0x9a9da0, .28, 0, .9, .6); a.col *= (.93 + .12 * a.noise(1.5))[..., None]
    for x in (.7, 6.7): a.put(a.box(x, .6, x + 4.6, .68) | a.box(x, 6.4, x + 4.6, 6.48) | a.box(x, .6, x + .08, 6.48) | a.box(x + 4.52, .6, x + 4.6, 6.48), 0xf0f0ec, .4); [a.put(a.box(x + b, 1.5, x + b + .3, 5.2), 0x5b5d5e, .5, 0, None, a=.55) for b in (1.2, 3.1)]
    a.light[:] = .16
    a = Art('inceil', 0, 0, 12, 10, 0xc4c7c7, .7, 0, .4, .5); a.light[:] = .12; [a.put(a.box(x, y, x + .22, y + 3.6), 0xffffff, .3, 0, .03, 1) for x in (1.6, 4.1, 7.6, 10.1) for y in (.7, 5.2)]
    a = Art('chest', 0, 0, 1.4, 1.0, 0xffffff, .4, .2, .8); a.paint[:] = 1; [a.put(a.box(.05, y, 1.35, y + .14, .01), 0xffffff, .4, .2, .015) for y in np.arange(.1, .85, .17)]; [a.put(a.box(.15, y + .1, 1.25, y + .125), 0xdedede, .3, .8, .03, None, 0) for y in np.arange(.1, .85, .17)]; a.put(a.box(0, .93, 1.4, 1), 0x202224, .6, .1, .02, None, 0)
    a = Art('tyre', -.36, -.36, .36, .36, 0x1a1b1c, .85, 0, .9, 2.); a.put(a.disc(0, 0, .31), 0xe3b51d, .8); a.put(a.disc(0, 0, .285), 0x1a1b1c, .85); a.put(a.disc(0, 0, .235), 0x8f9396, .35, .8, -.05); [a.put(a.poly(*[(r * np.cos(t + d), r * np.sin(t + d)) for r, d in ((.05, -.5), (.22, -.12), (.22, .12), (.05, .5))]), 0x2b2d30, .5, .5, -.1) for t in np.arange(0, 6.28, 1.2566)]; a.put(a.disc(0, 0, .05), 0xc0332c, .4, .6, .02)
    a = Art('tread', 0, 0, 2.2, .36, 0x1d1e1f, .8, 0, .8); [a.seam((0, y), (2.2, y), w=.012, d=.006) for y in (.1, .18, .26)]
    # the terraces and what is behind them
    a = Art('fascia', 0, 0, 12, .8, WHITE, .45, .05, .8); panels(a, 0, 12, 0, .8, 3, .8); a.put(a.box(0, .62, 12, .72), RED, .45); a.put(a.text(6, .32, .34, 'FLOYD BENNETT CIRCUIT'), 0x24282c, .5)
    a = Art('fascia2', 0, 0, 12, .7, WHITE, .45, .05, .8); panels(a, 0, 12, 0, .7, 3, .7); a.put(a.box(0, .52, 12, .62), RED, .45)
    a = Art('soffit', 0, 0, 12, 6, 0xd4d5d1, .6, .05, .5, .6); panels(a, 0, 12, 0, 6, 1.5, 1.5, 0xd4d5d1); [a.put(a.disc(x, y, .11), 0xfff8e8, .3, 0, None, 1) for x in (1.5, 4.5, 7.5, 10.5) for y in (1.5, 4.0)]
    a = Art('glass1', 0, 0, 12, 3.0, 0x2c3033); panes(a, 0, 12, 0, 3.0, 1.5, split=2.35)
    a = Art('glass2', 0, 0, 12, 3.0, 0x2c3033); panes(a, 0, 12, 0, 3.0, 2.0, inside=0x9a8464)
    a = Art('wall', 0, 0, 12, 3.6, WHITE, .5, .05, .9); panels(a, 0, 12, 0, 3.6, 1.5, 1.2)
    a = Art('step', 0, 0, 12, .9, CONCRETE, .8, 0, 1.3, .7); concrete(a, 3); a.put(a.box(0, 0, 12, .05), 0x8a867c, .8)
    a = Art('seat', 0, 0, .46, .86, 0x3b4a5c, .45, 0, .7, 1.6); a.lift(a.box(.03, .44, .43, .84, .08), .02); a.lift(a.box(.03, .03, .43, .4, .06), .015); a.put(a.box(.17, .74, .29, .79, .02), 0x1b2026, .6, 0, 0)
    a = Art('roof', 0, 0, 12, 24, 0xb9bab4, .85, 0, 1., .35); a.col *= (.82 + .3 * a.noise(3) + .06 * a.noise(.5))[..., None]; [a.seam((0, y), (12, y), w=.06, d=.01) for y in np.arange(2, 24, 2.)]; a.put(a.box(0, 9, 12, 10.1), 0x8f918e, .8, 0, .03)
    a = Art('ac', 0, 0, 3, 1.6, 0xb4b8b6, .55, .3, 1.3); a.grille(.1, .2, 1.3, 1.4, .07); a.put(a.box(1.45, .15, 2.9, 1.45), 0xa6aaa8, .55, .3, .02); a.grille(1.6, .9, 2.75, 1.35, .06); a.rivets(.06, 2.95, 1.54, .16)
    a = Art('actop', 0, 0, 3, 2.2, 0xa9adab, .6, .3, 1.2); [(a.put(a.disc(x, 1.1, .62), 0x1c1e20, .7, .2, -.05), a.put(a.disc(x, 1.1, .16), 0x6d7173, .5, .5, 0)) for x in (.8, 2.2)]; [a.put(a.line(.03, (x - .62 * np.cos(t), 1.1 - .62 * np.sin(t)), (x + .62 * np.cos(t), 1.1 + .62 * np.sin(t))), 0x7d8183, .5, .5, -.01) for x in (.8, 2.2) for t in np.arange(0, 3.1, .4)]
    # the paddock's side: doors to the garages, windows, a gallery
    a = Art('back', 0, 0, 12, 14.8, WHITE, .5, .05, 1.1, .8); concrete(a.put(a.box(0, 0, 12, 4.4), CONCRETE, .8)); panels(a, 0, 12, 4.4, 14.8, 1.5, 1.3)
    for x in (.8, 6.8): a.put(a.box(x, 0, x + 3.2, 3.0), 0x9da2a4, .45, .3, -.03); [a.seam((x, y), (x + 3.2, y), w=.02, d=.012) for y in np.arange(.4, 3, .4)]
    for x in (4.5, 10.5): a.put(a.box(x, 0, x + 1, 2.15), 0x4b5a66, .5, .3, -.04); a.put(a.box(x + .3, 2.4, x + .7, 2.55), 0xfff4d8, .3, 0, .03, 1)
    panes(a, .6, 11.4, 6.3, 8.9, 1.35); panes(a, .6, 11.4, 10.7, 13.3, 1.35); a.put(a.box(0, 4.35, 12, 4.75), RED, .5, 0, .02)
    a = Art('clad', 0, 0, 14, 16, WHITE, .5, .15, 1., .7); a.beads(0, 16, .9, .0); X = (np.arange(a.W) + .5) / a.q; a.h += (.02 * np.abs(np.sin(np.pi * X / .3)) ** .6)[None].astype(np.float32); [a.seam((0, y), (14, y), w=.04, d=.02) for y in (4, 8, 12)]
    a = Art('control', 0, 0, 14, 3.3, 0x2c3033); panes(a, 0, 14, 0, 3.3, 1.4, inside=0x7d93a8, light=.9)
    a = Art('controls', 0, 0, 12, .9, 0x1d2226, .4, 0, .4); a.put(a.text(6, .44, .52, 'RACE CONTROL'), 0xf2f2ee, .4, 0, .02, .9)

def stand():
    a = Art('front', 0, 0, 10, 1.5, CONCRETE, .8, 0, 1.4); concrete(a, 2.5)
    a = Art('bench', 0, 0, 5, .32, 0xb4b8ba, .36, .8, .6, .9); [a.lift(a.box(0, y, 5, y + .05), .008) for y in (.03, .11, .19, .27)]
    a = Art('tier', 0, 0, 10, .85, 0x8f8d86, .85, 0, 1.3, .7); concrete(a, 2.5)
    a = Art('redseat', 0, 0, .46, .86, 0xffffff, .45, 0, .7, 1.6); a.paint[:] = 1; a.col[:] = rgb(0xb0b4b8); a.lift(a.box(.03, .44, .43, .84, .08), .02); a.lift(a.box(.03, .03, .43, .4, .06), .015); a.put(a.box(.17, .74, .29, .79, .02), 0xf0f0ec, .5, 0, 0, None, 0)
    a = Art('rows', 0, 0, 9, .86, 0x5b5c5a, .8, 0, .9); a.col[:] = rgb(0x6a6a66)
    for k in range(18): m = a.box(k * .5 + .02, .06, k * .5 + .48, .84, .07); a.put(m, 0xb0b4b8, .45, 0, .02, None, 1)
    a = Art('bluerows', 0, 0, 9, .86, 0x6a6a66, .8, 0, .9); [a.put(a.box(k * .5 + .02, .06, k * .5 + .48, .84, .07), 0x3b4a5c, .45, 0, .02) for k in range(18)]
    a = Art('stairs', 0, 0, 1, 1, 0x9b988f, .85, 0, 1.2); a.put(a.box(0, .42, 1, .5), 0xd8a81e, .7); a.put(a.box(0, .92, 1, 1), 0xd8a81e, .7)
    a = Art('parapet', 0, 0, 10, 1.1, RED, .45, 0, .9); panels(a, 0, 10, 0, 1.1, 2.5, 1.1, RED); a.put(a.text(5, .55, .5, 'FLOYD BENNETT'), 0xf2f2ee, .5)
    a = Art('suite', 0, 0, 10, 4.7, RED, .45, 0, .7); panels(a, 0, 10, 0, 1.2, 2.5, 1.2, RED); panes(a, 0, 10, 1.2, 3.9, 1.25, split=1.75, inside=0x9a8464); panels(a, 0, 10, 3.9, 4.7, 2.5, .8)
    a = Art('sail', 0, 0, 10, 21, 0xe9e8e1, .7, 0, .45, .45); a.col *= (.95 + .07 * a.noise(2))[..., None]; [a.seam((0, y), (10, y), w=.05, d=.004) for y in np.arange(2.1, 21, 2.1)]; [a.put(a.box(x, 0, x + .12, 21), 0xcfcec7, .6) for x in (0, 9.88)]; a.light[:] = .10
    a = Art('standback', 0, 0, 10, 22, WHITE, .5, .15, 1., .6); X = (np.arange(a.W) + .5) / a.q; a.h += (.02 * np.abs(np.sin(np.pi * X / .3)) ** .6)[None].astype(np.float32)
    a.put(a.box(0, 0, 10, 4.2), 0x1f2123, .8, 0, -.05); [a.put(a.box(x, 0, x + .7, 4.2), CONCRETE, .8, 0, .02) for x in (0, 4.65, 9.3)]; [a.put(a.box(x, .1, x + 3.4, 2.7), 0x6e6555, .6, 0, -.02, .55) for x in (.95, 5.6)]; a.put(a.box(.95, 2.8, 4.35, 3.4), 0x1f5a99, .5, 0, .0, .7); a.put(a.box(5.6, 2.8, 9.0, 3.4), 0xb3221c, .5, 0, .0, .7)
    a.put(a.text(2.65, 3.1, .36, 'SNACKS'), 0xffffff, .5, 0, .02, 1); a.put(a.text(7.3, 3.1, .36, 'GATE'), 0xffffff, .5, 0, .02, 1); panes(a, 1, 9, 16.5, 18.6, 1.6); [a.seam((0, y), (10, y), w=.05, d=.02) for y in (8, 12, 16)]
    a = Art('under', 0, 0, 10, 10, 0x8b887f, .85, 0, 1.2, .4); concrete(a, 2.5); [a.put(a.box(x, y, x + .3, y + 1.6), 0xfff4d8, .4, 0, .02, 1) for x in (2.5, 7.2) for y in (2, 6)]
def beside():
    """what stands along the track: painted walls, the gantry's title, lamps"""
    for name, L in (('boards_a', (('SKYWRIGHT', 0x1b4f9c, 0xf4f4f0), ('TURBO TIRES', 0xf0f0ea, 0xb3221c), ('COMET FUEL', 0x0f7a4a, 0xf4f4f0))), ('boards_b', (('FLOYD BENNETT CIRCUIT', 0xb3221c, 0xf4f4f0), ('SKYWRIGHT', 0x1b4f9c, 0xf4f4f0), ('ORBIT RADIO', 0xf0c419, 0x1a1c1e)))):
        a = Art(name, 0, 0, 12, 1.1, CONCRETE, .55, 0, 1.6)
        for k, (t, c, ink) in enumerate(L): a.put(a.box(k * 4, 0, k * 4 + 4, 1.1), c, .5); a.put(a.text(k * 4 + 2, .57, min(.62, 3.9 / len(t)), t), ink, .5)
        a.col *= (.93 + .1 * a.noise(.8))[..., None]; [a.seam((x, 0), (x, 1.1), w=.025, d=.012) for x in (4, 8)]; a.seam((0, 1.06), (12, 1.06), w=.02, d=.01)
        for _ in range(26): x, y, l = a.rnd.uniform(0, 11), a.rnd.uniform(.12, .7), a.rnd.uniform(.3, 1.6); a.put(a.line(a.rnd.uniform(.008, .03), (x, y), (x + l, y + a.rnd.uniform(-.03, .03))), 0x1c1c1c, .8, 0, None, None, a=a.rnd.uniform(.2, .6))   # (what has brushed along it)
        a.put(a.box(0, 0, 12, .09), 0x6d675c, .9, 0, None, None, a=.6)
    a = Art('wallback', 0, 0, 12, 1.1, CONCRETE, .8, 0, 1.4); concrete(a, 3)
    a = Art('chequer', 0, 0, 2.4, 1.2, 0x9a9fa2, .42, .8, .9)
    for i in range(24):
        for j in range(12): x, y = .05 + i * .1, .05 + j * .1; s = 1 if (i + j) % 2 else -1; a.lift(a.line(.018, (x - .03, y - .03 * s), (x + .03, y + .03 * s)), .004)
    a = Art('screens', 0, 0, 4.6, .8, 0x0b0d10, .25, 0, .3, 1.4)
    for k in range(6):
        x = .04 + k * .765; a.put(a.box(x, .04, x + .7, .76, .01), 0x0f1c2e, .2, 0, .01, .35)
        if k % 3 == 1: P = [(x + .35 + .24 * np.cos(t) * (1 + .25 * np.sin(3 * t)), .4 + .24 * np.sin(t) * (1 + .2 * np.cos(2 * t))) for t in np.arange(0, 6.3, .3)]; [a.put(a.line(.02, p, q), 0xffffff, .2, 0, None, .9) for p, q in zip(P, P[1:])]
        else: [a.put(a.box(x + .05, .1 + j * .08, x + .05 + a.rnd.uniform(.2, .58), .14 + j * .08), (0x35d06a, 0xffd23a, 0xffffff, 0x4aa3ff)[(j + k) % 4], .2, 0, None, .9) for j in range(7)]
    a = Art('title', 0, 0, 22, 1.7, 0x14171a, .45, 0, .7, .9); a.light[:] = .05; a.put(a.text(11, .85, .98, 'FLOYD BENNETT CIRCUIT'), 0xf4f4f0, .4, 0, None, .75); a.put(a.box(0, 0, 22, .1), RED, .45, 0, None, .4); a.put(a.box(0, 1.6, 22, 1.7), RED, .45, 0, None, .4)
    for x0 in (.0, 19.6):
        for i in range(6):
            for j in range(3): (i + j) % 2 and a.put(a.box(x0 + i * .4, .25 + j * .4, x0 + (i + 1) * .4, .65 + j * .4), 0xf4f4f0, .4, 0, None, .6)
    a = Art('startlamps', 0, 0, 1.24, 1.3, 0x121416, .55, .1, .6, 1.8)
    for y, c in ((.24, 0x12331f), (.64, 0x3a1210), (1.04, 0x3a1210)): [(a.put(a.disc(x, y, .165), 0x060708, .5, 0, .02), a.put(a.disc(x, y, .145), c, .15, .1, -.01)) for x in (.32, .92)]
    a = Art('floodlamp', 0, 0, .94, .84, 0x2a2d30, .5, .4, .4); a.put(a.box(.04, .04, .9, .8, .06), 0xf7f5ec, .2, .2, -.02, 1); [a.seam((x, .05), (x, .79), w=.012, d=.004) for x in (.25, .47, .69)]
    a = Art('screenback', 0, 0, 13.4, 7.8, 0x33383c, .55, .4, .9, .6); panels(a, 0, 13.4, 0, 7.8, 1.6, 1.3, 0x3a4045); [a.put(a.disc(x, y, .3), 0x15181a, .7, .1, -.03) for x in np.arange(.8, 13, 1.6) for y in (1.95, 5.85)]
    a = Art('screentop', 0, 0, 13.4, 1.2, RED, .45, 0, .6); a.put(a.text(6.7, .6, .72, 'FLOYD BENNETT CIRCUIT'), 0xf4f4f0, .45, 0, None, .7)
def closed():
    """what closes a road: a barrier's side, as long as it is (its colour is each one's own), and arrows"""
    a = Art('moulded', 0, 0, 2, 1.08, 0xffffff, .42, 0, 1.5); a.paint[:] = 1; a.col *= (.9 + .12 * a.noise(.5) + .05 * a.noise(.06))[..., None]
    for x in (.12, .72, 1.32): a.lift(a.box(x, .34, x + .56, .84, .07), -.03); a.lift(a.box(x + .05, .39, x + .51, .79, .05), .012)   # (the hollows that stiffen it)
    for y in (.27, .93): a.seam((0, y), (2, y), w=.02, d=.008)
    a.put(a.box(.06, .87, 1.94, .92), 0xf2f2ee, .25, 0, .002, .12, 0)   # (a strip that shines back)
    for _ in range(40): x, y, l = a.rnd.uniform(0, 1.8), a.rnd.uniform(.03, .95), a.rnd.uniform(.05, .5); a.put(a.line(a.rnd.uniform(.004, .016), (x, y), (x + l, y + a.rnd.uniform(-.05, .05))), (0x1b1b1b, 0xe8e2da)[int(a.rnd.random() < .5)], .7, 0, None, None, a=a.rnd.uniform(.15, .5))
    a.put(a.box(0, 0, 2, .1), 0x6b6252, .9, 0, None, None, a=.55); a.put(a.box(0, .1, 2, .22), 0x7a705e, .9, 0, None, None, a=.25)
    a = Art('arrows', 0, 0, 3.6, .9, RED, .4, 0, .8); a.put(a.box(0, 0, 3.6, .9) & ~a.box(.03, .03, 3.57, .87, .04), WHITE, .4)
    for k in range(3): x = .36 + k * 1.05; a.put(a.poly((x, .12), (x + .42, .12), (x + .78, .45), (x + .42, .78), (x, .78), (x + .36, .45)), 0xf6f6f2, .3, 0, None, .25)
    for x in (.6, 3.0): [a.put(a.disc(x, y, .012), 0x8d9296, .4, .6, .004) for y in (.07, .83)]

def all_(): plain(); pits(); stand(); beside(); closed()
