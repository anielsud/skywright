#!/bin/bash
# The frame's test app (../APP.md).   tools/native/app/build.sh OUT.apk
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); cd "$D/../../.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; source gfx/build/env.sh; J=$SKY_CACHE/android; mkdir -p "$J" "$T/assets"
# the two libraries it needs, from Google's own store, each checked: webkit (what a web view can do beyond the system's own classes), core (two classes webkit uses)
get() { local f="$J/$2-$3.jar"; [ -f "$f" ] || { curl -fsSL "https://dl.google.com/dl/android/maven2/androidx/$1/$2/$3/$2-$3.aar" -o "$T/$2.aar"; [ "$(shasum -a 256 "$T/$2.aar" | cut -c1-64)" = "$4" ] || { echo "$2: not the file expected" >&2; exit 1; }; unzip -p "$T/$2.aar" classes.jar > "$f"; }; }
get webkit webkit 1.19.0-alpha04 87add0f411891de39fe4613ebda6c7768aded9310a593452eb1ea9480fd8f40d
get core core 1.1.0 76c7cfbe596fe3c09a6983bf1c89e889299c08ac9a3b52ce5182a088d056647e
# the copy of the site's files packed with the app, for a first start with no network (store.h): here the test page. SITE=URL: where the app fetches from (none: nowhere)
mkdir -p "$T/assets/seed/assets"; cp "$D"/page/* src/link.js src/linkApp.js tools/test/borderScript.js "$T/assets/seed/"; echo "${SITE:-}" > "$T/assets/site.txt"
python3 -c 'import hashlib,json,os,sys; d=sys.argv[1]; F=[(n,open(d+"/"+n,"rb").read()) for n in sorted(os.listdir(d)) if os.path.isfile(d+"/"+n)]; json.dump({"v":2,"total":sum(len(b) for _,b in F),"files":[[n,len(b),hashlib.sha1(b).hexdigest()[:12],-1,0] for n,b in F],"packs":[]},open(d+"/assets/manifest.json","w"),separators=(",",":"))' "$T/assets/seed"
mkdir -p "$T/assets/materials"; cp assets/gfx/materials/*.filamat "$T/assets/materials/"
for f in $(grep '^static const Pic PICT' -A 3 kern/stage.h | grep -o '"[^"]*"' | tr -d '"'); do mkdir -p "$T/assets/$(dirname "$f")"; cp "assets/$f" "$T/assets/$f"; done # (the pictures the layers may ask for)
cat "$T"/assets/materials/* | shasum -a 256 | cut -c1-16 > "$T/assets/materials.txt" # (others: the kept shaders are begun again)
KERN=1 JARS="$J/webkit-1.19.0-alpha04.jar $J/core-1.1.0.jar" bash "$D/../apk.sh" "$D" frame "$1" "$T/assets" "$D/frame.cpp" "$D/sky.cpp" "$D/store.cpp" "$D/store_app.cpp"
