#!/bin/bash
# The game's C++ (kern/) as objects to be linked into one program, a module each: any clang++, for whatever machine it builds for (a phone: the NDK's, with its flags).
# Each name has its module's in front, and the job modules can run on several threads: module.py. The modules that draw (they write what the renderer reads: kern/pen.h)
# are the frame's thread's alone, their variables plain. Also threads.o: kernThreadBegin(), first on every thread that calls a job module, kernThreadEnd(), last on one that ends.
#   kern/native/build.sh OUT_DIR [CLANG++ [flags ...]]     MODULES="build mesh": only those; KERN_PLAIN=1: no variable a thread's own (check.sh shows that it is noticed)
set -euo pipefail
cd "$(dirname "$0")/../.."; O=$1; shift; [ $# -gt 0 ] || set -- clang++ -O2; mkdir -p "$O"; ONE=" game folk works "
M=${MODULES:-$(cd kern && grep -L '^// in: ' *.cpp | sed 's/\.cpp$//')}; T=()
one() {
  "$@" -Ikern -std=c++20 -ffp-contract=off -fno-exceptions -fno-rtti -w -Werror=int-to-pointer-cast -Werror=pointer-to-int-cast -Werror=int-to-void-pointer-cast -Xclang -disable-llvm-passes -S -emit-llvm "kern/$N.cpp" -o "$O/$N.0.ll"
  python3 kern/native/module.py "$N" "$J" "$O/$N.0.ll" "$O/$N.ll"; "$@" -ffp-contract=off -w -c "$O/$N.ll" -o "$O/$N.o"; rm "$O/$N.0.ll" "$O/$N.ll"
}
P=(); for N in $M; do J=0; case "$ONE" in *" $N "*) ;; *) [ -n "${KERN_PLAIN:-}" ] || { J=1; T+=("$N"); };; esac; one "$@" & P+=($!); done; for p in "${P[@]}"; do wait "$p"; done
{ for N in ${T[@]+"${T[@]}"}; do echo "extern \"C\" void ${N}_threadBegin(); extern \"C\" void ${N}_memEnd();"; done
  echo 'extern "C" void kernThreadBegin() {'; for N in ${T[@]+"${T[@]}"}; do echo "  ${N}_threadBegin();"; done; echo '}'
  echo 'extern "C" void kernThreadEnd() {'; for N in ${T[@]+"${T[@]}"}; do echo "  ${N}_memEnd();"; done; echo '}'; } > "$O/threads.cpp"
"$@" -c "$O/threads.cpp" -o "$O/threads.o"; rm "$O/threads.cpp"
