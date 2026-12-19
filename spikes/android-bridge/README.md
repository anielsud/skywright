# N0: web view to native handoff test (Android)

A stand-alone test app (`com.skywright.bridgetest`, debug-signed) for #642 workstream N0. It runs
JavaScript in a transparent `WebView` over a native OpenGL ES surface. It measures how fast a
per-frame binary packet gets from the page to native code, how many vsyncs pass before the native
layer draws from it, what compositing costs, and whether touch needs anything special.

It does not use or touch the game's shell under `native/` or its signing key.

## Tablet run (no cable)

1. On the Mac, from the repo root: `python3 spikes/android-bridge/serve.py` (it binds `0.0.0.0:8940`).
2. On the tablet (same Wi-Fi), open `http://<mac-ip>:8940/` in Chrome, download `app.apk`, install it
   (allow "install unknown apps" for Chrome when asked), and open **Bridge test**. Do not touch it.
   It runs for about 3 to 4 minutes, then shows **DONE** with the tables and uploads the JSON. The
   server prints `saved …/results/<time>-<maker>-<model>.json` and a summary. If the upload fails
   (the Mac's address changed), edit the address field on the DONE screen and tap **Send results**.
   A copy is also saved on the device in `Android/data/com.skywright.bridgetest/files/`.

`<mac-ip>` is `ipconfig getifaddr en0`. The APK has that address baked in at build time; rebuild,
or edit the field on the DONE screen, if it changes.

With a cable: `adb install -r app/build/outputs/apk/debug/app-debug.apk`,
`adb shell am start -n com.skywright.bridgetest/.MainActivity`, and `adb logcat -s BridgeTest`.
The results file path is logged as `RESULTS_FILE`. To run only some of the tests, pass
`--es only sab,wmp_ab,align`. The names are transport ids, reply channel ids, `replies`, `align` and
`pacing`.

`python3 summarize.py results/<file>.json` prints the Markdown tables.

## Build

The tools come from Homebrew: the `android-commandlinetools` cask (SDK root
`/opt/homebrew/share/android-commandlinetools`, with platform 36 and build-tools 35) and `openjdk@21`.

```
cd spikes/android-bridge
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
./gradlew --max-workers=4 assembleDebug        # -PmacHost=1.2.3.4 to override the baked address
```

Output: `app/build/outputs/apk/debug/app-debug.apk`, which is gitignored.

## What it measures, and how

The page is served from `https://appassets.androidplatform.net/web/` by `WebViewAssetLoader`, with
`COOP: same-origin` and `COEP: require-corp` so the page is cross-origin isolated. That is the origin
shape the game's shell will have: https, local assets. The native layer is a dedicated render
thread with its own EGL context, paced by a `Choreographer` on that thread. It sits under the web
view, as a `SurfaceView` by default, or as a `TextureView` in the compositing test. Each vsync it
draws an orange bar at `x = (latest counter mod 120) / 120 × width`. The page draws a blue bar from
the same formula, so on screen the two bars should move together.

**Clock.** The native clock (`System.nanoTime`) is mapped to `performance.now()` with 400 calls to
a synchronous `@JavascriptInterface` `nowMs()`, keeping the sample with the smallest round trip.
The mapping is redone after every run, and the drift is reported. The error is about half the
minimum round trip (`clock.rtt` in the results).

**1. Page to native transports.** For each transport and each packet size (1, 16, 64 and 256 KB),
the page sends one packet per `requestAnimationFrame` callback: 30 warm-up frames, then 240
measured. Each packet has its sequence number at the start and at the end. Native code timestamps
each packet as soon as it arrives and checks both copies of the sequence number.

| id | mechanism | native receive thread |
|---|---|---|
| `jsi_latin1` | `addJavascriptInterface`, bytes as a Latin-1 string (`String.fromCharCode`) | JavaBridge thread (sync) |
| `jsi_b64` | `addJavascriptInterface`, base64 string | JavaBridge (sync) |
| `jsi_typed` | `addJavascriptInterface`, a `Uint8Array` argument received as `byte[]` | JavaBridge (sync) |
| `wml_ab` | `WebViewCompat.addWebMessageListener`, `postMessage(ArrayBuffer)` (needs `WEB_MESSAGE_ARRAY_BUFFER`) | UI thread |
| `wmp_ab` | `WebMessagePortCompat` channel, `port.postMessage(ArrayBuffer)`, callback on a background `Handler` | own thread |
| `ws` | WebSocket to a server on `127.0.0.1` inside the app, binary frames | socket thread |
| `http_post` | `fetch` POST of an ArrayBuffer to the same in-app server (keep-alive) | socket thread |
| `intercept_get` | `fetch` GET with the packet base64url-encoded in the URL, caught by `shouldInterceptRequest`. A POST body cannot be used, because `WebResourceRequest` has no body | WebView IO thread |
| `sab` | `androidx.webkit.SharedArrayBuffer` (1.19.0-alpha04, needs `WEB_MESSAGE_SHARED_ARRAY_BUFFER`). The page copies the packet into shared memory, then `Atomics.store`s the size and sequence number. A native thread polls every 250 µs | poll thread |

Reported for each run:
- **Send cost**: the page's synchronous time per send, `performance.now()` around the call, including any encoding.
- **Latency**: from the start of the send to native receipt, p50, p90 and max.
- **Losses**: lost, reordered and corrupt packets.
- **Native decode time**: string to bytes.
- **Page rAF intervals and long frames** (more than 1.5 periods), which show the main-thread cost.

**Native to page, 1 KB.** Each frame, the page asks for a reply over a synchronous call. Native
code sends a 1 KB reply carrying its own send time, over one of:
- `evaluateJavascript` with base64,
- `JavaScriptReplyProxy.postMessage(byte[])`,
- `WebMessagePortCompat.postMessage(byte[])`,
- a WebSocket binary frame,
- `poll`: the page reads a slot on its next frame.

The results give the one-way time (native send to page `onmessage`) and the request-to-reply time.

**2. Frame alignment.** For 360 frames, the page puts the frame counter in a 64-byte packet in its rAF
callback and records the rAF timestamp, which is the frame's vsync time. The native thread records,
for each of its own vsyncs, the latest counter it has received and the frame it drew. The results give a
histogram of `round((native vsync time - page rAF time for that counter) / period)`. On API 33 and
later they also give the same figure against the native frame's *expected presentation time*,
from `Choreographer.FrameData`.

*What this shows:* how many vsyncs pass between the page producing a frame's packet and the native
layer starting a frame from it, and when the native frame is expected on screen, and how much both
of those vary.

*What it does not show:* when the page's own pixels reach the screen. Chrome's compositor and the
display pipeline add their own delay, usually two or more vsyncs, and no API exposes it to the app.
So the true visual offset between HUD and world is `native latency - page latency`, and only the
first term is measured. To see the real offset, film the screen with a slow-motion camera during the
alignment phase. The blue bar (page) and the orange bar (native) use the same formula, so the gap
between them in pixels / (width / 120) = the offset in frames.

**3. Compositing.** For `SurfaceView` and then `TextureView`, the test runs 5 s with the page idle
(a static HUD), then 5 s with the page animating a HUD: 18 lines of changing text, a CSS-rotated and
scaled element, and the moving bar. A third 5 s phase adds a 64 KB packet per frame over the best
available transport (`sab`, else `wmp_ab`), as the game would. Each phase records:
- the native vsync intervals and missed vsyncs,
- the native draw + `eglSwapBuffers` time,
- the window's `FrameMetrics` `TOTAL_DURATION` (the UI thread and RenderThread work that composites the web view, and the `TextureView`),
- page rAF pacing.

Correct compositing is checked by a screenshot (with a cable: `adb exec-out screencap -p`) or by eye:
both bars must be visible.

**4. Touch.** The test injects a tap at the centre of the window through the normal view dispatch
path (`root.dispatchTouchEvent`). It counts pointer-downs that the page saw and touches that the
native view saw.

## Results so far (emulator only: these show that things work, not how fast they are on the tablet)

The runs below are on the arm64 Android 15 emulator on an M1 Pro Mac (60 Hz, host GPU). Its
timings say nothing about the Adreno 619 tablet: the CPU is much faster and the GPU is translated.

- `measured/emulator-webview124-full.*` is the full sequence on the stock WebView 124. `sab` is
  unsupported there, and the page is not cross-origin isolated, so the timer resolution is 0.1 ms.
- `measured/emulator-webview124-align.*` reruns the alignment test after a fix to its analysis. The
  full run's alignment histogram counted, by mistake, the native frames drawn after the page stopped
  sending; they make the 1-frame tail entries up to 17 vsyncs.
- `measured/emulator-webview162-subset.*` uses a Chromium tip-of-tree `SystemWebView` (162) put
  into the emulator. There, `WEB_MESSAGE_SHARED_ARRAY_BUFFER` and the cross-origin isolation
  allowlist work, so the page is `crossOriginIsolated` and `sab` runs end to end. The page only
  reached about 5 fps under that WebView in the emulator, so its other numbers (for example
  `wmp_ab` at about 110 ms) are not meaningful.

## Files

- `app/src/main/java/com/skywright/bridgetest/MainActivity.java`: web view, bridges, the test harness interface, upload
- `.../Sink.java`: native packet log; `.../LocalServer.java`: loopback HTTP and WebSocket server; `.../NativeRenderer.java`: EGL thread, Choreographer pacing, bars
- `app/src/main/assets/web/index.html` and `test.js`: the test sequence, analysis and DONE screen
- `serve.py`: APK download and results collection (`--bind`, `--port`, `--apk`)
- `measured/`: results committed from runs so far (`results/` is the gitignored upload target)
