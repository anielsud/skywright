#!/bin/zsh
# Screenshots of the review page (headless system Chrome, flags as tools/proto/net/shots.sh; one temp profile, deleted after):
#   [REAL=30000] ./shots.sh OUTDIR "R0040&sel=46590816&view=north" ...   (one PNG per hash; the server must be running on 8375;
#   REAL=ms waits in real time instead of virtual time: needed for the Google Maps pane, whose tiles load on real timers)
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; O=$1; shift; mkdir -p $O; i=0
PROF=$(mktemp -d)
for v in "$@"; do
  i=$((i+1)); n=${v%%&*}
  "$C" --headless=new --user-data-dir=$PROF --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --window-size=${W:-1680},${H:-1000} ${REAL:+--timeout=$REAL} ${REAL:---virtual-time-budget=${T:-25000}} --screenshot=$O/${n}_$i.png "http://localhost:8375/#u=$v" > /dev/null 2>&1
  echo "$O/${n}_$i.png  $v"
done
rm -rf $PROF
