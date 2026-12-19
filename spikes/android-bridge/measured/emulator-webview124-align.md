**Device:** Google sdk_gphone64_arm64, Android 15 (SDK 35), WebView com.google.android.webview 124.0.6367.219, GL `Android Emulator OpenGL ES Translator (Apple M1 Pro)`, 60 Hz. crossOriginIsolated=False, timer resolution 0.1 ms, clock-sync RTT 0 ms.

Page to native, one packet per rAF (240 measured). Send = page main-thread ms per send, latency = send start to native receipt, ms p50 / p90 / max. Lost/reordered/corrupt.

| transport | size | send p50 / p90 / max | latency p50 / p90 / max | lost/reord/bad | page long frames |
|---|---:|---|---|---|---:|

Native to page, 1 KB reply (ms p50 / p90 / max):

| channel | one-way | request to reply | received |
|---|---|---|---|

Frame alignment: vsyncs from the page rAF that made the packet to the native vsync that drew it (and to that native frame's expected presentation, API 33+):

| transport | to native frame start {vsyncs: frames} | to native expected present | repeated / skipped counters |
|---|---|---|---|
| wml_ab | 1: 360 | 3: 360 | 0 / 0 |
| wmp_ab | 1: 299, 0: 60, 3: 1, 4: 1 | 3: 299, 2: 60, 6: 2 | 33 / 32 |
| jsi_typed | 1: 358, 0: 2 | 3: 358, 2: 2 | 2 / 2 |
| sab | unsupported | | |

Compositing (5 s each). Native vsync interval and draw+swap in ms p50 / p90 / max; window = FrameMetrics TOTAL_DURATION:

| container / page | native interval | native missed | draw+swap | window frames, p50 / p90 | page rAF p50 / max (long) |
|---|---|---|---|---|---|

Touch: {"injectedTaps": 1, "pagePointerDowns": 1, "nativeViewTouches": 0}
