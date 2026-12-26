# The native app: what there is, and what is left

The aim: C++ runs the loop, the world, loading, physics and drawing. A see-through web page on top keeps the menus, readouts, sound, online play and touch controls.

## What there is

A test app, `tools/native/app` (the real app is built from the same sources: "The real app"; the test one has its own ID, `com.skywright.frame`; it can sit beside the real one and never touches its saves).

    bash gfx/build/04_android.sh                                          # once: Filament for Android
    tools/native/app/build.sh app.apk                                     # half a minute
    # (the store alone, on the Mac, a second: see the top of app/store_test.cpp)
    tools/native/emulator.sh python3 tools/native/app/test.py app.apk     # everything below, checked on the emulator
    tools/native/emulator.sh tools/native/check_android.sh                # kern/native/check.sh's jobs, byte for byte, on Android

- **One thread** has the core, the clock and the game (`frame.cpp`). It lives as long as the process: the window or the page can go and come back and nothing is loaded again.
- **The files** come from the app's own store (below), the page's too.
- **The window.** Lost, given back, turned, resized: `sg_native_window` swaps it under the live core. Time away isn't played.
- **The page** is a transparent web view over it. If it crashes, the picture stays and the page is opened again.
- **Touches.** The page marks its own parts with `data-touch` and tells the app where they are. A finger belongs to whoever it came down on, till it lifts; two fingers can be one each.
- **Shaders are kept** between starts (`gfx/core/shader_store.h`): safe if the app is killed in mid-write, begun again when the core, the materials or the graphics driver change.
- **The game's C++** is all built in, a module an object (`kern/native/build.sh`: its names have the module's in front, `game_wxNew`; the job modules, all but `game`, `folk` and `works`, can run on any thread that has called `kernThreadBegin()` first). `game.cpp` runs a flight with it (below): C++ -> records -> core, no page involved.
- **Layers are set up by the website's own C++** (`kern/stage.h`, `setup.h`). What the app does for it is what `src/gfx/stageK.js` does on the page: read the files asked for (a material straight into the
  record it is sent in), have Android's `AImageDecoder` decode the pictures, say what the view is. All the materials are in the APK (7 MB), and the pictures those layers may ask for.

### The game in the frame

    bash tools/native/app/run_test.sh OUT_DIR check                                      # the run on the Mac, nothing drawn: half a minute (a minute and a half more after a change in kern/)
    bash tools/native/app/run_test.sh OUT_DIR 3 '{"location":"nyc","start":"air"}' 5     # one flight, its state each second
    tools/native/emulator.sh python3 tools/native/app/test_flight.py app.apk             # a flight begun, flown, crashed, begun again and ended by the page, over the border, and seen

- **A frame** (`frame.cpp` `tick`): the page's block in and heard, the files that came, `gameFrame`, the packet out, `sg_frame`, what the core tells. `gameFrame` is `run.cpp` `runFrame`, then `game.cpp`'s drawing.
- **The run** (`run.cpp`, portable) does what `src/runK.js` does, in its order: what `kern/run.h` says is to be done, its tick, a flight's step (`kern/step.h`), the loading screen let go. A place's files come by `placeHost`; its World is made by `kern/place.h`, 12 ms of it a frame.
- **A flight put together** where no JavaScript is: `kern/outing.h` (the design, where it starts, its camera, its rings or landing; each from the header that has the rule). What each part is comes from `parts.bin`, written by `parts.mjs` from the parts list as the APK is built.
  Which vehicle: `stock`, a number in the flight's words, one of the fifteen stock designs. The hangar's own comes when the hangar is C++ here.
- **What is drawn** (`game.cpp`): the World's sky, clouds, rain, snow, ground (core, patch, detail), sea, and the flight's smoke and flashes, by the website's own C++ layers. With no flight on: a sky to look at.
- **What the C++ calls out for** is answered in one file, `hooks.cpp`. What nothing in the app can answer yet is on its `NOT_YET` list and stops the app with its own name. `build.sh` fails if an `IMPORT` or `CITY_PAGE` in `kern/` isn't in that file.
- **The picture's size** goes by the resolution setting, as on the website (`kern/run.h` `ratio`): smaller than the window, the screen stretches it.
- **The page** sends the same messages as in the browser (`link.do('run.start', best, words)`, `input.key`, `link.set.run`) through `src/link.js` and `linkApp.js`. The test page does so by `--es do say` and `set`.
- **Not there yet**, and left out rather than made up: the vehicle's own figure, its crew, lamps and screens; buildings, trees, roads' surface, airport, parks and pads; traffic and people; the land past the core; getting out; online play; the hangar and the wind tunnel; the flight's words of welcome and its start and end statistics (still the page's JavaScript, `src/making.js`).

### The store: the site's files, kept by the app

`app/store.h` + `store.cpp` decide, check and keep (portable: the Mac, later the iPad); `store_app.cpp` and `Main.java` are Android's side. Java's only share of the work is the network and serving the page.

- **The game** asks `fileAsk(id, path, urgency)` and is answered on its own thread, `placeFile(id, state, ptr, n)`: came / gone (the set has no such file) / failed (why, as text). A higher urgency comes first. `placeFile` hands the bytes to the loader (`kern/placeFiles.h` `ldFile`), in room of its own. What the test asks for (`storeAsk`) is only logged.
- **Fetched** by the site's own packs (`assets/manifest.json`, `tools/manifest.py`): a pack is one request, its other files are kept too. A file gzipped in its pack (the manifest's `zip`) is unzipped before it is checked and kept; an app from before reads such a file by its own path. A file is checked against its hash, written to a temporary name, flushed, renamed; checked again when read. 3 requests at once; 4 tries, 0.5, 1, 2 s apart. A pack gone from the site (a newer deploy): each file by its own path.
- **On disk**, `files/site/`: `o/<2>/<hash>-<size>` (so an unchanged file is kept by itself), `set.json` the set in use, `next.json` a newer one. A newer set is looked for at a start and on coming back (at most every 10 minutes), and **taken up at a later start**, once every file of it outside `assets/` and `tex/` (the page) is here. Then what neither names is deleted. A running app never changes sets.
- **Room**: at most 1.5 GB (`StoreSetup::limit`); over it, or with the disk full, the answer is failed. Nothing is evicted to make room, and a newer set's files take room beside the old until it is taken up.
- **The page** is shown at the site's own address and answered from the store (`shouldInterceptRequest`); a file the set doesn't name goes to the network (music). `sw.js` and `assets/manifest.json` are answered "not found": no service worker, and `src/predownload.js` downloads nothing a second time. Any other address opens in the browser.
- **In the APK**, `assets/seed/`: a copy of the site's files with its own `assets/manifest.json`, for a first start with no network. What it has is not fetched.
- **The test app only**: `assets/site.txt` or `--es site URL` says where the site is (none: nothing is fetched); `--es updates URL` where the releases are (none: no updates); `--el limit`, `--es hold PATH` (stops in the middle of writing it).

### The border between the page and the game

`kern/border.h` and `src/link.js` (how to add to it: its first lines), the same in the browser and here; here a block of bytes goes over as text, in one call a frame (`src/linkApp.js`, `Main.java` `cross`, `frame.cpp`). The call only
copies, under a short lock: neither side waits for the other's work. The test plays the border's script (`tools/test/borderScript.js`) through it and kills the page in the middle.

**What a crossing costs on a device:** open the app, touch COST, wait 5 seconds, photograph the table. Over about 1 ms for 750 numbers: cross every second frame while no finger is down.

### The test page's own numbers between the page and the C++

- **Shared memory exists, but is new**: `SharedArrayBuffer` in androidx.webkit 1.19 (still an alpha, December 2026). It needs a recent system web view and a cross-origin isolated page. `frame.cpp`, `Main.java`
  and `page/app.js` use it when it is there. **It has never run**: the emulator's web view (version 124) hasn't got it. On the tablet, `adb logcat -s SkyFrame` says `shared` or `copied`.
- **Otherwise they are copied**, 64 numbers each way in one call a frame. On the busy emulator the middle value was 0.1 to 1 ms a call, and 0.3 to 1.5 ms for a message there and back, with some far slower. That says nothing sure about the tablet:
  the test measures it there too (`--es do cost`).
- Rule either way: the C++ never waits for the page. It takes what the page last left.

## The real app

The same sources, built with `--real`: ID `com.anielsud.skywright`, the site's and the release's addresses built in, none of the test's switches (`app/real/Cfg.java` against `app/test/Cfg.java`, which also holds the test's messages).

    VERSION_CODE=N tools/native/app/build.sh --real Skywright.apk        # NATIVE_GAME=1: the C++ runs the game; else the page does, as in the browser
    tools/native/emulator.sh python3 tools/native/app/test_real.py       # over a stand-in for the web shell, and the update flow. Emulator only

- **In the APK**, `assets/seed/`: the whole manifest, the page's own files and what a first start needs to get to the hangar (`assets/models`, `people`, `hangar`, `pictures`: `FIRST` in `tools/manifest.py`), 800 files, 56 MB (the APK: 53 MB), stamped as a deploy is (`--seed`). Seen on the emulator: with no network at the very first start the hangar is up. **Not in it:** places, `tex/`, `walls`, `sfx`, `traffic`: fetched on first use, so no flight elsewhere than what needs none of those has been tried offline.
- **The old web shell** (`native/`): at the first start the store can serve, its service worker is unregistered and its caches deleted, `localStorage` kept (so what it had downloaded is fetched again: the first start of the new app wants a network) (`app/boot.html`, `Saves.java`). Its activity's name is kept, so a home screen icon still works.
- **Saved vehicles.** They are in the web view's `localStorage` for `https://anielsud.github.io`. An update keeps them by itself if **all** of these stay the same: the app ID, the release signing key (and a higher version code; uninstalling wipes them),
  and the page's address, `https://anielsud.github.io/skywright/`, in the web view's default profile. Besides that, `skywright.*` entries are copied to `files/saves/` at every start and when the app goes to the back (written whole or not at all, the last 5, and always
  the newest that has vehicles; `thumbs`, `analyticsQueue` and `downloaded` are left out, the game makes them again). If the web view has none, the copy is put back before the game starts. Uninstalling or "clear data" removes both.
- **Self-update** (`Update.java`). Page, places and materials come as one set that says which C++ it needs (`core` in the manifest, from `app/core.txt`). The app uses only a set for its own; one that needs a newer is kept back, and one stored from before an
  app update is dropped for the APK's own. A newer APK: `update.json` beside `Skywright.apk` on the GitHub release says its version code, size and SHA-256; it is fetched, checked (this app, newer, signed with the same key) and handed to `PackageInstaller` at the next start:
  "Update?", one tap (the first time Android also asks to allow Skywright to install apps). While a set is held back, a place not yet fetched can fail to load, if the site's newer files have replaced the old.

## What is left, in the order I'd do it

1. **The rest of a flight** ("The game in the frame", what isn't there yet). The World's remaining steps (`kern/place.h` TABLE; `outing.h` `stand()` goes when `placeStand.h` stands the World itself), then their layers in `game.cpp` `open`, the vehicle's figure,
   the streaming that `hookStep` is told of (`run.cpp`: nothing yet), the hangar.
2. **What the real build still needs:**
   - the page says which parts of the screen are its own (`copied.mine`, as `app/page/app.js`): the game's page doesn't yet. Till the C++ runs the game (`NATIVE_GAME=1`) every touch is the page's;
   - places aren't in the APK: see "The real app";
   - not tried: the real site's manifest and packs (only small ones made by `manifest.py`), how long putting away New York's thousands of files takes on the tablet (a flush each).
3. **The release** (the owner's: not changed here). `.github/workflows/android.yml` still builds the web shell. For the C++ app it has to: build Filament for Android (`gfx/build/04_android.sh`, long: cache it) with the NDK; run
   `tools/native/app/build.sh --real Skywright.apk` with `SKYWRIGHT_KEYSTORE`, `SKYWRIGHT_KEYSTORE_PASSWORD`, `SKYWRIGHT_KEY_ALIAS` as now, `VERSION_CODE=${{ github.run_number }}` (**the same workflow**, so the number keeps rising: a new workflow
   file starts again at 1 and nothing would install) and `NATIVE_GAME=1` when the loop is in; upload beside the APK an `update.json`:
   `python3 -c 'import hashlib,json,sys; b=open("Skywright.apk","rb").read(); json.dump({"code":int(sys.argv[1]),"size":len(b),"sha256":hashlib.sha256(b).hexdigest()},open("update.json","w"))' "$GITHUB_RUN_NUMBER"`.
   The weekly rebuild would then offer a new app every week: build on changes to `kern/`, `gfx/`, `tools/native/` and `core.txt` instead. `apk.sh` and `emulator.sh` look for this Mac's SDK places by default.
4. **When the C++'s interface changes** (records, materials, the border, the files' formats): add one to `app/core.txt`. Nothing checks that this was done.

## Worth knowing

- Google's developer verification for apps installed outside the Play Store is due to go worldwide in 2027. The app will then need a registered developer, or an extra step on the tablet.
- Changes in `tools/native/` on `main` make GitHub rebuild and publish the installed app's APK (`.github/workflows/android.yml`). Nothing here is in that APK.
- The real app needs Android 13 (the web shell: 7). A tablet on an older one keeps the web shell.
- If the graphics context itself is lost (rare on Android), the core has to be made again and everything sent again. Not handled yet.
- Not measured: anything about speed on the tablet.
