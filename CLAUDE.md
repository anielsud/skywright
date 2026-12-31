# Working on Skywright

The game is C++ (`kern/`, built into `vendor/kern/*.js`) and JavaScript (`src/`); the Android app is the same C++.
**Keep the loop tight: a change to its answer in seconds, and every slow step paid once per batch.** If a step you are
about to repeat takes over 30 s, stop and find the short way below, or build one and add it here.

## The loop

```
tools/loop.sh none a.mjs b.mjs            # build what changed, fast; then run your probes with no map       ~5 s, ~13 s after a C++ change
tools/loop.sh lauterbrunnen a.mjs         # the same with a map loaded, once for all the probes              + 2 to 5 s
tools/loop.sh done camerask drivecheck    # once, when the batch is finished: release build, these suites    ~1.5 min
```

A probe is a small script that puts the game in a situation, steps it and prints numbers: `tools/test/node/probe.mjs`
says how. Ready-made situations (a vehicle on the ground, wrecked, on water, driven through a tunnel with a camera behind
it) are in `tools/test/node/scenes.mjs`. **When you make a new one, add it there.**

## Rules

1. **Reproduce with the smallest thing that can show the fault.** Never start the whole game for what isn't about drawing.

   | The fault is about | Use | Costs |
   |---|---|---|
   | physics, damage, cameras, controls, scoring, where things are | a probe in Node | 2 to 5 s |
   | how something looks | `tools/test/goto.py`: one start, a list of many poses | 8 s, then 9 s a picture |
   | what is far not looking like what is near | `tools/test/nearfar.py`: the same view by both sets of rules, side by side, and their mean colours | 2 to 4 min for four places |
   | the app's own C++ (not drawing) | `bash tools/native/app/run_test.sh OUT_DIR check` | no phone needed |
   | speed, sound, touch, how it feels | the tablet | one session for all the open questions |

   Look for a suite that already sets the scene up (`ls tools/test/*.js`; `camerask`, `drivecheck`, `roadcheck`, `stunts`).
2. **Reproduce before fixing**, for about 5 minutes. If it won't show, ship the rest of the batch and say so.
3. **Batch by place and tool, not by issue.** Write the probes for every fault in the batch, run them together, fix them
   all, run them together again. Look for the one that failed only if one fails.
   When something has many instances (tunnels, bridges, vehicles), measure all of them in one probe, not the longest or
   the first: the camera was right in the longest tunnel and wrong in the low ones.
4. **Each probe becomes the permanent test**, in the suite that covers the file. Check that it fails without the fix.
5. **Pay the slow ends once**: one release build, one push, one CI run, one release for 3 or 4 small fixes. If one of
   them gets stuck, take it out rather than hold the others.
6. **Locally run only the suites that cover the change.** CI runs everything on the pull request. Don't run the whole of
   `run.py` here, and don't push to find out whether it works.
7. **Don't wait idle.** While CI runs, start on the next batch. Don't poll it: one `gh run watch`.
8. **Bakes**: only if roads, ground or stored models change; a sample area while working, the whole place once at the end. New York's photos: `tools/bake/far_tone.py` (seconds; look at the photo it writes first), then `tools/bake/photos.py nyc` (4 minutes; its browser part is the first half minute, build beside the rest).
9. **The Mac is shared with other sessions.** Look at `uptime` before anything heavy, and don't trust timings when it's
   loaded. One New York in Node at a time (it grows to 5 GB or more), and no more than three browsers across all sessions.
10. **Checks count or compare; they don't time.** A check that depends on how busy the machine is will fail for no reason.

## What things cost

Measured on 2026-12-29 (M1 Pro, busy with other sessions). Correct them when they change.

| Step | Time |
|---|---|
| `kern/build.sh --fast game` | 11 s |
| `kern/build.sh game` (release) | 65 to 95 s |
| load a map in Node | Lauterbrunnen 1.3 s, New York 2 s |
| suites `kern camerask drivecheck` | 10 s (15 s on a fast build) |
| CI on a pull request | 6 to 11 min |
| deploy after a merge / the Android app | 3 min / 3 min |

## Before a pull request

- `tools/loop.sh done ...` has passed. It makes the release build and updates `tools/native/app/core.txt` and `core.sum`:
  commit them with `vendor/kern/`. A fast build can't be merged; the suite `kern` fails on it.
- The form of a stored file changed: `python3 tools/test/update.py` too (4 min): a device with the last release opens the new one.
- Rebase on `origin/main` first. If `vendor/kern/` conflicts, take either side and build again; never merge it by hand.
- Work in your own worktree and leave other sessions' alone. Remove it when the pull request merges.
- A pull request that changes only `.md` files runs no tests. Every push to main deploys the site.
- Release: `python3 tools/release.py BRANCH "Sentence for players."`, after every check has passed.

**The Android app has notes of its own**: `tools/native/APP.md` (how it is put together, what is left, and under "Worth knowing" its traps
and how to test it on the emulator and the tablet). Read it before touching `tools/native/` or `gfx/core/core_native.cpp`, and write what
you learn there. Clean up when a piece of work has merged: its branch, its worktree, and the APKs and recordings made for it.

If you hand work to another agent, tell it to read this file first. More on each suite: `tools/test/README.md`.
