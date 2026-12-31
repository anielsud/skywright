package com.skywright.frame;

import android.app.AlertDialog; import android.content.*; import android.os.Process; import android.util.Log; import android.widget.Toast;
import java.util.*;

/** The graphics are gone (the chip or its driver was reset: gfx/core/sg_native.h sg_native_lost), and everything sent to them: the app starts again, in the hangar, with the saved vehicles copied first.
 *  The third time in ten minutes it stops and asks, so that it can't go round for ever. */
final class Graphics {
    static final int MOST = 3; static final long ROW = 600_000;
    static Main now; static boolean watched;
    static void watch(Main m) {
        now = m; if (watched) return; watched = true; Context c = m.getApplicationContext();
        Thread t = new Thread(() -> { int why = Main.lost(); new android.os.Handler(c.getMainLooper()).post(() -> gone(now, why)); }, "graphics"); t.setDaemon(true); t.start();
    }
    /** The times it happened lately, oldest first */
    static List<Long> lately(SharedPreferences p, long t) { List<Long> a = new ArrayList<>(); for (String s : p.getString("lost", "").split(",")) if (!s.isEmpty()) { long q = Long.parseLong(s); if (q <= t && t - q < ROW) a.add(q); } return a; }
    static void gone(Main m, int why) {
        SharedPreferences p = m.getSharedPreferences("graphics", Context.MODE_PRIVATE); long t = System.currentTimeMillis(); List<Long> a = lately(p, t); a.add(t); boolean stop = a.size() >= MOST; StringBuilder s = new StringBuilder(); for (long q : a) s.append(q).append(',');
        p.edit().putString("lost", stop ? "" : s.toString()).commit(); Log.i(Main.TAG, "graphics: gone (" + why + "), " + a.size() + " lately" + (stop ? ": asking" : ": starting again"));
        if (m.page != null) m.page.evaluateJavascript("window.skywrightReset && window.skywrightReset(" + why + "," + a.size() + "," + stop + ")", null); Saves.copy(m); // (the page tells the statistics: src/main.js)
        if (stop && !m.isFinishing()) { new AlertDialog.Builder(m).setCancelable(false).setTitle("The 3D graphics keep stopping").setMessage("Closing other apps or restarting the tablet often helps. Your planes are safe.").setPositiveButton("Try again", (d, k) -> again(m)).show(); return; }
        Toast.makeText(m, "The graphics were reset: starting again", Toast.LENGTH_LONG).show(); m.root.postDelayed(() -> again(m), 2500); // (time to read it, and for what the page has just saved to be written)
    }
    /** This process ended and a new one begun. Behind other apps it only ends: Android lets nothing open from there, and the next start is a new one anyway */
    static void again(Main m) { if (Update.shown) { m.startActivity(new Intent(m, Again.class).putExtra("pid", Process.myPid()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION)); return; } Process.killProcess(Process.myPid()); }
}
