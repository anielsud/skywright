#!/bin/sh
# traffic.sh: lanes, junctions, walks of the drawn squares (all/) -> traffic/
R=$HOME/.cache/skywright-real/lauterbrunnen/roads; H=$R/repo/tools/proto/plan; PY=$HOME/.cache/skywright-real/venv/bin/python; export DESIGN_OUT=$R/d1 DESIGN_B=$R/b_out DESIGN_RAIL=$R/rail DESIGN_ELS=$R/rail TRAFFIC_WORK=$R/tw TRAFFIC_LINE=$R/line.json TRAFFIC_THREADS=3 HOME=$R/home
$PY $H/bake_traffic_plan.py $R/tw/plan.bin && clang++ -std=c++20 -O3 -Wno-everything $H/bake_traffic.cpp -lz -o $R/tw/bake_traffic && $R/tw/bake_traffic $R/tw/plan.bin $R/sel $R/b_out $R/traffic
