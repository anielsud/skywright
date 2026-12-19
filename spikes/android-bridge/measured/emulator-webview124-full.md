**Device:** Google sdk_gphone64_arm64, Android 15 (SDK 35), WebView com.google.android.webview 124.0.6367.219, GL `Android Emulator OpenGL ES Translator (Apple M1 Pro)`, 60 Hz. crossOriginIsolated=False, timer resolution 0.1 ms, clock-sync RTT 0 ms.

Page to native, one packet per rAF (240 measured). Send = page main-thread ms per send, latency = send start to native receipt, ms p50 / p90 / max. Lost/reordered/corrupt.

| transport | size | send p50 / p90 / max | latency p50 / p90 / max | lost/reord/bad | page long frames |
|---|---:|---|---|---|---:|
| jsi_latin1 | 1 KB | 1.20 / 1.80 / 3.5 | 0.64 / 1.15 / 3.2 | 0/0/0 | 0 |
| jsi_latin1 | 16 KB | 1.70 / 2.40 / 21.5 | 1.12 / 1.62 / 2.5 | 0/0/0 | 0 |
| jsi_latin1 | 64 KB | 2.90 / 3.60 / 23.1 | 2.33 / 2.96 / 6.5 | 0/0/0 | 2 |
| jsi_latin1 | 256 KB | 8.00 / 8.60 / 10.5 | 7.39 / 7.95 / 9.9 | 0/0/0 | 0 |
| jsi_b64 | 1 KB | 1.30 / 2.70 / 15.8 | 0.70 / 1.52 / 11.1 | 0/0/0 | 4 |
| jsi_b64 | 16 KB | 1.30 / 1.80 / 3.7 | 0.86 / 1.27 / 3.4 | 0/0/0 | 0 |
| jsi_b64 | 64 KB | 2.20 / 3.20 / 15.3 | 1.78 / 2.38 / 14.0 | 0/0/0 | 3 |
| jsi_b64 | 256 KB | 6.80 / 8.20 / 44.4 | 6.03 / 7.07 / 43.3 | 0/0/0 | 2 |
| jsi_typed | 1 KB | 2.60 / 7.30 / 83.7 | 1.49 / 4.15 / 83.4 | 0/0/0 | 17 |
| jsi_typed | 16 KB | 5.20 / 6.10 / 8.3 | 4.61 / 5.42 / 7.6 | 0/0/0 | 0 |
| jsi_typed | 64 KB | 17.20 / 19.90 / 30.6 | 16.10 / 18.32 / 29.4 | 0/0/0 | 24 |
| jsi_typed | 256 KB | 63.80 / 68.30 / 115.9 | 61.29 / 65.67 / 105.0 | 0/0/0 | 240 |
| wml_ab | 1 KB | 0.10 / 0.20 / 0.8 | 1.42 / 2.33 / 12.5 | 0/0/0 | 0 |
| wml_ab | 16 KB | 0.10 / 0.20 / 10.5 | 1.83 / 9.83 / 107.8 | 0/0/0 | 17 |
| wml_ab | 64 KB | 0.10 / 0.20 / 1.1 | 1.46 / 2.03 / 3.3 | 0/0/0 | 0 |
| wml_ab | 256 KB | 0.30 / 0.50 / 1.9 | 1.78 / 2.63 / 16.9 | 0/0/0 | 1 |
| wmp_ab | 1 KB | 0.10 / 0.20 / 1.4 | 1.58 / 2.27 / 4.3 | 0/0/0 | 0 |
| wmp_ab | 16 KB | 0.10 / 0.30 / 0.8 | 1.74 / 7.49 / 27.5 | 0/0/0 | 0 |
| wmp_ab | 64 KB | 0.30 / 0.50 / 1.2 | 1.70 / 2.30 / 3.7 | 0/0/0 | 0 |
| wmp_ab | 256 KB | 0.40 / 0.80 / 1.3 | 2.15 / 2.77 / 5.4 | 0/0/0 | 0 |
| ws | 1 KB | 0.10 / 0.20 / 1.3 | 0.72 / 1.42 / 6.8 | 0/0/0 | 5 |
| ws | 16 KB | 0.10 / 0.20 / 0.7 | 0.77 / 1.44 / 2.2 | 0/0/0 | 1 |
| ws | 64 KB | 0.10 / 0.30 / 1.6 | 0.90 / 1.79 / 3.3 | 0/0/0 | 0 |
| ws | 256 KB | 0.10 / 0.30 / 1.4 | 2.87 / 4.14 / 10.7 | 0/0/0 | 0 |
| http_post | 1 KB | 0.50 / 0.90 / 1.6 | 2.82 / 3.86 / 13.0 | 0/0/0 | 0 |
| http_post | 16 KB | 0.60 / 1.00 / 2.0 | 3.00 / 3.80 / 5.8 | 0/0/0 | 0 |
| http_post | 64 KB | 0.70 / 1.20 / 6.0 | 3.22 / 4.02 / 24.7 | 0/0/0 | 0 |
| http_post | 256 KB | 1.00 / 1.40 / 2.7 | 3.68 / 4.51 / 6.8 | 0/0/0 | 0 |
| intercept_get | 1 KB | 0.60 / 1.20 / 7.3 | 1.76 / 2.88 / 14.9 | 0/0/0 | 3 |
| intercept_get | 16 KB | 1.40 / 1.90 / 3.8 | 2.59 / 3.44 / 6.5 | 0/0/0 | 0 |
| intercept_get | 64 KB | 3.90 / 4.90 / 8.8 | 5.15 / 6.59 / 33.4 | 0/0/0 | 10 |
| intercept_get | 256 KB | 15.60 / 19.40 / 39.9 | 39.71 / 72.94 / 106.7 | 0/110/0 | 33 |
| sab | 1 KB | unsupported | | | |
| sab | 16 KB | unsupported | | | |
| sab | 64 KB | unsupported | | | |
| sab | 256 KB | unsupported | | | |

Native to page, 1 KB reply (ms p50 / p90 / max):

| channel | one-way | request to reply | received |
|---|---|---|---|
| evaljs | 0.98 / 1.41 / 17.1 | 1.60 / 2.30 / 19.6 | 120/120 |
| proxy_ab | 0.92 / 1.33 / 2.2 | 1.60 / 2.10 / 2.9 | 120/120 |
| port_ab | 1.00 / 1.51 / 3.0 | 1.80 / 2.30 / 4.0 | 120/120 |
| ws | 0.97 / 1.41 / 2.2 | 1.60 / 2.20 / 2.9 | 120/120 |
| poll | 16.22 / 17.27 / 501.3 | 16.70 / 17.90 / 501.6 | 120/120 |

Frame alignment: vsyncs from the page rAF that made the packet to the native vsync that drew it (and to that native frame's expected presentation, API 33+):

| transport | to native frame start {vsyncs: frames} | to native expected present | repeated / skipped counters |
|---|---|---|---|
| wml_ab | 0: 202, 1: 158, 2: 1, 3: 1 | 2: 202, 3: 158, 4: 1, 5: 1 | 101 / 85 |
| wmp_ab | 1: 216, 0: 143, 2: 2, 3: 1 | 3: 215, 2: 143, 4: 2, 5: 2 | 91 / 77 |
| jsi_typed | 0: 342, 1: 19, 2: 1, 3: 1 | 2: 342, 3: 19, 4: 1, 5: 1 | 34 / 17 |
| sab | unsupported | | |

Compositing (5 s each). Native vsync interval and draw+swap in ms p50 / p90 / max; window = FrameMetrics TOTAL_DURATION:

| container / page | native interval | native missed | draw+swap | window frames, p50 / p90 | page rAF p50 / max (long) |
|---|---|---|---|---|---|
| surface / idle | 16.67 / 16.67 / 16.7 | 0/300 | 16.52 / 17.61 / 24.6 | 1, 33.77 / 33.77 | - |
| surface / hud | 16.67 / 16.67 / 16.7 | 0/301 | 16.54 / 17.63 / 20.7 | 299, 24.73 / 26.41 | 16.7 / 16.8 (0) |
| surface / hudPackets | 16.67 / 16.67 / 33.3 | 3/298 | 16.36 / 17.39 / 41.0 | 292, 17.30 / 25.14 | 16.7 / 33.4 (5) |
| texture / idle | 16.67 / 16.67 / 16.7 | 0/300 | 0.97 / 1.80 / 7.6 | 280, 17.23 / 17.77 | - |
| texture / hud | 16.67 / 16.67 / 33.3 | 1/300 | 0.95 / 1.83 / 17.5 | 295, 24.72 / 30.20 | 16.7 / 33.3 (4) |
| texture / hudPackets | 16.67 / 16.67 / 16.7 | 0/303 | 0.77 / 1.34 / 14.2 | 298, 24.48 / 27.98 | 16.7 / 33.4 (1) |

Touch: {"injectedTaps": 1, "pagePointerDowns": 1, "nativeViewTouches": 0}
