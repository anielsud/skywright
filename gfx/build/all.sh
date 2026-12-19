#!/bin/bash
# Everything from a clean machine (macOS or Linux with cmake, ninja, git, curl, unzip, python3):
#   emsdk -> stock Filament 1.82.0 (host tools + wasm libs) -> the core -> vendor/gfx/ -> test materials.
# About 2.5 minutes of building plus downloads (Filament checkout ~2.2 GB, emsdk ~1.9 GB) on an M1 Pro, JOBS=6.
set -euo pipefail
HERE=$(dirname "$0")
bash "$HERE/01_emsdk.sh"
bash "$HERE/02_filament.sh"
bash "$HERE/03_core.sh"
bash "$HERE/04_test_materials.sh"
