#!/bin/bash
# The game's C++ (kern/) built for Android, a module an object, as the browser's are: side by side in one library. Every name a module defines gets the module's in front
# (game_wxNew, paint_puffs), so that two with a function or a type of the same name keep their own; what a module asks of the page (p_*, m_edge, m_near) keeps its name, for the app to answer.
#   tools/native/kern.sh CLANG++ OUT_DIR
set -euo pipefail
cd "$(dirname "$0")/../.."; CXX=$1; B=$(dirname "$CXX"); O=$2; mkdir -p "$O"
one() {
  local n; n=$(basename "$1" .cpp)
  "$CXX" -Ikern -std=c++20 -O3 -fPIC -ffp-contract=off -fno-exceptions -fno-rtti -ffunction-sections -w -Werror=int-to-pointer-cast -Werror=pointer-to-int-cast -Werror=int-to-void-pointer-cast -c "$1" -o "$O/$n.o"
  "$B/llvm-nm" --defined-only -g "$O/$n.o" | awk -v m="$n" '$3 !~ /^(p_|m_|_Z[0-9]+m_)/ { print $3, m "_" $3 }' > "$O/$n.names"
  "$B/llvm-objcopy" --redefine-syms="$O/$n.names" "$O/$n.o"
}
P=(); for f in $(grep -L '^// in: ' kern/*.cpp); do one "$f" & P+=($!); done; for p in "${P[@]}"; do wait "$p"; done; ls "$O"/*.o | wc -l | tr -d ' ' | sed 's/$/ modules/'
