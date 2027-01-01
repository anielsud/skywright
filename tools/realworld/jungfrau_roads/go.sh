#!/bin/sh
# go.sh: everything from the game's ground on: tiles, network to ground (all.sh), then into the game (rest.sh)
R=$HOME/.cache/skywright-real/lauterbrunnen/roads; cd $R; export PYTHONPATH=$R; $HOME/.cache/skywright-real/venv/bin/python tiles.py > tiles.out 2>&1 && sh all.sh > all.out 2>&1 && sh rest.sh > rest.out 2>&1; echo "go $?"
