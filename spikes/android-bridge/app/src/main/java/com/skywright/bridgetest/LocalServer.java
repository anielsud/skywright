package com.skywright.bridgetest;

import android.util.Log;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Minimal loopback server: HTTP/1.1 keep-alive POST /p (packet in the body) and a WebSocket at /ws.
 * Binary WebSocket frames from the page are packets; the native side can push binary frames back.
 */
final class LocalServer {
    private static final String TAG = "BridgeTest";
    private final Sink sink;
    private ServerSocket server;
    private volatile OutputStream wsOut;
    int port;

    LocalServer(Sink sink) { this.sink = sink; }

    void start() throws IOException {
        server = new ServerSocket();
        server.setReuseAddress(true);
        try {
            server.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), 8941));
        } catch (IOException e) {
            server.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0));
        }
        port = server.getLocalPort();
        Thread t = new Thread(() -> {
            while (true) {
                try {
                    Socket s = server.accept();
                    s.setTcpNoDelay(true);
                    Thread c = new Thread(() -> serve(s), "loopback-conn");
                    c.setPriority(Thread.MAX_PRIORITY);
                    c.start();
                } catch (IOException e) { Log.w(TAG, "accept", e); return; }
            }
        }, "loopback-accept");
        t.setDaemon(true);
        t.start();
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
        }
        if (c == -1 && sb.length() == 0) return null;
        return sb.toString();
    }

    private static void readFully(InputStream in, byte[] b, int len) throws IOException {
        int off = 0;
        while (off < len) {
            int r = in.read(b, off, len - off);
            if (r < 0) throw new IOException("eof");
            off += r;
        }
    }

    private void serve(Socket s) {
        try {
            InputStream in = new BufferedInputStream(s.getInputStream(), 65536);
            OutputStream out = s.getOutputStream();
            while (true) {
                String req = readLine(in);
                if (req == null) return;
                if (req.isEmpty()) continue;
                Map<String, String> h = new HashMap<>();
                String line;
                while ((line = readLine(in)) != null && !line.isEmpty()) {
                    int i = line.indexOf(':');
                    if (i > 0) h.put(line.substring(0, i).trim().toLowerCase(Locale.ROOT), line.substring(i + 1).trim());
                }
                if (h.containsKey("sec-websocket-key")) { websocket(in, out, h.get("sec-websocket-key")); return; }
                int len = h.containsKey("content-length") ? Integer.parseInt(h.get("content-length")) : 0;
                long t0 = 0;
                byte[] body = new byte[len];
                if (len > 0) {
                    /* Receipt = all bytes of the body have arrived. */
                    readFully(in, body, len);
                    t0 = System.nanoTime();
                }
                if (req.startsWith("POST") && len > 0) sink.record(body, len, t0, 0);
                String resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\n"
                        + "Access-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\n"
                        + "Content-Length: 0\r\nConnection: keep-alive\r\n\r\n";
                out.write(resp.getBytes(StandardCharsets.ISO_8859_1));
                out.flush();
            }
        } catch (Exception e) {
            /* connection closed */
        } finally {
            try { s.close(); } catch (IOException ignored) { }
        }
    }

    private void websocket(InputStream in, OutputStream out, String key) throws Exception {
        String accept = android.util.Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest(
                (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.ISO_8859_1)), android.util.Base64.NO_WRAP);
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                + accept + "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
        wsOut = out;
        byte[] hdr = new byte[8];
        byte[] buf = new byte[300 * 1024];
        ByteArrayOutputStream frag = null;
        while (true) {
            int b0 = in.read();
            if (b0 < 0) return;
            int b1 = in.read();
            int op = b0 & 0x0f;
            boolean fin = (b0 & 0x80) != 0;
            long len = b1 & 0x7f;
            if (len == 126) { readFully(in, hdr, 2); len = (hdr[0] & 0xff) << 8 | (hdr[1] & 0xff); }
            else if (len == 127) { readFully(in, hdr, 8); len = 0; for (int i = 0; i < 8; i++) len = len << 8 | (hdr[i] & 0xff); }
            byte[] mask = new byte[4];
            if ((b1 & 0x80) != 0) readFully(in, mask, 4);
            if (len > buf.length) buf = new byte[(int) len];
            readFully(in, buf, (int) len);
            long tDone = System.nanoTime();
            long u0 = System.nanoTime();
            for (int i = 0; i < len; i++) buf[i] ^= mask[i & 3];
            long unmask = System.nanoTime() - u0;
            if (op == 8) return;
            if (op == 9) { sendFrame(0xA, buf, (int) len); continue; }
            if (op == 2 || op == 1 || op == 0) {
                if (!fin || frag != null) {
                    if (frag == null) frag = new ByteArrayOutputStream();
                    frag.write(buf, 0, (int) len);
                    if (!fin) continue;
                    byte[] all = frag.toByteArray();
                    frag = null;
                    sink.record(all, all.length, tDone, unmask);
                } else {
                    sink.record(buf, (int) len, tDone, unmask);
                }
            }
        }
    }

    boolean wsConnected() { return wsOut != null; }

    synchronized void sendFrame(int op, byte[] p, int len) throws IOException {
        OutputStream out = wsOut;
        if (out == null) throw new IOException("no ws");
        ByteArrayOutputStream f = new ByteArrayOutputStream(len + 10);
        f.write(0x80 | op);
        if (len < 126) f.write(len);
        else if (len < 65536) { f.write(126); f.write(len >> 8); f.write(len & 0xff); }
        else { f.write(127); for (int i = 7; i >= 0; i--) f.write((int) ((long) len >> (8 * i)) & 0xff); }
        f.write(p, 0, len);
        out.write(f.toByteArray());
        out.flush();
    }
}
