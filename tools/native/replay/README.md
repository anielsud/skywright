# How fast is drawing in an app, against the browser?

Step 1 of the native app (#642). A flight's drawing is written down once: every record the page hands the render core
(`gfx/core/skygfx.h`), with its data, from the core's start to 600 frames of a route over New York (tools/gfx/route.js). The same
file is then played by the same core twice on one device, by one small app: as WebAssembly in the system's web view (Chrome's engine; what the
installed Skywright runs in), and as native code.
Neither runs any of the game: what differs is the browser.

    bash gfx/build/04_android.sh                                      # once: Filament for Android
    python3 tools/native/replay/record.py DIR/low.rec --tier low      # about 20 s; 1 GB
    python3 tools/native/replay/slim.py DIR/low.rec DIR/low.rec.gz    # about 230 MB
    echo "low.rec.gz 1920 1155" > DIR/tests.txt                       # a line a recording: file, width, height
    bash tools/native/replay/app/build.sh MAC-ADDRESS:8940 DIR/app.apk
    python3 tools/native/replay/serve.py DIR                          # the tablet opens http://MAC-ADDRESS:8940, installs the app and opens it
    python3 tools/native/replay/report.py DIR/results

- `record.js` stands in for `vendor/gfx/skygfx.js` while recording. The game is not changed. Every frame is one 60th of a second of the game,
  whatever it took to draw, so a slower player takes longer and draws the same pictures.
- `play.js` and `app/player.cpp` take the same steps: load, draw until 30 frames in a row were drawn on time (none forced by the core's time limit: native Filament's own thread may still be busy with the load) with no shader left to make, then the frames: at each
  refresh of the screen the next one, if the core says it will draw (`sg_frame_ready`), as the game does.
- Both smooth edges with 4 samples a pixel, or neither where a native window can't (the report's `samples`). `frames/s` and `gap` are what is seen; `core ms` is the calling thread's time in the core (native
  Filament makes its OpenGL calls on another thread; `cpu all` is every thread of the app); `start` leaves out fetching and unzipping.
- Each sends its last picture back, to see that they drew the same.
- The native app keeps its compiled shaders (`gfx/core/shader_store.h`): its first go begins without them, the second has them. `shadersMade` is how many were made from source, `shadersKept` how many came from the file.
  `am start ... --ez native true` skips the browser's turn.
