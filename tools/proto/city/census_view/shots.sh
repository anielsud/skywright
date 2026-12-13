#!/bin/zsh
# Census map screenshots (headless Chrome): ./shots.sh OUTDIR "hash" ...   e.g. "g=123" or "v=x,z,scale"  (one PNG per view)
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; O=$1; shift; mkdir -p $O
U=${CENSUS_URL:-http://127.0.0.1:8372/tools/proto/city/census_view/index.html}
PROF=$(mktemp -d)
for v in "$@"; do
  n=${v//[^A-Za-z0-9]/_}
  "$C" --headless=new --user-data-dir=$PROF --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --window-size=${SIZE:-1600,1000} --virtual-time-budget=30000 --screenshot=$O/$n.png "$U#$v" > /dev/null 2>&1
  echo "$O/$n.png"
done
rm -rf $PROF
