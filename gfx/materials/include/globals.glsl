/* globals.glsl: where the shared includes read their FRAME-WIDE values (fog, sun, sky light, exposure, envLite), both
   blocks. Two deliveries, chosen at compile time by SG_GLOBALS (the material defines it before its first #include;
   undefined = 0):

     SG_GLOBALS 0  per material-instance parameters, as S1's first materials declare them (the FOG_PARAMS,
                   LIGHT_PARAMS and STD_PARAMS templates): materialParams.fogLin, .sunDir, ... building_low uses this.
                   (Never write a dollar-brace template reference in an include, even in a comment: matc substitutes
                   templates over the whole text and, meeting one it was not given, substitutes none, so the header
                   fails to parse.)
     SG_GLOBALS 1  the core's global slots (gfx/INTERFACE.md section 7), set once per frame for every material: slots 0-2
                   from Filament's per-view material globals (getMaterialGlobal0..2, no sampler), the rest from the
                   core's 32x1 RGBA32F globals texture. The material then declares
                       { type : sampler2d, name : gGlobals, format : float, precision : high }
                   (the core binds it; never bind it yourself) and none of the per-instance fog / light / env values.

   The slot table (what each slot holds, and who writes it) is in gfx/materials/CONVENTIONS.md, "Global slots"; the
   game writes them in src/gfx/layers/frameGlobals.js. Renaming a slot touches only these macros, that table and the
   writer. Values are written as given (no colour conversion). */
#ifndef SG_GLOBALS_GLSL
#define SG_GLOBALS_GLSL
#ifndef SG_GLOBALS
#define SG_GLOBALS 0
#endif

#if SG_GLOBALS
highp vec4 sgGlobal(int k) { return texelFetch(materialParams_gGlobals, ivec2(k, 0), 0); }
#define G_SUNDIR     (getMaterialGlobal0().xyz)
#define G_EXPOSURE   (getMaterialGlobal0().w)
#define G_SUNCOLOR   (getMaterialGlobal1().xyz)
#define G_AMBIENT    (getMaterialGlobal2().xyz)
#define G_HEMIDIR    (sgGlobal(4).xyz)
#define G_HEMISKY    (sgGlobal(5).xyz)
#define G_HEMIGROUND (sgGlobal(6).xyz)
#define G_FOGLIN     (sgGlobal(10))
#define G_FOGMODE    (sgGlobal(11))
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
#endif
#endif
