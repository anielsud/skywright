#!/bin/sh
# Fetch stock Filament v1.82.0 from its GitHub release (google/filament) into gfx/.cache/ (gitignored):
#   gfx/.cache/bin/matc                 the material compiler of that release (host build: mac or linux)
#   gfx/.cache/web/filament.{js,wasm}   the web build (used only by the test page gfx/test/materials/)
# Needs gh, or FILAMENT_TGZ_DIR pointing at a folder that already holds the two tarballs.
# Same release and the same steps as the trial's spikes/filament/fetch_filament.sh (#640).
set -eu
V=v1.82.0
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$HERE/.cache
DL=${FILAMENT_TGZ_DIR:-$C/dl}
mkdir -p "$DL" "$C/web" "$C/bin"
case "$(uname -s)" in Darwin) HOST=mac ;; Linux) HOST=linux ;; *) echo "matc: no release build for this OS" >&2; exit 1 ;; esac
for P in web $HOST; do
  F=filament-$V-$P.tgz
  [ -f "$DL/$F" ] || gh release download $V --repo google/filament --pattern "$F" --dir "$DL"
done
tar -xzf "$DL/filament-$V-web.tgz" -C "$C/web"
tar -xzf "$DL/filament-$V-$HOST.tgz" -C "$C/bin" --strip-components=2 filament/bin/matc
chmod +x "$C/bin/matc"
ls -l "$C/web" "$C/bin/matc"
