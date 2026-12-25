#!/usr/bin/env python3
# One module of the game's C++ made fit to be linked with the others, between the compiler's two halves (build.sh): its LLVM IR in, the same out, but
#   names    every function and variable it shows the linker has the module's name in front (game_wxNew, build_layoutRun), its types' own too: two modules that
#            include the same file (kern/ground.cpp), or have a type of the same name, each keep their own. What a module asks of whoever runs it
#            (p_*, m_*: IMPORT in kern/mem.h) keeps its name, one answer for all.
#   threads  (THREADS) every variable that can change is thread_local: a thread is to a job module what a worker is in a browser. Constants stay one for all.
#            What can't be written down beforehand for every thread, a variable that starts with another's address, is put in by <module>_threadBegin,
#            each thread's first call; again does nothing.
#   module.py NAME THREADS(0|1) IN.ll OUT.ll
import re, sys
name, threads, src, dst = sys.argv[1], sys.argv[2] == '1', open(sys.argv[3]).read(), sys.argv[4]
N = r'(?:"[^"]*"|[-\w$.]+)'
VAR = re.compile(r'^@(' + N + r') = (.*?)\b(global|constant) (.*)$')
TOKEN = re.compile(r'([@$])(' + N + r')|"[^"]*"')   # (a quoted string that isn't a name: left alone)
OWN = re.compile(r'^(p_|m_|_Z\d+m_)')
bare = lambda n: n.strip('"')
uses = lambda text: {bare(m[2]) for m in TOKEN.finditer(text) if m[1] == '@'}
lines = src.split('\n')

begin = []
if threads:
    var = {}
    for i, l in enumerate(lines):
        m = VAR.match(l)
        if m and not re.search(r'\b(external|extern_weak|appending|available_externally)\b', m[2]): var[bare(m[1])] = (i, m)
    own = {n for n, (i, m) in var.items() if m[3] == 'global'}; late = set()
    while True:   # (one that holds the address of a thread's own, a constant too, is a thread's own itself)
        more = {n for n, (i, m) in var.items() if n not in late and uses(m[4]) & own}
        if not more: break
        late |= more; own |= more
    for n in sorted(own, key=lambda n: var[n][0]):
        i, m = var[n]; link, rest = m[2], m[4]
        link = re.sub(r'\b(local_)?unnamed_addr\b ?', '', link); section = re.search(r', section "[^"]*"', rest)
        if section: rest = rest.replace(section[0], '')   # (thread_local has its own)
        if n in late:
            body, tail = re.match(r'(.*?)((?:, (?:align \d+|comdat(?:\([^)]*\))?|!.*))*)$', rest).groups()
            depth = 0; k = 0; quoted = False   # (the type, then what it starts as)
            for k, c in enumerate(body):
                if c == '"': quoted = not quoted
                elif quoted: continue
                elif c in '{[(<': depth += 1
                elif c in '}])>': depth -= 1
                elif c == ' ' and not depth: break
            kind, value = body[:k], body[k + 1:]; begin.append(f'  store {kind} {value}, ptr @{m[1]}'); rest = f'{kind} zeroinitializer{tail}'
        lines[i] = f'@{m[1]} = {link}thread_local global {rest}'
    for i, l in enumerate(lines):   # (what C++ would run once, before main: each thread's own)
        if l.startswith('@llvm.global_ctors'):
            begin += [f'  call void @{f}()' for f in re.findall(r'\{ i32 \d+, ptr @(' + N + r'), ptr null \}', l)]; lines[i] = ''
    lines += ['@threadBegun = internal thread_local global i8 0', 'define void @threadBegin() {', '  %was = load i8, ptr @threadBegun', '  %is = icmp ne i8 %was, 0', '  br i1 %is, label %end, label %go', 'go:',
              '  store i8 1, ptr @threadBegun', *begin, '  br label %end', 'end:', '  ret void', '}', '']

shown = set()
for l in lines:
    m = VAR.match(l) or re.match(r'^@(' + N + r') = (.*?)\b(alias|ifunc) ', l)
    if m: link, n = m[2], m[1]
    elif l.startswith('define '): m = re.search(r'@(' + N + r')\(', l); link, n = l[:m.start()], m[1]
    else: continue
    n = bare(n)
    if not re.search(r'\b(private|internal|external|extern_weak|appending|available_externally)\b', link) and not OWN.match(n) and not n.startswith('llvm.'): shown.add(n)
def renamed(m):
    if not m[1] or bare(m[2]) not in shown: return m[0]
    n = bare(m[2]); return f'{m[1]}"{name}_{n}"'
open(dst, 'w').write('\n'.join(TOKEN.sub(renamed, l) if '@' in l or '$' in l else l for l in lines))
