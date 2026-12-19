/* Web-only glue: make a WebGL 2 context current on a canvas, then hand over to the platform-neutral core.
   Filament's PlatformWebGL draws into whatever context is current; its swap chain is the canvas. */
#include "skygfx.h"

#include <emscripten/html5.h>

static EMSCRIPTEN_WEBGL_CONTEXT_HANDLE gContext = 0;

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
    /* the compressed formats Filament can use, as filament.js enables them */
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_s3tc");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_s3tc_srgb");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_astc");
    emscripten_webgl_enable_extension(gContext, "WEBGL_compressed_texture_etc");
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

}
