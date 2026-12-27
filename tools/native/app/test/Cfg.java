package com.skywright.frame;

import android.content.*; import android.os.SystemClock; import android.util.Log; import android.view.*;
import java.io.*; import java.util.*;

/** The test app's switches (the real app has none of them: real/Cfg.java): where the site and the releases are, limits for the store, and what test.py asks it to do */
final class Cfg {
    static final String REPORT = ""; // (no recorder: Rec.java)
    static final boolean GAME = true, PLAYERS = false; // (PLAYERS: a player's app: its statistics are sent)
    /** --es site URL, kept for the starts after; else the APK's assets/site.txt. "": nothing is fetched */
    static String site(Main m) {
        File kept = new File(m.getFilesDir(), "site.txt"); String s = m.getIntent().getStringExtra("site");
        try { if (s != null) try (FileWriter w = new FileWriter(kept)) { w.write(s); } else if (kept.exists()) try (FileInputStream in = new FileInputStream(kept)) { s = new String(in.readAllBytes()).trim(); } else s = m.asset("site.txt"); } catch (IOException e) { Log.i(Main.TAG, "site: " + e); }
        return s == null ? "" : s;
    }
    static String updates(Main m) { return Objects.toString(m.getIntent().getStringExtra("updates"), ""); }
    static long limit(Main m) { return m.getIntent().getLongExtra("limit", 0); }
    static String hold(Main m) { return Objects.toString(m.getIntent().getStringExtra("hold"), ""); }
    static void opened(Main m) { BroadcastReceiver r = test(m); heard.put(m, r); m.registerReceiver(r, new IntentFilter("com.skywright.frame.DO"), Context.RECEIVER_EXPORTED); }
    static void closed(Main m) { BroadcastReceiver r = heard.remove(m); if (r != null) m.unregisterReceiver(r); }

    // ---- for the test (test.py): am broadcast -a com.skywright.frame.DO --es do WHAT
    static final Map<Main, BroadcastReceiver> heard = new HashMap<>();
    static BroadcastReceiver test(Main m) { return new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) {
        String d = i.getStringExtra("do");
        if (d.equals("state")) Log.i(Main.TAG, "state " + i.getStringExtra("n") + " " + Main.state());
        else if (d.equals("crash")) m.page.loadUrl("chrome://crash");
        else if (d.equals("finish")) m.finish();
        else if (d.equals("fingers")) fingers(m);
        else if (d.equals("ask")) Main.storeAsk(i.getIntExtra("id", 0), i.getStringExtra("path"), i.getFloatExtra("urgency", 0));
        else if (d.equals("store")) Main.storeReport();
        else if (d.equals("place")) Main.place(i.getStringExtra("a"), i.getIntExtra("tier", 0));
        else if (d.equals("hide")) { m.view.setVisibility(View.GONE); m.root.postDelayed(() -> m.view.setVisibility(View.VISIBLE), 1500); }
        else { String x = i.getStringExtra("a"); m.say("{\"do\":\"" + d + "\"" + (x == null ? "" : ",\"a\":" + org.json.JSONObject.quote(x)) + "}"); }
    } }; }
    /** One finger on the page's button, another off it: down, down, both move, up, up */
    static void fingers(Main m) {
        float[] q = m.root.mine; if (q.length < 4) return; float bx = (q[0] + q[2]) / 2, by = (q[1] + q[3]) / 2, x = m.root.getWidth() * 0.7f, y = m.root.getHeight() * 0.6f; long t = SystemClock.uptimeMillis();
        MotionEvent.PointerProperties[] p = { new MotionEvent.PointerProperties(), new MotionEvent.PointerProperties() }; for (int i = 0; i < 2; i++) { p[i].id = i; p[i].toolType = MotionEvent.TOOL_TYPE_FINGER; }
        MotionEvent.PointerCoords[] c = { new MotionEvent.PointerCoords(), new MotionEvent.PointerCoords() }; for (MotionEvent.PointerCoords o : c) { o.pressure = 1; o.size = 1; } c[0].x = bx; c[0].y = by; c[1].x = x; c[1].y = y; int ONE = 1 << MotionEvent.ACTION_POINTER_INDEX_SHIFT;
        int[][] steps = { { 0, 1 }, { 5 | ONE, 2 }, { 2, 2 }, { 2, 2 }, { 6 | ONE, 2 }, { 1, 1 } }; int k = 0;
        for (int[] s : steps) { if (s[0] == 2) { c[0].x += 3; c[1].x += 20; } MotionEvent e = MotionEvent.obtain(t, t + 16 * k++, s[0], s[1], p, c, 0, 0, 1, 1, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0); m.root.dispatchTouchEvent(e); e.recycle(); }
    }
}
