package com.skywright.frame;

import android.app.PendingIntent; import android.content.*; import android.content.pm.*; import android.os.*; import android.util.Log;
import java.io.*; import java.net.*; import java.nio.file.*; import java.security.MessageDigest; import java.util.*;
import org.json.JSONObject;

/** A newer app (../APP.md "Self-update"): beside the APK on the release, update.json says which it is {code, size, sha256}. A newer one is fetched in the
 *  background, checked (this app, newer, signed with the same key) and handed to Android's PackageInstaller: as the app starts; when the page says that the
 *  player is in the hangar and touching nothing (src/page/appUpdate.js); or, without a question, once the player has left the app from the hangar. */
final class Update {
    static final String APK = "Skywright.apk", ACTION = "com.skywright.frame.INSTALLED";
    static final long MOST = 600_000_000, EVERY = 600_000, AGAIN = 3_600_000; // (ms between two looks; before it's offered again to who said no)
    static volatile long looked, declined; static volatile String now = ""; static volatile boolean shown; // (now: "", "looking", "fetching" or "ready"; shown: the app is on the screen. All the process's)
    static boolean busy, asking, started, listening;

    static void tick(Context at, String base) { // (come to the front)
        Context c = at.getApplicationContext(); if (base.isEmpty()) return; boolean first = !started; started = true;
        if (first) { File f = new File(dir(c), "next.apk"); if (f.exists()) { String no = refused(c, f); if (no == null) now = "ready"; else { Log.i(Main.TAG, "update: dropped, " + no); f.delete(); } } }
        if (first && now.equals("ready")) ask(c); else look(c, base, false);
    }
    static synchronized void look(Context c, String base, boolean must) {
        if (base.isEmpty() || busy || asking || !must && looked != 0 && SystemClock.elapsedRealtime() - looked < EVERY) return;
        looked = SystemClock.elapsedRealtime(); busy = true; if (now.isEmpty()) now = "looking"; run(() -> { try { fetch(c, base); } finally { now = new File(dir(c), "next.apk").exists() ? "ready" : ""; synchronized (Update.class) { busy = false; } } });
    }
    /** Android's question, over the app. false: nothing to install, or already at it. */
    static synchronized boolean ask(Context c) { if (busy || asking || !now.equals("ready")) return false; asking = true; run(() -> hand(c, false)); return true; }
    static boolean may() { return declined == 0 || SystemClock.elapsedRealtime() - declined > AGAIN; }
    /** The player has left the app, from the hangar: installed with no question if Android lets it (it does for an app that installed itself), 2 s later if they're still away. */
    static void left(Context c) {
        if (now.equals("ready")) new Handler(Looper.getMainLooper()).postDelayed(() -> { synchronized (Update.class) { if (shown || busy || asking || !now.equals("ready")) return; asking = true; } run(() -> hand(c, true)); }, 2000);
    }
    static void hand(Context c, boolean quiet) throws Exception { boolean at = false; try { at = install(c, new File(dir(c), "next.apk"), quiet); } finally { if (!at) asking = false; } }
    interface Job { void run() throws Exception; }
    static void run(Job j) { Thread t = new Thread(() -> { try { j.run(); } catch (Exception | OutOfMemoryError e) { Log.i(Main.TAG, "update: " + e); } }, "update"); t.setDaemon(true); t.start(); }
    static File dir(Context c) { File d = new File(c.getFilesDir(), "update"); d.mkdirs(); return d; }
    static long mine(Context c) { try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode(); } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); } }

    static InputStream open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setUseCaches(false); c.setConnectTimeout(15000); c.setReadTimeout(30000);
        int s = c.getResponseCode(); if (s != 200) throw new IOException("the release answered " + s); return c.getInputStream();
    }
    static void fetch(Context c, String base) throws Exception {
        byte[] j; try (InputStream in = open(base + "update.json")) { j = in.readNBytes(4096); }
        JSONObject o = new JSONObject(new String(j)); long code = o.getLong("code"), size = o.getLong("size"); String sha = o.getString("sha256");
        if (code <= mine(c)) { new File(dir(c), "next.apk").delete(); Log.i(Main.TAG, "update: none newer"); return; }
        PackageInfo has = c.getPackageManager().getPackageArchiveInfo(new File(dir(c), "next.apk").getPath(), 0); if (has != null && has.getLongVersionCode() == code) return; /* (fetched already) */ if (has == null) now = "fetching";
        if (size <= 0 || size > MOST || dir(c).getUsableSpace() < size + (100 << 20)) { Log.i(Main.TAG, "update: no room, or no size (" + size + ")"); return; }
        File tmp = new File(dir(c), "next.tmp"), ready = new File(dir(c), "next.apk"); MessageDigest d = MessageDigest.getInstance("SHA-256"); long n = 0;
        try (InputStream in = open(base + APK); FileOutputStream out = new FileOutputStream(tmp)) { byte[] b = new byte[1 << 16]; for (int k; n <= size && (k = in.read(b)) > 0; n += k) { d.update(b, 0, k); out.write(b, 0, k); } out.getFD().sync(); }
        StringBuilder h = new StringBuilder(); for (byte x : d.digest()) h.append(String.format("%02x", x & 255));
        String no = n != size || !h.toString().equals(sha) ? "not the file update.json names" : refused(c, tmp);
        if (no != null) { Log.i(Main.TAG, "update: refused, " + no); tmp.delete(); return; }
        Files.move(tmp.toPath(), ready.toPath(), StandardCopyOption.ATOMIC_MOVE); Log.i(Main.TAG, "update: ready, version " + code);
    }
    /** Why an APK isn't one to install over this app. null: it is. (Android refuses another signature itself; this says so without asking the user anything) */
    static String refused(Context c, File apk) {
        try {
            PackageManager p = c.getPackageManager(); PackageInfo a = p.getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNING_CERTIFICATES), me = p.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
            if (a == null || a.signingInfo == null) return "not a signed app";
            if (!a.packageName.equals(me.packageName)) return "another app: " + a.packageName;
            if (!new HashSet<>(Arrays.asList(a.signingInfo.getApkContentsSigners())).equals(new HashSet<>(Arrays.asList(me.signingInfo.getApkContentsSigners())))) return "another signature";
            if (a.getLongVersionCode() <= me.getLongVersionCode()) return "not newer: " + a.getLongVersionCode();
            return null;
        } catch (PackageManager.NameNotFoundException e) { return e.toString(); }
    }
    static boolean install(Context c, File apk, boolean quiet) throws Exception { // true: Android has it, and says how it goes
        if (!listening) { listening = true; c.registerReceiver(new BroadcastReceiver() { @Override public void onReceive(Context x, Intent i) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999), id = i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1); boolean q = i.getBooleanExtra("quiet", false);
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                if (q) { Log.i(Main.TAG, "update: Android wants it asked"); asking = false; try { x.getPackageManager().getPackageInstaller().abandonSession(id); } catch (SecurityException e) { Log.i(Main.TAG, "update: " + e); } return; } /* (nobody's there to ask: the next time in the hangar) */
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class); Log.i(Main.TAG, "update: asking"); if (ask != null) x.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } else { asking = false; if (!q) declined = SystemClock.elapsedRealtime(); Log.i(Main.TAG, "update: installer says " + s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)); }
        } }, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED); }
        PackageInstaller p = c.getPackageManager().getPackageInstaller(); for (PackageInstaller.SessionInfo s : p.getMySessions()) try { p.abandonSession(s.getSessionId()); } catch (SecurityException e) { Log.i(Main.TAG, "update: " + e); }
        PackageInstaller.SessionParams q = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); q.setAppPackageName(c.getPackageName()); q.setSize(apk.length());
        q.setRequireUserAction(quiet ? PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED : PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id = p.createSession(q);
        try (PackageInstaller.Session s = p.openSession(id)) {
            try (OutputStream out = s.openWrite("app.apk", 0, apk.length())) { Files.copy(apk.toPath(), out); s.fsync(out); }
            if (quiet && shown) { s.abandon(); Log.i(Main.TAG, "update: they're back, later then"); return false; }
            Log.i(Main.TAG, quiet ? "update: put in, unasked" : "update: handed over");
            s.commit(PendingIntent.getBroadcast(c, id, new Intent(ACTION).setPackage(c.getPackageName()).putExtra("quiet", quiet), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
        }
        return true;
    }
}
