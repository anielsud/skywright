"""The letters the cockpit's glass screens and head-up display are written in (kern/screens.h): their outlines, as kern/letters.h.
Run again only to change the fonts or the letters: python3 tools/bake/letters.py ArimoVF.ttf Cousine-Bold.ttf (needs fontTools).
Arimo and Cousine: the Arimo and Cousine Project Authors, SIL Open Font License 1.1, https://github.com/googlefonts."""
import sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

ASCII = list(range(32, 127)); LATIN = ASCII + list(range(0xA1, 0x100))
EM = 1000  # what the outlines are kept in: a thousandth of the letters' size

def outlines(font, codes):
    gs, cmap, upm, hm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm, font['hmtx']
    at, wide, D = [], [], []
    q = lambda v: round(v * EM / upm)
    for c in codes:
        at.append(len(D)); name = cmap.get(c)
        if name is None: wide.append(0); continue
        wide.append(q(hm[name][0])); pen = DecomposingRecordingPen(gs); gs[name].draw(pen); loops, L = [], None
        for op, a in pen.value:
            if op == 'moveTo': L = [(a[0], 1)]; loops.append(L)
            elif op == 'lineTo': L.append((a[0], 1))
            elif op == 'qCurveTo':
                if a[-1] is None: L = [(p, 0) for p in a[:-1]]; loops.append(L)
                else: L += [(p, 0) for p in a[:-1]] + [(a[-1], 1)]
            elif op not in ('closePath', 'endPath'): raise SystemExit(f'{op} in {name}')
        for L in loops:
            if len(L) > 1 and L[0] == L[-1]: L.pop()
            D.append(len(L)); [D.extend((q(p[0]) * 2 + on, q(p[1]))) for p, on in L]
    return at + [len(D)], wide, D

def main(sans, mono):
    A = instantiateVariableFont(TTFont(sans), {'wght': 700}); B = TTFont(mono); out = []
    for name, font, codes in (('SANS', A, LATIN), ('MONO', B, ASCII)):
        at, wide, D = outlines(font, codes); cap = round(font['OS/2'].sCapHeight * EM / font['head'].unitsPerEm); lo = max(map(abs, D)); assert lo < 32768
        row = lambda T, n, v: f'static const {T} {n}[] = {{' + ','.join(map(str, v)) + '};'
        out += [row('u16', name + '_AT', at), row('i16', name + '_WIDE', wide), row('i16', name + '_D', D), f'static const int {name}_CAP = {cap}, {name}_N = {len(codes)};']
        print(name, len(codes), 'letters,', len(D) * 2, 'bytes, capitals', cap)
    head = f'''// The outlines of the letters screens are written in, made by tools/bake/letters.py: SANS is Arimo Bold (ASCII, then U+00A1 to U+00FF), MONO is Cousine Bold (ASCII), a
// {EM}th of their size a unit, up positive. A letter's loops, from D[AT[k]]: how many points, then each one's x (doubled, + 1: on the outline, + 0: a curve's handle) and y.
// Copyright the Arimo Project Authors and the Cousine Project Authors (https://github.com/googlefonts), SIL Open Font License 1.1.
#pragma once
#include "mem.h"
namespace letters {{
enum {{ EM = {EM} }};
'''
    open(os.path.join(os.path.dirname(__file__), '../../kern/letters.h'), 'w').write(head + '\n'.join(out) + '\n}\n')
main(*sys.argv[1:3])
