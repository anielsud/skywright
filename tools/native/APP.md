# The native app: what there is, and what is left

The aim: C++ runs the loop, the world, loading, physics and drawing. A see-through web page on top keeps the menus, readouts, sound, online play and touch controls.

## What there is

A test app, `tools/native/app` (its own ID, `com.skywright.frame`; it can sit beside the real one and never touches its saves).

    bash gfx/build/04_android.sh                                          # once: Filament for Android
    tools/native/app/build.sh app.apk                                     # half a minute
    tools/native/emulator.sh python3 tools/native/app/test.py app.apk     # everything below, checked on the emulator
    tools/native/emulator.sh tools/native/check_android.sh                # kern/native/check.sh's jobs, byte for byte, on Android

- **One thread** has the core, the clock and the game (`frame.cpp`). It lives as long as the process: the window or the page can go and come back and nothing is loaded again.
- **The window.** Lost, given back, turned, resized: `sg_native_window` swaps it under the live core. Time away isn't played.
- **The page** is a transparent web view over it. If it crashes, the picture stays and the page is opened again.
- **Touches.** The page marks its own parts with `data-touch` and tells the app where they are. A finger belongs to whoever it came down on, till it lifts; two fingers can be one each.
- **Shaders are kept** between starts (`gfx/core/shader_store.h`): safe if the app is killed in mid-write, begun again when the core, the materials or the graphics driver change.
- **The game's C++** is all built in, a module an object (`kern/native/build.sh`: its names have the module's in front, `game_wxNew`; the job modules, all but `game`, `folk` and `works`, can run on any thread that has called `kernThreadBegin()` first). `sky.cpp` drives the weather, air, sky, clouds, rain and snow with it: C++ -> records -> core, no page involved.
- **Layers are set up by the website's own C++** (`kern/stage.h`, `setup.h`). What the app does for it is what `src/gfx/stageK.js` does on the page: read the files asked for (a material straight into the
  record it is sent in), have Android's `AImageDecoder` decode the pictures, say what the view is. All the materials are in the APK (7 MB), and the pictures those layers may ask for.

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

## What is left, in the order I'd do it

1. **The game's own loop in place of `sky.cpp`.** Needs the remaining page-side code in C++ (loading, the world's making, what the modules still ask the page: `p_*`, `m_edge`, `m_near`), and the
   layers' JavaScript (materials, textures) as `sky.cpp` has it for five materials. Pictures the page decodes (PNG, JPEG, WebP) need a decoder: Android's own `AImageDecoder`.
2. **Places on the device.** Today the web view's cache has them, where C++ can't read them. Needs: the files in the app's own folder, fetched by the app from the site using `assets/manifest.json` (it has each file's hash);
   write to a temporary name, check the hash, rename. About 240 MB for all real places. Once this works, the page must stop downloading the same files (`src/predownload.js`).
3. **Offline.** The page's files come from the app's folder too, answered at the site's own address (`shouldInterceptRequest`, as the test app does). The service worker must then be off in the app, or there are two caches
   that disagree. A copy inside the APK covers a first start with no network.
4. **Self-update.** Today a release reaches the app by itself because it is a web page. C++ can't be fetched like that safely, so there are two kinds of update:
   - page, places and materials: fetched as now, as one set with a version the C++ checks (the records and materials must match the core);
   - the C++: a new APK. The app can fetch it from the GitHub release and hand it to Android's `PackageInstaller`. Expect one "Update?" tap; Android may allow later ones without, which has to be tried on the tablet.
   A page newer than the app must not run with it: keep the last set that matches until the APK is in.
5. **Saved vehicles.** They are in the web view's `localStorage` (`skywright.designs`, `skywright.current`, `skywright.settings` and others) for `https://anielsud.github.io`. An update keeps them by itself if **all three** stay the same:
   - the app ID, `com.anielsud.skywright`;
   - the release signing key (and a higher version code), or Android refuses the update, and uninstalling wipes the saves;
   - the page's address, `https://anielsud.github.io/skywright/`, in the web view's default profile. Another address sees an empty store.

   Before the first real build is installed: copy those entries to a file in the app's folder at every start, so there is a second copy. Try the update on the emulator first: today's APK, a saved vehicle, the new APK over it,
   vehicle still there. That needs a build signed with the release key (or both signed with one test key), which is the owner's to do.
6. **The bridge, closed to others.** The page may only be the site's own address; anything else opens in the browser. Online play talks to other players from inside the page, so what the page passes on is checked in C++ like any input.

## Worth knowing

- Google's developer verification for apps installed outside the Play Store is due to go worldwide in 2027. The app will then need a registered developer, or an extra step on the tablet.
- Changes in `tools/native/` on `main` make GitHub rebuild and publish the installed app's APK (`.github/workflows/android.yml`). Nothing here is in that APK.
- If the graphics context itself is lost (rare on Android), the core has to be made again and everything sent again. Not handled yet.
- Not measured: anything about speed on the tablet.
