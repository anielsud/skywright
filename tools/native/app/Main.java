package com.skywright.frame;

import android.app.Activity; import android.content.*; import android.graphics.Color; import android.net.Uri; import android.os.*; import android.util.Log; import android.view.*; import android.webkit.*; import android.widget.FrameLayout;
import androidx.webkit.*;
import java.io.*; import java.net.*; import java.nio.*; import java.util.*;

/** The app's frame (../APP.md): the core's window, the page over it, see-through; who gets which touch; messages and numbers between the page and the C++ (frame.cpp). */
public class Main extends Activity {
    static { System.loadLibrary("frame"); }
    static native void start(android.content.res.AssetManager files, String dir, String materials);
    static native void window(Surface s, int w, int h); // (returns once the old one is let go)
    static native void front(boolean on);
    static native void touch(int id, int what, float x, float y, long ms);
    static native String state();
    static native void share(ByteBuffer b);
    static native int size();
    static native void swap(double[] in, double[] out);
    static native String cross(String block); // (the border, kern/border.h: a byte a character)
    static native String echo(String block, int bytes);
    static native void gone();
    static native void storeOpen(android.content.res.AssetManager files, String dir, boolean online, long limit, String hold); // (store_app.cpp)
    static native String storeNext(); static native void storeFetched(int job, int status, byte[] body);
    static native byte[] storeRead(String path); static native boolean storeHas(String path);
    static native void storeAsk(int id, String path, double urgency); static native void storeCheck(); static native void storeReport();

    static final String TAG = "SkyFrame";
    // the site's address: the page is shown at it, the files come from it. The real app's is the site's own. This test app's: what it was last started with
    // (--es site URL); with none it has a made-up address, and nothing but what is in the APK
    static String SITE, ROOT, ORIGIN, PATH; static boolean fetching;
    Root root; SurfaceView view; static Main has; WebView page; JavaScriptReplyProxy reply; static SharedArrayBuffer shared; // (static: as long as the process, as the C++ that reads it)
    final double[] out = new double[64];

    @Override public void onCreate(Bundle b) {
        super.onCreate(b); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS; getWindow().setDecorFitsSystemWindows(false);
        start(getApplicationContext().getAssets(), getFilesDir().getPath(), asset("materials.txt")); openStore(); root = new Root(); view = new SurfaceView(this); root.addView(view, new FrameLayout.LayoutParams(-1, -1)); setContentView(root);
        view.getHolder().addCallback(new SurfaceHolder.Callback() {
            public void surfaceCreated(SurfaceHolder s) { }
            public void surfaceChanged(SurfaceHolder s, int f, int w, int h) { has = Main.this; window(s.getSurface(), w, h); }
            public void surfaceDestroyed(SurfaceHolder s) { if (has == Main.this) { has = null; window(null, 0, 0); } } // (not when a newer activity's has taken its place)
        });
        openPage(); registerReceiver(test, new IntentFilter("com.skywright.frame.DO"), RECEIVER_EXPORTED);
    }
    @Override protected void onResume() { super.onResume(); front(true); storeCheck(); if (page != null) page.onResume(); }
    @Override protected void onPause() { front(false); if (page != null) page.onPause(); root.drop(); super.onPause(); }
    @Override protected void onDestroy() { unregisterReceiver(test); closePage(); super.onDestroy(); }
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) { WindowInsetsController c = getWindow().getInsetsController(); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); } }
    @Override public void onBackPressed() { say("{\"back\":1}"); } // (the game decides what it means)
    String asset(String name) { try (InputStream in = getAssets().open(name)) { return new String(in.readAllBytes()).trim(); } catch (IOException e) { return ""; } }

    // ---- the store of the site's files (store.h): C++ decides, checks and keeps; this is its network
    void openStore() {
        if (ROOT != null) return; // (once a process)
        File kept = new File(getFilesDir(), "site.txt"); String s = getIntent().getStringExtra("site");
        try { if (s != null) try (FileWriter w = new FileWriter(kept)) { w.write(s); } else if (kept.exists()) try (FileInputStream in = new FileInputStream(kept)) { s = new String(in.readAllBytes()).trim(); } else s = asset("site.txt"); } catch (IOException e) { Log.i(TAG, "site: " + e); }
        fetching = s != null && !s.isEmpty(); SITE = fetching ? s.endsWith("/") ? s : s + "/" : "https://appassets.androidplatform.net/"; Uri u = Uri.parse(SITE); ORIGIN = u.getScheme() + "://" + u.getEncodedAuthority(); PATH = u.getPath(); ROOT = ORIGIN + u.getEncodedPath();
        storeOpen(getApplicationContext().getAssets(), getFilesDir().getPath() + "/site", fetching, getIntent().getLongExtra("limit", 0), Objects.toString(getIntent().getStringExtra("hold"), ""));
        if (fetching) for (int i = 0; i < 3; i++) { Thread t = new Thread(Main::fetch, "fetch" + i); t.setDaemon(true); t.start(); }
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() { @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return served(r); } });
    }
    static void fetch() {
        for (;;) {
            String[] f = storeNext().split("\t", 3); int job = Integer.parseInt(f[0]), status = 0; long most = Long.parseLong(f[1]); byte[] body = new byte[0]; HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(SITE + f[2]).openConnection(); c.setUseCaches(false); c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setRequestProperty("Cache-Control", "no-cache"); status = c.getResponseCode();
                if (status == 200) try (InputStream in = c.getInputStream()) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[1 << 16]; for (int n; o.size() <= most && (n = in.read(b)) > 0;) o.write(b, 0, n); if (o.size() <= most) body = o.toByteArray(); else status = 0; }
            } catch (Exception | OutOfMemoryError e) { status = 0; Log.i(TAG, "fetch " + f[2] + ": " + e); }
            if (c != null) c.disconnect(); storeFetched(job, status, body);
        }
    }
    // the site's own address, answered from the store. null: the network's (a file the set doesn't name: the music, say)
    static WebResourceResponse served(WebResourceRequest r) {
        Uri u = r.getUrl(); if (u.toString().equals(ORIGIN + "/favicon.ico") && !ROOT.equals(ORIGIN + "/")) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(), new ByteArrayInputStream(new byte[0])); // (the web view asks for this of its own accord, outside the site's folder)
        if (!u.toString().startsWith(ROOT)) return null; String p = u.getPath().substring(PATH.length()); if (p.isEmpty() || p.endsWith("/")) p += "index.html";
        final String path = p; String type = type(path); Map<String, String> h = Map.of("Document-Isolation-Policy", "isolate-and-require-corp", "Cache-Control", "no-store");
        // (no service worker here: it would be a second cache that disagrees. No manifest for the page: it would download what the app keeps a second time, src/predownload.js)
        boolean no = path.equals("sw.js") || path.equals("assets/manifest.json"), has = !no && storeHas(path);
        if (!has && !no && fetching) return null;
        if (!has) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", h, new ByteArrayInputStream(new byte[0]));
        return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", h, new InputStream() { // (read when the web view wants it: one that has to be fetched doesn't hold up the others)
            InputStream in;
            InputStream in() throws IOException { if (in == null) { byte[] b = storeRead(path); if (b == null) throw new IOException("not had: " + path); in = new ByteArrayInputStream(b); } return in; }
            @Override public int read() throws IOException { return in().read(); }
            @Override public int read(byte[] b, int at, int n) throws IOException { return in().read(b, at, n); }
            @Override public int available() throws IOException { return in().available(); }
        });
    }
    static String type(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1);
        return switch (e) { case "html" -> "text/html"; case "js", "mjs" -> "text/javascript"; case "css" -> "text/css"; case "json" -> "application/json"; case "webmanifest" -> "application/manifest+json"; case "wasm" -> "application/wasm"; case "svg" -> "image/svg+xml"; case "png" -> "image/png"; case "jpg", "jpeg" -> "image/jpeg"; case "webp" -> "image/webp"; case "ogg" -> "audio/ogg"; case "mp3" -> "audio/mpeg"; default -> "application/octet-stream"; };
    }

    // ---- the page
    void openPage() {
        WebView w = page = new WebView(this); w.setBackgroundColor(Color.TRANSPARENT); WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setSupportZoom(false); w.setOverScrollMode(View.OVER_SCROLL_NEVER); w.setVerticalScrollBarEnabled(false); w.setHorizontalScrollBarEnabled(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST) && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.getProfile(w).setCrossOriginIsolatedAllowlist(Set.of(ORIGIN)); // (only an isolated page may have shared memory)
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return served(r); }
            // the page is the site's own address and nothing else (the bridge is its alone): anything else opens in the browser
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); if (u.toString().startsWith(ROOT)) return false;
                if (r.isForMainFrame() && ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) { Log.i(TAG, "outside " + u); try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { Log.i(TAG, "no browser"); } }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { Log.i(TAG, "page gone, crashed " + d.didCrash()); if (v == page) { closePage(); openPage(); } return true; } // (the picture stays; without this the app would go too)
        });
        w.setWebChromeClient(new WebChromeClient() { @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i(TAG, "page: " + m.message()); return true; } });
        w.addJavascriptInterface(new Copied(), "copied"); // (the numbers, where they can't be shared; and which touches are the page's)
        WebViewCompat.addWebMessageListener(w, "app", Set.of(ORIGIN), (v, m, from, main, back) -> { if (!main || v != page) return; reply = back; if (m.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) back.postMessage(m.getArrayBuffer()); else said(m.getData()); });
        root.addView(w, new FrameLayout.LayoutParams(-1, -1)); w.loadUrl(ROOT + "index.html");
    }
    void closePage() { WebView w = page; if (w != null) gone(); page = null; reply = null; root.mine = new float[0]; root.drop(); if (w != null) { root.removeView(w); w.destroy(); } }
    void say(String s) { if (reply != null) reply.postMessage(s); }
    void said(String s) {
        if (s.equals("hello")) { // a page has started: its numbers
            boolean can = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_SHARED_ARRAY_BUFFER);
            try { if (can && shared == null) { shared = SharedArrayBuffer.allocate("numbers", size()); share(shared.mapAndCreateByteBuffer()); } if (shared != null) { reply.postMessage(shared); return; } } catch (Exception e) { Log.i(TAG, "not shared: " + e); }
            say("{\"copy\":1}");
        } else if (s.equals("unshared")) { share(null); shared = null; } // (the page isn't isolated after all, and never got it)
        else Log.i(TAG, "said " + s);
    }
    class Copied {
        @JavascriptInterface public String swap(double[] in) { synchronized (out) { Main.swap(in, out); StringBuilder b = new StringBuilder(400); for (double v : out) b.append(v == 0 ? "0" : Double.toString(v)).append(','); return b.toString(); } }
        @JavascriptInterface public void mine(double[] r) { float[] f = new float[r.length]; for (int i = 0; i < f.length; i++) f[i] = (float) r[i]; root.mine = f; } // (left, top, right, bottom each, in the window's pixels)
        @JavascriptInterface public String cross(String block) { return Main.cross(block); } // (src/linkApp.js)
        @JavascriptInterface public String echo(String block, int bytes) { return Main.echo(block, bytes); } // (what a crossing of that size costs)
        @JavascriptInterface public int nothing() { return 0; }
    }

    // ---- touches: a finger is the page's or the C++'s for as long as it's down, by where it came down; two fingers can be one each
    class Root extends FrameLayout {
        volatile float[] mine = new float[0]; int its = 0; long since; // (its: the page's fingers, a bit an id)
        Root() { super(Main.this); setBackgroundColor(Color.TRANSPARENT); }
        boolean pages(float x, float y) { float[] m = mine; for (int i = 0; i + 3 < m.length; i += 4) if (x >= m[i] && x < m[i + 2] && y >= m[i + 1] && y < m[i + 3]) return true; return false; }
        void drop() { its = 0; Main.touch(-1, 3, 0, 0, SystemClock.uptimeMillis()); } // (-1: all of them)
        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            int a = e.getActionMasked(), k = e.getActionIndex(), id = e.getPointerId(k), n = e.getPointerCount(); if (a == MotionEvent.ACTION_DOWN) its = 0;
            boolean down = a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_POINTER_DOWN, up = a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_POINTER_UP;
            if (down && page != null && pages(e.getX(k), e.getY(k))) { if (its == 0) since = e.getEventTime(); its |= 1 << id; }
            boolean itsOwn = (its >> id & 1) != 0;
            if (a == MotionEvent.ACTION_CANCEL) Main.touch(-1, 3, 0, 0, e.getEventTime());
            else if ((down || up) && !itsOwn) Main.touch(id, down ? 0 : 2, e.getX(k), e.getY(k), e.getEventTime());
            else if (a == MotionEvent.ACTION_MOVE) for (int i = 0; i < n; i++) if ((its >> e.getPointerId(i) & 1) == 0) { for (int q = 0; q < e.getHistorySize(); q++) Main.touch(e.getPointerId(i), 1, e.getHistoricalX(i, q), e.getHistoricalY(i, q), e.getHistoricalEventTime(q)); Main.touch(e.getPointerId(i), 1, e.getX(i), e.getY(i), e.getEventTime()); }
            if (its != 0 && page != null) toPage(e, a, k, itsOwn, down, up); if (up) its &= ~(1 << id); if (a == MotionEvent.ACTION_CANCEL) its = 0; return true;
        }
        /** The same event with only the page's fingers in it, as if there were no others */
        void toPage(MotionEvent e, int a, int k, boolean itsOwn, boolean down, boolean up) {
            int m = Integer.bitCount(its), at = 0, act = a; MotionEvent.PointerProperties[] p = new MotionEvent.PointerProperties[m]; int[] from = new int[m];
            for (int i = 0, j = 0; i < e.getPointerCount(); i++) if ((its >> e.getPointerId(i) & 1) != 0) { if (i == k) at = j; from[j] = i; e.getPointerProperties(i, p[j++] = new MotionEvent.PointerProperties()); }
            if (down || up) { if (!itsOwn) return; act = m == 1 ? down ? MotionEvent.ACTION_DOWN : MotionEvent.ACTION_UP : (down ? MotionEvent.ACTION_POINTER_DOWN : MotionEvent.ACTION_POINTER_UP) | at << MotionEvent.ACTION_POINTER_INDEX_SHIFT; }
            MotionEvent.PointerCoords[] c = new MotionEvent.PointerCoords[m]; int H = act == MotionEvent.ACTION_MOVE ? e.getHistorySize() : 0; MotionEvent o = null;
            for (int q = 0; q <= H; q++) { for (int j = 0; j < m; j++) { c[j] = new MotionEvent.PointerCoords(); if (q < H) e.getHistoricalPointerCoords(from[j], q, c[j]); else e.getPointerCoords(from[j], c[j]); } long t = q < H ? e.getHistoricalEventTime(q) : e.getEventTime();
                if (o == null) o = MotionEvent.obtain(since, t, act, m, p, c, e.getMetaState(), 0, e.getXPrecision(), e.getYPrecision(), e.getDeviceId(), e.getEdgeFlags(), e.getSource(), e.getFlags()); else o.addBatch(t, c, e.getMetaState()); }
            page.dispatchTouchEvent(o); o.recycle();
        }
    }

    // ---- for the test (test.py): am broadcast -a com.skywright.frame.DO --es do WHAT
    final BroadcastReceiver test = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) {
        String d = i.getStringExtra("do");
        if (d.equals("state")) Log.i(TAG, "state " + i.getStringExtra("n") + " " + state());
        else if (d.equals("crash")) page.loadUrl("chrome://crash");
        else if (d.equals("finish")) finish();
        else if (d.equals("fingers")) fingers();
        else if (d.equals("ask")) storeAsk(i.getIntExtra("id", 0), i.getStringExtra("path"), i.getFloatExtra("urgency", 0));
        else if (d.equals("store")) storeReport();
        else if (d.equals("hide")) { view.setVisibility(View.GONE); root.postDelayed(() -> view.setVisibility(View.VISIBLE), 1500); }
        else { String x = i.getStringExtra("a"); say("{\"do\":\"" + d + "\"" + (x == null ? "" : ",\"a\":" + org.json.JSONObject.quote(x)) + "}"); }
    } };
    /** One finger on the page's button, another off it: down, down, both move, up, up */
    void fingers() {
        float[] m = root.mine; if (m.length < 4) return; float bx = (m[0] + m[2]) / 2, by = (m[1] + m[3]) / 2, x = root.getWidth() * 0.7f, y = root.getHeight() * 0.6f; long t = SystemClock.uptimeMillis();
        MotionEvent.PointerProperties[] p = { new MotionEvent.PointerProperties(), new MotionEvent.PointerProperties() }; for (int i = 0; i < 2; i++) { p[i].id = i; p[i].toolType = MotionEvent.TOOL_TYPE_FINGER; }
        MotionEvent.PointerCoords[] c = { new MotionEvent.PointerCoords(), new MotionEvent.PointerCoords() }; for (MotionEvent.PointerCoords q : c) { q.pressure = 1; q.size = 1; } c[0].x = bx; c[0].y = by; c[1].x = x; c[1].y = y; int ONE = 1 << MotionEvent.ACTION_POINTER_INDEX_SHIFT;
        int[][] steps = { { 0, 1 }, { 5 | ONE, 2 }, { 2, 2 }, { 2, 2 }, { 6 | ONE, 2 }, { 1, 1 } }; int k = 0;
        for (int[] s : steps) { if (s[0] == 2) { c[0].x += 3; c[1].x += 20; } MotionEvent e = MotionEvent.obtain(t, t + 16 * k++, s[0], s[1], p, c, 0, 0, 1, 1, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0); root.dispatchTouchEvent(e); e.recycle(); }
    }
}
