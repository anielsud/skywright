#!/bin/bash
# The game's C++ built for this machine, as for a phone (arm64): every module compiles with no address kept in 32 bits, all link into one program (build.sh), and there
# the stream workers' jobs, real ones, come out byte for byte as from the browser's build, on one thread and on two at once (linked_test.cpp).
#   kern/native/check.sh       KERN_PLAIN='.': the threads sharing their variables, which must fail ('hBin': only that one; module.py)
set -euo pipefail
cd "$(dirname "$0")/../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; DOES="build inflate paint"
MODULES=$DOES bash kern/native/build.sh "$T/o" clang++ -O2
MODULES=$(cd kern && grep -L '^// in: ' *.cpp | sed 's/\.cpp$//' | grep -vxE "${DOES// /|}") bash kern/native/build.sh "$T/o" clang++ -O0 # (linked, not run: quick to make)
clang++ -std=c++20 -O1 -w -c kern/native/linked_test.cpp -o "$T/o/test.o"; clang++ "$T"/o/*.o -pthread -o "$T/linked"; echo "$(($(ls "$T"/o/*.o | wc -l) - 3)) modules in one program"
for f in "$T"/o/*.o; do case " game folk works host crew test " in *" $(basename "$f" .o) "*) ;; *) echo "$(basename "$f" .o) $(objdump -h "$f" | awk '$2 ~ /^(\.data(\.rel(\.local)?)?|\.bss|__data|__bss|__common)$/ && $3 !~ /^0+$/ { print $2, "0x" $3 }' | tr '\n' ' ')";; esac; done > "$T/shared"
if awk 'NF > 1 { print "variables its threads would share:", $0; e = 1 } END { exit !e }' "$T/shared"; then BAD=1; else BAD=0; echo "$(wc -l < "$T/shared" | tr -d ' ') job modules, no variable shared by two threads"; fi
clang++ -std=c++20 -O1 -ffp-contract=off -w -Ikern kern/native/tubes_test.cpp kern/native/host.cpp -DJOBS= -o "$T/tubes"; S=0; "$T/tubes" || S=$?; [ $S -lt 128 ] || echo "it crashed (signal $((S - 128)))"; [ $S = 0 ] || BAD=1 # (a tunnel with triangles of no size)
mkdir "$T/jobs"; node --import ./tools/test/node/setup.mjs kern/native/dump.mjs "$T/jobs"
S=0; "$T/linked" "$T/jobs" 2 6 || S=$?; [ $S -lt 128 ] || echo "it crashed (signal $((S - 128)))"; [ $S = 0 ] && exit $BAD; exit $S
