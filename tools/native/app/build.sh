#!/bin/bash
# The frame's test app, or with --real the app itself (../APP.md).   tools/native/app/build.sh [--real | --try | --page] OUT.apk
#   --page: the test app with the game's own page in it, not the test page
#   --try: the real app to try on a tablet, beside the installed one: another ID and name, so its storage is its own; the C++ runs the game; never updates itself, sends no statistics
#     REPORT=http://a computer at home:port: with the recorder (rec.h), which sends a row of numbers a frame there
#   --real: VERSION_CODE (must be above the installed app's), NATIVE_GAME=1 once the C++ runs the game; the key: SKYWRIGHT_KEYSTORE* (../apk.sh), else the debug key;
#     PLAYERS=1: the build players get, and no other: only its statistics are sent
set -euo pipefail
REAL=; PAGE=; TRY=; case "${1:-}" in --real) REAL=1; shift;; --try) REAL=1; TRY=1; NATIVE_GAME=1; PLAYERS=; unset SKYWRIGHT_KEYSTORE; shift;; --page) PAGE=1; shift;; esac
D=$(cd "$(dirname "$0")" && pwd); cd "$D/../../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; source gfx/build/env.sh; J=$SKY_CACHE/android; mkdir -p "$J" "$T/assets"
# the two libraries it needs, from Google's own store, each checked: webkit (what a web view can do beyond the system's own classes), core (two classes webkit uses)
get() { local f="$J/$2-$3.jar"; [ -f "$f" ] || { curl -fsSL "https://dl.google.com/dl/android/maven2/androidx/$1/$2/$3/$2-$3.aar" -o "$T/$2.aar"; [ "$(shasum -a 256 "$T/$2.aar" | cut -c1-64)" = "$4" ] || { echo "$2: not the file expected" >&2; exit 1; }; unzip -p "$T/$2.aar" classes.jar > "$f"; }; }
get webkit webkit 1.19.0-alpha04 87add0f411891de39fe4613ebda6c7768aded9310a593452eb1ea9480fd8f40d
get core core 1.1.0 76c7cfbe596fe3c09a6983bf1c89e889299c08ac9a3b52ce5182a088d056647e
CORE=$(cat "$D/core.txt"); [ -z "$TRY" ] || CORE=$((9000 + CORE)) # (the copy to try has a number the site never has: with the site's own it took up the site's set of files for the one it was packed with)
export SKY_CORE=$CORE; DEFS="-DSKY_CORE=$CORE"; [ -n "$REAL" ] && [ -z "$TRY" ] || DEFS="$DEFS -DSKY_LOSE"; export MANIFEST= RES= JAVA=; mkdir -p "$T/assets"; cp "$D/boot.html" "$T/assets/"
if [ -n "$PAGE" ]; then
# the game's own page in the test app, unstamped (COMMIT 'dev'), and what a first start needs
python3 tools/manifest.py . --seed "$T/assets/seed"; echo "${SITE:-}" > "$T/assets/site.txt"; JAVA="$D/test/Cfg.java"
elif [ -z "$REAL" ]; then
# the copy of the site's files packed with the app, for a first start with no network (store.h): here the test page. SITE=URL: where the app fetches from (none: nowhere)
mkdir -p "$T/assets/seed/assets"; mkdir -p "$T/assets/seed/assets/walls"; cp assets/walls/averages.bin assets/walls/low-*.webp "$T/assets/seed/assets/walls/"
cp "$D"/page/* tools/test/borderScript.js "$T/assets/seed/"; mkdir -p "$T/assets/trial"; cp "$TRIAL"/* "$T/assets/trial/"
python3 - src/link.js src/linkApp.js "$T/assets/seed" <<'END' # (the border's page side, and all it imports, under src/ as on the site)
import os, re, shutil, sys
todo, to, had = sys.argv[1:-1], sys.argv[-1], set()
while todo:
    f = os.path.normpath(todo.pop())
    if f in had: continue
    had.add(f); o = os.path.join(to, f); os.makedirs(os.path.dirname(o), exist_ok=True); shutil.copy(f, o); todo += [os.path.join(os.path.dirname(f), m) for m in re.findall(r"""^(?:import|export)\b[^;'"]*['"](\.[^'"]+)['"]""", open(f).read(), re.M)]
END
echo "${SITE:-}" > "$T/assets/site.txt"
python3 -c 'import hashlib,json,os,sys; d=sys.argv[1]; F=[(n,open(d+"/"+n,"rb").read()) for n in sorted(os.path.relpath(r+"/"+f,d) for r,_,fs in os.walk(d) for f in fs)]; json.dump({"v":2,"core":int(sys.argv[2]),"total":sum(len(b) for _,b in F),"files":[[n,len(b),hashlib.sha1(b).hexdigest()[:12],-1,0] for n,b in F],"packs":[]},open(d+"/assets/manifest.json","w"),separators=(",",":"))' "$T/assets/seed" "$CORE"
JAVA="$D/test/Cfg.java"
else
# the copy of the site packed with the app: the page's own files and the whole manifest (tools/manifest.py), stamped as a deploy is
python3 tools/manifest.py . --seed "$T/assets/seed" --stamp "$(git rev-parse --short=7 HEAD),$(date -u +%Y-%m-%dT%H:%M:%SZ)"
sed "s/@GAME@/$([ "${NATIVE_GAME:-}" = 1 ] && echo true || echo false)/; s/@PLAYERS@/$([ "${PLAYERS:-}" = 1 ] && echo true || echo false)/" "$D/real/Cfg.java" > "$T/Cfg.java"; JAVA="$T/Cfg.java"; DEFS="$DEFS -DSKY_REAL"; MANIFEST="$D/real/AndroidManifest.xml"
# (the copy to try: also what the live site can't give it, which the app would otherwise stop for: the stored files it hasn't yet, and the old ones that are now in a pack it hasn't)
if [ -n "$TRY" ]; then git diff --name-only --diff-filter=AM origin/main -- assets | while read -r f; do mkdir -p "$T/assets/seed/$(dirname "$f")"; cp "$f" "$T/assets/seed/$f"; done
  curl -fsSL https://anielsud.github.io/skywright/assets/manifest.json -o "$T/live.json"; python3 - "$T/live.json" "$T/assets/seed" <<'END'
import json, os, shutil, sys
live, to = {p[0] for p in json.load(open(sys.argv[1]))['packs']}, sys.argv[2]; now = json.load(open(to + '/assets/manifest.json'))
for f in now['files']:
    o = os.path.join(to, f[0])
    if f[3] >= 0 and now['packs'][f[3]][0] not in live and os.path.exists(f[0]) and not os.path.exists(o): os.makedirs(os.path.dirname(o), exist_ok=True); shutil.copy(f[0], o)
END
fi
if [ -n "$TRY" ]; then sed 's/package="com.anielsud.skywright"/package="com.skywright.trial"/; s/android:label="Skywright"/android:label="Skywright Trial"/' "$MANIFEST" > "$T/AndroidManifest.xml"; MANIFEST="$T/AndroidManifest.xml"
  sed -i.0 '/String updates(/s/return "[^"]*"/return ""/' "$T/Cfg.java"; rm "$T/Cfg.java.0"
  if [ -n "${REPORT:-}" ]; then sed -i.0 "s|REPORT = \"\"|REPORT = \"$REPORT\"|" "$T/Cfg.java"; rm "$T/Cfg.java.0"; sed -i.0 's/<application /<application android:usesCleartextTraffic="true" /' "$MANIFEST"; rm "$MANIFEST.0"; DEFS="$DEFS -DSKY_REC"; fi
  grep -q 'package="com.skywright.trial"' "$MANIFEST" && grep -q 'updates(Main m) { return ""; }' "$T/Cfg.java" || { echo "--try: the manifest or Cfg.java isn't as expected" >&2; exit 1; }; fi
# (the icon is the web shell's, read where it is)
mkdir -p "$T/res"; cp -R "$D/real/res/." "$T/res/"; cp -R native/android/app/src/main/res/mipmap-* "$T/res/"; RES="$T/res"
export VERSION_NAME="${VERSION_NAME:-$(sed -nE "s/^export const VERSION = '(.*)';/\1/p" src/version.js)}" VERSION_CODE="${VERSION_CODE:-2}"
fi
for n in $(sed -nE 's/^(IMPORT\([a-zA-Z]+\)|CITY_PAGE\([a-z]+, ([a-zA-Z]+),).*/&/p' kern/*.h | sed -E 's/^CITY_PAGE\([a-z]+, ([a-zA-Z]+),.*/p_\1/; s/^IMPORT\([a-zA-Z]+\)[^(]* ([a-zA-Z_]+)\(.*/\1/' | grep -vxE 'idBlock|lateAsk|crew[A-Z][a-z]+|p_crew[A-Z][a-z]+'); do # (every call out of kern/ is in the app's list; lateAsk, crew.. are calls out on the website alone: placeTrees.h, crew.h)
  grep -qw "$n" "$D/hooks.cpp" || { echo "tools/native/app/hooks.cpp doesn't answer $n" >&2; exit 1; }; done
mkdir -p "$T/assets/materials"; cp assets/gfx/materials/*.filamat "$T/assets/materials/"
for f in $(sed -n '/^static const Pic PICT/,/}};/p' kern/stage.h | grep -oE '"[^"]*\.[a-z]+"' | tr -d '"'); do # (the pictures the layers may ask for: under assets/, or tex/ at the site's root. A set of the walls is no file: the store's)
  g="assets/$f"; [ -f "$g" ] || g="$f"; mkdir -p "$T/assets/$(dirname "$f")"; cp "$g" "$T/assets/$f"; done
mkdir -p "$T/assets/tex/roads"; cp $(grep -oE '"tex/roads/[a-z_]+\.jpg"' "$D/game.cpp" | tr -d '"') "$T/assets/tex/roads/"; mkdir -p "$T/assets/flora"; cp assets/flora/foliage_*.webp "$T/assets/flora/"; cp tex/{cliff_side,aerial_rocks_02}_{d,n}.jpg "$T/assets/tex/" # (the ground's own: those game.cpp paving() reads)
node --import ./tools/test/node/setup.mjs "$D/parts.mjs" "$T/assets/parts.bin" > /dev/null # (what each part of a vehicle is: kern/outing.h)
mkdir -p "$T/assets/hangar"; gunzip -c assets/models/rooms.bin.gz > "$T/assets/rooms.bin"; gunzip -c assets/hangar/props.bin.gz > "$T/assets/props.bin" # (the hangar, what stands in it, and the pictures that wears, one by one: src/roomProps.js pictures)
python3 -c 'import struct,sys
for s in ("256","512"):
    b=open("assets/hangar/props_"+s+".bin","rb").read(); n=struct.unpack_from("<I",b)[0]; at=4+4*n
    for i,k in enumerate(struct.unpack_from("<%dI"%n,b,4)): open(sys.argv[1]+"/props_%s_%d.webp"%(s,i),"wb").write(b[at:at+k]); at+=k' "$T/assets/hangar"
mkdir -p "$T/assets/pictures"; for f in $(node --import ./tools/test/node/setup.mjs "$D/vehicles.mjs" "$T/assets"); do cp "assets/pictures/$f.webp" "$T/assets/pictures/"; done # (what vehicles are built of, and the pictures they may wear: figure.cpp)
cat "$T"/assets/materials/* | shasum -a 256 | cut -c1-16 > "$T/assets/materials.txt" # (others: the kept shaders are begun again)
# the stored photographs' opener (gfx/photo/photo.h): Basis Universal's reader, as it comes with Filament, built once; which there are (src/photos.js)
B="$FIL_SRC/third_party/basisu"; CXX=$(ls -d "${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"/ndk/*/toolchains/llvm/prebuilt/*/bin | tail -1)/aarch64-linux-android33-clang
[ -f "$J/basis-2.1.o" ] || { "$CXX++" -std=c++17 -O3 -w -DNDEBUG -fPIC -fno-exceptions -fno-rtti -DBASISD_SUPPORT_KTX2_ZSTD=1 -I"$B" -c "$B/transcoder/basisu_transcoder.cpp" -o "$T/basis.o"; mv "$T/basis.o" "$J/basis-2.1.o"; }
[ -f "$J/zstddec.o" ] || { "$CXX" -O3 -w -fPIC -c "$B/zstd/zstddeclib.c" -o "$T/zstd.o"; mv "$T/zstd.o" "$J/zstddec.o"; }
mkdir -p "$T/inc"; node -e 'const s = require("fs").readFileSync("src/photos.js", "utf8"), m = /export const PHOTOS = (\{.*?\}\s*\});/s.exec(s); for (const [k, v] of Object.entries(Function("return " + m[1])())) console.log(`{ "${k}", ${v.hi}, ${v.far}, ${v.block} },`)' > "$T/inc/photos.inc"
node --input-type=module -e 'import { CUTS } from "./src/roadCarCuts.js"; for (const [k, c] of Object.entries(CUTS)) console.log(`{ "${k}", ${c.size}, ${c.cuts.length}, { ${c.cuts.map((q) => `{ ${q} }`).join(", ")} } },`)' > "$T/inc/carCuts.inc" # (carPicture.h)
INCS="${INCS:-} $DEFS -DBASISD_SUPPORT_KTX2_ZSTD=1 -Igfx -I$B -I$T/inc" OBJS="$J/basis-2.1.o $J/zstddec.o" KERN=1 JARS="$J/webkit-1.19.0-alpha04.jar $J/core-1.1.0.jar" bash "$D/../apk.sh" "$D" frame "$1" "$T/assets" "$D/frame.cpp" "$D/game.cpp" "$D/run.cpp" "$D/figure.cpp" "$D/others.cpp" "$D/hooks.cpp" "$D/yardHost.cpp" "$D/pictures.cpp" "$D/hall.cpp" "$D/stageHost.cpp" "$D/placeHost.cpp" "$D/store.cpp" "$D/store_app.cpp" "$D/speakerHost.cpp"
