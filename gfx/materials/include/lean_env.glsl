/* lean_env.glsl (#642 low sun): the sky light and the reflections Classic's facade program gets from its reflection
   environment above Low (src/world.js updateEnv: a PMREM of the sky dome and a ground disc, times environmentIntensity),
   in their cheapest form, from the global slots New mode already sends at every tier: envLite (slot 22: the sky's horizon
   colour, w the environment's strength), envZen (23: its zenith), envGnd (24: the ground disc's colour). No texture read.

   Why (tools/gfx/lowsun.py, STATUS.md "Low sun"): the lean programs light a wall with Low's stand-in for that
   environment, the lean sky fill (uLeanK.x x the hemisphere light's sky colour: 2 x, the same on every face). Against
   Classic Medium and High the fill is about 1.5 times as bright on a wall and much bluer (the hemisphere's sky colour,
   not the horizon's, which at low sun is warm), and windows show that blue sky whichever way they face; Classic's
   environment lights a wall with half the sky (mostly its bright horizon) and half the dark ground, and its panes
   reflect what their reflected ray meets: from the air, the towers and the ground below the skyline, dark.

   Used above Low only (facade_lean.mat LEAN_ROOMS, the tiers' own outputs), switched at run time by G_LOOK (slot 29,
   quality.js LOOK): Low's programs do not include this file.

   Needs globals.glsl (SG_GLOBALS 1). */

/* slot 29 (CONVENTIONS.md "Global slots"): x the walls' sky light from the environment (1) or the lean sky fill (0), y its
   strength, z the panes' reflection by their reflected ray (1) or the lean sky (0), w the sun's sheen on the walls (leanEnvSheen) */
#define G_LOOK (sgGlobal(29))

/* the sky's radiance at a direction's height y (the sine of its elevation): the horizon's colour into the zenith's */
vec3 leanEnvSky(float y) { return mix(G_ENVLITE.rgb, G_ENVZEN, sqrt(clamp(y, 0.0, 1.0))); }

/* what a surface of normal n gets from the environment, as Classic's diffuse IBL: albedo x this (three's irradiance x
   BRDF_Lambert), i.e. the cosine-weighted mean radiance round n: for a roof the high sky (0.05 horizon + 0.95 zenith),
   for a wall half the sky (0.4 / 0.6) and half the ground; the shares and G_LOOK.y (quality.js LOOK.k) chosen by measuring
   against Classic Medium (tools/gfx/lowsun.py: walls by their face to the sun, roofs, 7.6 to 18.5 h). Times the
   environment's strength */
vec3 leanEnvFill(vec3 n) {
    vec3 hz = G_ENVLITE.rgb, zen = G_ENVZEN, up = clamp(n.y, 0.0, 1.0) * vec3(1.0);
    vec3 skyL = mix(hz * 0.4 + zen * 0.6, hz * 0.05 + zen * 0.95, up);
    return (G_ENVLITE.w * G_LOOK.y) * mix(G_ENVGND, skyL, 0.5 + 0.5 * n.y);
}

/* the sun's light a rough wall gives back off its surface, whatever its colour (Classic's walls are a rough dielectric,
   three's MeshStandard: a broad, faint highlight of the sun's own colour on the faces it lights): G_LOOK.w of the sun's
   Lambert term, added to the lit colour only (a shadow takes it) */
vec3 leanEnvSheen(vec3 n) { return clamp(dot(n, G_SUNDIR), 0.0, 1.0) * G_SUNCOLOR * (RECIPROCAL_PI * G_LOOK.w); }

/* a shadow's share of the light (include/shadow_out.glsl sgShadeKeepN's form) with the environment's light kept whole:
   three's shadow takes away only the sun's */
highp vec3 leanEnvKeep(vec3 n) {
    highp vec3 sky = max(G_AMBIENT + mix(G_HEMIGROUND, G_HEMISKY, 0.5 * dot(n, G_HEMIDIR) + 0.5), vec3(0.0)) + 3.14159265 * leanEnvFill(n);
    highp vec3 sun = clamp(dot(n, G_SUNDIR), 0.0, 1.0) * G_SUNCOLOR;
    return sky / max(sun + sky, vec3(1e-4));
}

float leanEnvH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

/* the radiance along a pane's reflected ray R: the sky by its height over the horizon, the ground below
   it; and for the coated glass in a city (city: uProf.x) the towers round it, as Classic's BLD_GLASS draws them
   (src/buildings.js): a stepped skyline by the ray's bearing, each step a few degrees, lower seen from high up (ly: the
   pane's height over the ground), the towers' faces in the light of the horizon (the wall's own environment light,
   greyed by a hash a step). seed: the building's hash; fpB: bays a pixel (the skyline's edge softened far off) */
vec3 leanEnvRefl(vec3 R, float seed, float ly, float fpB, float city, float glass) {
    vec3 c = G_ENVLITE.w * mix(G_ENVGND, leanEnvSky(R.y), smoothstep(-0.03, 0.01, R.y));
    /* (the bearing as a diamond angle, 0..4 round the compass: Classic's atan's steps of 1/7 radian, about 11 a quarter) */
    float rl = abs(R.x) + abs(R.z) + 1e-5, el = R.y / rl, dq = R.z / rl, az = mix(3.0 + dq, 1.0 - dq, step(0.0, R.x));
    float bi = floor(az * 11.0 + seed * 0.37), nh = leanEnvH(vec2(bi, seed * 0.1 + 4.0));
    float sk = (0.03 + 0.55 * nh * nh) * clamp(1.5 - ly / 260.0, 0.1, 1.0), ew = 0.006 + 0.02 * fpB;
    float occ = (1.0 - smoothstep(sk - ew, sk + ew, el)) * city * glass;
    /* (the towers' faces: a wall's environment light, leanEnvFill of a level normal, greyed by a hash a step) */
    vec3 nb = (G_ENVLITE.w * G_LOOK.y) * mix(G_ENVGND, G_ENVLITE.rgb * 0.4 + G_ENVZEN * 0.6, 0.5) * mix(vec3(0.2, 0.22, 0.25), vec3(0.42, 0.38, 0.32), leanEnvH(vec2(bi, 3.0)));
    /* (#874: their floors, rows of windows darker than the wall between them, and bays; each tower's own, some all strips, some all bands. Gone where they'd be finer than a pixel) */
    float nf = 38.0 + 30.0 * leanEnvH(vec2(bi, 7.0)), kd = leanEnvH(vec2(bi, 9.0)), fl = abs(fract(el * nf) - 0.5), ba = abs(fract(az * 11.0 * (6.0 + floor(8.0 * leanEnvH(vec2(bi, 5.0))))) - 0.5);
    float pane = max(1.0 - smoothstep(0.27, 0.4, fl), step(kd, 0.35)) * max(1.0 - smoothstep(0.22, 0.36, ba), step(0.72, kd));
    nb *= mix(1.0, 1.16 - 0.42 * pane, 1.0 - smoothstep(0.02, 0.12, fpB));
    return mix(c, nb, occ);
}
