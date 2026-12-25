#!/bin/bash
# The kernels built for this machine, as for a phone (arm64): every one compiles with no address kept in 32 bits, and the ground
# kernel makes of real pieces what the browser's build does, byte for byte. About 15 s.   kern/native/check.sh
set -euo pipefail
cd "$(dirname "$0")/../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; F="-std=c++20 -Ikern -O2 -ffp-contract=off -fno-exceptions -fno-rtti"
M=$(grep -L '^// in: ' kern/*.cpp); for f in $M; do clang++ $F -w -Werror=int-to-pointer-cast -Werror=pointer-to-int-cast -Werror=int-to-void-pointer-cast -fsyntax-only "$f"; done; echo "$(echo $M | wc -w | tr -d ' ') kernels compile"
clang++ $F -w -o "$T/layout_test" kern/native/layout_test.cpp; mkdir "$T/pieces"
node --import ./tools/test/node/setup.mjs kern/native/dump.mjs "$T/pieces"; ls -tr "$T/pieces" | sed "s#^#$T/pieces/#" | xargs "$T/layout_test"
