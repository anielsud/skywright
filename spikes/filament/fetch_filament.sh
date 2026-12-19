#!/bin/sh
# Fetch Filament v1.82.0 (GitHub release of google/filament): the web build (filament.js + filament.wasm) into
# spikes/filament/vendor/ and matc (the material compiler of the same version) into spikes/filament/.bin/.
# Both are gitignored. Needs gh (or set FILAMENT_TGZ_DIR to a folder holding the two tarballs). Then run
# spikes/filament/build_materials.py to compile the .mat files.
set -eu
V=v1.82.0
HERE=$(cd "$(dirname "$0")" && pwd)
DL=${FILAMENT_TGZ_DIR:-$HERE/.dl}
mkdir -p "$DL" "$HERE/vendor" "$HERE/.bin"
case "$(uname -s)" in Darwin) HOST=mac ;; Linux) HOST=linux ;; *) echo "matc: no release build for this OS" >&2; exit 1 ;; esac
for P in web $HOST; do
  F=filament-$V-$P.tgz
  [ -f "$DL/$F" ] || gh release download $V --repo google/filament --pattern "$F" --dir "$DL"
done
tar -xzf "$DL/filament-$V-web.tgz" -C "$HERE/vendor"
# (the host tarball is ~47 MB: only matc out of it)
tar -xzf "$DL/filament-$V-$HOST.tgz" -C "$HERE/.bin" --strip-components=2 filament/bin/matc
chmod +x "$HERE/.bin/matc"
ls -l "$HERE/vendor" "$HERE/.bin/matc"
"$HERE/.bin/matc" --version 2>/dev/null || true
