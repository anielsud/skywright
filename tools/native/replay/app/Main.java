package com.skywright.replay;

import android.app.Activity; import android.graphics.Bitmap; import android.graphics.Color; import android.opengl.*; import android.os.*; import android.view.*; import android.webkit.*; import android.widget.*;
import java.io.*; import java.net.*; import java.nio.charset.StandardCharsets; import java.util.concurrent.*;

/** Fetches the recordings from the Mac, has the system's web view play each (browser), then plays each itself twice (the second finds its shaders kept) and sends back the numbers (../README.md). */
public class Main extends Activity {
    static { System.loadLibrary("replay"); }
    static native String play(Surface s, String path, int w, int h);
    static native void close();
    final ExecutorService core = Executors.newSingleThreadExecutor(); // (Filament's engine belongs to the thread that made it)
    TextView say; FrameLayout root; String host;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b); getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK); say = new TextView(this); say.setTextColor(Color.WHITE); say.setTextSize(22); say.setPadding(40, 40, 40, 40); say.setBackgroundColor(0x80000000);
        root.addView(say, new FrameLayout.LayoutParams(-2, -2)); setContentView(root); String h = getIntent().getStringExtra("host"); host = "http://" + (h != null ? h : read("host.txt"));
        new Thread(this::all).start();
    }
    String read(String asset) { try (InputStream in = getAssets().open(asset)) { return new String(in.readAllBytes()).trim(); } catch (IOException e) { return ""; } }
    void tell(String s) { runOnUiThread(() -> say.setText(s)); }
    void all() {
        try {
            String[] T = new String(new URL(host + "/tests.txt").openStream().readAllBytes()).trim().split("\n");
            for (String t : T) { String[] f = t.split(" "); fetch(f[0]); }
            tell(""); if (!getIntent().getBooleanExtra("native", false)) browser(); // (--ez native true: the app's own turns only)
            for (int go = 1; go <= 2; go++) for (String t : T) { String[] f = t.split(" "); int w = Integer.parseInt(f[1]), h = Integer.parseInt(f[2]); tell(f[0] + ", " + go + " of 2"); one(f[0], w, h, go); }
            tell("DONE. Thank you! You can delete this app now."); for (String t : T) new File(getCacheDir(), t.split(" ")[0]).delete();
        } catch (Throwable e) { tell("Failed: " + e); try { post("/failed", e.toString().getBytes()); } catch (IOException x) { } }
    }
    /** Whether a window here can have 4 samples a pixel (as Filament asks, PlatformEGL.cpp); where not, the browser's turn goes without too */
    static boolean smooth() {
        EGLDisplay d = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY); int[] n = new int[2]; EGL14.eglInitialize(d, n, 0, n, 1); EGLConfig[] c = new EGLConfig[1];
        return EGL14.eglChooseConfig(d, new int[] { EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT | EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_DEPTH_SIZE, 24, EGL14.EGL_SAMPLE_BUFFERS, 1, EGL14.EGL_SAMPLES, 4, EGL14.EGL_NONE }, 0, c, 0, 1, n, 0) && n[0] > 0;
    }
    /** The browser's turn: the page (../play.html) in the system's web view, till its title says it has done */
    void browser() throws Exception {
        CountDownLatch done = new CountDownLatch(1), gone = new CountDownLatch(1); WebView[] v = new WebView[1];
        runOnUiThread(() -> { WebView w = v[0] = new WebView(this); w.getSettings().setJavaScriptEnabled(true); w.setWebViewClient(new WebViewClient()); w.setWebChromeClient(new WebChromeClient() { @Override public void onReceivedTitle(WebView x, String t) { if ("DONE".equals(t)) done.countDown(); } });
            root.addView(w, 0, new FrameLayout.LayoutParams(-1, -1)); w.loadUrl(host + (smooth() ? "/#go" : "/#go-plain")); });
        done.await(); runOnUiThread(() -> { root.removeView(v[0]); v[0].destroy(); gone.countDown(); }); gone.await(); Thread.sleep(10000);
    }
    void fetch(String name) throws IOException {
        File f = new File(getCacheDir(), name); HttpURLConnection c = (HttpURLConnection) new URL(host + "/" + name).openConnection(); long n = c.getContentLengthLong(), at = 0; if (f.length() == n) { c.disconnect(); return; }
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) { byte[] b = new byte[1 << 18]; int k, last = -1; while ((k = in.read(b)) > 0) { out.write(b, 0, k); at += k; int p = (int) (at * 100 / n); if (p != last) tell("Fetching " + name + ": " + (last = p) + "%"); } }
    }
    void one(String name, int w, int h, int go) throws Exception {
        if (go == 1) new File(getCacheDir(), name + ".shaders").delete(); Thread.sleep(go == 1 ? 3000 : 15000); CountDownLatch made = new CountDownLatch(1); SurfaceView[] v = new SurfaceView[1];
        runOnUiThread(() -> { v[0] = new SurfaceView(this); v[0].getHolder().setFixedSize(w, h); v[0].getHolder().addCallback(new SurfaceHolder.Callback() {
            public void surfaceCreated(SurfaceHolder s) { } public void surfaceDestroyed(SurfaceHolder s) { } public void surfaceChanged(SurfaceHolder s, int f, int a, int b) { made.countDown(); } }); root.addView(v[0], 0, new FrameLayout.LayoutParams(-1, -1)); });
        made.await(); String r = core.submit(() -> play(v[0].getHolder().getSurface(), new File(getCacheDir(), name).getPath(), w, h)).get();
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); CountDownLatch got = new CountDownLatch(1); PixelCopy.request(v[0], b, x -> got.countDown(), new Handler(Looper.getMainLooper())); got.await();
        ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 90, o); String q = "?by=app&name=" + name + "&go=" + go; post("/picture" + q, o.toByteArray()); post("/result" + q, r.getBytes(StandardCharsets.UTF_8));
        core.submit(Main::close).get(); CountDownLatch gone = new CountDownLatch(1); runOnUiThread(() -> { root.removeView(v[0]); gone.countDown(); }); gone.await();
    }
    void post(String path, byte[] b) throws IOException { for (int k = 0; ; k++) try { send(path, b); return; } catch (IOException e) { if (k == 20) throw e; SystemClock.sleep(3000); } } // (a minute for the network to come back)
    void send(String path, byte[] b) throws IOException { HttpURLConnection c = (HttpURLConnection) new URL(host + path).openConnection(); c.setDoOutput(true); c.setRequestMethod("POST"); c.setFixedLengthStreamingMode(b.length); try (OutputStream o = c.getOutputStream()) { o.write(b); } c.getResponseCode(); }
}
