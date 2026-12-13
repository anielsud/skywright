#!/bin/zsh
# Stage browser screenshots (headless system Chrome, virtual time): ./shots.sh OUTDIR URL [URL ...]  -> OUTDIR/shot_N.png
# URLs are full page URLs incl. the #hash (quote them). Prefix NAME= to choose the file name: "b_raw=http://...#stage=s0".
# The page sets window.__ready / body[data-ready] when everything requested is drawn; the virtual-time budget covers loading.
# Env: W, H (window size, default 1440x900), BUDGET (virtual ms, default 30000).
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; O=$1; shift; mkdir -p $O; i=0
PROF=$(mktemp -d); trap 'rm -rf $PROF' EXIT
for v in "$@"; do
  i=$((i+1)); n="shot_$i"; u=$v
  if [[ $v != http* && $v == *=http* ]]; then n=${v%%=http*}; u=${v#*=}; fi
  "$C" --headless=new --user-data-dir=$PROF --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
    --window-size=${W:-1440},${H:-900} --virtual-time-budget=${BUDGET:-30000} --screenshot=$O/$n.png "$u" > /dev/null 2>&1
  echo "$O/$n.png  $u"
done
