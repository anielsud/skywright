/* globals.glsl: where the shared includes read their FRAME-WIDE values (fog, sun, sky light, exposure, envLite), both
   blocks. Chosen at compile time by SG_GLOBALS (the material defines it before its first #include; undefined = 0):

     SG_GLOBALS 0  per material-instance parameters, as S1's first materials declare them (the FOG_PARAMS,
                   LIGHT_PARAMS and STD_PARAMS templates): materialParams.fogLin, .sunDir, ... The water, cloud, deck,
                   precipitation, stream and fall materials use this.
                   (Never write a dollar-brace template reference in an include, even in a comment: matc substitutes
                   templates over the whole text and, meeting one it was not given, substitutes none, so the header
                   fails to parse.)
     SG_GLOBALS 1  the core's global slots (gfx/INTERFACE.md section 7): slots 0-3 from Filament's per-view material
                   globals (getMaterialGlobal0..3, free), slots 4-31 from the material's gGlobals parameter, which the
                   material declares with the SG_GLOBALS_PARAM template in its parameter list (and none of the
                   per-instance fog / light / env values). The core delivers it; never set or bind it yourself. Two
                   routes for slots 4-31, chosen by the bake (gfx/build/materials.py picks the template's text from the
                   define SG_GLOBALS_TEX, given per output in materials.json):
                     SG_GLOBALS_TEX 0 (default)  a uniform array, float4[28] gGlobals (params/globals.params): element
                                                 i = slot 4 + i; the core gives every instance new values only on a
                                                 frame where one changed. No texture read.
                     SG_GLOBALS_TEX 1            the core's 32x1 RGBA32F globals texture (params/globals_tex.params),
                                                 one texelFetch per read: the old route, kept for comparison (the
                                                 globals bench).
                   sgGlobal(k) reads slot k, for k = 4..31 (slots 0-3: getMaterialGlobal0..3() or the G_* macros).
                   Per-frame values travel per view: fogLE0 (slot 11 z) in slot 2 w (G_FOGMODE puts it back), the
                   crowd's clock (slot 7 x) in slot 1 w (sgGlobal(7) reads it there).

   The slot table (what each slot holds, and who writes it) is in gfx/materials/CONVENTIONS.md, "Global slots"; the
   game writes them in src/gfx/layers/frameGlobals.js. Renaming a slot touches only these macros, that table and the
   writer. Values are written as given (no colour conversion). */
#ifndef SG_GLOBALS_GLSL
#define SG_GLOBALS_GLSL
#ifndef SG_GLOBALS
#define SG_GLOBALS 0
#endif

#ifndef SG_HDR
#define SG_HDR 0
#endif
#ifndef SG_HDR_GAIN0
#define SG_HDR_GAIN0 0.25 /* (a per-instance material's fixed glow gain: the material may set its own before its includes) */
#endif

#ifndef SG_GLOBALS_TEX
#define SG_GLOBALS_TEX 0
#endif

/* the film grade (#874: kern/air.h film): x contrast, y saturation, z warmth; 0: none. Per view, so every material has it, whatever its SG_GLOBALS */
#define G_FILM       (getMaterialGlobal2().xyz)

#if SG_GLOBALS
/* Slot 7 x (the crowd's clock) changes every frame: the game sends it per view, in slot 1's w (frameGlobals.js), so that
   it never makes the core give every instance new values; sgGlobal(7) reads it from there (k is a constant at every
   call, so the test folds away). */
#if SG_GLOBALS_TEX
highp vec4 sgGlobal(int k) { return k == 7 ? vec4(getMaterialGlobal1().w, 0.0, 0.0, 0.0) : texelFetch(materialParams_gGlobals, ivec2(k, 0), 0); }
#else
highp vec4 sgGlobal(int k) { return k == 7 ? vec4(getMaterialGlobal1().w, 0.0, 0.0, 0.0) : materialParams.gGlobals[k - 4]; }
#endif
#define G_SUNDIR     (getMaterialGlobal0().xyz)
#define G_EXPOSURE   (getMaterialGlobal0().w)
#define G_SUNCOLOR   (getMaterialGlobal1().xyz)
#define G_AMBIENT    (vec3(getMaterialGlobal3().y)) /* (a picture's own: kept per view) */
#define G_HEMIDIR    (sgGlobal(4).xyz)
#define G_HEMISKY    (sgGlobal(5).xyz)
#define G_HEMIGROUND (sgGlobal(6).xyz)
#define G_LEAFSKY    (sgGlobal(6).w) /* (#1063: how much of the sky's light leaves pass on: kern/weather.h) */
#define G_FOGLIN     (sgGlobal(10))
#define G_FOGMODE    (vec4(sgGlobal(11).xy, getMaterialGlobal2().w, sgGlobal(11).w)) /* z fogLE0: per view, slot 2 w */
#define G_FOGSUN     (sgGlobal(12))
#define G_FOGLA      (sgGlobal(13).xyz)
#define G_FOGLB      (sgGlobal(14).xyz)
#define G_FOGLC      (sgGlobal(15).xyz)
#define G_FOGLP      (sgGlobal(16).xyz)
#define G_FOGLZ      (sgGlobal(17).xyz)
#define G_FOGLEXT    (sgGlobal(18).xyz)
#define G_FOGLGLOW   (sgGlobal(19).xyz)
#define G_FOGLSF     (sgGlobal(20))
#define G_FOGLH      (sgGlobal(21))
#define G_ENVLITE    (sgGlobal(22))
#define G_ENVZEN     (sgGlobal(23).xyz)
#define G_ENVGND     (sgGlobal(24).xyz)
#define G_LEANSKY    (sgGlobal(25).xyz)
#define G_LEANK      (sgGlobal(26))
#define G_SHFILL     (sgGlobal(28).x) /* (#642 Medium 3: the share of the lean sky fill a shadow keeps, by tier: quality.js SHADOWS fillKeep) */
#define G_HDR        (sgGlobal(27)) /* (#642 Medium 3, the glow twins (SG_HDR): x the highlight's gain, 0 with post-processing or bloom off; y Classic's bloom threshold) */
#else
#define G_SUNDIR     (materialParams.sunDir)
#define G_EXPOSURE   (materialParams.exposure)
#define G_SUNCOLOR   (materialParams.sunColor)
#define G_AMBIENT    (materialParams.ambient)
#define G_HEMIDIR    (materialParams.hemiDir)
#define G_HEMISKY    (materialParams.hemiSky)
#define G_HEMIGROUND (materialParams.hemiGround)
#define G_FOGLIN     (materialParams.fogLin)
#define G_FOGMODE    (materialParams.fogMode)
#define G_FOGSUN     (materialParams.fogSun)
#define G_FOGLA      (materialParams.fogLA)
#define G_FOGLB      (materialParams.fogLB)
#define G_FOGLC      (materialParams.fogLC)
#define G_FOGLP      (materialParams.fogLP)
#define G_FOGLZ      (materialParams.fogLZ)
#define G_FOGLEXT    (materialParams.fogLExt)
#define G_FOGLGLOW   (materialParams.fogLGlow)
#define G_FOGLSF     (materialParams.fogLSF)
#define G_FOGLH      (materialParams.fogLH)
#define G_ENVLITE    (materialParams.envLite)
#define G_ENVZEN     (materialParams.envZen)
#define G_ENVGND     (materialParams.envGnd)
#define G_LEANSKY    (materialParams.leanSky)
#define G_LEANK      (materialParams.leanK)
#define G_SHFILL     (0.0)
#define G_HDR        (vec4(SG_HDR_GAIN0, 4.0, 0.0, 0.0)) /* (#642 Medium 3: a per-instance material (the sky) has no slot 27: Classic's day threshold, a fixed gain) */
#endif
#endif
