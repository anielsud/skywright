"""answers.json: the owner's authored answers (format in README.md). Load, validate, save (atomic, keeps answers.json.bak).

    python answers.py seed      # once: convert tools/proto/roadmesh/corrections.json (needs the snapshot for way lengths)
    python answers.py check     # validate the file
"""
import json, os, sys, time, uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
FILE = Path(os.environ.get('REVIEW_ANSWERS', HERE / 'answers.json'))
KINDS = ('pins', 'level', 'use-dem', 'defer-to-game', 'note', 'reopen', 'release', 'match')
STATUS = ('draft', 'accepted')


def now(): return time.strftime('%Y-%m-%dT%H:%M:%S%z')


def new_id(): return 'a-' + time.strftime('%Y%m%d') + '-' + uuid.uuid4().hex[:6]


def load(path=FILE):
    if not Path(path).exists(): return dict(format=1, answers=[])
    d = json.loads(Path(path).read_text())
    return d


def validate(a):
    """raise ValueError on a malformed answer; returns it normalised"""
    if a.get('kind') not in KINDS: raise ValueError(f'kind must be one of {KINDS}')
    if a.get('status', 'draft') not in STATUS: raise ValueError(f'status must be one of {STATUS}')
    a.setdefault('id', new_id()); a.setdefault('status', 'draft'); a.setdefault('reason', ''); a.setdefault('by', 'owner')
    a.setdefault('stretches', []); a.setdefault('pins', [])
    for st in a['stretches']:
        st['way'] = int(st['way']); st['from_m'] = round(float(st['from_m']), 2); st['to_m'] = round(float(st['to_m']), 2)
    for p in a['pins']:
        p['way'] = int(p['way']); p['at_m'] = round(float(p['at_m']), 2); p['h'] = round(float(p['h']), 2)
        for k in ('under', 'over'):
            if p.get(k) is not None: p[k] = int(p[k])
    if a['kind'] == 'pins' and not a['stretches'] and not a['pins']: raise ValueError('a pins answer needs pins or a stretch')
    if a['kind'] in ('use-dem', 'defer-to-game', 'level', 'reopen', 'release', 'match') and not a['stretches']: raise ValueError(f'{a["kind"]} needs at least one stretch')
    if a['kind'] == 'match':
        m = a.get('match') or {}
        if not m.get('ways'): raise ValueError('a match answer needs the other road: match.ways')
        a['match'] = dict(m, ways=[int(w) for w in m['ways']])
    if a['kind'] == 'level' and not a.get('level'): raise ValueError('level answer needs a level object')
    return a


def save(doc, path=FILE):
    """atomic write; the previous file becomes answers.json.bak"""
    path = Path(path)
    doc['answers'] = [validate(a) for a in doc['answers']]
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + '\n')
    if path.exists(): os.replace(path, path.with_suffix('.json.bak'))
    os.replace(tmp, path)


def apply(doc, upsert=(), delete=()):
    """replace answers by id (or add), remove ids in delete; stamps updated times. Accepted answers are locked: an upsert
    that changes one must set status back to draft explicitly (unlock), else it is refused."""
    by = {a['id']: a for a in doc['answers']}
    for a in upsert:
        a = validate(dict(a)); old = by.get(a['id'])
        if old and old.get('status') == 'accepted' and a.get('status') == 'accepted' and _core(old) != _core(a):
            raise ValueError(f'{a["id"]} is accepted (locked); unlock it (status draft) before changing it')
        a.setdefault('at', now()); a['updated'] = now()
        if a['status'] == 'accepted' and not (old and old.get('status') == 'accepted'): a['accepted_at'] = now()
        by[a['id']] = a
    for i in delete:
        if by.get(i, {}).get('status') == 'accepted': raise ValueError(f'{i} is accepted (locked); unlock it before deleting')
        by.pop(i, None)
    doc['answers'] = list(by.values()); return doc


def _core(a):
    return json.dumps({k: a.get(k) for k in ('kind', 'stretches', 'pins', 'level', 'match')}, sort_keys=True)


def seed():
    """the three entries of tools/proto/roadmesh/corrections.json, where they translate (see README.md)"""
    sys.path.insert(0, str(HERE)); import data
    D = data.Data()
    C = {c['id']: c for c in json.loads((HERE.parent / 'roadmesh' / 'corrections.json').read_text())}
    def whole(ws): return [dict(way=w, from_m=0.0, to_m=round(D.ways[D.widx[w]]['len'], 2)) for w in ws if w in D.widx]
    g = C['C-gwb-approach-levels']; src = 'tools/proto/roadmesh/corrections.json'
    out = [
        dict(id='seed-gwb-under-deck', kind='level', status='accepted', by='owner', at='2026-12-13', stretches=whole(g['under_deck']),
             level=dict(under=g['over_deck'], min_gap_m=5.2),
             reason='GWB approach (owner, 2026-12-13): the lower level (both directions), the exit ramp leaving it (#46617791) and US 9 into '
                    'its tunnel under the Trans-Manhattan Expressway run under what is over them (the upper level, the TME and link #46590817); '
                    'heights ease from their measured joins, at least 5.2 m below it (the published 4.1 m lower-level clearance plus a deck).',
             source=src + ' C-gwb-approach-levels (under_deck, over_deck)'),
        dict(id='seed-gwb-one-deck', kind='level', status='accepted', by='owner', at='2026-12-13', stretches=whole(g['one_surface']),
             level=dict(one_deck=True), reason='The lower level\'s two directions are one deck: held to one height across it.',
             source=src + ' C-gwb-approach-levels (one_surface)'),
        dict(id='seed-gwb-hhp-ramp', kind='note', status='accepted', by='owner', at='2026-12-13', stretches=whole(g['accept_ways']),
             reason='The ramp down to the Henry Hudson Parkway (#8119592) eases from its joins under the decks (the default; no pins).',
             source=src + ' C-gwb-approach-levels (accept_ways)'),
    ]
    a1, a2 = C['A-bruckner-new-ramps-layering'], C['A-bruckner-new-ramps-crossings']
    out.append(dict(id='seed-bruckner-new-ramps', kind='note', status='accepted', by='owner', at='2026-12-13', stretches=whole(a1['accept_ways']),
                    reason='Bruckner/Sheridan ramps built after the 2017 scan: the owner accepted area A\'s layering of them as built (heights '
                           'solved from their joins; how they stack over Bruckner Boulevard, the Expressway and Edgewater Road), including the '
                           'layering decisions they share with those roads (' + ', '.join(f'#{w}' for w in a2['accept_ways'] if w not in a1['accept_ways']) + '). '
                           'Kept as a note: it has no heights to carry over, and the later owner decision (PIPELINE.md, "Structures built after '
                           'the 2017 scan are decide") makes these units decide again.',
                    source=src + ' A-bruckner-new-ramps-layering + A-bruckner-new-ramps-crossings'))
    doc = load()
    have = {a['id'] for a in doc['answers']}
    doc['answers'] = [a for a in out if a['id'] not in have] + doc['answers']
    save(doc); print(f'{FILE}: {len(doc["answers"])} answers')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'check'
    if cmd == 'seed': seed()
    else:
        d = load(); [validate(a) for a in d['answers']]; print(f'ok, {len(d["answers"])} answers')
