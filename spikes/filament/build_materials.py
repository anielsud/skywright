#!/usr/bin/env python3
"""Turn the game's own shader programs (the final GLSL three.js compiled, saved in the snapshot by export_slice.py)
into Filament materials (.mat), then compile them with matc v1.82.0 (spikes/filament/.bin/matc, fetch_filament.sh).

  python3 spikes/filament/build_materials.py            (snapshot/*.json -> materials/*.mat -> build/*.filamat)
  python3 spikes/filament/build_materials.py --no-matc  (only write the .mat files)

Filament has no raw shaders: custom code lives in a material's vertex block (materialVertex) and fragment block
(material()), shadingModel unlit here (the game's lighting and fog are its own code, kept as they are). So each
program is translated mechanically, not rewritten:
  - preprocessed (clang -E: three's #defines and #ifdefs resolved), every global the program declares renamed t3_*
    (three's helper names collide with Filament's: luminance, F_Schlick, saturate...);
  - uniforms -> material parameters (materialParams.x; samplers materialParams_x; struct uniforms flattened);
  - three's matrices / camera position -> Filament's (getViewFromWorldMatrix, getUserWorldFromWorldMatrix...);
  - attributes -> Filament's fixed slots (position, custom0-7, uv0, uv1, color);
  - varyings -> at most 4 vec4 'variables'. Where a program has more (every one of the game's does), what Filament
    already interpolates is used instead and some per-vertex work moves to the pixel (MISFITS below, each one listed
    in the .mat header and materials/report.json);
  - three's main() run as is; its final colour (tone mapped, sRGB encoded and fogged, as three writes it) is the
    unlit baseColor, with Filament's post-processing off so nothing is applied after it.
"""
import argparse, hashlib, json, os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SNAP, MATS, BUILD = os.path.join(HERE, 'snapshot'), os.path.join(HERE, 'materials'), os.path.join(HERE, 'build')
MATC = os.path.join(HERE, '.bin', 'matc')

BUILTINS = {'modelMatrix', 'modelViewMatrix', 'projectionMatrix', 'viewMatrix', 'normalMatrix', 'cameraPosition', 'isOrthographic'}
SIZES = {'float': 1, 'vec2': 2, 'vec3': 3, 'vec4': 4, 'int': 1, 'uint': 1}
# GLSL type -> Filament parameter type
PTYPE = {'float': 'float', 'vec2': 'float2', 'vec3': 'float3', 'vec4': 'float4', 'int': 'int', 'ivec2': 'int2', 'ivec3': 'int3', 'ivec4': 'int4',
         'uint': 'uint', 'uvec2': 'uint2', 'uvec3': 'uint3', 'uvec4': 'uint4', 'bool': 'bool', 'mat3': 'mat3', 'mat4': 'mat4'}
STYPE = {'sampler2D': ('sampler2d', 'float'), 'usampler2D': ('sampler2d', 'uint'), 'isampler2D': ('sampler2d', 'int'), 'sampler2DArray': ('sampler2dArray', 'float'), 'sampler3D': ('sampler3d', 'float')}
ATTR_SLOTS = ['custom0', 'custom1', 'custom2', 'custom3', 'custom4', 'custom5', 'custom6', 'custom7', 'color', 'uv0', 'uv1']
GETTER = {'custom%d' % i: 'getCustom%d()' % i for i in range(8)}; GETTER.update({'color': 'getColor()', 'uv0': 'getUV0()', 'uv1': 'getUV1()', 'position': 'getPosition()'})
QUAL = r'(?:(?:flat|smooth|centroid|highp|mediump|lowp|const|in|out|uniform|invariant)\s+)*'


def preprocess(src):
    body = '\n'.join(l for l in src.split('\n') if not l.startswith(('#version', '#extension', '#pragma')))
    r = subprocess.run(['clang', '-E', '-P', '-x', 'c', '-'], input=body, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[:2000])
    return r.stdout


def top_level(src):
    """Split preprocessed GLSL into top-level items: ('decl', text) ending in ';', ('func'|'struct', text) with body."""
    items, i, n, start, depth = [], 0, len(src), 0, 0
    while i < n:
        c = src[i]
        if c == '{':
            if depth == 0: head = src[start:i]
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                if re.match(r'\s*struct\b', head):
                    j = src.index(';', i); items.append(('struct', src[start:j + 1].strip())); i = j; start = j + 1
                else:
                    items.append(('func', src[start:i + 1].strip())); start = i + 1
        elif c == ';' and depth == 0:
            t = src[start:i + 1].strip()
            if t != ';': items.append(('decl', t))
            start = i + 1
        i += 1
    return items


def decl_vars(t):
    """'uniform highp vec3 a, b[4];' -> (qualifiers, type, [(name, arraysize|None)])"""
    m = re.match(r'\s*((?:layout\s*\([^)]*\)\s*)?' + QUAL + r')(\w+)\s+(.*);\s*$', t, re.S)
    if not m: return None
    quals, typ, rest = m.group(1), m.group(2), m.group(3)
    if '=' in rest:  # (an initialised global: one name, then its value)
        mm = re.match(r'(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*=', rest)
        return (quals, typ, [(mm.group(1), int(mm.group(2)) if mm.group(2) else None, rest[mm.end():])]) if mm else None
    out = []
    for part in [p.strip() for p in rest.split(',')]:
        mm = re.match(r'(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*(=.*)?$', part, re.S)
        if not mm: return None
        out.append((mm.group(1), int(mm.group(2)) if mm.group(2) else None, mm.group(3)))
    return quals, typ, out


def rename(text, mp):
    """token-level rename (not after a '.', which is a field)"""
    if not mp: return text
    pat = re.compile(r'(?<![\.\w])(' + '|'.join(sorted(map(re.escape, mp), key=len, reverse=True)) + r')\b')
    return pat.sub(lambda m: mp[m.group(1)], text)


class Prog:
    def __init__(self, p, fam, instanced_attrs):
        self.p, self.fam, self.inst = p, fam, set(instanced_attrs)
        self.vs, self.fs = preprocess(p['vs']), preprocess(p['fs'])
        self.misfits, self.params, self.samplers = [], {}, {}
        self.structs = {}

    def parse(self, src, stage):
        g = {'uniforms': [], 'ins': [], 'outs': [], 'structs': [], 'funcs': [], 'globals': [], 'main': None}
        for kind, t in top_level(src):
            if kind == 'struct':
                name = re.match(r'\s*struct\s+(\w+)', t).group(1)
                fields = re.findall(r'(\w+)\s+(\w+)\s*;', t[t.index('{') + 1:t.rindex('}')])
                self.structs[name] = fields; g['structs'].append((name, t))
            elif kind == 'func':
                name = re.match(r'[\w\s]*?\b(\w+)\s*\(', t).group(1)
                if name == 'main': g['main'] = t
                else: g['funcs'].append((name, t))
            else:
                if t.startswith('precision'): continue
                d = decl_vars(t)
                if not d: raise RuntimeError(f'{stage}: cannot parse {t!r}')
                quals, typ, names = d
                if re.search(r'\buniform\b', quals):
                    for nm, sz, _ in names: g['uniforms'].append((nm, typ, sz))
                elif re.search(r'\bin\b', quals):
                    for nm, sz, _ in names: g['ins'].append((nm, typ, sz, 'flat' in quals))
                elif re.search(r'\bout\b', quals):
                    for nm, sz, _ in names: g['outs'].append((nm, typ, sz, 'flat' in quals))
                else:
                    g['globals'].append(t)
        return g

    def build(self):
        V, Fr = self.parse(self.vs, 'vs'), self.parse(self.fs, 'fs')
        # ---- uniforms -> parameters ----
        for g in (V, Fr):
            for nm, typ, sz in g['uniforms']:
                if nm in BUILTINS: continue
                if typ in STYPE: self.samplers[nm] = typ
                elif typ in self.structs: self.params[nm] = ('struct', typ, sz)
                else: self.params[nm] = (typ, sz)
        self.params['projectionMatrix'] = ('mat4', None); self.params['projectionMatrixInverse'] = ('mat4', None)
        # the JS API (MaterialInstance) sets only bool, float, float2-4, mat3, mat4 and textures: no int/uint, no
        # arrays. So arrays go into data textures (one row each: arrF float32, arrU uint32), read with texelFetch,
        # and int/uint scalars become float parameters cast back in the shader
        self.arrays, rows = {}, {'arrF': 0, 'arrU': 0}
        for nm, v in list(self.params.items()):
            if v[0] != 'struct' and v[1]:
                typ, sz = v; tex = 'arrU' if typ in ('uint', 'int', 'uvec2', 'uvec3', 'uvec4', 'ivec2', 'ivec3', 'ivec4') else 'arrF'
                if typ.startswith('mat'): raise RuntimeError(f'matrix array {nm}')
                self.arrays[nm] = (typ, sz, rows[tex], tex); rows[tex] += 1; del self.params[nm]
                self.samplers[tex] = 'usampler2D' if tex == 'arrU' else 'sampler2D'
        if self.arrays: self.misfits.append(f'uniform arrays {sorted(self.arrays)} (no array parameters in the JS API) read from data textures with texelFetch instead of a uniform buffer')
        ints = [nm for nm, v in self.params.items() if v[0] in ('int', 'uint', 'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4')]
        if ints: self.misfits.append(f'int/uint uniforms {ints} (no int parameters in the JS API) passed as floats and cast back (exact below 2^24)')
        # ---- varyings ----
        vary = {nm: (typ, sz, flat) for nm, typ, sz, flat in V['outs']}
        fs_in = {nm for nm, *_ in Fr['ins']}
        vary = {k: v for k, v in vary.items() if k in fs_in}  # (a VS 'out' the FS never reads: dropped)
        recompute = {}  # varying -> FS code computing it from what Filament gives
        if 'vViewPosition' in vary:
            recompute['vViewPosition'] = 't3_vViewPosition = -(getViewFromWorldMatrix() * vec4(getWorldPosition(), 1.0)).xyz;'
            self.misfits.append('vViewPosition (view-space position) not a variable: computed per pixel from Filament\'s interpolated world position (same value, 1 mat4 x vec4 per pixel)')
        for wp in ('vWP',):
            if wp in vary and re.search(r'\bvWP\s*=\s*\(\s*modelMatrix\s*\*\s*vec4\s*\(\s*transformed\s*,\s*1\.0\s*\)\s*\)\.xyz', V['main'] or ''):
                recompute[wp] = 't3_vWP = getUserWorldPosition();'
                self.misfits.append('vWP (world position) not a variable: Filament\'s world position (+ its world offset) per pixel')
        for xz in ('vGF', 'vLW', 'vLayXZ'):
            if xz in vary and re.search(r'\b' + xz + r'\s*=\s*\(\s*modelMatrix\s*\*\s*vec4\s*\(\s*transformed\s*,\s*1\.0\s*\)\s*\)\.xz', V['main'] or ''):
                recompute[xz] = f't3_{xz} = getUserWorldPosition().xz;'
                self.misfits.append(f'{xz} (world xz) not a variable: from Filament\'s world position per pixel')
        fogmove = 'vLFogT' in vary and 'vLFogI' in vary
        if fogmove:
            recompute['vLFogT'] = ''; recompute['vLFogI'] = ''
            self.misfits.append('fog (vLFogT/vLFogI, 6 floats) not variables: the same fog code (shaders.js FOG_LITE) run per pixel instead of per vertex (more ALU per pixel; on large ground triangles the result also differs slightly from the per-vertex interpolation)')
        if 'vFU' in vary:
            recompute['vFU'] = ''; recompute['vSK'] = ''
            self.misfits.append('vFU (flat uvec4: facade data fetched per vertex) and vSK (flat hash) not variables (no flat/integer variables): re-fetched/re-hashed per pixel from vAtl, rounded (1 texelFetch + 1 hash per pixel)')
        rest = [(k, v) for k, v in vary.items() if k not in recompute]
        dropped = []
        comps = sum(SIZES.get(t, 99) * (s or 1) for k, (t, s, f) in rest)
        # pack into at most 4 float4 variables (Filament's limit with the color attribute required; 5 without)
        slots = [[] for _ in range(4)]; free = [4, 4, 4, 4]
        for k, (t, s, flat) in sorted(rest, key=lambda kv: (bool(re.match(r"vM\d", kv[0])), -SIZES.get(kv[1][0], 99), kv[0])):  # (the road data last: the first to go)
            n = SIZES.get(t, 99) * (s or 1)
            if t not in SIZES or s:
                dropped.append(k); continue
            for i in range(4):
                if free[i] >= n:
                    slots[i].append((k, t, 4 - free[i], n, flat)); free[i] -= n; break
            else:
                dropped.append(k)
            if flat: self.misfits.append(f'{k}: flat {t} varying passed as an interpolated float variable (no flat variables): exact only where all three vertices agree')
        if dropped:
            self.misfits.append(f'NOT EXPRESSIBLE: varyings {dropped} ({sum(SIZES.get(vary[k][0], 4) * (vary[k][1] or 1) for k in dropped)} floats) do not fit in Filament\'s 4 custom variables after the substitutions above ({comps} floats of varyings left for 16): they are set to 0 in the fragment, so this material does NOT draw what the game draws')
        self.vary, self.slots, self.recompute, self.dropped, self.fogmove = vary, slots, recompute, dropped, fogmove
        # ---- attributes -> slots ----
        attrs = [(nm, typ) for nm, typ, sz, flat in V['ins']]
        self.attr_slot = {}
        used_in_vs = lambda nm: re.search(r'(?<![\.\w])' + nm + r'\b', V['main'] + ''.join(f for _, f in V['funcs']))
        free_slots = list(ATTR_SLOTS)
        for nm, typ in attrs:
            if nm == 'position': self.attr_slot[nm] = 'position'; continue
            if nm in self.inst or nm == 'instanceMatrix': self.attr_slot[nm] = 'instance'; continue
            if self.dropped and nm.startswith('aM') and all(('v' + nm[1:]) in self.dropped for _ in [0]):
                self.attr_slot[nm] = 'zero'; continue  # (only feeds a dropped varying)
            n = 16 if typ == 'mat4' else SIZES.get(typ, 4)
            pick = next((s for s in free_slots if (s.startswith('uv') and n <= 2) or not s.startswith('uv')), None)
            if pick is None:
                self.attr_slot[nm] = 'zero'; self.misfits.append(f'NOT EXPRESSIBLE: attribute {nm} ({typ}): no Filament vertex attribute slot left (position + custom0-7 + color + uv0 + uv1)'); continue
            free_slots.remove(pick); self.attr_slot[nm] = pick
        self.V, self.Fr = V, Fr
        return self

    # ---------------- emit ----------------
    def gmap(self, g, extra=()):
        mp = {}
        for name, _ in g['structs']: mp[name] = 't3_' + name
        for name, _ in g['funcs']: mp[name] = 't3_' + name
        for t in g['globals']:
            d = decl_vars(t)
            for nm, _, _ in (d[2] if d else []): mp[nm] = 't3_' + nm
        for nm, typ, sz, *_ in g['ins'] + g['outs']: mp[nm] = 't3_' + nm
        for nm in BUILTINS: mp[nm] = 't3_' + nm
        for nm in self.params:
            t = self.params[nm][0]
            if t == 'struct': continue
            mp[nm] = f'{t}(materialParams.{nm})' if t[0] in 'iu' else 'materialParams.' + nm
        for nm in self.samplers: mp[nm] = 'materialParams_' + nm
        mp['projectionMatrix'] = 'materialParams.projectionMatrix'
        mp['gl_Position'] = 't3_glPosition'
        mp['main'] = 't3_main'
        for e in extra: mp[e] = 't3_' + e
        return mp

    def arr_sub(self, text):
        """uRect[ expr ] -> t3_arr_uRect(int(expr)) (bracket-matched; expr renamed later with the rest)"""
        for nm in self.arrays:
            pat = re.compile(r'(?<![\.\w])' + nm + r'\s*\[')
            while True:
                m = pat.search(text)
                if not m: break
                i, depth = m.end(), 1
                while depth:
                    depth += {'[': 1, ']': -1}.get(text[i], 0); i += 1
                text = text[:m.start()] + f't3_arr_{nm}(int({text[m.end():i - 1]}))' + text[i:]
        return text

    def struct_uniforms(self, text):
        for nm, (kind, *rest) in [(k, v) for k, v in self.params.items() if v[0] == 'struct']:
            typ, sz = rest
            fields = self.structs[typ]
            def ctor(m, nm=nm, typ=typ, fields=fields):
                i = m.group(1)
                return f"t3_{typ}(" + ', '.join(f'materialParams.{nm}_{i}_{f}' for _, f in fields) + ')'
            text = re.sub(r'(?<![\.\w])' + nm + r'\s*\[\s*(\d+)\s*\]', ctor, text)
        return text

    def body(self, g, stage, mp):
        out = []
        for name, t in g['structs']:
            # (field declarations keep their names: rename only the type names used inside)
            head, inner = t[:t.index('{')], t[t.index('{'):]
            inner = rename(inner, {k: v for k, v in mp.items() if k in self.structs})
            out.append(rename(head, mp) + inner)
        decls = []
        for nm, typ, sz, *_ in g['ins'] + g['outs']:
            if nm == 'pc_fragColor': typ = 'vec4'
            decls.append(f"{rename(typ, mp)} t3_{nm}{f'[{sz}]' if sz else ''};")
        if stage == 'vs': decls.append('vec4 t3_glPosition;')
        decls.append('mat4 t3_modelMatrix; mat4 t3_modelViewMatrix; mat4 t3_viewMatrix; mat3 t3_normalMatrix; vec3 t3_cameraPosition; bool t3_isOrthographic;')
        for nm, (typ, sz, row, tex) in self.arrays.items():
            n = SIZES.get(typ.lstrip('iu').replace('nt', 'float') if typ in ('int', 'uint') else typ.lstrip('iu'), 1)
            sw = '.x' if n == 1 else '.' + 'xyzw'[:n]
            decls.append(f'{typ} t3_arr_{nm}(int i) {{ return {typ}(texelFetch(materialParams_{tex}, ivec2(i, {row}), 0){sw}); }}')
        g = dict(g); g['globals'] = [self.arr_sub(t) for t in g['globals']]; g['funcs'] = [(n, self.arr_sub(t)) for n, t in g['funcs']]; g['main'] = self.arr_sub(g['main'])
        b = [rename(self.struct_uniforms(t), mp) for t in g['globals']]
        for _, t in g['funcs']:
            # (a function's own parameters and locals shadow globals of the same name: not renamed inside it)
            sig = t[:t.index('{')]; params = re.findall(r'(\w+)\s*(?:\[\s*\d*\s*\])?\s*(?=[,)])', sig[sig.index('(') + 1:])
            locs = re.findall(r'\b(?:float|int|uint|bool|[iu]?vec[234]|mat[234])\s+(\w+)\s*[=;,\[]', t[t.index('{'):])
            ex = set(params) | set(locs)
            fname = re.match(r'[\w\s]*?\b(\w+)\s*\(', t).group(1); ex.discard(fname)
            b.append(rename(self.struct_uniforms(t), {k: v for k, v in mp.items() if k not in ex or k == fname}))
        b.append(rename(self.struct_uniforms(g['main']), mp))
        return '\n'.join(out + decls) + '\n' + '\n'.join(b)

    def mat(self, name):
        V, Fr = self.V, self.Fr
        # extra functions the moved fog code needs in the fragment (copied from the VS)
        fs_extra_funcs = []
        if self.fogmove:
            for fn in ('fogLiteColor', 'fogLiteV'):
                f = next((t for n, t in V['funcs'] if n == fn), None)
                if f and not any(n == fn for n, _ in Fr['funcs']): fs_extra_funcs.append((fn, f))
        Fr2 = dict(Fr); Fr2['funcs'] = fs_extra_funcs + Fr['funcs']
        # FS needs globals for every varying, incl. recomputed ones the FS reads
        vmp, fmp = self.gmap(V), self.gmap(Fr2)
        vs_body = self.body(V, 'vs', vmp)
        fs_body = self.body(Fr2, 'fs', fmp)
        # ---- vertex entry ----
        init = ['t3_modelMatrix = getUserWorldFromWorldMatrix() * getWorldFromModelMatrix();',
                't3_modelViewMatrix = getViewFromWorldMatrix() * getWorldFromModelMatrix();',
                't3_viewMatrix = t3_modelViewMatrix * inverse(t3_modelMatrix);' if False else
                't3_viewMatrix = getViewFromWorldMatrix() * mat4(vec4(1.0, 0.0, 0.0, 0.0), vec4(0.0, 1.0, 0.0, 0.0), vec4(0.0, 0.0, 1.0, 0.0), vec4(-getUserWorldFromWorldMatrix()[3].xyz, 1.0));',
                't3_normalMatrix = mat3(getViewFromWorldMatrix()) * getWorldFromModelNormalMatrix();',
                't3_cameraPosition = (getUserWorldFromWorldMatrix() * vec4(getWorldCameraPosition(), 1.0)).xyz;',
                't3_isOrthographic = false;']
        requires = set()
        for nm, typ, sz, flat in V['ins']:
            s = self.attr_slot[nm]
            if s == 'position': init.append(f't3_position = getPosition().xyz;'); continue
            if s == 'zero': init.append(f't3_{nm} = {typ}(0.0);'); continue
            if s == 'instance':
                k = self.inst_cols(nm)
                if typ == 'mat4': init.append(f't3_{nm} = mat4(' + ', '.join(f'texelFetch(materialParams_instData, ivec2({k + c}, getInstanceIndex()), 0)' for c in range(4)) + ');')
                else: init.append(f't3_{nm} = {typ}(texelFetch(materialParams_instData, ivec2({k}, getInstanceIndex()), 0){".x" if typ == "float" else "." + "xyzw"[:SIZES[typ]]});')
                continue
            requires.add(s); n = SIZES.get(typ, 4); g = GETTER[s]
            init.append(f't3_{nm} = {g}{"" if (n == 4 and s != "uv0" and s != "uv1") or (n == 2 and s.startswith("uv")) else ".x" if n == 1 else "." + "xyzw"[:n]};' if typ != 'float' or True else '')
        packs = []
        for i, sl in enumerate(self.slots):
            if not sl: continue
            parts = []
            for k, t, off, n, flat in sl: parts.append(f'material.v{i}.{"xyzw"[off:off + n]} = t3_{k};')
            packs.append(' '.join(parts))
        nvars = sum(1 for s in self.slots if s)
        vs_entry = (f"void materialVertex(inout MaterialVertexInputs material) {{\n  {chr(10).join('  ' + x for x in init).strip()}\n  t3_main();\n"
                    "  /* three's clip position back to view space (its own projection), then to Filament's world: any vertex change the program made is kept */\n"
                    "  vec4 t3_vp = materialParams.projectionMatrixInverse * t3_glPosition; t3_vp /= t3_vp.w;\n"
                    "  material.worldPosition = getWorldFromViewMatrix() * vec4(t3_vp.xyz, 1.0);\n"
                    f"  {chr(10).join('  ' + p for p in packs).strip()}\n}}")
        # ---- fragment entry ----
        finit = ['t3_viewMatrix = getViewFromWorldMatrix() * mat4(vec4(1.0, 0.0, 0.0, 0.0), vec4(0.0, 1.0, 0.0, 0.0), vec4(0.0, 0.0, 1.0, 0.0), vec4(-getUserWorldFromWorldMatrix()[3].xyz, 1.0));',
                 't3_cameraPosition = getUserWorldFromWorldMatrix()[3].xyz;', 't3_isOrthographic = false;',
                 't3_modelMatrix = getUserWorldFromWorldMatrix();', 't3_normalMatrix = mat3(getViewFromWorldMatrix());', 't3_modelViewMatrix = getViewFromWorldMatrix();']
        for i, sl in enumerate(self.slots):
            for k, t, off, n, flat in sl:
                finit.append(f't3_{k} = {t}(variable_v{i}.{"xyzw"[off:off + n]});' if n > 1 else f't3_{k} = variable_v{i}.{"xyzw"[off]};')
        for k in self.dropped: finit.append(f't3_{k} = {self.vary[k][0]}(0.0);')
        for k, code in self.recompute.items():
            if code: finit.append(code)
        if 'vFU' in self.recompute:
            finit.append('{ float fci = floor(t3_vAtl.x + 0.5); t3_vSK = fract(sin(dot(vec2(floor(t3_vAtl.y + 0.5), 3.7), vec2(12.9898, 78.233))) * 43758.5453); t3_vFU = uvec4(0u);'
                         ' if (fci > 63.5) t3_vFU = texelFetch(materialParams_tFacU, ivec2(0, int(fci)), 0); }')
        if self.fogmove:
            finit.append('{ highp vec3 fogP = getUserWorldPosition(); vec3 fogT = vec3(1.0), fogI = vec3(0.0);'
                         ' if (materialParams.fogNear < 0.0) { if (materialParams.fogLite > 0.5) t3_fogLiteV(fogP, false, fogT, fogI); }'
                         ' else { fogT = vec3(1.0 - smoothstep(materialParams.fogNear, materialParams.fogFar, t3_vViewPosition.z)); fogI = materialParams.fogColor * (1.0 - fogT); }'
                         ' t3_vLFogT = fogT; t3_vLFogI = fogI; }')
        fs_entry = ("void material(inout MaterialInputs material) {\n  prepareMaterial(material);\n" + '\n'.join('  ' + x for x in finit) +
                    "\n  t3_main();\n  material.baseColor = vec4(t3_pc_fragColor.rgb, 1.0);\n}")
        # ---- parameters ----
        params = []
        for nm, v in self.params.items():
            if v[0] == 'struct':
                typ, sz = v[1], v[2]
                for i in range(sz or 1):
                    for ft, fn in self.structs[typ]: params.append((f'{nm}_{i}_{fn}', PTYPE[ft], None))
            else:
                typ, sz = v
                params.append((nm, 'float' + (typ[-1] if typ[-1] in '234' else '') if typ[0] in 'iu' else PTYPE[typ], sz))
        self.meta = {'params': [(nm, t) for nm, t, _ in params], 'arrays': {k: list(v) for k, v in self.arrays.items()},
                     'structs': {nm: [self.params[nm][1], self.params[nm][2], [f for _, f in self.structs[self.params[nm][1]]]] for nm in self.params if self.params[nm][0] == 'struct'},
                     'samplers': dict(self.samplers), 'attributes': self.attr_slot, 'instCols': self.inst_order() if 'instance' in self.attr_slot.values() else None}
        if 'instance' in self.attr_slot.values(): self.samplers['instData'] = 'sampler2D'; self.meta['samplers']['instData'] = 'sampler2D'
        plines = []
        for nm, t, sz in params: plines.append(f"        {{ type: {t}{f'[{sz}]' if sz else ''}, name: {nm}, precision: high }}")
        for nm, t in self.samplers.items():
            st, fmt = STYPE[t]
            plines.append(f"        {{ type: {st}, name: {nm}, format: {fmt}, precision: high }}")
        req = sorted(requires)
        variables = [f'v{i}' for i in range(nvars)]
        hdr = '\n'.join('// ' + m for m in [f'{name}: the game\'s program "{self.fam}" (three.js r170, Low), translated by build_materials.py', 'Where the material model forced a change:'] + ['  - ' + m for m in self.misfits])
        return hdr + f"""
material {{
    name : {name},
    shadingModel : unlit,
    culling : none,
    depthCulling : true,
    depthWrite : true,
    blending : opaque,
    vertexDomain : object,
    instanced : {'true' if 'instance' in self.attr_slot.values() else 'false'},
    variantFilter : [ skinning, shadowReceiver, vsm, fog, ssr, stereo ],
    requires : [ {', '.join(req)} ],
    variables : [ {', '.join(f'{{ name: {v}, precision: high }}' for v in variables)} ],
    parameters : [
{(',' + chr(10)).join(plines)}
    ]
}}

vertex {{
precision highp float;
precision highp int;
{vs_body}
{vs_entry}
}}

fragment {{
precision highp float;
precision highp int;
{fs_body}
{fs_entry}
}}
"""

    def inst_order(self):
        return ['instanceMatrix'] + sorted(a for a in self.inst if a != 'instanceMatrix')

    def inst_cols(self, nm):
        """instance data texture: per instance a row, instanceMatrix in columns 0-3, then each instanced attribute a texel"""
        k = 0
        for a in self.inst_order():
            if a == nm: return k
            k += 4 if a == 'instanceMatrix' else 1
        raise KeyError(nm)


def main(a):
    os.makedirs(MATS, exist_ok=True); os.makedirs(BUILD, exist_ok=True)
    idx = json.load(open(os.path.join(SNAP, 'index.json')))
    progs, report, posemap = {}, {}, {}
    for pose in idx['poses']:
        r = json.load(open(os.path.join(SNAP, pose + '.json')))
        for d in r['draws']:
            p = r['programs'][d['prog']]
            key = hashlib.sha1((p['vs'] + p['fs']).encode()).hexdigest()[:10]; posemap.setdefault(pose, {})[d['prog']] = key
            e = progs.setdefault(key, {'p': p, 'fam': d['family'], 'inst': set(), 'instanced': False})
            e['inst'] |= {k.split('#')[0] for k, b in d['vao'].items() if b.get('divisor')}  # (per-instance attributes: divisor 1)
            if r['meshes'][d['mesh']]['instanced']: e['instanced'] = True; e['inst'].add('instanceMatrix')
    names = {}
    for key, e in progs.items():
        base = re.sub(r'[^A-Za-z0-9]+', '_', e['fam']).strip('_')
        name = f'{base}_{key}'
        P = Prog(e['p'], e['fam'], e['inst']).build()
        src = P.mat(name)
        open(os.path.join(MATS, name + '.mat'), 'w').write(src)
        names[key] = name
        report[name] = {'family': e['fam'], 'key': key, 'meta': P.meta, 'misfits': P.misfits, 'variables': sum(1 for s in P.slots if s), 'attributes': P.attr_slot,
                        'instanced': e['instanced'], 'expressible': not any(m.startswith('NOT EXPRESSIBLE') for m in P.misfits)}
        print(f'{name}: {len(P.misfits)} misfits{" (NOT faithful)" if not report[name]["expressible"] else ""}', flush=True)
    json.dump({'programs': report, 'byKey': names, 'poses': {ps: {str(i): names[k] for i, k in m.items()} for ps, m in posemap.items()}}, open(os.path.join(MATS, 'report.json'), 'w'), indent=1)
    if a.no_matc: return
    fails = 0
    for key, name in names.items():
        out = os.path.join(BUILD, name + '.filamat')
        r = subprocess.run([MATC, '-a', 'opengl', '-p', 'mobile', '-o', out, os.path.join(MATS, name + '.mat')], capture_output=True, text=True)
        if r.returncode:
            fails += 1; print(f'matc FAILED {name}:\n' + (r.stderr or r.stdout)[-3000:], flush=True)
        else:
            print(f'matc ok {name}: {os.path.getsize(out) / 1e3:.0f} kB', flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--no-matc', action='store_true')
    ap.add_argument('--only', default=None)
    main(ap.parse_args())
