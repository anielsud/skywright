#!/bin/bash
# The player app: the render core and Filament (gfx/build/04_android.sh) with player.cpp, packed by hand (no Gradle), signed with this Mac's debug key.
#   tools/native/replay/app/build.sh HOST:PORT OUT.apk
set -euo pipefail
cd "$(dirname "$0")/../../../.."; source gfx/build/env.sh; A=tools/native/replay/app; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SDK=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}; BT=$(ls -d "$SDK"/build-tools/* | tail -1); PL=$(ls -d "$SDK"/platforms/android-* | tail -1)/android.jar; export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}
CXX=$(ls -d "$SDK"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang++; F=$FIL_ROOT/out/android; INC=(-Igfx/core -Wno-missing-declarations); for d in filament filament/backend libs/utils libs/math libs/filabridge; do INC+=(-I"$FIL_SRC/$d/include"); done
mkdir -p "$T/lib/arm64-v8a" "$T/classes" "$T/assets"; for f in gfx/core/core.cpp gfx/core/core_native.cpp $A/player.cpp; do "$CXX" -std=c++20 -O3 -DNDEBUG -fPIC -fno-exceptions -fno-rtti -ffunction-sections "${INC[@]}" -c "$f" -o "$T/$(basename "$f").o" & done; wait
"$CXX" -shared -static-libstdc++ -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,--no-undefined -Wl,--build-id=sha1 -s "$T"/*.o -Wl,--start-group $(find "$F" -name '*.a') -Wl,--end-group -lz -landroid -lnativewindow -llog -lEGL -lGLESv3 -o "$T/lib/arm64-v8a/libreplay.so"
echo "$1" > "$T/assets/host.txt"; "$JAVA_HOME/bin/javac" -nowarn -source 17 -target 17 -cp "$PL" -d "$T/classes" $A/Main.java 2>&1 | grep -v "^warning\|^Note\|warnings\?$" || true
"$BT/d8" --release --min-api 33 --lib "$PL" --output "$T" $(find "$T/classes" -name '*.class'); "$BT/aapt2" link -o "$T/a.apk" -I "$PL" --manifest $A/AndroidManifest.xml -A "$T/assets"
(cd "$T" && zip -q0 a.apk classes.dex lib/arm64-v8a/libreplay.so); "$BT/zipalign" -f -P 16 4 "$T/a.apk" "$T/b.apk"; K=$HOME/.android/debug.keystore
[ -f "$K" ] || "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$K" -storepass android -keypass android -alias androiddebugkey -dname CN=debug -keyalg RSA -validity 10000 2>/dev/null
"$BT/apksigner" sign --ks "$K" --ks-pass pass:android --out "$2" "$T/b.apk"; ls -l "$2" | awk '{print $5, $9}'
