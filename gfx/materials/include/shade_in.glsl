/* shade_in.glsl (#874): the buildings' shade on what stands in it (walls, roofs, trees, cars, people), where no shadows are cast
   (Low and Medium). The picture is kern/groundShade.h's: red how much of the sun the buildings take there, green the height (m,
   the world's) up to which they take it. The core binds it (SG_SHADE_PARAM in the parameter list, never set by a layer) and
   global slot 30 y says how much of it counts (0: none, or no picture).
   Include it before the light includes: from here on the sun's colour is times sgSun, which a material sets to 1 - shadeIn(). */
#include "globals.glsl"
#ifndef SG_SHADOW
#define SG_SHADOW 0
#endif
float sgSun = 1.0;
#undef G_SUNCOLOR
#define G_SUNCOLOR (getMaterialGlobal1().xyz * sgSun)
/* p: a place as the shader has it (getWorldPosition(), material.worldPosition: beside the camera). The share of the sun taken
   there, 0..1. The picture is 2048 m wide and goes round; faded out from 640 to 880 m off, as the ground's (groundShade.h NEAR,
   GONE; by the square of the distance). A tree takes 0.8 of it: its leaves and bark have little light of the sky's here, and
   what the street gives back to them is not worked out (a trunk in the shade was black) */
float shadeIn(highp vec3 p) {
#if SG_SHADOW
    return 0.0;
#else
    highp vec3 at = p + getUserWorldFromWorldMatrix()[3].xyz; highp vec2 s = textureLod(materialParams_gShade, at.xz * (1.0 / 2048.0), 0.0).rg, d = p.xz - getWorldCameraPosition().xz;
    return s.x * clamp((s.y - at.y) * 0.4 - 0.4, 0.0, 1.0) * clamp((774400.0 - dot(d, d)) * (1.0 / 364800.0), 0.0, 1.0) * sgGlobal(30).y;
#endif
}
/* a wall's or a roof's: looked up 3 m out from its face, clear of its own building in the picture; not at all where it is turned
   from the sun anyway */
float shadeInWall(highp vec3 p, vec3 n) { return dot(n, G_SUNDIR) > 0.0 ? shadeIn(p + vec3(n.x, 0.0, n.z) * 3.0) : 0.0; }
