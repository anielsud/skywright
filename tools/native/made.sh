#!/bin/bash
# What an installed app cannot fetch from the site, as one short number: another number, and players need a new app (.github/workflows/android.yml).
# The C++, the shaders and the renderer are core.txt's (core.mjs raises it); the rest is the Java, the manifest and how it is all packed.
set -euo pipefail; cd "$(dirname "$0")"
find app/core.txt app/*.java app/boot.html app/build.sh app/real apk.sh -type f -not -name '.*' | LC_ALL=C sort | while read -r f; do echo "$f"; cat "$f"; done | { shasum -a 256 2>/dev/null || sha256sum; } | cut -c1-16
