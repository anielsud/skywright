#!/bin/bash
# kern/native/check.sh's jobs on an Android device: the game's C++, built for it and linked into one program, makes of them what the browser's build does, byte for byte,
# on one thread and on two at once.
#   tools/native/emulator.sh tools/native/check_android.sh      ($ADB: the device's adb)
set -euo pipefail
cd "$(dirname "$0")/../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; CXX=$(ls -d "${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang++; mkdir "$T/jobs"
bash kern/native/build.sh "$T/o" "$CXX" -O3 -fPIC -ffunction-sections; "$CXX" -std=c++20 -O1 -w -c kern/native/linked_test.cpp -o "$T/o/test.o"; "$CXX" "$T"/o/*.o -static-libstdc++ -Wl,--no-undefined -s -o "$T/jobs/linked"
node --import ./tools/test/node/setup.mjs kern/native/dump.mjs "$T/jobs"
D=/data/local/tmp/kern; $ADB push -q "$T/jobs" "$D" > /dev/null; $ADB shell "cd $D && chmod 755 linked && ./linked . 2 3; s=\$?; cd / ; exit \$s"
