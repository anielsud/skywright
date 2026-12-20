#!/usr/bin/env python3
"""The facade night bench's uniforms (#642 facade night): the game's own values for the facade program at night, from a
street-level snapshot exported at that hour, written to materials/measured/night_22h.json (committed, small). The bench
(gfx/test/bench_pixels.js, its night samples) lays them over the day snapshot's facade: the same wall, textures and
triangle, lit as the game lights it at 22 h (fog, sun, moon, sky, ambient, uDay, uDark, uLit, uProf, the night-light
emissive). The view-space light directions come with the night snapshot's viewMatrix, which the bench turns them with.

  python3 gfx/test/materials/export_slice.py --port 9261 --poses eye --hour 22 --out snapshot_night   (about 60 s)
  python3 gfx/test/materials/tools/night_uniforms.py                                                  (1 s)
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bench_surfaces as BS  # noqa: E402

DROP = {'uRect[0]', 'uCP[0]', 'modelMatrix', 'modelViewMatrix', 'normalMatrix', 'projectionMatrix', 'cameraPosition', 'isOrthographic', 'mapTransform'}


def main():
    BS.SNAP = os.path.join(HERE, '..', 'snapshot_night')
    r, bufs = BS.load('eye')
    out = {}
    for name in ('facade',):
        S = next(s for s in BS.SURFACES if s['name'] == name)
        s = BS.surface(r, bufs, None, S)
        if not s: raise SystemExit(f'{name}: {S["family"]} not in the night snapshot')
        out = {k: v for k, v in s['uniforms'].items() if k not in DROP and not isinstance(v, dict)}
    meta = json.load(open(os.path.join(BS.SNAP, 'index.json')))
    res = {'_doc': 'the facade program\'s uniforms at night (#642 facade night: export_slice.py --hour 22 --out snapshot_night, then tools/night_uniforms.py); bench_pixels.js lays them over the day facade for its night samples',
           'hour': 22, 'made': meta.get('made'), 'uniforms': out}
    p = os.path.join(HERE, '..', 'measured', 'night_22h.json')
    json.dump(res, open(p, 'w'), indent=1)
    print(f'wrote {os.path.relpath(p)}: uDay {out.get("uDay")}, uDark {out.get("uDark")}, emissive {out.get("emissive")}, uLit {out.get("uLit")}, {len(out)} uniforms')


if __name__ == '__main__':
    main()
