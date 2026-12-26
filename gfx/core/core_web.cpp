/* Web-only glue: make a WebGL 2 context current on a canvas, then hand over to the platform-neutral core.
   Filament's PlatformWebGL draws into whatever context is current; its swap chain is the canvas. */
#include "skygfx.h"

#include "sg_platform.h"

#include <emscripten/em_js.h>
#include <emscripten/html5.h>
#include <GLES3/gl3.h>

static EMSCRIPTEN_WEBGL_CONTEXT_HANDLE gContext = 0;

/* ---- buffer mapping: none (#642, the link without FULL_ES3, gfx/build/03_core.sh) ----
   Emscripten defines glMapBufferRange / glUnmapBuffer only with its FULL_ES3 emulation, which the core no longer links
   (its client-side array emulation cost a getParameter on every glBindVertexArray). Filament's GL backend maps no
   buffer on Emscripten (OpenGLDriver.cpp HAS_MAPBUFFERS 0; readPixels reads with glGetBufferSubData), but two paths
   the core never takes still name the functions (updateBufferObjectUnsynchronized's mapped branch, compiled out by
   that constant at run time, and Engine::readBufferSubData, which the core does not call). Here: no mapping, so a
   caller falls back (both paths test the pointer). */
extern "C" void* glMapBufferRange(GLenum, GLintptr, GLsizeiptr, GLbitfield) { return nullptr; }
extern "C" GLboolean glUnmapBuffer(GLenum) { return GL_TRUE; }

/* ---- C2h: program counter and context loss (the core cannot see either without the platform) ---- */
/* Count linkProgram on this context's WebGL object (emscripten's GL layer calls GLctx.linkProgram by name, so an
   instance property sees every link Filament makes). Installed once per context. */
EM_JS(void, sg_web_hook_context, (int handle), {
  var gl = GL.getContext(handle).GLctx;
  if (gl.__sgLinks !== undefined) return;
  gl.__sgLinks = 0;
  var link = gl.linkProgram;
  gl.linkProgram = function(p) { gl.__sgLinks++; return link.call(gl, p); };
});
EM_JS(uint32_t, sg_web_links, (void), {
  var c = GL.currentContext; return c && c.GLctx.__sgLinks !== undefined ? c.GLctx.__sgLinks >>> 0 : 0xFFFFFFFF;
});
static uint32_t programCount(void) { return sg_web_links(); }
/* GPU time per frame from EXT_disjoint_timer_query_webgl2 (results arrive a frame or more later: WebGL only makes
   query results available after control returns to the browser). Queries are recycled; a disjoint result is dropped. */
EM_JS(int, sg_web_timer_begin, (void), {
  var c = GL.currentContext; if (!c) return 0; var gl = c.GLctx, t = gl.__sgTimer;
  if (t === undefined) { var x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); t = gl.__sgTimer = x ? { x: x, free: [], pending: [], last: -1, active: null } : null; }
  if (!t || gl.isContextLost()) return 0;
  if (!t.active) { t.active = t.free.pop() || gl.createQuery(); gl.beginQuery(t.x.TIME_ELAPSED_EXT, t.active); }
  return 1;
});
EM_JS(void, sg_web_timer_end, (void), {
  var c = GL.currentContext; if (!c) return; var gl = c.GLctx, t = gl.__sgTimer; if (!t || !t.active) return;
  gl.endQuery(t.x.TIME_ELAPSED_EXT); t.pending.push(t.active); t.active = null;
  var disjoint = gl.getParameter(t.x.GPU_DISJOINT_EXT);
  while (t.pending.length && gl.getQueryParameter(t.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
    var q = t.pending.shift(); if (!disjoint) t.last = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; t.free.push(q);
  }
  if (t.pending.length > 32) t.free.push(t.pending.shift()); /* (a stalled GPU must not grow this) */
});
EM_JS(float, sg_web_timer_last, (void), { var c = GL.currentContext, t = c && c.GLctx.__sgTimer; return t ? t.last : -1; });
static int timerBegin(void) { return sg_web_timer_begin(); }
static void timerEnd(void) { sg_web_timer_end(); }
static float timerLast(void) { return sg_web_timer_last(); }
static bool onContextLost(int, const void*, void*) { sg_platform_context(1); return true; /* (preventDefault: allows a restore) */ }
static bool onContextRestored(int, const void*, void*) { sg_platform_context(0); return true; }
/* C2, web only: gfx.js uploads canvases / ImageBitmaps straight into SG_TU_WEB_UPLOAD textures. It needs Emscripten's
   GL object table (GL.textures[name] is the WebGLTexture) and the context, so the module exposes them. */
EM_JS(void, sg_web_expose_gl, (), { Module["sgGL"] = GL; });

extern "C" {

int32_t sg_web_create(const char* canvasSelector, uint32_t width, uint32_t height, uint32_t flags) {
    if (gContext) return SG_E_STATE;
    EmscriptenWebGLContextAttributes a;
    emscripten_webgl_init_context_attributes(&a);
    a.majorVersion = 2;
    a.minorVersion = 0;
    a.antialias = (flags & 1) != 0;
    a.alpha = (flags & 2) != 0;
    a.preserveDrawingBuffer = (flags & 4) != 0;
    a.depth = true;
    a.stencil = false;
    a.premultipliedAlpha = true;
    a.powerPreference = EM_WEBGL_POWER_PREFERENCE_HIGH_PERFORMANCE;
    a.enableExtensionsByDefault = true;
    gContext = emscripten_webgl_create_context(canvasSelector, &a);
    if (gContext <= 0) { gContext = 0; return SG_E_FILAMENT; }
    emscripten_webgl_make_context_current(gContext);
    sg_web_hook_context((int)gContext);                                       /* C2h */
    sg_platform_program_counter(programCount);
    sg_platform_gpu_timer(timerBegin, timerEnd, timerLast);
    emscripten_set_webglcontextlost_callback(canvasSelector, nullptr, false, onContextLost);
    emscripten_set_webglcontextrestored_callback(canvasSelector, nullptr, false, onContextRestored);
    /* the compressed formats Filament can use, as filament.js enables them */
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_s3tc");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_s3tc_srgb");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_astc");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_etc");
    emscripten_webgl_enable_extension(gContext, "EXT_texture_compression_bptc");
    sg_web_expose_gl();
    int32_t r = sg_create(nullptr, width, height, flags);
    if (r != SG_OK) { emscripten_webgl_destroy_context(gContext); gContext = 0; }
    return r;
}

/* Web-only: tear down the core, then release the WebGL context. */
int32_t sg_web_destroy(void) {
    int32_t r = sg_destroy();
    if (gContext) { emscripten_webgl_destroy_context(gContext); gContext = 0; }
    return r;
}

/* ---- C2 platform hooks (skygfx.h): capabilities and GL textures for SG_TU_WEB_UPLOAD ---- */
void sg_platform_caps(SgPlatformCaps* out) {
    *out = SgPlatformCaps{ SG_CAP_WEB_UPLOAD, 1, 1, 1.0f };
    if (emscripten_webgl_enable_extension(gContext, "OES_texture_float_linear")) out->flags |= SG_CAP_FLOAT_LINEAR;
    if (emscripten_webgl_enable_extension(gContext, "EXT_color_buffer_float")) out->flags |= SG_CAP_COLOR_FLOAT;
    if (emscripten_webgl_enable_extension(gContext, "EXT_texture_filter_anisotropic")) {
        out->flags |= SG_CAP_ANISOTROPY;
        glGetFloatv(0x84FF /* GL_MAX_TEXTURE_MAX_ANISOTROPY_EXT */, &out->maxAnisotropy);
    }
    GLint v = 1;
    glGetIntegerv(GL_MAX_SAMPLES, &v); out->maxSamples = uint32_t(v);
    glGetIntegerv(GL_MAX_DRAW_BUFFERS, &v); out->maxDrawBuffers = uint32_t(v);
}

/* Immutable 2D storage, made with the texture binding restored afterwards so Filament's GL state cache stays true. */
uint32_t sg_platform_texture_make(uint32_t width, uint32_t height, uint32_t levels, uint32_t srgb) {
    if (!gContext) return 0;
    GLint prev = 0; glGetIntegerv(GL_TEXTURE_BINDING_2D, &prev);
    GLuint t = 0; glGenTextures(1, &t);
    glBindTexture(GL_TEXTURE_2D, t);
    glTexStorage2D(GL_TEXTURE_2D, GLsizei(levels), srgb ? GL_SRGB8_ALPHA8 : GL_RGBA8, GLsizei(width), GLsizei(height));
    glBindTexture(GL_TEXTURE_2D, GLuint(prev));
    return t;
}

void sg_platform_texture_free(uint32_t glName) {
    if (!gContext || !glName) return;
    GLuint t = glName; glDeleteTextures(1, &t);
}

}
