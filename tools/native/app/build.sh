#!/bin/bash
# The frame's test app, or with --real the app itself (../APP.md).   tools/native/app/build.sh [--real] OUT.apk
#   --real: VERSION_CODE (must be above the installed app's), NATIVE_GAME=1 once the C++ runs the game; the key: SKYWRIGHT_KEYSTORE* (../apk.sh), else the debug key
set -euo pipefail
REAL=; [ "${1:-}" != --real ] || { REAL=1; shift; }
D=$(cd "$(dirname "$0")" && pwd); cd "$D/../../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; source gfx/build/env.sh; J=$SKY_CACHE/android; mkdir -p "$J" "$T/assets"
# the two libraries it needs, from Google's own store, each checked: webkit (what a web view can do beyond the system's own classes), core (two classes webkit uses)
get() { local f="$J/$2-$3.jar"; [ -f "$f" ] || { curl -fsSL "https://dl.google.com/dl/android/maven2/androidx/$1/$2/$3/$2-$3.aar" -o "$T/$2.aar"; [ "$(shasum -a 256 "$T/$2.aar" | cut -c1-64)" = "$4" ] || { echo "$2: not the file expected" >&2; exit 1; }; unzip -p "$T/$2.aar" classes.jar > "$f"; }; }
get webkit webkit 1.19.0-alpha04 87add0f411891de39fe4613ebda6c7768aded9310a593452eb1ea9480fd8f40d
get core core 1.1.0 76c7cfbe596fe3c09a6983bf1c89e889299c08ac9a3b52ce5182a088d056647e
CORE=$(cat "$D/core.txt"); DEFS="-DSKY_CORE=$CORE"; export MANIFEST= RES= JAVA=; mkdir -p "$T/assets"; cp "$D/boot.html" "$T/assets/"
if [ -z "$REAL" ]; then
# the copy of the site's files packed with the app, for a first start with no network (store.h): here the test page. SITE=URL: where the app fetches from (none: nowhere)
mkdir -p "$T/assets/seed/assets"; mkdir -p "$T/assets/seed/assets/walls"; cp assets/walls/averages.bin assets/walls/low-*.webp "$T/assets/seed/assets/walls/"
cp "$D"/page/* src/link.js src/linkApp.js tools/test/borderScript.js "$T/assets/seed/"; echo "${SITE:-}" > "$T/assets/site.txt"
python3 -c 'import hashlib,json,os,sys; d=sys.argv[1]; F=[(n,open(d+"/"+n,"rb").read()) for n in sorted(os.path.relpath(r+"/"+f,d) for r,_,fs in os.walk(d) for f in fs)]; json.dump({"v":2,"core":int(sys.argv[2]),"total":sum(len(b) for _,b in F),"files":[[n,len(b),hashlib.sha1(b).hexdigest()[:12],-1,0] for n,b in F],"packs":[]},open(d+"/assets/manifest.json","w"),separators=(",",":"))' "$T/assets/seed" "$CORE"
JAVA="$D/test/Cfg.java"
else
# the copy of the site packed with the app: the page's own files and the whole manifest (tools/manifest.py), stamped as a deploy is
python3 tools/manifest.py . --seed "$T/assets/seed" --stamp "$(git rev-parse --short=7 HEAD),$(date -u +%Y-%m-%dT%H:%M:%SZ)"
sed "s/@GAME@/$([ "${NATIVE_GAME:-}" = 1 ] && echo true || echo false)/" "$D/real/Cfg.java" > "$T/Cfg.java"; JAVA="$T/Cfg.java"; DEFS="$DEFS -DSKY_REAL"; MANIFEST="$D/real/AndroidManifest.xml"
# (the icon is the web shell's, read where it is)
mkdir -p "$T/res"; cp -R "$D/real/res/." "$T/res/"; cp -R native/android/app/src/main/res/mipmap-* "$T/res/"; RES="$T/res"
export VERSION_NAME="${VERSION_NAME:-$(sed -nE "s/^export const VERSION = '(.*)';/\1/p" src/version.js)}" VERSION_CODE="${VERSION_CODE:-2}"
fi
mkdir -p "$T/assets/materials"; cp assets/gfx/materials/*.filamat "$T/assets/materials/"
for f in $(grep '^static const Pic PICT' -A 6 kern/stage.h | grep -oE '"[^"]*\.[a-z]+"' | tr -d '"'); do # (the pictures the layers may ask for: under assets/, or tex/ at the site's root. A set of the walls is no file: the store's)
  g="assets/$f"; [ -f "$g" ] || g="$f"; mkdir -p "$T/assets/$(dirname "$f")"; cp "$g" "$T/assets/$f"; done
cat "$T"/assets/materials/* | shasum -a 256 | cut -c1-16 > "$T/assets/materials.txt" # (others: the kept shaders are begun again)
INCS="${INCS:-} $DEFS" KERN=1 JARS="$J/webkit-1.19.0-alpha04.jar $J/core-1.1.0.jar" bash "$D/../apk.sh" "$D" frame "$1" "$T/assets" "$D/frame.cpp" "$D/sky.cpp" "$D/stageHost.cpp" "$D/store.cpp" "$D/store_app.cpp"
