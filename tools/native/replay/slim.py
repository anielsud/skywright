#!/usr/bin/env python3
"""A recording (record.py) made small for sending to a tablet: the vertices and pixels of whatever was gone again before the flight's
stretch began are left out (their making and dropping stays, so ids and order are as they were), then gzip.
  python3 tools/native/replay/slim.py IN.rec OUT.rec.gz"""
import mmap, struct, subprocess, sys
MAKE = {0x0101: 'm', 0x0110: 't'}; DROP = {0x0103: 'm', 0x0112: 't'}; DATA = {0x0102: 'm', 0x0111: 't'}
f = open(sys.argv[1], 'rb'); m = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)


def entries():
    p = 0
    while p < len(m):
        k, n, c = struct.unpack_from('<III', m, p); yield k, p + 12, p + 12 + n, c; p += 12 + n


def records(p, e):
    while p < e: op, fl, s = struct.unpack_from('<HHI', m, p); yield op, p, p + 8 + s; p += 8 + s

# each data record's thing, by which of the lives its id has had; those that ended before the mark
life, dead, of = {}, set(), {}
for k, p, e, c in entries():
    if k == 3: break
    for op, a, b in records(p, e):
        if op in MAKE or op in DROP or op in DATA:
            key = ((MAKE.get(op) or DROP.get(op) or DATA.get(op)), struct.unpack_from('<I', m, a + 8)[0])
            if op in MAKE: life[key] = life.get(key, 0) + 1
            elif op in DROP: dead.add((*key, life.get(key, 0)))
            else: of[a] = (*key, life.get(key, 0))
gone = {a for a, k in of.items() if k in dead}
out = subprocess.Popen(['gzip', '-6'], stdin=subprocess.PIPE, stdout=open(sys.argv[2], 'wb')); w = 0
for k, p, e, c in entries():
    if k == 3: body, n = [m[p:e]], c
    else:
        keep, at, n = [], p, c
        for op, a, b in records(p, e):
            if a in gone:
                if a > at: keep.append(m[at:a])
                at, n = b, n - 1
        if e > at: keep.append(m[at:e])
        body = keep
    size = sum(map(len, body)); w += size + 12; out.stdin.write(struct.pack('<III', k, size, n)); [out.stdin.write(b) for b in body]
out.stdin.close(); out.wait(); print(f'{len(m) / 1e6:.0f} MB, {w / 1e6:.0f} without {len(gone)} pieces gone before the flight')
