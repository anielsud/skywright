#!/usr/bin/env python3
"""Bake the owned Filament materials: gfx/materials/*.mat -> assets/gfx/materials/*.filamat (committed).

  python3 gfx/build/materials.py            bake every output listed in gfx/materials/materials.json
  python3 gfx/build/materials.py --only building_low_f
  python3 gfx/build/materials.py --check    no matc needed: fail (exit 1) if any source, include, parameter file,
                                            define or template changed since the last bake, or an output is missing
  python3 gfx/build/materials.py --glsl DIR also write the generated GLSL (matc --print) per output to DIR

matc is stock Filament v1.82.0 (gfx/build/fetch_filament.sh puts it in gfx/.cache/bin/matc). Target: the web
build, i.e. OpenGL ES 3.0 / WebGL 2 shaders for the mobile platform, the flags Filament's own web examples use
(web/examples/CMakeLists.txt at v1.82.0: MATC_FLAGS -a opengl -p mobile). Release flags: no -g.

#include: matc 1.82 resolves `#include "path"` inside material blocks itself (relative to the .mat file, with
#line directives), so the sources include gfx/materials/include/*.glsl directly. What matc cannot include is a
piece of the material HEADER (the parameter list): shared parameter blocks are matc templates (-T NAME=text,
`${NAME}` in the header), their text read from gfx/materials/params/*.params by this script.

Global slots (gfx/materials/CONVENTIONS.md "Global slots"): a material that reads them puts the template
${SG_GLOBALS_PARAM} in its parameter list, never its own gGlobals declaration (refused here). Its text is
params/globals.params (the uniform array: the default) or, for an output with the define SG_GLOBALS_TEX = 1,
params/globals_tex.params (the core's globals texture: the old route, kept for comparison).

Defines: every flag a source uses (the union over its outputs in materials.json) is passed explicitly, 0 or 1, so
`#if FLAG` never sees an undefined name.

Content hash: per output, sha256 over the matc version, the flags, the defines and templates, the source and every
file it includes (followed recursively) and every template file. Written with the sizes to
assets/gfx/materials/bake.json; --check recomputes it without compiling.
"""
import argparse, hashlib, json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(ROOT, 'gfx', 'materials')
OUT = os.path.join(ROOT, 'assets', 'gfx', 'materials')
MATC = os.environ.get('MATC') or os.path.join(ROOT, 'gfx', '.cache', 'bin', 'matc')
MATC_VERSION = 'v1.82.0'
FLAGS = ['-a', 'opengl', '-p', 'mobile']
INCLUDE = re.compile(r'^\s*#include\s+"([^"]+)"', re.M)


def includes(path, seen=None):
    """every file `path` includes, recursively (paths relative to the including file, as matc resolves them)"""
    seen = seen if seen is not None else []
    text = re.sub(r'/\*.*?\*/', '', open(path).read(), flags=re.S)  # (an #include named in a comment is not one: sg_instances.glsl's usage note)
    text = re.sub(r'//[^\n]*', '', text)
    for inc in INCLUDE.findall(text):
        p = os.path.normpath(os.path.join(os.path.dirname(path), inc))
        if not os.path.exists(p): sys.exit(f'{os.path.relpath(path, ROOT)}: #include "{inc}" not found')
        if p not in seen:
            seen.append(p); includes(p, seen)
    return seen


def lint(path):
    """matc's #include scanner reads `/*` inside a `//` comment as the start of a block comment, and every #include
    after it is then silently left unresolved (found on street_low.mat: 'params/*.params' in a header comment).
    Refuse such lines in .mat sources."""
    bad = [i + 1 for i, l in enumerate(open(path)) if '//' in l and '/*' in l.split('//', 1)[1]]
    if bad: sys.exit(f'{os.path.relpath(path, ROOT)}: line(s) {bad}: "/*" inside a // comment hides the #includes after it from matc')


GGLOBALS = re.compile(r'name\s*:\s*gGlobals\b')
GLOBALS_TEX_PARAMS = 'params/globals_tex.params'  # (SG_GLOBALS_PARAM's text where SG_GLOBALS_TEX = 1)


def lint_globals(path, text):
    """the global slots' parameter comes from the template, so that one switch (SG_GLOBALS_TEX) picks the route for
    the header and the GLSL together"""
    if GGLOBALS.search(re.sub(r'//[^\n]*', '', text)):
        sys.exit(f'{os.path.relpath(path, ROOT)}: declares gGlobals itself: put ${{SG_GLOBALS_PARAM}} in the parameter list instead (CONVENTIONS.md "Global slots")')


SHADOW_TWIN_TEMPLATE = 'shadowMultiplier : true, variantFilter : [ skinning, vsm, fog, ssr, stereo ]'


def outputs(cfg):
    """materials.json's outputs with the shadow twins and the glow twins made (#642 Medium 2, 3). "hdrTwin": true bakes
    <name>_hdr, the entry exactly plus SG_HDR = 1 (the highlight over 1 that bloom finds: CONVENTIONS.md "Post-processing
    above Low"). An output with "shadowTwin": true also bakes
    <name>_sh, its entry exactly (source, defines, templates) plus SG_SHADOW = 1 and the SH_HDR template that turns
    Filament's shadow multiplier on (gfx/materials/CONVENTIONS.md "Shadows above Low"). The twin is never written out,
    so a change to the base output's entry reaches its twin by itself. warm_manifest.mjs makes the same list."""
    out = {}
    for name, o in cfg['outputs'].items():
        out[name] = o
        if o.get('shadowTwin'):
            t = {k: v for k, v in o.items() if k not in ('shadowTwin', 'note', 'candidate')}
            t['defines'] = {**o.get('defines', {}), 'SG_SHADOW': 1}
            t['templates'] = {**o.get('templates', {}), 'SH_HDR': SHADOW_TWIN_TEMPLATE}
            t['shadowOf'] = name
            if o.get('candidate'): t['candidate'] = o['candidate']
            out[name + '_sh'] = t
        if o.get('hdrTwin'):  # (#642 Medium 3: the glow twin, <name>_hdr: the entry exactly plus SG_HDR = 1, include/output.glsl sgHdr)
            t = {k: v for k, v in o.items() if k not in ('hdrTwin', 'shadowTwin', 'note', 'candidate')}
            t['defines'] = {**o.get('defines', {}), 'SG_HDR': 1}
            t['hdrOf'] = name
            out[name + '_hdr'] = t
    return out


def plan(cfg):
    """per output: the source, its full define set, its templates (name -> text) and the files it depends on"""
    cfg = {**cfg, 'outputs': outputs(cfg)}
    flags_by_source = {}
    for o in cfg['outputs'].values():
        flags_by_source.setdefault(o['source'], set()).update(o.get('defines', {}))
    out = {}
    for name, o in cfg['outputs'].items():
        src = os.path.join(SRC, o['source'])
        lint(src)
        defines = {f: int(o.get('defines', {}).get(f, 0)) for f in sorted(flags_by_source[o['source']])}
        text = open(src).read()
        lint_globals(src, text)
        tmpl, files = {}, [src] + includes(src)
        for t in sorted(set(re.findall(r'\$\{(\w+)\}', text))):
            if t in o.get('templates', {}): tmpl[t] = str(o['templates'][t])
            elif t in cfg['templates']:
                f = GLOBALS_TEX_PARAMS if t == 'SG_GLOBALS_PARAM' and defines.get('SG_GLOBALS_TEX') else cfg['templates'][t]
                p = os.path.join(SRC, f); files.append(p); tmpl[t] = open(p).read().strip()
            else: sys.exit(f'{name}: template ${{{t}}} has no value in materials.json')
        out[name] = {'source': src, 'defines': defines, 'templates': tmpl, 'files': files}
    return out


def content_hash(p):
    h = hashlib.sha256()
    h.update(json.dumps({'matc': MATC_VERSION, 'flags': FLAGS, 'defines': p['defines'], 'templates': p['templates']}, sort_keys=True).encode())
    for f in p['files']:
        h.update(os.path.relpath(f, ROOT).encode() + b'\0' + open(f, 'rb').read() + b'\0')
    return h.hexdigest()


def matc_args(p):
    a = [MATC] + FLAGS
    for k, v in p['defines'].items(): a.append(f'-D{k}={v}')
    for k, v in p['templates'].items(): a.append(f'-T{k}={v}')
    return a


def main(a):
    cfg = json.load(open(os.path.join(SRC, 'materials.json')))
    P = plan(cfg)
    man_path = os.path.join(OUT, 'bake.json')
    man = json.load(open(man_path)) if os.path.exists(man_path) else {'matc': MATC_VERSION, 'flags': FLAGS, 'outputs': {}}
    if a.check:
        bad = []
        for name, p in P.items():
            rec, h = man['outputs'].get(name), content_hash(p)
            f = os.path.join(OUT, name + '.filamat')
            if not rec: bad.append(f'{name}: never baked')
            elif rec['hash'] != h: bad.append(f'{name}: sources changed since the bake ({", ".join(sorted(set(os.path.relpath(x, ROOT) for x in p["files"])))})')
            elif not os.path.exists(f) or os.path.getsize(f) != rec['bytes']: bad.append(f'{name}: {os.path.relpath(f, ROOT)} missing or not the baked size')
        for name in set(man['outputs']) - set(P): bad.append(f'{name}: in the manifest but no longer in materials.json (delete its .filamat and re-bake)')
        if bad:
            print('materials out of date: run python3 gfx/build/materials.py\n  ' + '\n  '.join(bad)); sys.exit(1)
        print(f'materials up to date ({len(P)} outputs)'); return
    if not os.path.exists(MATC): sys.exit(f'no matc at {MATC}: run sh gfx/build/fetch_filament.sh')
    os.makedirs(OUT, exist_ok=True)
    if a.glsl: os.makedirs(a.glsl, exist_ok=True)
    fails = 0
    for name, p in P.items():
        if a.only and name not in a.only.split(','): continue
        out = os.path.join(OUT, name + '.filamat')
        r = subprocess.run(matc_args(p) + ['-o', out, p['source']], capture_output=True, text=True, cwd=SRC)
        if r.returncode:
            fails += 1; print(f'FAILED {name}:\n' + (r.stderr or r.stdout)[-4000:], flush=True); continue
        man['outputs'][name] = {'source': os.path.relpath(p['source'], ROOT), 'defines': p['defines'], 'hash': content_hash(p), 'bytes': os.path.getsize(out)}
        print(f'{name}: {os.path.getsize(out) / 1024:.1f} KiB', flush=True)
        if a.glsl:
            g = subprocess.run(matc_args(p) + ['--print', '-o', os.path.join(a.glsl, name + '.filamat'), p['source']], capture_output=True, text=True, cwd=SRC)
            open(os.path.join(a.glsl, name + '.glsl.txt'), 'w').write(g.stdout)
    for name in [n for n in man['outputs'] if n not in P]: del man['outputs'][name]
    man['matc'], man['flags'] = MATC_VERSION, FLAGS
    json.dump(man, open(man_path, 'w'), indent=1, sort_keys=True); open(man_path, 'a').write('\n')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true'); ap.add_argument('--only', default=None); ap.add_argument('--glsl', default=None)
    main(ap.parse_args())
