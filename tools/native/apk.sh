#!/bin/bash
# An app packed by hand (no Gradle), signed with this Mac's throwaway debug key: the render core and Filament (gfx/build/04_android.sh) with the app's own C++ and Java.
#   tools/native/apk.sh APP_DIR LIB OUT.apk ASSETS_DIR [SOURCE.cpp ...]     APP_DIR: AndroidManifest.xml, *.java; LIB: the library's name; ASSETS_DIR: packed as it is
#   JARS="a.jar ..." more classes; KERN=1: with the game's C++ (kern/native/build.sh); INCS: more -I
set -euo pipefail
A=$(cd "$1" && pwd); L=$2; OUT=$3; AS=$(cd "$4" && pwd); shift 4; case "$OUT" in /*) ;; *) OUT="$PWD/$OUT";; esac
cd "$(dirname "$0")/../.."; source gfx/build/env.sh; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SDK=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}; BT=$(ls -d "$SDK"/build-tools/* | tail -1); PL=$(ls -d "$SDK"/platforms/android-* | tail -1)/android.jar; export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}
CXX=$(ls -d "$SDK"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang++; F=$FIL_ROOT/out/android; INC=(-Igfx/core -Wno-missing-declarations); for d in filament filament/backend libs/utils libs/math libs/filabridge; do INC+=(-I"$FIL_SRC/$d/include"); done
mkdir -p "$T/lib/arm64-v8a" "$T/classes"; P=(); for f in gfx/core/core.cpp gfx/core/core_native.cpp "$@"; do "$CXX" -std=c++20 -O3 -DNDEBUG -fPIC -fno-exceptions -fno-rtti -ffunction-sections ${INCS:-} "${INC[@]}" -c "$f" -o "$T/$(basename "$f").o" & P+=($!); done; for p in "${P[@]}"; do wait "$p"; done
[ -z "${KERN:-}" ] || bash kern/native/build.sh "$T/kern" "$CXX" -O3 -fPIC -ffunction-sections
# (the build id: the kept shaders are dropped when it changes, gfx/core/core_native.cpp)
"$CXX" -shared -static-libstdc++ -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,--no-undefined -Wl,--build-id=sha1 -s "$T"/*.o $([ -z "${KERN:-}" ] || ls "$T"/kern/*.o) -Wl,--start-group $(find "$F" -name '*.a') -Wl,--end-group -lz -landroid -ljnigraphics -lnativewindow -llog -lEGL -lGLESv3 -o "$T/lib/arm64-v8a/lib$L.so"
CP="$PL"; for j in ${JARS:-}; do CP="$CP:$j"; done; "$JAVA_HOME/bin/javac" -nowarn -source 17 -target 17 -cp "$CP" -d "$T/classes" "$A"/*.java 2>&1 | grep -v "^warning\|^Note\|warnings\?$" || true
[ -n "$(find "$T/classes" -name '*.class')" ]; "$BT/d8" --release --min-api 33 --lib "$PL" --output "$T" $(find "$T/classes" -name '*.class') ${JARS:-} 2>&1 | grep -v '^Warning\|^  ' || true; [ -f "$T/classes.dex" ]
"$BT/aapt2" link -o "$T/a.apk" -I "$PL" --manifest "$A/AndroidManifest.xml" -A "$AS"
(cd "$T" && zip -q0 a.apk classes.dex "lib/arm64-v8a/lib$L.so"); "$BT/zipalign" -f -P 16 4 "$T/a.apk" "$T/b.apk"; K=$HOME/.android/debug.keystore
[ -f "$K" ] || "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$K" -storepass android -keypass android -alias androiddebugkey -dname CN=debug -keyalg RSA -validity 10000 2>/dev/null
"$BT/apksigner" sign --ks "$K" --ks-pass pass:android --out "$OUT" "$T/b.apk"; ls -l "$OUT" | awk '{print $5, $9}'
