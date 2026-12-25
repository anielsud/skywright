#!/bin/bash
# kern/native/check.sh on an Android device: the ground kernel, built for it, makes of real pieces what the browser's build does, byte for byte.
#   tools/native/emulator.sh tools/native/check_android.sh      ($ADB: the device's adb)
set -euo pipefail
cd "$(dirname "$0")/../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; CXX=$(ls -d "${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang++; mkdir "$T/pieces"
"$CXX" -Ikern -std=c++20 -O2 -ffp-contract=off -fno-exceptions -fno-rtti -static-libstdc++ -w -o "$T/pieces/layout_test" kern/native/layout_test.cpp
node --import ./tools/test/node/setup.mjs kern/native/dump.mjs "$T/pieces"; ls "$T/pieces" | wc -l
D=/data/local/tmp/kern; $ADB push -q "$T/pieces" "$D" > /dev/null; $ADB shell "cd $D && chmod 755 layout_test && ./layout_test \$(ls | grep _); s=\$?; cd / ; exit \$s"
