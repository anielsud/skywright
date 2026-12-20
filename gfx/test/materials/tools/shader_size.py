#!/usr/bin/env python3
"""Fragment-shader size of baked materials: the colour-pass fragment shader matc generates (matc --print, OpenGL ES
3.0 for the mobile platform), its source lines, and its instruction count after glslang -> SPIR-V -> spirv-opt -O
(Homebrew glslang + spirv-tools). Instructions are SPIR-V instructions inside function bodies, a proxy for ALU and
texture work that is comparable between two materials, not a GPU cycle count.

  python3 gfx/test/materials/tools/shader_size.py NAME=path/to/source.mat[:-Dflag=1,-TNAME=value...] ...
  (normally driven by --owned and --trial, which take the outputs of gfx/materials/materials.json and the
   trial's machine-translated .mat files)
"""
import argparse, json, os, re, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'gfx', 'build'))
import materials as M  # noqa: E402


def frag_of(printed):
    """the colour-pass fragment shader in matc --print output: the largest fragment shader writing fragColor"""
    parts = ['#version' + p for p in printed.split('#version')[1:]]
    frags = [p for p in parts if 'gl_Position' not in p and re.search(r'out\s+(highp\s+|mediump\s+)?vec4\s+fragColor', p)]
    return max(frags, key=len) if frags else None


def vert_of(printed):
    """the colour-pass vertex shader in matc --print output: the largest one writing gl_Position"""
    parts = ['#version' + p for p in printed.split('#version')[1:]]
    verts = [p for p in parts if 'gl_Position' in p]
    return max(verts, key=len) if verts else None


def measure(src, stage='frag'):
    lines = sum(1 for l in src.split('\n') if l.strip() and not l.strip().startswith('#'))
    with tempfile.TemporaryDirectory() as d:
        f, spv, opt = os.path.join(d, 'x.' + stage), os.path.join(d, 'x.spv'), os.path.join(d, 'o.spv')
        open(f, 'w').write(src.replace('#version 300 es', '#version 310 es', 1))  # (glslang makes SPIR-V from ES 3.10+ only; the shader is ES 3.00)
        r = subprocess.run(['glslangValidator', '-G', '--auto-map-bindings', '--auto-map-locations', '-S', stage, '-o', spv, f], capture_output=True, text=True)
        if r.returncode: return {'lines': lines, 'error': (r.stdout + r.stderr)[-400:]}
        subprocess.run(['spirv-opt', '-O', spv, '-o', opt], check=True)
        dis = subprocess.run(['spirv-dis', '--no-header', opt], capture_output=True, text=True).stdout
    body, n, tex = False, 0, 0
    # (#642 pixel cost) also: texture reads outside every if / loop (read by every pixel), reads whose coordinates depend
    # on an earlier read's result (dependent reads), conditional branches, loops, and the shader's declared precision
    stack, uncond, dep, br, loops, taint, chain = [], 0, 0, 0, 0, set(), {}
    for l in dis.split('\n'):
        t = l.strip()
        if 'OpFunction ' in t or t.endswith('OpFunction'): body = True; continue
        if t == 'OpFunctionEnd': body = False; continue
        if not body or not t: continue
        w = t.split(); res = w[0] if len(w) > 2 and w[1] == '=' else None; op = w[2] if res else w[0]; args = [x for x in (w[3:] if res else w[1:]) if x.startswith('%')]
        if op == 'OpLabel':
            while stack and stack[-1] == res: stack.pop()
            continue
        if op in ('OpSelectionMerge', 'OpLoopMerge'): stack.append(args[0]); loops += op == 'OpLoopMerge'; continue
        if op == 'OpBranchConditional': br += 1
        if not t.startswith(('OpLine', 'OpNoLine')): n += 1
        sample = op.startswith('OpImageSample') or op == 'OpImageFetch'
        if sample:
            tex += 1; uncond += not stack
            if any(x in taint for x in args[2:]): dep += 1  # (coordinate, lod / gradients: after the image operand)
        base = lambda x: chain.get(x, x)
        if op == 'OpAccessChain' and res: chain[res] = base(args[1]) if len(args) > 1 else res
        if op == 'OpStore' and len(args) >= 2 and (args[1] in taint): taint.add(base(args[0]))
        if res and (sample or any((x in taint) or (base(x) in taint) for x in args[1:])): taint.add(res)
    # (precision: the default statement and the explicit qualifiers. matc's output starts 'precision mediump float' and
    # qualifies each value the source declared highp (a material's own 'precision highp float' becomes per-value highp))
    m = re.search(r'precision\s+(\w+)\s+float', src); prec = m.group(1) if m else 'none'
    return {'lines': lines, 'spirvInstr': n, 'texOps': tex, 'texUnconditional': uncond, 'texDependent': dep, 'branches': br, 'loops': loops, 'defaultPrecision': prec,
            'highpQualifiers': len(re.findall(r'\bhighp\b', src)), 'mediumpQualifiers': len(re.findall(r'\bmediump\b', src)) - (prec == 'mediump') * 2}


def printed_owned(name, p):
    out = os.path.join(tempfile.gettempdir(), 'shsz_' + name + '.filamat')
    r = subprocess.run(M.matc_args(p) + ['--print', '-o', out, p['source']], capture_output=True, text=True, cwd=M.SRC)
    return r.stdout


def main(a):
    res = {}
    if a.owned:
        cfg = json.load(open(os.path.join(M.SRC, 'materials.json'))); P = M.plan(cfg)
        for name, p in P.items():
            if a.only and not re.search(a.only, name): continue
            pr = printed_owned(name, p)
            res[name] = measure(frag_of(pr)); res[name]['programs'] = cfg['outputs'][name]['programs']
            if a.vertex: res[name]['vertex'] = measure(vert_of(pr), 'vert')
    if a.game:  # (the game's own programs as the snapshot captured them, renderer A: three's GLSL ES 3.00)
        snap = json.load(open(a.game)); fam = {d['prog']: d['family'] for d in snap['draws']}
        for pg in snap['programs']:
            f = fam.get(pg['id'], '')
            if a.only and not re.search(a.only, f): continue
            ren = lambda t: re.sub(r'\baverage\s*\(', 'average3_(', t)  # (glslang at ES 3.10 knows a built-in average(): three's own is renamed)
            res['game:' + f] = measure(ren(pg['fs'])); res['game:' + f]['programs'] = [f]
            if a.vertex: res['game:' + f]['vertex'] = measure(ren(pg['vs']), 'vert')
    if a.bench:  # (the pixel-cost bench's Classic programs, snapshot/bench_<pose>.json: the rebuilt bldg6ql2 too)
        B = json.load(open(a.bench))
        for sf in B['surfaces']:
            pg = B['programs'][str(sf['prog'])]; f = sf['family']
            if a.only and not re.search(a.only, f): continue
            ren = lambda t: re.sub(r'\baverage\s*\(', 'average3_(', t)
            res['game:' + f] = measure(ren(pg['fs'])); res['game:' + f]['programs'] = [f]
            if a.vertex: res['game:' + f]['vertex'] = measure(ren(pg['vs']), 'vert')
    if a.trial:
        rep = json.load(open(os.path.join(a.trial, 'report.json')))
        for name, e in rep['programs'].items():
            if e['family'].startswith('layoutRoad'): continue
            src = os.path.join(a.trial, name + '.mat')
            r = subprocess.run([M.MATC] + M.FLAGS + ['--print', '-o', os.path.join(tempfile.gettempdir(), 'shsz_t.filamat'), src], capture_output=True, text=True)
            res['trial:' + name] = measure(frag_of(r.stdout)); res['trial:' + name]['programs'] = [e['family']]
    print(json.dumps(res, indent=1))
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--owned', action='store_true'); ap.add_argument('--only', default=None, help='regex: outputs (or game families) to measure')
    ap.add_argument('--vertex', action='store_true', help='the vertex shader too'); ap.add_argument('--game', default=None, help="a snapshot pose's json: measure the game's programs (renderer A)")
    ap.add_argument('--bench', default=None, help="the pixel-cost bench's data (snapshot/bench_<pose>.json): its Classic programs")
    ap.add_argument('--out', default=None, help='also write the JSON here')
    ap.add_argument('--trial', default=None, help="folder with the trial's .mat files and report.json")
    main(ap.parse_args())
