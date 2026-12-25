#!/bin/bash
# The player app (../../apk.sh packs it).   tools/native/replay/app/build.sh HOST:PORT OUT.apk
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; echo "$1" > "$T/host.txt"; bash "$D/../../apk.sh" "$D" replay "$2" "$T" tools/native/replay/app/player.cpp
