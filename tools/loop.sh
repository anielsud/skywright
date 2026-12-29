#!/bin/bash
# The working loop (CLAUDE.md): one command from a change to its answer, in seconds, with no browser.
#   tools/loop.sh PLACES probe.mjs ...   builds the C++ that changed, fast and unoptimised; loads PLACES once (none; or nyc,lauterbrunnen,canyon,islands); runs every probe
#                                        (tools/test/node/probe.mjs says what one is; tools/test/node/scenes.mjs has the situations made for you)
#   tools/loop.sh done [suite ...]       once, when the batch is finished: the release build, the number the Android app goes by, then the suites named and kern
set -euo pipefail
cd "$(dirname "$0")/.."; [ $# -gt 0 ] || { sed -n '2,6p' "$0"; exit 1; }; T0=$SECONDS
if [ "$1" = done ]; then
  shift; bash kern/build.sh --changed; node tools/native/core.mjs; echo "built in $((SECONDS - T0)) s"; exec node tools/test/node/run.mjs kern "$@"
fi
[ $# -gt 1 ] || { echo "which probes?   tools/loop.sh $1 probe.mjs ..." >&2; exit 1; }
bash kern/build.sh --fast --changed; echo "built in $((SECONDS - T0)) s"; S=0
node --import ./tools/test/node/setup.mjs tools/test/node/probe.mjs once "$@" || S=$?; echo "all in $((SECONDS - T0)) s"; exit $S
