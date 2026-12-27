package com.skywright.frame;

import android.graphics.Color; import android.util.Log; import android.view.*; import android.widget.*;
import java.io.*; import java.net.*; import java.util.*;

/** The recorder's way home (rec.h): only in the copy to try, built with an address (build.sh REPORT). What has gathered is written to the app's folder every few seconds and sent when the computer answers; and the button for "something looked wrong just now" */
final class Rec {
    static native byte[] recTake(); static native byte[] recSeen(); static native void recMark(); static native void recPath(byte[] b);
    static TextView button; static Thread on;
    static void open(Main m) {
        if (Cfg.REPORT.isEmpty() || !Cfg.GAME) return;
        button = new TextView(m); button.setText("I just saw it"); button.setTextColor(Color.WHITE); button.setTextSize(15); button.setPadding(28, 18, 28, 18); button.setBackgroundColor(0x88803020);
        m.root.addView(button, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
        if (on != null) return; File d = new File(m.getFilesDir(), "rec"); d.mkdirs(); on = new Thread(() -> run(d), "rec"); on.setDaemon(true); on.start();
    }
    /** a finger down: the button's? */
    static boolean hit(float x, float y) {
        TextView b = button; if (b == null || x < b.getLeft() || x > b.getRight() || y < b.getTop() || y > b.getBottom()) return false;
        recMark(); b.setText("Thanks!"); b.postDelayed(() -> b.setText("I just saw it"), 1200); return true;
    }
    /** a report of the page's (JSON, its picture in it): sent with the rows */
    static boolean report(Main m, String s) {
        if (Cfg.REPORT.isEmpty() || !Cfg.GAME) return false; File d = new File(m.getFilesDir(), "rec"); d.mkdirs(); File t = new File(d, "report");
        try (FileOutputStream o = new FileOutputStream(t)) { o.write(s.getBytes("UTF-8")); } catch (IOException e) { Log.i(Main.TAG, "report: " + e); return false; }
        return t.renameTo(new File(d, System.currentTimeMillis() + "-00000.json"));
    }
    static void run(File d) {
        long start = System.currentTimeMillis(); int n = 0; path();
        for (;;) {
            try { Thread.sleep(2000); } catch (InterruptedException e) { return; }
            try {
                byte[] b = recTake(); if (b != null && b.length > 0) { File t = new File(d, "part"); try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); } t.renameTo(new File(d, String.format(Locale.ROOT, "%d-%05d.rec", start, n++))); }
                byte[] p = recSeen(); if (p != null) { File t = new File(d, "part"); try (FileOutputStream o = new FileOutputStream(t)) { o.write(p); } t.renameTo(new File(d, String.format(Locale.ROOT, "%d-%05d.pic", start, n++))); }
                File[] all = d.listFiles((x, name) -> name.endsWith(".rec") || name.endsWith(".json") || name.endsWith(".pic")); if (all == null) continue; Arrays.sort(all); long room = 0; for (File f : all) room += f.length();
                for (File f : all) { if (room > 60 << 20) { room -= f.length(); f.delete(); continue; } if (!send(f)) break; f.delete(); }
            } catch (Exception e) { Log.i(Main.TAG, "rec: " + e); }
        }
    }
    /** a flight's camera to be flown again (rec.py path), if the computer has one for this device */
    static void path() {
        HttpURLConnection c = null;
        try { c = (HttpURLConnection) new URL(Cfg.REPORT + "/path").openConnection(); c.setConnectTimeout(2000); c.setReadTimeout(5000); if (c.getResponseCode() == 200) try (InputStream i = c.getInputStream()) { recPath(i.readAllBytes()); } }
        catch (IOException e) { Log.i(Main.TAG, "path: " + e); } finally { if (c != null) c.disconnect(); }
    }
    static boolean send(File f) {
        HttpURLConnection c = null;
        try (InputStream in = new FileInputStream(f)) {
            c = (HttpURLConnection) new URL(Cfg.REPORT + "/rec/" + f.getName()).openConnection(); c.setConnectTimeout(3000); c.setReadTimeout(8000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setFixedLengthStreamingMode((int) f.length());
            try (OutputStream o = c.getOutputStream()) { in.transferTo(o); } return c.getResponseCode() == 200;
        } catch (IOException e) { return false; } finally { if (c != null) c.disconnect(); }
    }
}
