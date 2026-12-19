package com.skywright.bridgetest;

import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES20;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.Choreographer;
import android.view.Surface;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.concurrent.CountDownLatch;

/**
 * The "native layer": its own thread, its own EGL context, paced by a Choreographer on that thread.
 * Every vsync it draws a dark background, a bar whose x comes from the latest received packet counter
 * (Sink.latestSeq) and a small blinking tick. Works for a SurfaceView surface and a TextureView surface.
 */
final class NativeRenderer {
    static final int LOG = 8192;
    /* Per presented frame: vsync time, expected present (API 33+, else 0), draw start, swap end, counter drawn. */
    final long[] vsync = new long[LOG], expect = new long[LOG], drawStart = new long[LOG], swapEnd = new long[LOG];
    final int[] drawn = new int[LOG];
    int logN;
    volatile boolean logging;
    volatile String glRenderer = "", glVersion = "";
    volatile int frames;

    private final HandlerThread thread = new HandlerThread("native-render", android.os.Process.THREAD_PRIORITY_DISPLAY);
    private Handler h;
    private Choreographer choreo;
    private EGLDisplay dpy = EGL14.EGL_NO_DISPLAY;
    private EGLContext ctx = EGL14.EGL_NO_CONTEXT;
    private EGLConfig cfg;
    private EGLSurface surf = EGL14.EGL_NO_SURFACE;
    private int w, h0, prog, uRect, uColor;
    private FloatBuffer quad;
    private boolean running;

    void start() {
        thread.start();
        h = new Handler(thread.getLooper());
        h.post(() -> {
            choreo = Choreographer.getInstance();
            initEgl();
        });
    }

    void attach(Surface s, int width, int height) {
        h.post(() -> {
            releaseSurface();
            int[] attrs = {EGL14.EGL_NONE};
            surf = EGL14.eglCreateWindowSurface(dpy, cfg, s, attrs, 0);
            EGL14.eglMakeCurrent(dpy, surf, surf, ctx);
            if (prog == 0) initGl();
            w = width; h0 = height;
            if (!running) { running = true; schedule(); }
        });
    }

    void resize(int width, int height) { h.post(() -> { w = width; h0 = height; }); }

    /** Blocks until the surface is released (required before surfaceDestroyed returns). */
    void detach() {
        CountDownLatch l = new CountDownLatch(1);
        h.post(() -> { running = false; releaseSurface(); l.countDown(); });
        try { l.await(); } catch (InterruptedException ignored) { }
    }

    private void releaseSurface() {
        if (surf != EGL14.EGL_NO_SURFACE) {
            EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, ctx);
            EGL14.eglDestroySurface(dpy, surf);
            surf = EGL14.EGL_NO_SURFACE;
        }
    }

    private void schedule() {
        if (Build.VERSION.SDK_INT >= 33) {
            choreo.postVsyncCallback(data -> frame(data.getFrameTimeNanos(),
                    data.getPreferredFrameTimeline().getExpectedPresentationTimeNanos()));
        } else {
            choreo.postFrameCallback(t -> frame(t, 0));
        }
    }

    private void frame(long vs, long exp) {
        if (!running || surf == EGL14.EGL_NO_SURFACE) return;
        schedule();
        long t0 = System.nanoTime();
        int c = Sink.latestSeq;
        draw(c);
        EGL14.eglSwapBuffers(dpy, surf);
        long t1 = System.nanoTime();
        frames++;
        if (logging && logN < LOG) {
            vsync[logN] = vs; expect[logN] = exp; drawStart[logN] = t0; swapEnd[logN] = t1; drawn[logN] = c;
            logN++;
        }
    }

    private void draw(int c) {
        GLES20.glViewport(0, 0, w, h0);
        GLES20.glClearColor(0.06f, 0.10f, 0.16f, 1f);
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
        GLES20.glUseProgram(prog);
        /* Bar position: same formula as the page (counter mod 120 across the width), lower half of the screen. */
        float x = (Math.floorMod(c, 120) / 120f) * 2f - 1f;
        rect(x, -0.95f, 0.04f, 0.9f, 1f, 0.55f, 0.1f);
        /* Blinking tick: alternates every native frame so dropped native frames show on video. */
        if ((frames & 1) == 0) rect(0.9f, -0.95f, 0.08f, 0.12f, 0.2f, 0.9f, 0.3f);
    }

    private void rect(float x, float y, float rw, float rh, float r, float g, float b) {
        GLES20.glUniform4f(uRect, x, y, rw, rh);
        GLES20.glUniform4f(uColor, r, g, b, 1f);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
    }

    private void initEgl() {
        dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        int[] v = new int[2];
        EGL14.eglInitialize(dpy, v, 0, v, 1);
        int[] ca = {EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT, EGL14.EGL_NONE};
        EGLConfig[] cs = new EGLConfig[1];
        int[] n = new int[1];
        EGL14.eglChooseConfig(dpy, ca, 0, cs, 0, 1, n, 0);
        cfg = cs[0];
        ctx = EGL14.eglCreateContext(dpy, cfg, EGL14.EGL_NO_CONTEXT, new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE}, 0);
    }

    private void initGl() {
        glRenderer = GLES20.glGetString(GLES20.GL_RENDERER);
        glVersion = GLES20.glGetString(GLES20.GL_VERSION);
        String vs = "attribute vec2 p; uniform vec4 r; void main(){ gl_Position = vec4(r.xy + p * r.zw, 0.0, 1.0); }";
        String fs = "precision mediump float; uniform vec4 c; void main(){ gl_FragColor = c; }";
        prog = GLES20.glCreateProgram();
        GLES20.glAttachShader(prog, shader(GLES20.GL_VERTEX_SHADER, vs));
        GLES20.glAttachShader(prog, shader(GLES20.GL_FRAGMENT_SHADER, fs));
        GLES20.glBindAttribLocation(prog, 0, "p");
        GLES20.glLinkProgram(prog);
        uRect = GLES20.glGetUniformLocation(prog, "r");
        uColor = GLES20.glGetUniformLocation(prog, "c");
        quad = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer();
        quad.put(new float[]{0, 0, 1, 0, 0, 1, 1, 1}).position(0);
        GLES20.glEnableVertexAttribArray(0);
        GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 0, quad);
    }

    private static int shader(int type, String src) {
        int s = GLES20.glCreateShader(type);
        GLES20.glShaderSource(s, src);
        GLES20.glCompileShader(s);
        return s;
    }

    /** Frame log as JSON (all times in ms on the System.nanoTime clock). Resets the log. */
    synchronized String takeLog() {
        StringBuilder sb = new StringBuilder(logN * 64 + 32);
        sb.append("{\"frames\":[");
        int n = logN;
        for (int i = 0; i < n; i++) {
            if (i > 0) sb.append(',');
            sb.append('[').append(vsync[i] / 1e6).append(',').append(expect[i] / 1e6).append(',')
              .append(drawStart[i] / 1e6).append(',').append(swapEnd[i] / 1e6).append(',').append(drawn[i]).append(']');
        }
        sb.append("]}");
        logN = 0;
        return sb.toString();
    }
}
