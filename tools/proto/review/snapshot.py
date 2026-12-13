"""Take a fresh snapshot of the citywide products the review tool reads (APFS clones: instant, no extra space), so a run that
rewrites network/ observed/ ground/ queue/ never changes the tool under the owner's feet.

    ~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python -I tools/proto/review/snapshot.py [name]   (default: snap)

Then restart serve.py (REVIEW_SNAP=<cache>/review/<name> to point it at another one). Answers are keyed by OSM way id and
distance along the way, so they carry over to a new snapshot; a pin whose way is gone is reported as not placed.
"""
import shutil, subprocess, sys, time
from pathlib import Path
CITY = Path.home() / '.cache/skywright-real/nyc/planimetric/city'
FILES = ['network/roads.json', 'network/junctions.json', 'network/crossings.json', 'network/samples.npz', 'network/ways.pkl', 'network/levels.pkl',
         'network/census.json', 'network/nodes.npz', 'network/view', 'observed/observed.npz', 'observed/observed_groups.json',
         'observed/observed_crossings.json', 'observed/sample_group.npy', 'observed/observed_report.json', 'queue/queue.json', 'queue/queue.md',
         'queue/sample_in_scope.npy', 'queue/scope.json', 'queue/view', 'queue/units_all.json', 'queue/audit.json', 'queue/review', 'ground/checked', 'ground/checked_report.json', 'ground/overrides.json',
         'ground/clusters.json']
name = sys.argv[1] if len(sys.argv) > 1 else 'snap'
dst = CITY / 'review' / name; tmp = dst.with_name(name + '.tmp')
if tmp.exists(): shutil.rmtree(tmp)
for f in FILES:
    (tmp / f).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['cp', '-cR', str(CITY / f), str(tmp / f)], check=True)
(tmp / 'SNAPSHOT_TIME').write_text(time.strftime('%Y-%m-%d %H:%M:%S %Z') + '\n')
if dst.exists(): shutil.rmtree(dst)
tmp.rename(dst); print(dst)
