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
    static native int lost(); static native boolean lose(int how); // (Graphics.java)
    static native void share(ByteBuffer b);
    static native int size();
    static native void swap(double[] in, double[] out);
    static native String cross(String block); // (the border, kern/border.h: a byte a character)
    static native String echo(String block, int bytes);
    static native String drawn(double id); // (pictures.cpp)
    static native boolean whole(); // (game.cpp gameWhole)
    static native int shaders(); // (frame.cpp gameShaders)
    static native void soundOpen(String names); static native void sound(double[] m); static native boolean soundReady(); static native String soundSays(); // (speakerHost.cpp)
    static native void gone();
    static native void storeOpen(android.content.res.AssetManager files, String dir, boolean online, long limit, String hold); // (store_app.cpp)
    static native String storeNext(); static native void storeFetched(int job, int status, byte[] body);
    static native byte[] storeRead(String path); static native boolean storeHas(String path);
    static native void storeAsk(int id, String path, double urgency); static native void storeCheck(); static native void storeGot(int job, int n); static native void storeReport();
    static native void place(String id, int tier); // (the test's)

    static final String TAG = "SkyFrame";
    // the site's address: the page is shown at it, the files come from it (Cfg: the real app's is the site's own; the test app's is what it was last
    // started with, and with none it has a made-up address and nothing but what is in the APK)
    static String SITE, ROOT, ORIGIN, PATH; static boolean fetching;
    boolean booted; int boots; // (the page: the start page has run, Saves.java; times it was asked again)
    Root root; SurfaceView view; static Main has; WebView page; JavaScriptReplyProxy reply; static SharedArrayBuffer shared; static String startPage; // (static: as long as the process, as the C++ that reads it)
    final double[] out = new double[64];

    @Override public void onCreate(Bundle b) {
        super.onCreate(b); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS; getWindow().setDecorFitsSystemWindows(false);
        start(getApplicationContext().getAssets(), getFilesDir().getPath(), asset("materials.txt")); openStore(); root = new Root(); setContentView(root);
        if (Cfg.GAME) { view = new SurfaceView(this); root.addView(view, new FrameLayout.LayoutParams(-1, -1)); view.getHolder().addCallback(new SurfaceHolder.Callback() {
            public void surfaceCreated(SurfaceHolder s) { }
            public void surfaceChanged(SurfaceHolder s, int f, int w, int h) { has = Main.this; window(s.getSurface(), w, h); }
            public void surfaceDestroyed(SurfaceHolder s) { if (has == Main.this) { has = null; window(null, 0, 0); } } // (not when a newer activity's has taken its place)
        }); }
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        openPage(); Cfg.opened(this); Rec.open(this); Graphics.watch(this);
    }
    @Override protected void onResume() { super.onResume(); front(true); storeCheck(); if (page != null) page.onResume(); Update.tick(this, Cfg.updates(this)); }
    @Override protected void onPause() { front(false); Saves.copy(this); if (page != null) page.onPause(); root.drop(); super.onPause(); }
    @Override protected void onStart() { super.onStart(); Update.shown = true; }
    @Override protected void onStop() { Update.shown = false; super.onStop(); }
    @Override protected void onDestroy() { Cfg.closed(this); closePage(); super.onDestroy(); }
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) { WindowInsetsController c = getWindow().getInsetsController(); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); } }
    void back() { // (the game decides what it means. By a callback: from Android 16 onBackPressed is never called, and an app without one is closed)
        if (reply != null) say("{\"back\":1}"); else if (page != null) page.evaluateJavascript("window.skywrightBack && window.skywrightBack()", null);
    }
    String asset(String name) { try (InputStream in = getAssets().open(name)) { return new String(in.readAllBytes()).trim(); } catch (IOException e) { return ""; } }

    // ---- the store of the site's files (store.h): C++ decides, checks and keeps; this is its network
    void openStore() {
        if (ROOT != null) return; // (once a process)
        String s = Cfg.site(this); fetching = !s.isEmpty(); SITE = fetching ? s.endsWith("/") ? s : s + "/" : "https://appassets.androidplatform.net/"; Uri u = Uri.parse(SITE); ORIGIN = u.getScheme() + "://" + u.getEncodedAuthority(); PATH = u.getPath(); ROOT = ORIGIN + u.getEncodedPath();
        startPage = asset("boot.html").replace("/*ENTRIES*/", Saves.ENTRIES);
        storeOpen(getApplicationContext().getAssets(), getFilesDir().getPath() + "/site", fetching, Cfg.limit(this), Cfg.hold(this));
        if (fetching) for (int i = 0; i < 3; i++) { Thread t = new Thread(Main::fetch, "fetch" + i); t.setDaemon(true); t.start(); }
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() { @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return served(r); } });
    }
    static void fetch() {
        for (;;) {
            String[] f = storeNext().split("\t", 3); int job = Integer.parseInt(f[0]), status = 0; long most = Long.parseLong(f[1]); byte[] body = new byte[0]; HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(SITE + f[2]).openConnection(); c.setUseCaches(false); c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setRequestProperty("Cache-Control", "no-cache"); status = c.getResponseCode();
                if (status == 200) try (InputStream in = c.getInputStream()) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[1 << 16]; for (int n, told = 0; o.size() <= most && (n = in.read(b)) > 0;) { o.write(b, 0, n); if (o.size() - told > 1 << 18) storeGot(job, told = o.size()); } if (o.size() <= most) body = o.toByteArray(); else status = 0; }
            } catch (Exception | OutOfMemoryError e) { status = 0; Log.i(TAG, "fetch " + f[2] + ": " + e); }
            if (c != null) c.disconnect(); storeFetched(job, status, body);
        }
    }
    // the site's own address, answered from the store. null: the network's (a file the set doesn't name: the music, say)
    static WebResourceResponse served(WebResourceRequest r) {
        Uri u = r.getUrl(); if (u.toString().equals(ORIGIN + "/favicon.ico") && !ROOT.equals(ORIGIN + "/")) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(), new ByteArrayInputStream(new byte[0])); // (the web view asks for this of its own accord, outside the site's folder)
        if (!Cfg.PLAYERS && u.getHost() != null && u.getHost().endsWith("posthog.com")) { Log.i(TAG, "kept back " + u); return new WebResourceResponse("text/plain", "utf-8", 403, "Not from here", Map.of(), new ByteArrayInputStream(new byte[0])); } // (the statistics are the players': the page doesn't send any from here, src/analytics.js, and could not)
        if (!u.toString().startsWith(ROOT)) return null; String p = u.getPath().substring(PATH.length()); if (p.isEmpty() || p.endsWith("/")) p += "index.html";
        if (p.equals(Saves.BOOT)) return new WebResourceResponse("text/html", "utf-8", 200, "OK", Map.of("Document-Isolation-Policy", "isolate-and-require-corp", "Cache-Control", "no-store"), new ByteArrayInputStream(startPage.getBytes())); // (the app's own, not the site's)
        final String path = p; String type = type(path); Map<String, String> h = Map.of("Document-Isolation-Policy", "isolate-and-require-corp", "Cache-Control", "no-store");
        // (no service worker here: it would be a second cache that disagrees. No manifest for the page: it would download what the app keeps a second time, src/predownload.js)
        boolean no = path.equals("sw.js") || path.equals("assets/manifest.json"), has = !no && storeHas(path);
        if (!has && !no && fetching) return null;
        if (!has) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", h, new ByteArrayInputStream(new byte[0]));
        return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", h, new InputStream() { // (read when the web view wants it: one that has to be fetched doesn't hold up the others)
            InputStream in;
            InputStream in() throws IOException { if (in == null) { byte[] b = storeRead(path); if (b == null) throw new IOException("not had: " + path); if (Cfg.GAME && path.equals("index.html")) b = unloaded(b); in = new ByteArrayInputStream(b); } return in; }
            @Override public int read() throws IOException { return in().read(); }
            @Override public int read(byte[] b, int at, int n) throws IOException { return in().read(b, at, n); }
            @Override public int available() throws IOException { return in().available(); }
        });
    }
    // the game's page without the models it would have fetched ahead: the game here has its own, and nothing on the page opens them
    static byte[] unloaded(byte[] page) { return new String(page, java.nio.charset.StandardCharsets.UTF_8).replaceAll("<link rel=\"preload\" href=\"assets/models/[^>]*>\\s*", "").getBytes(java.nio.charset.StandardCharsets.UTF_8); }
    static String type(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1);
        return switch (e) { case "html" -> "text/html"; case "js", "mjs" -> "text/javascript"; case "css" -> "text/css"; case "json" -> "application/json"; case "webmanifest" -> "application/manifest+json"; case "wasm" -> "application/wasm"; case "svg" -> "image/svg+xml"; case "png" -> "image/png"; case "jpg", "jpeg" -> "image/jpeg"; case "webp" -> "image/webp"; case "ogg" -> "audio/ogg"; case "mp3" -> "audio/mpeg"; default -> "application/octet-stream"; };
    }

    // ---- the page
    void openPage() {
        WebView w = page = new WebView(this); w.setBackgroundColor(Color.TRANSPARENT); WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setSupportZoom(false); s.setUserAgentString(s.getUserAgentString() + (Cfg.PLAYERS ? " SkywrightApp/android" : " SkywrightApp/test")); WebView.setWebContentsDebuggingEnabled(true); /* (chrome://inspect over USB, as the web shell) */ if (!Cfg.GAME) w.setBackgroundColor(0xff14181d); w.setOverScrollMode(View.OVER_SCROLL_NEVER); w.setVerticalScrollBarEnabled(false); w.setHorizontalScrollBarEnabled(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST) && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.getProfile(w).setCrossOriginIsolatedAllowlist(Set.of(ORIGIN)); // (only an isolated page may have shared memory)
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return served(r); }
            // the page is the site's own address and nothing else (the bridge is its alone): anything else opens in the browser
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); if (u.toString().startsWith(ROOT)) return false;
                if (r.isForMainFrame() && ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) { Log.i(TAG, "outside " + u); try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { Log.i(TAG, "no browser"); } }
                return true;
            }
            @Override public void onPageFinished(WebView v, String url) { if (v == page && !booted && !url.contains(Saves.BOOT) && boots++ < 3) { Log.i(TAG, "the old worker answered for the start page: again"); v.loadUrl(ROOT + Saves.BOOT); } }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { Log.i(TAG, "page gone, crashed " + d.didCrash()); if (v == page) { closePage(); openPage(); } return true; } // (the picture stays; without this the app would go too)
        });
        w.setWebChromeClient(new WebChromeClient() { @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i(TAG, "page: " + m.message()); return true; } });
        if (Cfg.GAME) w.addJavascriptInterface(new Copied(), "copied"); // (the numbers, where they can't be shared; and which touches are the page's)
        WebViewCompat.addWebMessageListener(w, "app", Set.of(ORIGIN), (v, m, from, main, back) -> { if (!main || v != page) return; reply = back; if (m.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) back.postMessage(m.getArrayBuffer()); else if (m.getData() != null) said(m.getData()); });
        Saves.listen(this, w); root.addView(w, new FrameLayout.LayoutParams(-1, -1)); booted = false; boots = 0; w.loadUrl(ROOT + Saves.BOOT);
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
        @JavascriptInterface public String swap(double[] in) { if (in == null) return ""; synchronized (out) { Main.swap(in, out); StringBuilder b = new StringBuilder(400); for (double v : out) b.append(v == 0 ? "0" : Double.toString(v)).append(','); return b.toString(); } }
        @JavascriptInterface public void mine(double[] r) { if (r == null) return; float[] f = new float[Math.min(r.length, 1024)]; for (int i = 0; i < f.length; i++) f[i] = (float) r[i]; root.mine = f; } // (left, top, right, bottom each, in the window's pixels)
        @JavascriptInterface public String cross(String block) { return block == null ? "" : Main.cross(block); } // (src/linkApp.js)
        @JavascriptInterface public String echo(String block, int bytes) { return block == null ? "" : Main.echo(block, bytes); } // (what a crossing of that size costs)
        // the sound (speakerHost.cpp), where the C++ runs the game: what the page has to say to it (src/audio.js Native)
        @JavascriptInterface public void soundOpen(String names) { if (names != null) Main.soundOpen(names); }
        @JavascriptInterface public void sound(double[] m) { if (m != null) Main.sound(m); }
        @JavascriptInterface public boolean soundReady() { return Main.soundReady(); }
        @JavascriptInterface public String soundSays() { return Main.soundSays(); }
        @JavascriptInterface public boolean whole() { return Main.whole(); } // (the hangar's drawn: src/linkApp.js painted)
        @JavascriptInterface public int shaders() { return Main.shaders(); } // (how many drawing programs there are: the splash's bar, src/linkApp.js hallUp)
        @JavascriptInterface public String drawn(double id) { return Main.drawn(id); } // (a vehicle's picture: pictures.cpp)
        // what the game shows now, w wide, for the page's report: a JPEG as an address, or "" (the web view's own thread waits for it, a second at most)
        @JavascriptInterface public String shot(int w, int quality) {
            if (view == null || view.getWidth() <= 0 || !view.getHolder().getSurface().isValid()) return ""; w = Math.max(16, Math.min(w, 1920)); android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(w, Math.max(1, Math.round((float) w * view.getHeight() / view.getWidth())), android.graphics.Bitmap.Config.ARGB_8888);
            HandlerThread t = new HandlerThread("shot"); t.start();
            try {
                final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1); final int[] got = { -1 }; PixelCopy.request(view, b, r -> { got[0] = r; done.countDown(); }, new Handler(t.getLooper()));
                if (!done.await(1, java.util.concurrent.TimeUnit.SECONDS) || got[0] != PixelCopy.SUCCESS) return ""; ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(android.graphics.Bitmap.CompressFormat.JPEG, quality, o); return "data:image/jpeg;base64," + android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
            } catch (Exception e) { Log.i(TAG, "no picture of it: " + e); return ""; } finally { t.quitSafely(); }
        }
        @JavascriptInterface public boolean report(String s) { return s != null && Rec.report(Main.this, s); } // (a problem reported, kept for the recorder's computer; false in the real app: the page sends it itself)
        // a newer app (Update.java; src/page/appUpdate.js). update: "", "looking", "fetching", "ready", or "later" (they said no a while ago); must: look now, whenever the last look was
        @JavascriptInterface public String update(boolean must) { Context c = getApplicationContext(); Update.look(c, Cfg.updates(Main.this), must); return !must && Update.now.equals("ready") && !Update.may() ? "later" : Update.now; }
        @JavascriptInterface public boolean install() { return Update.ask(getApplicationContext()); }
        @JavascriptInterface public void left() { Update.left(getApplicationContext()); }
        @JavascriptInterface public boolean lose(int how) { return Main.lose(how); } // (a test's; does nothing in a player's app)
        @JavascriptInterface public int nothing() { return 0; }
    }

    // ---- touches: a finger is the page's or the C++'s for as long as it's down, by where it came down; two fingers can be one each
    class Root extends FrameLayout {
        volatile float[] mine = new float[0]; int its = 0; long since; // (its: the page's fingers, a bit an id)
        Root() { super(Main.this); setBackgroundColor(Color.TRANSPARENT); }
        boolean pages(float x, float y) { float[] m = mine; for (int i = 0; i + 3 < m.length; i += 4) if (x >= m[i] && x < m[i + 2] && y >= m[i + 1] && y < m[i + 3]) return true; return false; }
        void drop() { its = 0; Main.touch(-1, 3, 0, 0, SystemClock.uptimeMillis()); } // (-1: all of them)
        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            if (!Cfg.GAME) return super.dispatchTouchEvent(e); // (every touch is the page's)
            int a = e.getActionMasked(), k = e.getActionIndex(), id = e.getPointerId(k), n = e.getPointerCount(); if (a == MotionEvent.ACTION_DOWN) its = 0;
            boolean down = a == MotionEvent.ACTION_DOWN || a == MotionEvent.ACTION_POINTER_DOWN, up = a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_POINTER_UP;
            if (down && Rec.hit(e.getX(k), e.getY(k))) return true; // (the copy to try alone has it)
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
}
