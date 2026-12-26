/* lean_fill.glsl: Low's stand-in for the sky's light on the city (irradiance): the lean sky fill, uLeanK.x x the hemisphere light's
   sky colour, on a wall or a roof, and none of it on a face as far as it looks down: it sees no sky, only the ground, and gets what
   the environment's ground colour gives, as above Low (lean_env.glsl leanEnvFill, 1.8: quality.js LOOK.k). Without this the underside
   of a building over a road was light blue at Low, brown from Medium up. Needs globals.glsl (SG_GLOBALS 1). */
vec3 leanFillLow(vec3 n) { return mix(G_LEANK.x * G_LEANSKY, (3.14159265 * 1.8 * G_ENVLITE.w) * G_ENVGND, clamp(-n.y, 0.0, 1.0)); }
