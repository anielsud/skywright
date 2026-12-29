package com.skywright.frame;

import android.system.Os; import android.system.OsConstants; import android.util.Log; import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import java.io.*; import java.nio.charset.StandardCharsets; import java.util.*;
import org.json.*;

/** The saved vehicles kept safe (../APP.md "Saved vehicles"): the page's `skywright.*` localStorage entries copied to files/saves/, and the start page
 *  (boot.html) that does it before the game's own page, and puts them back if the web view has lost them. Also the old web shell's worker and caches. */
final class Saves {
    static final String BOOT = "__app-boot.html";
    static final int KEEP = 5, MOST = 8 << 20; // (copies kept; characters in one: a web view's storage holds about 5 million)
    // the entries, as the page reads them (not those the game makes again by itself, nor what says files were downloaded)
    static final String ENTRIES = "() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('skywright.') && !/^skywright\\.(thumbs|analyticsQueue|flightOpen|downloaded)$/.test(k)) o[k] = localStorage.getItem(k); } return o; }";

    static void listen(Main m, WebView w) {
        WebViewCompat.addWebMessageListener(w, "boot", Set.of(Main.ORIGIN), (v, msg, from, main, back) -> { String s = msg.getData(); if (main && v == m.page && s != null) back.postMessage(answer(m, s)); });
    }
    static String answer(Main m, String s) {
        File cleared = new File(m.getFilesDir(), "web-cleared");
        if (s.equals("clear?")) return !cleared.exists() && Main.storeRead("index.html") != null ? "yes" : "no"; // (once, and only when the store can serve the page)
        if (s.startsWith("cleared ")) { m.page.clearCache(true); try { cleared.createNewFile(); } catch (IOException e) { Log.i(Main.TAG, "web: " + e); } Log.i(Main.TAG, "web: cleared, workers and caches " + s.substring(8, Math.min(s.length(), 40))); }
        else if (s.startsWith("keep ")) keep(m, s.substring(5));
        else if (s.equals("restore")) return restore(m);
        else if (s.equals("done")) m.booted = true;
        return "ok";
    }
    /** What the running page has, copied (when the app goes to the back) */
    static void copy(Main m) {
        android.webkit.WebView w = m.page; if (w == null || !m.booted || w.getUrl() == null || !w.getUrl().startsWith(Main.ROOT) || w.getUrl().contains(BOOT)) return;
        w.evaluateJavascript("JSON.stringify((" + ENTRIES + ")())", r -> { try { if (new JSONTokener(r).nextValue() instanceof String s) keep(m, s); } catch (JSONException e) { Log.i(Main.TAG, "saves: " + e); } });
    }

    static File dir(Main m) { File d = new File(m.getFilesDir(), "saves"); d.mkdirs(); return d; }
    static long number(File f) { return f.getName().matches("copy-\\d{1,12}\\.json") ? Long.parseLong(f.getName().substring(5, f.getName().length() - 5)) : -1; }
    static File[] copies(Main m) { File[] a = dir(m).listFiles(f -> number(f) >= 0); if (a == null) return new File[0]; Arrays.sort(a, Comparator.comparingLong(Saves::number).reversed()); return a; } // (newest first)
    /** A copy's entries: only the game's own names, all text. null: not that, or none */
    static TreeMap<String, String> read(String text) {
        if (text == null || text.length() > MOST) return null;
        try { JSONObject o = new JSONObject(text); TreeMap<String, String> t = new TreeMap<>(); for (Iterator<String> i = o.keys(); i.hasNext();) { String k = i.next(); if (!k.startsWith("skywright.") || !(o.get(k) instanceof String v)) return null; t.put(k, v); } return t.isEmpty() ? null : t; }
        catch (JSONException e) { return null; }
    }
    static String text(File f) { try (FileInputStream in = new FileInputStream(f)) { return f.length() > 4L * MOST ? null : new String(in.readAllBytes(), StandardCharsets.UTF_8); } catch (IOException e) { return null; } }
    static boolean vehicles(File f) { TreeMap<String, String> t = read(text(f)); return t != null && t.containsKey("skywright.designs"); }

    static synchronized void keep(Main m, String json) {
        TreeMap<String, String> t = read(json); if (t == null) return; // (nothing, or not the page's entries: the copies stay as they are)
        String s = new JSONObject(t).toString(); File[] had = copies(m); if (had.length > 0 && s.equals(text(had[0]))) return;
        long n = had.length > 0 ? number(had[0]) + 1 : 1; File d = dir(m), tmp = new File(d, "tmp"), to = new File(d, "copy-" + n + ".json");
        try {
            try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(s.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
            if (!tmp.renameTo(to)) throw new IOException("not renamed");
            FileDescriptor dd = Os.open(d.getPath(), OsConstants.O_RDONLY, 0); try { Os.fsync(dd); } finally { Os.close(dd); }
        } catch (Exception e) { Log.i(Main.TAG, "saves: not kept: " + e); return; }
        Log.i(Main.TAG, "saves: kept " + t.size() + " entries, copy " + n);
        // the newest few stay, and the newest that has vehicles however old it gets
        File[] a = copies(m); boolean safe = false; for (int i = 0; i < a.length; i++) { boolean v = !safe && vehicles(a[i]); safe |= v; if (i >= KEEP && !v) a[i].delete(); }
    }
    /** The copy to put back: the newest with vehicles, else the newest. "": there is none */
    static String restore(Main m) {
        File best = null; for (File f : copies(m)) { if (read(text(f)) == null) continue; if (best == null) best = f; if (vehicles(f)) { best = f; break; } }
        if (best == null) return "";
        Log.i(Main.TAG, "saves: the web view had none, offered back " + best.getName()); return text(best);
    }
}
