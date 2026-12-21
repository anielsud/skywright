#!/usr/bin/env python3
"""vehicle_low_l8 taken apart (#642 vehicle lean): what each block of the vehicle's fragment program costs, statically.

Each block of gfx/materials/vehicle_low.mat is compiled out alone (a temporary copy of the source with that block
replaced by its neutral value; the game's source is not touched) and the output measured with shader_size.py's
counter (fragment SPIR-V instructions after spirv-opt -O, texture reads, unconditional reads, branches). The difference
against the whole output is what that block holds in the program, taken or not.

  python3 gfx/test/materials/tools/vehicle_takeapart.py [--base vehicle_low_l8] [--out FILE.json]
"""
import argparse, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shader_size as SZ  # noqa: E402
M = SZ.M

# block -> list of (text in the source, replacement). Every text must occur exactly once.
CUT = {
    'nav lights (unlit, own colour)': [('if (fD.x > 0.5) {\n            float vSide', 'if (false) {\n            float vSide')],
    'livery: all 8 layers (= _l0)': [('#if VEH_LIVN > 0\n        if (fB.w > 0.5) diffuseColor.rgb = livery(', '#if 0\n        if (fB.w > 0.5) diffuseColor.rgb = livery(')],
    'livery: one layer of 8 (LIVN 8 -> 7)': [('#if VEH_LIVN > 4\n        LIV(4) LIV(5) LIV(6) LIV(7)', '#if VEH_LIVN > 4\n        LIV(4) LIV(5) LIV(6)')],
    'livery kind 1 stripe/band (x8)': [('if (type == 1) {', 'if (false) {')],
    'livery kind 2 checker (x8)': [('} else if (type == 2) {', '} else if (false) {')],
    'livery kind 3 flames (x8)': [('} else if (type == 3) {', '} else if (false) {')],
    'livery kind 4 decal (name, number, art) (x8)': [('} else if (type == 4) {', '} else if (false) {')],
    'base map (diffuse texture)': [('if (fA.x > 0.5) diffuseColor *= texture(', 'if (false) diffuseColor *= texture(')],
    'alpha map': [('if (fB.y > 0.5) diffuseColor.a *=', 'if (false) diffuseColor.a *=')],
    'skin AO / tone map (aoMap) + its AO': [('vec3 skinT = fA.y > 0.5 ?', 'vec3 skinT = false ?'), ('if (fA.y > 0.5) { float ao', 'if (false) { float ao')],
    'grime + dust (skin noise)': [('if (fC.x > 0.0) { /* planeMaterials.js', 'if (false) { /* planeMaterials.js')],
    'relief: colour, roughness, bump (cockpit + boats)': [('if (fC.z > 0.5) { /* bubbleCockpit.js relief: colour */', 'if (false) {'),
                                                          ('if (fC.z > 0.5) {\n            if (relK < 0.5) { roughnessFactor', 'if (false) {\n            if (relK < 0.5) { roughnessFactor'),
                                                          ('if (fC.z > 0.5) { /* relief: bump */', 'if (false) {')],
    'roughness + metalness maps': [('if (fA.w > 0.5) roughnessFactor *=', 'if (false) roughnessFactor *='), ('if (fB.z > 0.5) metalnessFactor *=', 'if (false) metalnessFactor *=')],
    'bump map (3 reads)': [('if (fA.z > 0.5) { /* three\'s bump map', 'if (false) { /* three\'s bump map')],
    'heat glow (sonic)': [('if (fC.w > 0.5 && materialParams.heatB.w > 150.0)', 'if (false)')],
    'emissive map + display tint': [('if (fB.x > 0.5) totalEmissiveRadiance *=', 'if (false) totalEmissiveRadiance *='), ('if (ch2.w > 0.5) totalEmissiveRadiance *=', 'if (false) totalEmissiveRadiance *=')],
    'cabin light (interior)': [('if (fC.y > 0.5) { /* cabinLight.js */', 'if (false) { /* cabinLight.js */')],
    'sheen (upholstery)': [('if (max(max(shC.r, shC.g), shC.b) > 0.0) {', 'if (false) {')],
    'clearcoat (paint lacquer)': [('if (fD.z > 0.5) {\n            float dotNVcc', 'if (false) {\n            float dotNVcc'),
                                  ('vec2 ccfab = DFGApprox(ccN, V, ccRough);', 'vec2 ccfab = vec2(0.0);'),
                                  ('vec3 ccDirect = clamp(dot(ccN, L), 0.0, 1.0) * G_SUNCOLOR * BRDF_GGX(L, V, ccN, vec3(0.04), 1.0, ccRough);', 'vec3 ccDirect = vec3(0.0);')],
    'envLite (sky reflection stand-in)': [('if (K > 0.0) {\n            vec3 hz', 'if (false) {\n            vec3 hz')],
    'sun specular (GGX)': [('vec3 directSpecular = irrSun * BRDF_GGX(L, V, normal, specularColor, specularF90, roughness);', 'vec3 directSpecular = vec3(0.0);')],
    'geometry roughness (normal derivatives)': [('vec3 dxy = max(abs(dFdx(nView)), abs(dFdy(nView)));\n        float geometryRoughness = max(max(dxy.x, dxy.y), dxy.z);', 'float geometryRoughness = 0.0;')],
}


def counts(text, defines, templates, name):
    path = os.path.join(M.SRC, '.ta_' + name + '.mat')
    open(path, 'w').write(text)
    try:
        p = {'source': path, 'defines': defines, 'templates': templates}
        out = os.path.join(tempfile.gettempdir(), 'ta_' + name + '.filamat')
        r = subprocess.run(M.matc_args(p) + ['--print', '-o', out, path], capture_output=True, text=True, cwd=M.SRC)
        f = SZ.frag_of(r.stdout)
        if not f: return {'error': (r.stdout + r.stderr)[-600:]}
        return SZ.measure(f)
    finally:
        os.remove(path)


def main(a):
    cfg = json.load(open(os.path.join(M.SRC, 'materials.json'))); P = M.plan(cfg); p = P[a.base]
    src = open(p['source']).read()
    res = {'whole': counts(src, p['defines'], p['templates'], 'whole')}
    w = res['whole']
    print(f"{'block':52s} {'instr':>6s} {'reads':>5s} {'uncond':>6s} {'branches':>8s}   (whole {a.base}: {w['spirvInstr']} / {w['texOps']} / {w['texUnconditional']} / {w['branches']})")
    for k, subs in CUT.items():
        t = src
        for old, new in subs:
            if t.count(old) != 1: raise SystemExit(f'{k}: {old!r} occurs {t.count(old)} times')
            t = t.replace(old, new)
        r = counts(t, p['defines'], p['templates'], 'cut')
        if 'error' in r: print(k, r['error']); continue
        res[k] = {'instr': w['spirvInstr'] - r['spirvInstr'], 'reads': w['texOps'] - r['texOps'], 'uncond': w['texUnconditional'] - r['texUnconditional'], 'branches': w['branches'] - r['branches']}
        x = res[k]; print(f"{k:52s} {x['instr']:6d} {x['reads']:5d} {x['uncond']:6d} {x['branches']:8d}", flush=True)
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--base', default='vehicle_low_l8'); ap.add_argument('--out', default=None)
    main(ap.parse_args())
