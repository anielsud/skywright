#!/bin/zsh
# Viewer screenshots (headless Chrome): ./shots.sh out/A/rm26_A.html OUTDIR "x,z,y,dist,elev,heading" ...  (one PNG per view)
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; H=${1:A}; O=$2; shift 2; mkdir -p $O; i=0
PROF=$(mktemp -d)
for v in "$@"; do
  i=$((i+1)); "$C" --headless=new --user-data-dir=$PROF --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --window-size=1400,900 --virtual-time-budget=20000 --screenshot=$O/shot_$i.png "file://$H?at=$v" > /dev/null 2>&1
  echo "$O/shot_$i.png  $v"
done
rm -rf $PROF
