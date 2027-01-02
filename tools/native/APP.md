# The native app: what there is, and what is left

The aim: C++ runs the loop, the world, loading, physics and drawing. A see-through web page on top keeps the menus, readouts, music, online play and touch controls.

## What there is

A test app, `tools/native/app` (the real app is built from the same sources: "The real app"; the test one has its own ID, `com.skywright.frame`; it can sit beside the real one and never touches its saves).

    bash gfx/build/04_android.sh                                          # once: Filament for Android
    tools/native/app/build.sh app.apk                                     # half a minute
    # (the store alone, on the Mac, a second: see the top of app/store_test.cpp)
    tools/native/app/build.sh --page page.apk                             # the same app with the game's own page in it, unstamped
    tools/native/emulator.sh python3 tools/native/app/test_game.py page.apk   # that page over the C++ game, as a player has it
    tools/native/emulator.sh python3 tools/native/app/test.py app.apk     # everything below, checked on the emulator
    tools/native/emulator.sh tools/native/check_android.sh                # kern/native/check.sh's jobs, byte for byte, on Android

- **One thread** has the core, the clock and the game (`frame.cpp`). It lives as long as the process: the window or the page can go and come back and nothing is loaded again.
- **The files** come from the app's own store (below), the page's too.
- **The window.** Lost, given back, turned, resized: `sg_native_window` swaps it under the live core. Time away isn't played.
- **The page** is a transparent web view over it. If it crashes, the picture stays and the page is opened again.
- **Touches.** The page marks its own parts with `data-touch` and tells the app where they are. A finger belongs to whoever it came down on, till it lifts; two fingers can be one each.
- **Shaders are kept** between starts (`gfx/core/shader_store.h`): safe if the app is killed in mid-write, one whose text hasn't changed is kept when the app updates itself; all are made again for another graphics driver or Filament. Those still to be made are made on a thread of Filament's while the loading screen is up (`gfx/core/warm.inl` warmAsk, `gameHolds`).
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
  Which vehicle: the design on the hangar's bench, whatever it is (`kern/records.h` `rcBench`). `stock` in the flight's words, one of the fifteen stock ones by number, is for the tests.
- **What is drawn** (`game.cpp`), all by the website's own C++ layers: the World's sky, clouds, rain, snow, ground (core, patch, detail, the tiles and land past the core), sea, lakes and streams, trees and grass, a small place's houses, the airport, the stunt and water parks, the marina, the launch pad and the helipads; the smoke and flashes.
  What a host does there each frame for the land round the aircraft (a tile, a cell of trees, the far land) is `kern/around.h`.
  A layer whose files are still being made (the walls' pictures, baked on a thread that ends with each) waits in `due` and comes when they have; what stands on the land stays from one flight to the next over the same place, the flight's own layers (`FLIGHTS`, the smoke) go with it. `test_flight.py` counts what stands there (`standing`).
- **The vehicle** (`figure.cpp`): built, painted, crewed and lit by the works (`kern/build`), in the order `src/built.js` has; its screens, lamps, head-up display, shadow and the cockpit's view. Its files, `vehicles.bin` and `models.bin`, are written by `vehicles.mjs` as the APK is built. A scheme's art and the registrations are stored pictures, so there is no font.
- **The hangar** (`game.cpp` `hall`): the room, what stands in it, the vehicle on the bench (`yardHost.cpp` has it built, `figReady` makes it one to be drawn), and the floor's picture (`hall.cpp`, painted on a thread of its own: the website's `src/hangarEnv.js` and `hangarFloor.js` do it on canvases). With nothing on the bench (the test page): a sky to look at. What a vehicle stands on is a figure of its own (`kern/stands.h`, `yardStand`), the part being put on is drawn by the room (`rooms.h` `ghost`), the control check moves the vehicle by the kernel's numbers (`kern/parked.h`; in the wind tunnel by the wind's, `kern/windAlone.h`).
  **Drawn only when something moved or came** (`Game::goes`, and three frames more): a hangar left alone costs no drawing; `state()`'s `idle` counts the frames not drawn. Not at Ultra by day: the dust in the sunshine moves.
  **The page's cover stays** (`linkApp.js` `painted`, `gameWhole`) till it has been drawn with every shader and picture. The floor is bare concrete's grey till its picture is painted; back from a flight it has the last one at once.
- **The wind tunnel** (`game.cpp` `blowNow`, `kern/tunnelRun.h`): a visit from its smoke to its numbers is C++ on the website too; the page has the sliders. Its opening screen goes once three frames of it were drawn.
- **Every start** the website offers, and getting out and walking (`kern/starts.h`, `afoot.h`), by the same rules; the flight's screen offers what the place has.
- **The other players** (`others.cpp`, `kern/others.h`): the page finds and talks to them (`src/net.js`) and hands over what each flies and says; C++ builds, moves, breaks and draws them.
- **Pictures of vehicles** for the menu (`pictures.cpp`): asked over the border, drawn by a view of its own while the hangar is seen, taken by `copied.drawn(id)`, put on its backdrop by `src/page/studio.js` as the website's are, a launcher on its launch stand, a boat on its trailer. A 🐞 report's picture is Android's own copy of the game's surface (`Main.java` `shot`).
- **Sound** (`speakerHost.cpp`): the website's own mixer, `kern/speaker.cpp`, plays straight to Android (AAudio), 60 ms ahead, on a thread of the system's. The game tells it what sounds without the page (`kern/sound.h` `ears`); the page adds its own (menus, the hangar, the volumes: `src/audio.js` `Native`) and plays the music. The recordings come from the store and are opened by Android's own Opus reader. It stops when the app is left. `copied.soundSays()` tells how it goes: recordings open, loudest sample, gaps.
- **The round map** (`kern/mapAlone.h`): the place's `kern/minimap.h`, a millisecond of it a frame, its sheet sent to the page in pieces. The screens in a cockpit show it too, with the other players on it (`kern/others.h` `otScreens`).
- **Smooth edges**: the window is taken again with or without its four samples (`frame.cpp` `edges`), and the picture's own pass follows; nothing restarts. The emulator's windows can have one sample only (`samples` in the state), so at Low it is to be looked at on a tablet.
- **What the C++ calls out for** is answered in one file, `hooks.cpp`. What the app never asks for (what only the website's page or a tool does: a World made elsewhere) is on its `NEVER` list and stops the app with its own name. `build.sh` fails if an `IMPORT` or `CITY_PAGE` in `kern/` isn't in that file.
- **The picture's size** goes by the resolution setting, as on the website (`kern/run.h` `ratio`): smaller than the window, the screen stretches it.
- **The page** sends the same messages as in the browser (`link.do('run.start', best, words)`, `input.key`, `link.set.run`) through `src/link.js` and `linkApp.js`. The test page does so by `--es do say` and `set`.
- **A city** (`game.cpp` `cityUp`, `city_`, `cityOut`): the streets of the squares, the buildings near and far, the signs, the bridges, the statue, cables and railways, each of what `kern/cityShown.h` says it is made of, as on the website. They are put up once what they draw with is here: the walls come from the store and are baked first. `test_city.py` looks at them from cameras of its own (`do('eye')`), counts what is drawn, and sees that all is given back on leaving. Before a picture, ask the numbers: `CITY=1 run_test.sh OUT_DIR check` says in a minute whether the streets, the buildings and all that is near a camera come in, with nothing drawn; in the app the state's `coming` says what is still on its way (low tiles, meshes to be handed over, jobs, tall groups, squares), `squares` what of the streets is drawn. The near plane goes by the flight's height; a held test camera has its own, by its height over the sea (`draw()` `held`), so up in the mountains the ground at its feet is still cut away in a picture: that is the test, not the game. The old roads' tunnels open the ground only where the streets are drawn (`world()`), so a place whose roads aren't drawn yet has no holes in it.
- **What goes about, stands about and breaks** (`app/living.h`, `padHost.h`): the streets' traffic, lights and people where the place's squares have lanes and pavements (every place has the lanes; people walk in New York), everywhere the airport's own cars, the birds, boats, the plane in the circuit and the helicopter (`kern/abroad.h`); the parked planes and moored boats (`kern/standing.h`); a wrecked building's pieces (`kern/wreck.h`); a flare, a crash's shock, a rocket's ladder and a race's rings (`kern/outing.h` `ogScreen` ..). The other players' lamps have beams here; the website draws only your own.
- **A launcher starts on the launch pad** (`kern/padStand.h`): its stand is fitted to it (to the stock Rocket for anything else), it is held down till its engines lift it and the arm has swung. With another player on the pad it starts on the runway.
- **What comes in and is let go as you fly** goes with the frame, not with `hookStep`: the squares, the buildings and the railways by `wmNear` and the workers' queue (`kern/queue.h`, `crew.h`), the tiles, the far land, trees and grass by `game.cpp` `land`. `run_test.sh`'s `letsGo` flies 7 km off and back, twice, and compares what is kept.

### The game's own page

The website's page, unchanged, runs over the C++ game. There is one page (`src/main.js`, `src/page/`) and two things that can hold the game for it, chosen once in `src/link.js` `loadGame`: `src/gameHere.js` in a browser, `src/linkApp.js` here. So here none of the game's scripts are loaded (`tools/test/pagefiles.js` follows the page's imports; `test_game.py` looks at what was fetched).

- **What the page knows of the game** without asking (the parts, places, stock designs, paints) is a generated file, `src/page/lists.js`: `node tools/page/lists.mjs` after a change to any of them, `--check` in the suite `pagefiles`. The rest it asks: what a design amounts to, its share code (`kern/border/hangar.h` `weigh`, `code`, `read`).
- **The hangar** is a session in C++ (`kern/yard.h`), stepped by `run.cpp` while no flight is on. `app/yardHost.cpp` builds the vehicle when `p_yard` asks; what a finger meets of it, its size and its stance are worked out in `kern/yard.h`.
- **Every touch is the page's** (`linkApp.js` tells the app the whole window is): the controls, and the finger that turns the view, go over the border as in the browser.
- **The back button** calls the page's `skywrightBack` (closes a window, pauses, goes on). Leaving the app hides the page, which pauses the flight as a hidden tab does.
- **Statistics** are put together as on the website: the game's side in `kern/records.h`, `step.h` and `logbook.h` (`renderer: "native"`), the page's in `main.js`; how smoothly it ran, `flight_perf` and `hangar_perf`, in `kern/perfAlone.h` (what the app can't know is left out: the GPU's family, the browser's timeline, how late squares came). **They are sent only by a build made with `PLAYERS=1`**, which the release has to set (below). Any other says `SkywrightApp/test` in its user agent and `src/analytics.js` sends nothing, whatever the page is stamped with; and the app itself answers requests to that service with 403. Tested with receivers of the tests' own: `telemetry` (Node), `test_game.py`. Android can close the app in the middle of a flight without a word: the game tells the page `flight_end` as it would be now after 5 s and then every 20 s (`log.flightDraft`), the page keeps the last, and sends it at the next start with `recovered: true` (`src/page/flightLog.js` `flightLeft`).
- **Not offered here** (`linkApp.js` `lacks`): the settings Rock relief (only three.js's materials ever read it: it changes nothing in the render core's picture in a browser either), and Background threads. Pictures of parts are the deploy's stored ones; one missing there isn't drawn here (a test build has none until `python3 tools/bake/boot.py` made them: `test_game.py` hands them on).
- **`index.html`** asks for the stored models ahead of time; `Main.java` `unloaded` takes those lines out, for here the game has its own.

### The store: the site's files, kept by the app

`app/store.h` + `store.cpp` decide, check and keep (portable: the Mac, later the iPad); `store_app.cpp` and `Main.java` are Android's side. Java's only share of the work is the network and serving the page.

- **The game** asks `fileAsk(id, path, urgency)` and is answered on its own thread, `placeFile(id, state, ptr, n)`: came / gone (the set has no such file) / failed (why, as text). A higher urgency comes first. `placeFile` hands the bytes to the loader (`kern/placeFiles.h` `ldFile`), in room of its own. What the test asks for (`storeAsk`) is only logged.
- **Fetched** by the site's own packs (`assets/manifest.json`, `tools/manifest.py`): a pack is one request, its other files are kept too. A file gzipped in its pack (the manifest's `zip`) is unzipped before it is checked and kept; an app from before reads such a file by its own path. A file is checked against its hash, written to a temporary name, flushed, renamed; checked again when read. 3 requests at once; 4 tries, 0.5, 1, 2 s apart. A pack gone from the site (a newer deploy): each file by its own path.
- **On disk**, `files/site/`: `o/<2>/<hash>-<size>` (so an unchanged file is kept by itself), `set.json` the set in use, `next.json` a newer one. A newer set is looked for at a start and on coming back (at most every 10 minutes), and **taken up at a later start**, once every file of it outside `assets/` and `tex/` (the page) is here. Then what neither names is deleted. A running app never changes sets.
- **Room**: at most 1.5 GB (`StoreSetup::limit`); over it, or with the disk full, the answer is failed. Nothing is evicted to make room, and a newer set's files take room beside the old until it is taken up.
- **The page** is shown at the site's own address and answered from the store (`shouldInterceptRequest`); a file the set doesn't name goes to the network (music). `sw.js` and `assets/manifest.json` are answered "not found": no service worker, and `src/predownload.js` downloads nothing a second time. Any other address opens in the browser.
- **In the APK**, `assets/seed/`: a copy of the site's files with its own `assets/manifest.json`, for a first start with no network. What it has is not fetched. That manifest names every file of the site, in the copy or not: `Store::packed` says which are.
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
    tools/native/app/build.sh --try Trial.apk                            # the same to try on a tablet, beside the installed one: ID com.skywright.trial, so its saved vehicles are its own; no updates, no statistics
    tools/native/emulator.sh python3 tools/native/app/test_real.py       # over a stand-in for the web shell, and the update flow. Emulator only

- **In the APK**, `assets/seed/`: the whole manifest, the page's own files and what a first start needs to get to the hangar (`assets/models`, `people`, `hangar`, `pictures`: `FIRST` in `tools/manifest.py`), 800 files, 56 MB (the APK: 53 MB), stamped as a deploy is (`--seed`). Seen on the emulator: with no network at the very first start the hangar is up. **Not in it:** places, `tex/`, `walls`, `sfx`, `traffic`: fetched on first use, so no flight elsewhere than what needs none of those has been tried offline.
- **The old web shell** (`native/`): at the first start the store can serve, its service worker is unregistered and its caches deleted, `localStorage` kept (so what it had downloaded is fetched again: the first start of the new app wants a network) (`app/boot.html`, `Saves.java`). Its activity's name is kept, so a home screen icon still works.
- **Saved vehicles.** They are in the web view's `localStorage` for `https://anielsud.github.io`. An update keeps them by itself if **all** of these stay the same: the app ID, the release signing key (and a higher version code; uninstalling wipes them),
  and the page's address, `https://anielsud.github.io/skywright/`, in the web view's default profile. Besides that, `skywright.*` entries are copied to `files/saves/` at every start and when the app goes to the back (written whole or not at all, the last 5, and always
  the newest that has vehicles; `thumbs`, `analyticsQueue` and `downloaded` are left out, the game makes them again). If the web view has none, the copy is put back before the game starts. Uninstalling or "clear data" removes both.
- **What must not change**, and where each is said: the app ID `com.anielsud.skywright` (`app/real/AndroidManifest.xml`), the address (`app/real/Cfg.java` `site`), the default profile (`Main.java` `openPage` makes the web view without naming one), the storage's names (`skywright.*`, `src/main.js` `LS`), the key (`apk.sh` takes it from the release's environment). Moving the game to C++ touches none of them: the page still keeps the vehicles itself, in the same `localStorage`, and hands the game a design when one is loaded. The test app has another ID, so it never sees them.
- **Self-update** (`Update.java`). Page, places and materials come as one set that says which C++ it needs (`core` in the manifest, from `app/core.txt`). The app uses only a set for its own; one that needs a newer is kept back, and one stored from before an
  app update is dropped for the APK's own. A newer APK: `update.json` beside `Skywright.apk` on the GitHub release says its version code, size and SHA-256. The app looks when it comes to the front and every
  10 minutes while it's open, fetches it and checks it (this app, newer, signed with the same key). Then `PackageInstaller` gets it, whichever comes first: **the player leaves the app from the hangar** (`src/page/appUpdate.js` `left`): installed with no question, if they're
  still away 2 s later (Android allows that to an app that installed itself, so not for the first update after an install by hand); **they're in the hangar with their hands off it**: "Update?", one tap, and after a no not again for an hour; **the app starts** with one waiting:
  the same question. Never in a flight. Android closes an app it replaces, and the player opens it again. While a set is held back, a place not yet fetched can fail to load, if the site's newer files have replaced the old.

## What is left, in the order I'd do it

1. **The rest of a flight** ("The game in the frame", what isn't there yet).
2. **What the real build still needs:**
   - places aren't in the APK: see "The real app";
   - not tried: the real site's manifest and packs (only small ones made by `manifest.py`), how long putting away New York's thousands of files takes on the tablet (a flush each).
3. **The release.** `.github/workflows/android.yml` builds the C++ app, signs it with the release key and keeps it with the run. **Players get it only** when it is run from main with `-f publish=true`, or once the repository's variable
   `ANDROID_PUBLISH` is 1: then each push to main that changes what an app can't fetch from the site (`tools/native/made.sh`: `core.txt`, the Java, the manifest, the packing) is built and published, with `update.json` beside it. The owner says when.
   Its version code is that workflow's run number: a new workflow file would start again at 1, and nothing would install.
4. **When the C++'s interface changes** (records, materials, the border, the files' formats): `app/core.txt` goes up by one. `node tools/native/core.mjs` does it for any change to the C++ or the materials, and suite `kern` fails until it was done.

## Worth knowing

- **What a browser lets pass can end the app.** A read through a null pointer is harmless in wasm (address 0 is memory like any other), so every suite passes and the app stops: 0/0 as a direction, all comparisons with it false, no corner picked (#1091, out for a day). New C++ that works on baked triangles must expect some with no size, and gets a small native test run by `kern/native/check.sh` (`tubes_test.cpp`). Go to the place on the tablet before releasing.
- **Two sessions on the tablet spoil each other's runs** (one test app, each stops the other's). Before using it: `ps -axo command | grep "adb -s"`, and ask the other sessions.
- **A layer's row of numbers is passed on twice**: by the page (`src/flora.js` and the other layers' js) and by the app (`tools/native/app/game.cpp`, `layer()`). Add a number to a struct in `kern/setup.h` and both copies must grow. In 1.611.0 the app's stayed short: near grass was drawn with whole trees' branches, and only in the app. `grovek` compares the plants' three; other layers have no such check.
- **Before releasing a change to a layer, look at the app's own picture on the tablet**, not only its frame rate. The website's picture doesn't show a fault of the app's.
- Run `node tools/native/core.mjs` before building a test APK: one with another core number refuses the files the test server offers ("couldn't load nyc").
- Google's developer verification for apps installed outside the Play Store is due to go worldwide in 2027. The app will then need a registered developer, or an extra step on the tablet.
- The real app needs Android 13 (the web shell: 7). A tablet on an older one keeps the web shell.
- **If the graphics are lost** (the chip or its driver reset; rare), the app starts itself again in the hangar, with the saved vehicles copied first (`Graphics.java`; noticed in `core_native.cpp` as a picture goes to the window). The third time in ten minutes it asks first. The flight is gone. On the tablet (Adreno 619) none of that gets its turn: after a real reset the driver kills the whole process within a tenth of a second (measured 2026-12-30), and `android:stateNotNeeded` on `Main` has Android open it again by itself, 4 s in all; without it the app is just gone. `copied.lose(0)` kills it that way, `lose(1)` makes believe, `lose(2)` really overloads the chip (it gets 2 s, then is reset); none does anything in a player's app.
- **The app on the emulator:** `NATIVE_GAME=1 bash tools/native/app/build.sh --page OUT.apk`, then `PORT=5594 PART=flight bash tools/native/emulator.sh python3 tools/native/app/test_game.py OUT.apk --pictures DIR` (`DIR` must exist). `PART`: `flight` most of it, `lost` the graphics lost, `pad` a made-up game controller, `sound` every recording opened, `settings`; none: all. Parts can run side by side, each on its own port. On a Mac at a load over about 40 they fail on their time limits: look at `uptime` first.
- **A picture meant to be heavy** (to overload the chip, or to measure it) must be drawn to a texture of its own and read back. Drawn over the screen's picture, the next frame clears it and the chip never does the work.
- **A renderer error that repeats every frame** ("drawable N not live") is the echo of an earlier one: the state's `error` is only the text of the last record of the first frame that had one. Send that frame's records to `sg_tape` one at a time and log the first that is refused. The usual cause: "material 0", a look with a material nobody asked for, whose pieces are then not drawn at all. `run_test.cpp`'s `unmade` counts those with no renderer.
- **A vehicle that was taken out of the picture (`figHide`) can't be shown again.** Changing vehicles mid-flight (`figTurn`) keeps both shown.
- Not measured: anything about speed on the tablet.
