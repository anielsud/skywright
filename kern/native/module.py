#!/usr/bin/env python3
# One module of the game's C++ made fit to be linked with the others, between the compiler's two halves (build.sh): its LLVM IR in, the same out, but
#   names    every function and variable it shows the linker has the module's name in front (game_wxNew, build_layoutRun), its types' own too: two modules that
#            include the same file (kern/ground.cpp), or have a type of the same name, each keep their own. What a module asks of whoever runs it
#            (p_*, m_*: IMPORT in kern/mem.h) keeps its name, one answer for all.
#   threads  (THREADS 1) every variable that can change is each thread's own: a thread is to a job module what a worker is in a browser. Constants stay one for all.
#            They are one thread_local block, found once a function: a thread_local each would be looked up one by one, all the way through (17% on a ground piece).
#            What can't be written down beforehand for every thread, a variable that starts with another's address, is put in by <module>_threadBegin,
#            each thread's first call; again does nothing.
#   module.py NAME THREADS(0|1) IN.ll OUT.ll      KERN_PLAIN=REGEX: variables left as they are, by their mangled names (a check must fail)
import os, re, sys
name, threads, src, dst = sys.argv[1], sys.argv[2] == '1', open(sys.argv[3]).read(), sys.argv[4]
N = r'(?:"[^"]*"|[-\w$.]+)'
VAR = re.compile(r'^@(' + N + r') = (.*?)\b(global|constant) (.*)$')
TOKEN = re.compile(r'([@$])(' + N + r')|"[^"]*"')   # (a quoted string that isn't a name: left alone)
OWN = re.compile(r'^(p_|m_|_Z\d+m_)')
bare = lambda n: n.strip('"')
uses = lambda text: {bare(m[2]) for m in TOKEN.finditer(text) if m[1] == '@'}
lines = src.split('\n')

def split(text):   # 'TYPE VALUE' -> both
    depth, quoted = 0, False
    for k, c in enumerate(text):
        if c == '"': quoted = not quoted
        elif quoted: continue
        elif c in '{[(<': depth += 1
        elif c in '}])>': depth -= 1
        elif c == ' ' and not depth: return text[:k], text[k + 1:]

def block():
    var, begin = {}, []
    for i, l in enumerate(lines):
        m = VAR.match(l)
        if m and not re.search(r'\b(external|extern_weak|appending|available_externally)\b', m[2]): var[bare(m[1])] = (i, m)
    plain = os.environ.get('KERN_PLAIN'); own = {n for n, (i, m) in var.items() if m[3] == 'global' and not (plain and re.search(plain, n))}; late = set()
    while True:   # (one that holds the address of a thread's own, a constant too, is a thread's own itself)
        more = {n for n, (i, m) in var.items() if n not in late and uses(m[4]) & own}
        if not more: break
        late |= more; own |= more
    order = sorted(own, key=lambda n: var[n][0]); at = {n: k for k, n in enumerate(order)}
    const = lambda text: TOKEN.sub(lambda m: f'getelementptr inbounds (%kern.State, ptr @kern.state, i32 0, i32 {at[bare(m[2])]})' if m[1] == '@' and bare(m[2]) in at else m[0], text)
    kinds, first = [], []
    for n in order:
        i, m = var[n]; kind, value = split(re.sub(r'(, (section "[^"]*"|align \d+|comdat(\([^)]*\))?|!.*))*$', '', m[4])); lines[i] = ''; kinds.append(kind)
        if n in late: begin.append(f'  store {kind} {const(value)}, ptr {const("@" + m[1])}'); value = 'zeroinitializer'
        first.append(f'{kind} {value}')
    for i, l in enumerate(lines):   # (what C++ would run once, before main: each thread's own)
        if l.startswith('@llvm.global_ctors'):
            begin += [f'  call void @{f}()' for f in re.findall(r'\{ i32 \d+, ptr @(' + N + r'), ptr null \}', l)]; lines[i] = ''

    # in a function: the block's place found at its start, then each variable's that it uses, and each place inside one that the compiler wrote as a constant
    held = re.compile(r'%kern\.\w+|' + TOKEN.pattern); inside = re.compile(r'\b(?:getelementptr|ptrtoint)(?: \w+| inrange\([^)]*\))* \($')
    def lower(l, put):
        def base(m):
            if m[1] != '@' or bare(m[2]) not in at: return m[0]
            k = at[bare(m[2])]; return put(f'v{k}', f'getelementptr inbounds %kern.State, ptr %kern.at, i32 0, i32 {k}')
        l = TOKEN.sub(base, l)
        while True:
            open_, quoted, hit = [], False, None
            for m in re.finditer(r'%kern\.\w+|["()]', l):
                c = m[0]
                if c == '"': quoted = not quoted
                elif quoted: continue
                elif c == '(': s = inside.search(l[:m.end()]); open_.append([s.start() if s else -1, m.end(), False])
                elif c == ')':
                    if not open_: continue
                    s, a, has = open_.pop()
                    if has and s >= 0: hit = (s, a, m.start()); break
                elif open_: open_[-1][2] = True
            if not hit: return l
            s, a, e = hit; l = l[:s] + put(None, l[s:a - 1] + l[a:e]) + l[e + 1:]
    i = 0
    while i < len(lines):
        if not lines[i].startswith('define '): i += 1; continue
        top = i + 1; done = {}; order_ = []
        if re.match(r'[-\w$."]+:', lines[top]): top += 1
        def put(n, text):
            if text not in done: done[text] = f'%kern.{n or "e" + str(len(done))}'; order_.append(f'  {done[text]} = {text}')
            return done[text]
        while lines[i] != '}':
            if '@' in lines[i]: lines[i] = lower(lines[i], put)
            i += 1
        if order_: lines[top] = '\n'.join(['  %kern.at = call ptr @llvm.threadlocal.address.p0(ptr @kern.state)', *order_, lines[top]])
    k = next(k for k, l in enumerate(lines) if l.startswith('define ')); lines[k] = '%kern.State = type { ' + ', '.join(kinds + ['i8']) + ' }\n' + lines[k]   # (before what uses it)
    lines.extend(['@kern.state = internal thread_local global %kern.State { ' + ', '.join(first + ['i8 0']) + ' }, align 16', 'declare ptr @llvm.threadlocal.address.p0(ptr)',
                  'define void @threadBegin() {', f'  %begun = getelementptr inbounds %kern.State, ptr @kern.state, i32 0, i32 {len(kinds)}', '  %was = load i8, ptr %begun', '  %is = icmp ne i8 %was, 0', '  br i1 %is, label %end, label %go', 'go:',
                  '  store i8 1, ptr %begun', *begin, '  br label %end', 'end:', '  ret void', '}', ''])
if threads: block(); lines = '\n'.join(lines).split('\n')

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
    return f'{m[1]}"{name}_{bare(m[2])}"'
open(dst, 'w').write('\n'.join(TOKEN.sub(renamed, l) if '@' in l or '$' in l else l for l in lines))
