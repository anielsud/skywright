#!/bin/bash
# The game's C++ (kern/) as objects to be linked into one program or library, a module each: any clang++, for whatever machine it builds for (a phone: the NDK's, with its
# flags). Each name has its module's in front, and the job modules can run on several threads: module.py. The modules that draw (they write what the renderer reads:
# kern/pen.h) are the frame's thread's alone, their variables plain. host.o: the clock, and what each thread calls first and last (host.cpp).
#   kern/native/build.sh OUT_DIR [CLANG++ [flags ...]]     MODULES="build mesh": only those (and host.o); KERN_PLAIN=REGEX: module.py
set -euo pipefail
cd "$(dirname "$0")/../.."; O=$1; shift; [ $# -gt 0 ] || set -- clang++ -O2; mkdir -p "$O"; DRAW=" game folk works "
ALL=$(cd kern && grep -L '^// in: ' *.cpp | sed 's/\.cpp$//'); JOBS=""; for N in $ALL; do case "$DRAW" in *" $N "*) ;; *) JOBS="$JOBS M($N)";; esac; done
one() {
  local N=$1 J=0; shift; case "$JOBS" in *"($N)"*) J=1;; esac
  "$@" -Ikern -std=c++20 -ffp-contract=off -fno-exceptions -fno-rtti -w -Werror=int-to-pointer-cast -Werror=pointer-to-int-cast -Werror=int-to-void-pointer-cast -Xclang -disable-llvm-passes -S -emit-llvm "kern/$N.cpp" -o "$O/$N.0.ll"
  python3 kern/native/module.py "$N" "$J" "$O/$N.0.ll" "$O/$N.ll"; "$@" -ffp-contract=off -w -c "$O/$N.ll" -o "$O/$N.o"; rm "$O/$N.0.ll" "$O/$N.ll"
}
P=(); for N in ${MODULES:-$ALL}; do one "$N" "$@" & P+=($!); done; "$@" -DJOBS="$JOBS" -c kern/native/host.cpp -o "$O/host.o"; "$@" -std=c++17 -c kern/native/crew.cpp -o "$O/crew.o"; for p in "${P[@]}"; do wait "$p"; done
