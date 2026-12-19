package com.skywright.bridgetest;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import android.view.FrameMetrics;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.TextureView;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.SharedArrayBuffer;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebMessagePortCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    static final String TAG = "BridgeTest";
    static final String ORIGIN = "https://appassets.androidplatform.net";

    final Sink sink = new Sink();
    final NativeRenderer renderer = new NativeRenderer();
    LocalServer server;
    WebView web;
    FrameLayout root, nativeHolder;
    View nativeView;
    String container = "";
    volatile JavaScriptReplyProxy replyProxy;
    WebMessagePortCompat nativePort;
    HandlerThread portThread;
    Handler portHandler, ui;
    final ExecutorService bg = Executors.newSingleThreadExecutor();
    volatile int nativeTouches, injected;
    final StringBuilder notes = new StringBuilder();

    /* SharedArrayBuffer transport. */
    SharedArrayBuffer sab;
    ByteBuffer sabBuf;
    volatile boolean sabPolling;

    /* Window frame metrics (UI thread + RenderThread of this window, which composites the WebView and a TextureView). */
    final double[] fm = new double[8192];
    volatile int fmN;
    volatile boolean fmOn;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        ui = new Handler(Looper.getMainLooper());
        server = new LocalServer(sink);
        try { server.start(); } catch (IOException e) { note("server start failed: " + e); }
        renderer.start();
        portThread = new HandlerThread("port-rx", android.os.Process.THREAD_PRIORITY_DISPLAY);
        portThread.start();
        portHandler = new Handler(portThread.getLooper());

        root = new FrameLayout(this);
        nativeHolder = new FrameLayout(this);
        root.addView(nativeHolder, new FrameLayout.LayoutParams(-1, -1));
        setContainer("surface");

        /* SharedArrayBuffer needs a cross-origin isolated page; WebView grants that per origin via the profile allowlist. */
        if (WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST)
                && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            try {
                androidx.webkit.Profile p = androidx.webkit.ProfileStore.getInstance()
                        .getOrCreateProfile(androidx.webkit.Profile.DEFAULT_PROFILE_NAME);
                p.setCrossOriginIsolatedAllowlist(Collections.singleton(ORIGIN));
                note("crossOriginIsolated allowlist set for " + ORIGIN);
            } catch (Throwable e) { note("allowlist failed: " + e); }
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        WebView.setWebContentsDebuggingEnabled(true);
        web.addJavascriptInterface(new Bridge(), "Bridge");
        setupWebMessaging();

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/web/", path -> asset("web/" + path)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("/x/pkt".equals(u.getPath())) return interceptPacket(r);
                return loader.shouldInterceptRequest(u);
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 24) {
            getWindow().addOnFrameMetricsAvailableListener((Window w, FrameMetrics m, int drop) -> {
                if (fmOn && fmN < fm.length) fm[fmN++] = m.getMetric(FrameMetrics.TOTAL_DURATION) / 1e6;
            }, new Handler(portThread.getLooper()));
        }
        web.loadUrl(ORIGIN + "/web/index.html");
    }

    void note(String s) { Log.i(TAG, s); synchronized (notes) { notes.append(s).append('\n'); } }

    WebResourceResponse asset(String path) {
        try {
            InputStream in = getAssets().open(path);
            String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript"
                    : path.endsWith(".css") ? "text/css" : "application/octet-stream";
            Map<String, String> hd = new HashMap<>();
            /* Cross-origin isolation: needed for SharedArrayBuffer and for fine performance.now() resolution. */
            hd.put("Cross-Origin-Opener-Policy", "same-origin");
            hd.put("Cross-Origin-Embedder-Policy", "require-corp");
            hd.put("Document-Isolation-Policy", "isolate-and-require-corp");
            hd.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, "utf-8", 200, "OK", hd, in);
        } catch (IOException e) {
            return null;
        }
    }

    /** Transport "intercept_get": packet base64url-encoded in the query string, caught by shouldInterceptRequest. */
    WebResourceResponse interceptPacket(WebResourceRequest r) {
        long t0 = System.nanoTime();
        String d = r.getUrl().getQueryParameter("d");
        byte[] bytes = d == null ? new byte[0] : Base64.decode(d, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        sink.record(bytes, bytes.length, t0, System.nanoTime() - t0);
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "no-store");
        hd.put("Cross-Origin-Resource-Policy", "same-origin");
        return new WebResourceResponse("text/plain", "utf-8", 200, "OK", hd,
                new java.io.ByteArrayInputStream(new byte[0]));
    }

    void setupWebMessaging() {
        boolean listener = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
        note("feature WEB_MESSAGE_LISTENER=" + listener
                + " WEB_MESSAGE_ARRAY_BUFFER=" + WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
                + " WEB_MESSAGE_SHARED_ARRAY_BUFFER=" + WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_SHARED_ARRAY_BUFFER)
                + " CREATE_WEB_MESSAGE_CHANNEL=" + WebViewFeature.isFeatureSupported(WebViewFeature.CREATE_WEB_MESSAGE_CHANNEL)
                + " POST_WEB_MESSAGE=" + WebViewFeature.isFeatureSupported(WebViewFeature.POST_WEB_MESSAGE)
                + " CROSS_ORIGIN_ISOLATED_ALLOWLIST=" + WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST));
        if (!listener) return;
        Set<String> rules = Collections.singleton(ORIGIN);
        WebViewCompat.addWebMessageListener(web, "nativeBridge", rules,
                (WebView view, WebMessageCompat msg, Uri origin, boolean main, JavaScriptReplyProxy proxy) -> {
                    long t0 = System.nanoTime();
                    replyProxy = proxy;
                    if (msg.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) {
                        byte[] bytes = msg.getArrayBuffer();
                        sink.record(bytes, bytes.length, t0, System.nanoTime() - t0);
                        return;
                    }
                    String d = msg.getData();
                    if ("hello".equals(d)) onHello(proxy);
                });
    }

    /** Page said hello over the listener: hand it a MessagePort, and a SharedArrayBuffer if supported. */
    void onHello(JavaScriptReplyProxy proxy) {
        if (nativePort == null && WebViewFeature.isFeatureSupported(WebViewFeature.CREATE_WEB_MESSAGE_CHANNEL)
                && WebViewFeature.isFeatureSupported(WebViewFeature.POST_WEB_MESSAGE)) {
            WebMessagePortCompat[] ports = WebViewCompat.createWebMessageChannel(web);
            nativePort = ports[0];
            nativePort.setWebMessageCallback(portHandler, new WebMessagePortCompat.WebMessageCallbackCompat() {
                @Override
                public void onMessage(@NonNull WebMessagePortCompat port, WebMessageCompat m) {
                    long t0 = System.nanoTime();
                    if (m != null && m.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) {
                        byte[] bytes = m.getArrayBuffer();
                        sink.record(bytes, bytes.length, t0, System.nanoTime() - t0);
                    }
                }
            });
            WebViewCompat.postWebMessage(web, new WebMessageCompat("port", new WebMessagePortCompat[]{ports[1]}), Uri.parse(ORIGIN));
        }
        if (sab == null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_SHARED_ARRAY_BUFFER)) {
            try {
                sab = SharedArrayBuffer.allocate("packets", 512 * 1024);
                sabBuf = sab.mapAndCreateByteBuffer().order(ByteOrder.LITTLE_ENDIAN);
                proxy.postMessage(sab);
                note("sab posted, size " + sab.getSize());
            } catch (Throwable e) {
                note("sab failed: " + e);
            }
        }
    }

    /**
     * SharedArrayBuffer receiver: the page writes payload at offset 16, then Atomics.store(size at [1], seq at [0]).
     * No notification exists, so a native thread polls every ~250 us and copies the payload out.
     */
    void startSabPoller() {
        if (sabBuf == null || sabPolling) return;
        sabPolling = true;
        Thread t = new Thread(() -> {
            int last = sabBuf.getInt(0);
            byte[] copy = new byte[512 * 1024];
            while (sabPolling) {
                int s = sabBuf.getInt(0);
                if (s != last) {
                    long t0 = System.nanoTime();
                    last = s;
                    int len = sabBuf.getInt(4);
                    if (len > 0 && len <= copy.length - 16) {
                        ByteBuffer d = sabBuf.duplicate().order(ByteOrder.LITTLE_ENDIAN);
                        d.position(16);
                        d.get(copy, 0, len);
                        sink.record(copy, len, t0, System.nanoTime() - t0);
                    }
                } else {
                    java.util.concurrent.locks.LockSupport.parkNanos(250_000);
                }
            }
        }, "sab-poll");
        t.setPriority(Thread.MAX_PRIORITY);
        t.start();
    }

    void setContainer(String kind) {
        if (kind.equals(container)) return;
        if (nativeView != null) {
            nativeHolder.removeView(nativeView);
            renderer.detach();
        }
        container = kind;
        View.OnTouchListener touch = (v, e) -> { if (e.getActionMasked() == MotionEvent.ACTION_DOWN) nativeTouches++; return true; };
        if (kind.equals("texture")) {
            TextureView tv = new TextureView(this);
            tv.setOpaque(true);
            tv.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
                Surface surface;
                public void onSurfaceTextureAvailable(@NonNull SurfaceTexture st, int w, int h) { surface = new Surface(st); renderer.attach(surface, w, h); }
                public void onSurfaceTextureSizeChanged(@NonNull SurfaceTexture st, int w, int h) { renderer.resize(w, h); }
                public boolean onSurfaceTextureDestroyed(@NonNull SurfaceTexture st) { renderer.detach(); if (surface != null) surface.release(); return true; }
                public void onSurfaceTextureUpdated(@NonNull SurfaceTexture st) { }
            });
            nativeView = tv;
        } else {
            SurfaceView sv = new SurfaceView(this);
            sv.getHolder().addCallback(new SurfaceHolder.Callback() {
                public void surfaceCreated(@NonNull SurfaceHolder hd) { }
                public void surfaceChanged(@NonNull SurfaceHolder hd, int f, int w, int h) { renderer.attach(hd.getSurface(), w, h); }
                public void surfaceDestroyed(@NonNull SurfaceHolder hd) { renderer.detach(); }
            });
            nativeView = sv;
        }
        nativeView.setOnTouchListener(touch);
        nativeHolder.addView(nativeView, new FrameLayout.LayoutParams(-1, -1));
    }

    void js(String code) { ui.post(() -> web.evaluateJavascript(code, null)); }

    /** 1 KB reply: int32 seq, pad, float64 native send time (ms, nanoTime clock), filler. */
    static byte[] reply(int seq, double sendMs) {
        ByteBuffer bb = ByteBuffer.allocate(1024).order(ByteOrder.LITTLE_ENDIAN);
        bb.putInt(0, seq);
        bb.putDouble(8, sendMs);
        for (int i = 16; i < 1024; i++) bb.put(i, (byte) i);
        return bb.array();
    }

    volatile String pollSlot = "";

    String deviceInfo() {
        StringBuilder sb = new StringBuilder("{");
        sb.append("\"model\":\"").append(Build.MODEL).append("\",\"manufacturer\":\"").append(Build.MANUFACTURER)
          .append("\",\"device\":\"").append(Build.DEVICE).append("\",\"sdk\":").append(Build.VERSION.SDK_INT)
          .append(",\"release\":\"").append(Build.VERSION.RELEASE).append("\",\"hardware\":\"").append(Build.HARDWARE)
          .append("\",\"fingerprint\":\"").append(Build.FINGERPRINT).append('"');
        PackageInfo p = WebViewCompat.getCurrentWebViewPackage(this);
        if (p != null) sb.append(",\"webviewPackage\":\"").append(p.packageName).append("\",\"webviewVersion\":\"").append(p.versionName).append('"');
        float hz = getWindowManager().getDefaultDisplay().getRefreshRate();
        sb.append(",\"refreshHz\":").append(hz);
        sb.append(",\"glRenderer\":\"").append(renderer.glRenderer).append("\",\"glVersion\":\"").append(renderer.glVersion).append('"');
        sb.append(",\"macHost\":\"").append(BuildConfig.MAC_HOST).append('"');
        /* Debug subset, e.g. adb shell am start -n ... --es only sab,align */
        String only = getIntent() != null ? getIntent().getStringExtra("only") : null;
        sb.append(",\"only\":\"").append(only == null ? "" : only.replaceAll("[^a-z0-9_,]", "")).append('"');
        sb.append(",\"localPort\":").append(server.port);
        sb.append(",\"features\":{");
        String[] fs = {WebViewFeature.WEB_MESSAGE_LISTENER, WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER, WebViewFeature.WEB_MESSAGE_SHARED_ARRAY_BUFFER,
                WebViewFeature.CREATE_WEB_MESSAGE_CHANNEL, WebViewFeature.POST_WEB_MESSAGE, WebViewFeature.WEB_MESSAGE_PORT_SET_MESSAGE_CALLBACK,
                WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST, WebViewFeature.VISUAL_STATE_CALLBACK};
        for (int i = 0; i < fs.length; i++) {
            if (i > 0) sb.append(',');
            sb.append('"').append(fs[i]).append("\":").append(WebViewFeature.isFeatureSupported(fs[i]));
        }
        sb.append("}}");
        return sb.toString();
    }

    final class Bridge {
        @JavascriptInterface public double nowMs() { return System.nanoTime() / 1e6; }
        @JavascriptInterface public String info() { return deviceInfo(); }
        @JavascriptInterface public int port() { return server.port; }
        @JavascriptInterface public String notes() { synchronized (notes) { return notes.toString(); } }
        @JavascriptInterface public void log(String s) { Log.i(TAG, "page: " + s); }
        @JavascriptInterface public void beginRun(String name, int size) {
            sink.begin(name, size);
            if (name.startsWith("sab")) startSabPoller();
        }
        @JavascriptInterface public String endRun() { sabPolling = false; return sink.end(); }

        /* (a) addJavascriptInterface transports: synchronous, run on the JavaBridge thread. */
        @JavascriptInterface public void sendStr(String s) {
            long t0 = System.nanoTime();
            byte[] b = s.getBytes(StandardCharsets.ISO_8859_1);
            sink.record(b, b.length, t0, System.nanoTime() - t0);
        }
        @JavascriptInterface public void sendB64(String s) {
            long t0 = System.nanoTime();
            byte[] b = Base64.decode(s, Base64.NO_WRAP);
            sink.record(b, b.length, t0, System.nanoTime() - t0);
        }
        @JavascriptInterface public void sendBytes(byte[] b) {
            long t0 = System.nanoTime();
            if (b == null) { sink.record(new byte[0], 0, t0, 0); return; }
            sink.record(b, b.length, t0, 0);
        }

        /* Native-to-page replies (1 KB). */
        @JavascriptInterface public void requestReply(String ch, int seq) {
            double sendMs = System.nanoTime() / 1e6;
            byte[] r = reply(seq, sendMs);
            switch (ch) {
                case "evaljs": {
                    String b64 = Base64.encodeToString(r, Base64.NO_WRAP);
                    ui.post(() -> web.evaluateJavascript("__rx('evaljs'," + seq + "," + sendMs + ",'" + b64 + "')", null));
                    break;
                }
                case "proxy_ab":
                    ui.post(() -> { JavaScriptReplyProxy p = replyProxy; if (p != null) p.postMessage(r); });
                    break;
                case "port_ab":
                    portHandler.post(() -> { if (nativePort != null) nativePort.postMessage(new WebMessageCompat(r)); });
                    break;
                case "ws":
                    bg.execute(() -> { try { server.sendFrame(2, r, r.length); } catch (IOException e) { Log.w(TAG, "ws reply", e); } });
                    break;
                case "poll":
                    pollSlot = seq + "," + sendMs + "," + Base64.encodeToString(r, Base64.NO_WRAP);
                    break;
                default:
            }
        }
        @JavascriptInterface public String poll() { String s = pollSlot; pollSlot = ""; return s; }

        /* Native frame log for alignment and pacing. */
        @JavascriptInterface public void beginFrames() {
            renderer.takeLog();
            fmN = 0; fmOn = true;
            renderer.logging = true;
        }
        @JavascriptInterface public String endFrames() {
            renderer.logging = false; fmOn = false;
            String log = renderer.takeLog();
            StringBuilder sb = new StringBuilder(log.substring(0, log.length() - 1));
            sb.append(",\"windowFrameMs\":[");
            int n = fmN;
            for (int i = 0; i < n; i++) { if (i > 0) sb.append(','); sb.append(Math.round(fm[i] * 1000) / 1000.0); }
            sb.append("],\"container\":\"").append(container).append("\"}");
            return sb.toString();
        }
        @JavascriptInterface public void setContainer(String kind) { ui.post(() -> MainActivity.this.setContainer(kind)); }

        /* Touch: inject a tap at the centre of the window through the normal view dispatch path. */
        @JavascriptInterface public void touchTest() {
            ui.post(() -> {
                int x = root.getWidth() / 2, y = root.getHeight() / 2;
                long t = SystemClock.uptimeMillis();
                MotionEvent d = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0);
                MotionEvent u = MotionEvent.obtain(t, t + 30, MotionEvent.ACTION_UP, x, y, 0);
                d.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
                u.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
                root.dispatchTouchEvent(d);
                root.dispatchTouchEvent(u);
                d.recycle(); u.recycle();
                injected++;
            });
        }
        @JavascriptInterface public int nativeTouches() { return nativeTouches; }

        /* Results: saved on the device and POSTed to serve.py on the Mac. */
        @JavascriptInterface public void upload(String host, String json) {
            bg.execute(() -> {
                String msg;
                try {
                    File f = new File(getExternalFilesDir(null), "results-" + System.currentTimeMillis() + ".json");
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
                    Log.i(TAG, "RESULTS_FILE " + f.getAbsolutePath());
                } catch (IOException e) { Log.w(TAG, "save", e); }
                try {
                    URL u = new URL("http://" + host + ":8940/results");
                    HttpURLConnection c = (HttpURLConnection) u.openConnection();
                    c.setConnectTimeout(5000); c.setReadTimeout(10000);
                    c.setRequestMethod("POST"); c.setDoOutput(true);
                    c.setRequestProperty("Content-Type", "application/json");
                    try (OutputStream o = c.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
                    int code = c.getResponseCode();
                    msg = code == 200 ? "ok" : "HTTP " + code;
                    c.disconnect();
                } catch (Exception e) { msg = e.toString(); }
                String m = msg.replace("\\", "/").replace("'", " ");
                Log.i(TAG, "UPLOAD " + host + " -> " + m);
                js("window.__uploaded && __uploaded('" + m + "')");
            });
        }
    }

    @Override
    protected void onDestroy() {
        sabPolling = false;
        super.onDestroy();
    }
}
