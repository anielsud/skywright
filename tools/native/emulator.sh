#!/bin/bash
# An Android emulator with no window for as long as one command runs (its adb: $ADB), then stopped. Nothing it does is kept.
#   tools/native/emulator.sh CMD...        AVD=bridgetest, GPU=host, PORT=5580 unless set
set -euo pipefail
SDK=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}; PORT=${PORT:-5580}; LOG=$(mktemp); export ADB="$SDK/platform-tools/adb -s emulator-$PORT"
"$SDK/emulator/emulator" -avd "${AVD:-bridgetest}" -port "$PORT" -read-only -no-window -no-audio -no-boot-anim -no-snapshot -gpu "${GPU:-host}" > "$LOG" 2>&1 & P=$!
trap 'kill $P 2>/dev/null || true; for k in $(seq 30); do kill -0 $P 2>/dev/null || break; sleep 1; done; kill -9 $P 2>/dev/null || true; rm -f "$LOG"' EXIT
for k in $(seq 240); do kill -0 $P 2>/dev/null || { cat "$LOG"; exit 1; }; [ "$($ADB shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; [ "$k" = 240 ] && { tail -20 "$LOG"; exit 1; }; sleep 1; done
"$@"
