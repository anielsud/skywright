package com.skywright.frame;

import android.app.PendingIntent; import android.content.*; import android.content.pm.*; import android.os.SystemClock; import android.util.Log;
import java.io.*; import java.net.*; import java.nio.file.*; import java.security.MessageDigest; import java.util.*;
import org.json.JSONObject;

/** A newer app (../APP.md "Self-update"): beside the APK on the release, update.json says which it is {code, size, sha256}. A newer one is fetched in the
 *  background, checked (this app, newer, signed with the same key) and handed to Android's PackageInstaller the next time the app comes to the front. */
final class Update {
    static final String APK = "Skywright.apk", ACTION = "com.skywright.frame.INSTALLED";
    static final long MOST = 600_000_000;
    static long looked; static boolean busy, offered, listening; // (the process's)

    static synchronized void tick(Context at, String base) {
        Context c = at.getApplicationContext(); if (base.isEmpty() || busy || offered) return;
        File ready = new File(dir(c), "next.apk");
        if (ready.exists()) { String no = refused(c, ready); if (no == null) { offered = true; busy = true; run(() -> install(c, ready)); return; } Log.i(Main.TAG, "update: dropped, " + no); ready.delete(); }
        if (looked != 0 && SystemClock.elapsedRealtime() - looked < 600000) return;
        looked = SystemClock.elapsedRealtime(); busy = true; run(() -> fetch(c, base));
    }
    interface Job { void run() throws Exception; }
    static void run(Job j) { Thread t = new Thread(() -> { try { j.run(); } catch (Exception | OutOfMemoryError e) { Log.i(Main.TAG, "update: " + e); } finally { synchronized (Update.class) { busy = false; } } }, "update"); t.setDaemon(true); t.start(); }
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
    static void install(Context c, File apk) throws Exception {
        if (!listening) { listening = true; c.registerReceiver(new BroadcastReceiver() { @Override public void onReceive(Context x, Intent i) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class); Log.i(Main.TAG, "update: asking"); if (ask != null) x.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            else Log.i(Main.TAG, "update: installer says " + s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        } }, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED); }
        PackageInstaller p = c.getPackageManager().getPackageInstaller(); for (PackageInstaller.SessionInfo s : p.getMySessions()) try { p.abandonSession(s.getSessionId()); } catch (SecurityException e) { Log.i(Main.TAG, "update: " + e); }
        PackageInstaller.SessionParams q = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); q.setAppPackageName(c.getPackageName()); q.setSize(apk.length());
        int id = p.createSession(q);
        try (PackageInstaller.Session s = p.openSession(id)) {
            try (OutputStream out = s.openWrite("app.apk", 0, apk.length())) { Files.copy(apk.toPath(), out); s.fsync(out); }
            s.commit(PendingIntent.getBroadcast(c, id, new Intent(ACTION).setPackage(c.getPackageName()), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
        }
    }
}
