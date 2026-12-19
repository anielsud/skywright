**Device:** Google sdk_gphone64_arm64, Android 15 (SDK 35), WebView com.android.webview 162.0.8228.0, GL `Android Emulator OpenGL ES Translator (Apple M1 Pro)`, 60 Hz. crossOriginIsolated=True, timer resolution 0.005 ms, clock-sync RTT 0.025 ms.

Page to native, one packet per rAF (240 measured). Send = page main-thread ms per send, latency = send start to native receipt, ms p50 / p90 / max. Lost/reordered/corrupt.

| transport | size | send p50 / p90 / max | latency p50 / p90 / max | lost/reord/bad | page long frames |
|---|---:|---|---|---|---:|
| wmp_ab | 1 KB | 0.07 / 0.33 / 2.3 | 108.68 / 162.34 / 482.8 | 0/0/0 | 228 |
| wmp_ab | 16 KB | 0.07 / 0.26 / 2.7 | 110.79 / 135.69 / 276.1 | 0/0/0 | 232 |
| wmp_ab | 64 KB | 0.20 / 0.59 / 2.5 | 114.61 / 123.81 / 200.2 | 0/0/0 | 233 |
| wmp_ab | 256 KB | 0.34 / 0.98 / 4.5 | 116.12 / 125.96 / 188.1 | 0/0/0 | 231 |
| ws | 1 KB | 0.04 / 0.20 / 1.8 | 0.94 / 2.18 / 5.5 | 0/0/0 | 235 |
| ws | 16 KB | 0.04 / 0.22 / 2.2 | 1.04 / 2.47 / 5.0 | 0/0/0 | 229 |
| ws | 64 KB | 0.06 / 0.23 / 5.3 | 1.10 / 2.80 / 19.4 | 0/0/0 | 232 |
| ws | 256 KB | 0.06 / 0.26 / 3.1 | 3.63 / 6.57 / 24.6 | 0/0/0 | 232 |
| sab | 1 KB | 0.01 / 0.01 / 0.7 | 0.41 / 0.94 / 3.2 | 0/0/0 | 229 |
| sab | 16 KB | 0.01 / 0.01 / 0.2 | 0.39 / 0.93 / 4.4 | 0/0/0 | 230 |
| sab | 64 KB | 0.01 / 0.02 / 2.6 | 0.37 / 1.17 / 5.4 | 0/0/0 | 223 |
| sab | 256 KB | 0.03 / 0.04 / 3.2 | 0.37 / 1.35 / 12.9 | 0/0/0 | 225 |

Native to page, 1 KB reply (ms p50 / p90 / max):

| channel | one-way | request to reply | received |
|---|---|---|---|
| ws | 1.01 / 1.54 / 3.5 | 1.71 / 2.31 / 5.7 | 120/120 |

Frame alignment: vsyncs from the page rAF that made the packet to the native vsync that drew it (and to that native frame's expected presentation, API 33+):

| transport | to native frame start {vsyncs: frames} | to native expected present | repeated / skipped counters |
|---|---|---|---|
| wmp_ab | 9: 317, 8: 306, 10: 301, 11: 277 | 11: 317, 10: 306, 12: 301, 13: 277 | 1993 / 9 |
| sab | 2: 342, 4: 341, 3: 340, 5: 340 | 4: 342, 6: 341, 7: 341, 3: 339 | 2295 / 5 |

Compositing (5 s each). Native vsync interval and draw+swap in ms p50 / p90 / max; window = FrameMetrics TOTAL_DURATION:

| container / page | native interval | native missed | draw+swap | window frames, p50 / p90 | page rAF p50 / max (long) |
|---|---|---|---|---|---|

Touch: {"injectedTaps": 1, "pagePointerDowns": 1, "nativeViewTouches": 0}
