#!/bin/bash
# An app packed by hand (no Gradle), signed with this Mac's throwaway debug key: the render core and Filament (gfx/build/04_android.sh) with the app's own C++ and Java.
#   tools/native/apk.sh APP_DIR LIB OUT.apk ASSETS_DIR [SOURCE.cpp ...]     APP_DIR: AndroidManifest.xml, *.java; LIB: the library's name; ASSETS_DIR: packed as it is
#   JARS="a.jar ..." more classes; KERN=1: with the game's C++ (kern/native/build.sh); OBJS: more objects; INCS: more -I or -D; JAVA="x.java ..." more sources;
#   MANIFEST: another manifest than APP_DIR's; RES: a folder of resources; VERSION_CODE, VERSION_NAME: over the manifest's; SYMBOLS=FILE: a copy of the library with its names in, for a crash's addresses
#   SKYWRIGHT_KEYSTORE (with SKYWRIGHT_KEYSTORE_PASSWORD, SKYWRIGHT_KEY_ALIAS): the key to sign with, else this Mac's debug key
set -euo pipefail
A=$(cd "$1" && pwd); L=$2; OUT=$3; AS=$(cd "$4" && pwd); shift 4; case "$OUT" in /*) ;; *) OUT="$PWD/$OUT";; esac
cd "$(dirname "$0")/../.."; source gfx/build/env.sh; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SDK=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}; BT=$(ls -d "$SDK"/build-tools/* | tail -1); PL=$(ls -d "$SDK"/platforms/android-* | tail -1)/android.jar; export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}
CXX=$(ls -d "$SDK"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang++; F=$FIL_ROOT/out/android; INC=(-Igfx/core -Wno-missing-declarations); for d in filament filament/backend libs/utils libs/math libs/filabridge; do INC+=(-I"$FIL_SRC/$d/include"); done
mkdir -p "$T/lib/arm64-v8a" "$T/classes"; P=(); for f in gfx/core/core.cpp gfx/core/core_native.cpp "$@"; do "$CXX" -std=c++20 -O3 -DNDEBUG -fPIC -fno-exceptions -fno-rtti -ffunction-sections ${INCS:-} "${INC[@]}" -c "$f" -o "$T/$(basename "$f").o" & P+=($!); done; for p in "${P[@]}"; do wait "$p"; done
[ -z "${KERN:-}" ] || bash kern/native/build.sh "$T/kern" "$CXX" -O3 -fPIC -ffunction-sections
# (the build id: the kept shaders are dropped when it changes, gfx/core/core_native.cpp)
"$CXX" -shared -static-libstdc++ -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,--no-undefined -Wl,--build-id=sha1 $([ -n "${SYMBOLS:-}" ] || echo -s) "$T"/*.o ${OBJS:-} $([ -z "${KERN:-}" ] || ls "$T"/kern/*.o) -Wl,--start-group $(find "$F" -name '*.a') -Wl,--end-group -lz -landroid -ljnigraphics -lnativewindow -laaudio -lmediandk -llog -lEGL -lGLESv3 -o "$T/lib/arm64-v8a/lib$L.so"
[ -z "${SYMBOLS:-}" ] || cp "$T/lib/arm64-v8a/lib$L.so" "$SYMBOLS"; CP="$PL"; for j in ${JARS:-}; do CP="$CP:$j"; done; "$JAVA_HOME/bin/javac" -nowarn -source 17 -target 17 -cp "$CP" -d "$T/classes" "$A"/*.java ${JAVA:-} 2>&1 | grep -v "^warning\|^Note\|warnings\?$" || true
[ -n "$(find "$T/classes" -name '*.class')" ]; "$BT/d8" --release --min-api 33 --lib "$PL" --output "$T" $(find "$T/classes" -name '*.class') ${JARS:-} 2>&1 | grep -v '^Warning\|^  ' || true; [ -f "$T/classes.dex" ]
R=(); [ -z "${RES:-}" ] || { "$BT/aapt2" compile --dir "$RES" -o "$T/res.zip"; R+=("$T/res.zip"); }
[ -z "${VERSION_CODE:-}" ] || R+=(--replace-version --version-code "$VERSION_CODE" --version-name "${VERSION_NAME:-$VERSION_CODE}")
"$BT/aapt2" link -o "$T/a.apk" -I "$PL" --manifest "${MANIFEST:-$A/AndroidManifest.xml}" -A "$AS" ${R[@]+"${R[@]}"}
(cd "$T" && zip -q0 a.apk classes.dex "lib/arm64-v8a/lib$L.so"); "$BT/zipalign" -f -P 16 4 "$T/a.apk" "$T/b.apk"; if [ -n "${SKYWRIGHT_KEYSTORE:-}" ]; then K=$SKYWRIGHT_KEYSTORE; SIGN=(--ks-key-alias "${SKYWRIGHT_KEY_ALIAS:-skywright}" --ks-pass env:SKYWRIGHT_KEYSTORE_PASSWORD)
else K=$HOME/.android/debug.keystore; SIGN=(--ks-pass pass:android); [ -f "$K" ] || "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$K" -storepass android -keypass android -alias androiddebugkey -dname CN=debug -keyalg RSA -validity 10000 2>/dev/null; fi
"$BT/apksigner" sign --ks "$K" "${SIGN[@]}" --out "$OUT" "$T/b.apk"; ls -l "$OUT" | awk '{print $5, $9}'
