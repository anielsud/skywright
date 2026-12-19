#!/usr/bin/env python3
"""What tools/test/parity_layers/*.py say about each layer, as JSON for the game (#642 G1).

  python3 tools/test/parity_specs.py            (writes tools/test/parity_layers/specs.json)
  python3 tools/test/parity_specs.py --print    (prints it instead)

The renderer comparison in the game (src/gfxCompare.js, Settings > Developer) restricts Classic to the things New mode
draws, with the same knowledge parity.py uses: which Classic owner a layer is part of and what of it to keep (owner,
keep), what switches Classic to what the port draws so far (before), a New-only layer's Classic stand-in
(classic_side), and the per-pose preparation (prep). The game cannot read Python, so this writes the same dicts out
as JSON. Nothing in it is written by hand: the layer files stay the only place that knowledge lives.

The file is not committed (.gitignore): the deploy makes it (.github/workflows/deploy.yml) and
tools/test/gfxcompare.py makes it before a local run. Needs nothing beyond Python 3.
"""
import argparse, importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(HERE, 'parity_layers')
OUT = os.path.join(DIR, 'specs.json')


def layer_specs():
    """Every parity_layers/*.py's LAYERS, merged (as parity.py loads them: a file starting with '_' is skipped, an id
    defined twice is an error)."""
    out, files = {}, []
    for f in sorted(os.listdir(DIR)):
        if not f.endswith('.py') or f.startswith('_'):
            continue
        spec = importlib.util.spec_from_file_location('parity_layer_' + f[:-3], os.path.join(DIR, f))
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        for k, v in getattr(m, 'LAYERS', {}).items():
            if k in out:
                raise SystemExit(f'parity_layers: {k} defined twice ({f})')
            out[k] = v
        files.append(f)
    return out, files


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--print', action='store_true', help='print the JSON instead of writing it')
    a = ap.parse_args()
    layers, files = layer_specs()
    doc = {'v': 1, 'files': files, 'layers': layers}
    txt = json.dumps(doc, indent=1, sort_keys=True)
    if a.print:
        print(txt)
        return 0
    with open(OUT, 'w') as f:
        f.write(txt + '\n')
    print(f'{OUT}: {len(layers)} layers from {len(files)} files')
    return 0


if __name__ == '__main__':
    sys.exit(main())
