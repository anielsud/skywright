#!/bin/zsh
# Stage 4 viewer screenshots (headless system Chrome, one temp profile, deleted after):
#   ./shots.sh OUTDIR name "x,z,w[|check | pattern]" [name "view" ...]   (server on :8376 must be running)
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; O=$1; shift; mkdir -p $O
PROF=$(mktemp -d)
while (( $# >= 2 )); do
  n=$1; v=$2; shift 2
  "$C" --headless=new --user-data-dir=$PROF --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
    --window-size=1600,1100 --virtual-time-budget=25000 --screenshot=$O/$n.png "http://localhost:8376/#$v" > /dev/null 2>&1
  echo "$O/$n.png  $v"
done
rm -rf $PROF
