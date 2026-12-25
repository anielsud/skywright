#!/bin/bash
# Stock Filament v1.82.0 for Android, 64-bit ARM, OpenGL ES (static libraries, no Java): what tools/native/replay/app and, later, the native app link.
# Needs the NDK (sdkmanager "ndk;<version>") and 02_filament.sh's source and host tools. A few minutes from clean at 6 jobs.
set -euo pipefail
source "$(dirname "$0")/env.sh"; export ANDROID_HOME=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}; OUT=$FIL_ROOT/out/android; NDK=$(ls "$ANDROID_HOME/ndk" | sort -V | tail -1)
cmake -S "$FIL_SRC" -B "$OUT" -G Ninja -DIMPORT_EXECUTABLES_DIR=../out/tools -DFILAMENT_SKIP_SAMPLES=ON -DFILAMENT_BUILD_TESTING=OFF -DFILAMENT_ENABLE_MATDBG=OFF -DCMAKE_BUILD_TYPE=Release \
  -DFILAMENT_NDK_VERSION="$NDK" -DFILAMENT_SUPPORTS_VULKAN=OFF -DFILAMENT_ENABLE_EXCEPTIONS=OFF -DCMAKE_TOOLCHAIN_FILE="$FIL_SRC/build/toolchain-aarch64-linux-android.cmake" > /dev/null
$NICE cmake --build "$OUT" -j "$JOBS" --target filament; find "$OUT" -name '*.a' | sort
