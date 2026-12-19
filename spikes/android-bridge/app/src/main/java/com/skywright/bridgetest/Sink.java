package com.skywright.bridgetest;

/**
 * Records every packet that reaches native code, whatever the transport.
 * Packet layout (little-endian): int32 seq at offset 0, int32 seq again at offset len-4.
 * Receipt time is System.nanoTime() taken at the very start of the native callback.
 */
final class Sink {
    static final int MAX = 8192;
    private final int[] seq = new int[MAX];
    private final long[] recv = new long[MAX];
    private final int[] decodeNs = new int[MAX];
    private final byte[] ok = new byte[MAX];
    private int n;
    private String run = "";
    private int expectSize;
    /** Latest counter received by any transport; the native renderer draws from this. */
    static volatile int latestSeq;
    static volatile long latestRecvNs;

    synchronized void begin(String name, int size) { run = name; expectSize = size; n = 0; }

    static int le32(byte[] b, int o) {
        return (b[o] & 0xff) | (b[o + 1] & 0xff) << 8 | (b[o + 2] & 0xff) << 16 | (b[o + 3] & 0xff) << 24;
    }

    /** bytes already decoded; t0 = receipt time; decodeNanos = time spent turning the payload into bytes. */
    void record(byte[] b, int len, long t0, long decodeNanos) {
        int s = len >= 8 ? le32(b, 0) : -1;
        boolean good = len >= 8 && le32(b, len - 4) == s && (expectSize <= 0 || len == expectSize);
        if (s > latestSeq || s < latestSeq - 100000) { latestSeq = s; latestRecvNs = t0; }
        synchronized (this) {
            if (n >= MAX) return;
            seq[n] = s; recv[n] = t0; decodeNs[n] = (int) Math.min(Integer.MAX_VALUE, decodeNanos); ok[n] = (byte) (good ? 1 : 0);
            n++;
        }
    }

    /** JSON: {"run":..,"rows":[[seq, recvMs, decodeUs, ok],...]} with recvMs on the System.nanoTime clock. */
    synchronized String end() {
        StringBuilder sb = new StringBuilder(64 + n * 32);
        sb.append("{\"run\":\"").append(run).append("\",\"rows\":[");
        for (int i = 0; i < n; i++) {
            if (i > 0) sb.append(',');
            sb.append('[').append(seq[i]).append(',').append(recv[i] / 1e6).append(',')
              .append(decodeNs[i] / 1000.0).append(',').append(ok[i]).append(']');
        }
        sb.append("]}");
        n = 0;
        return sb.toString();
    }
}
