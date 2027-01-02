/* ground_real.glsl: the game's "real ground" colouring of satellite / baked terrain colour (fragment block).

   Kept as the game has it (src: the realGround / rockBands / satColor chunks in the terrain and ground-fade
   programs); only the inputs changed: uniform arrays -> the `gTables` data texture, view-space -> world space,
   cameraPosition -> the camera in user world space (argument `cam`). Used by terrain_low (all variants) and
   sidewalk_low's ground fade (and later the roads' ground fade).

   Parameters (params/ground_real.params): satSun float3; sat float4 (x satGain, y satDeshade, z satDetail);
   satCliff, satWB, satHiR float4; rockK, rockSun, rockRim, rockCliff, rockOpt, rockShd, rockLit, rockVeg,
   rockFace float4 (rockOpt.w, rockFace.w: from what height the last band and the second are). Samplers: satHi (sRGB), gTables
   (RGBA32F; row 2 = rockBand[0..9], see terrain_low.mat; row 3 the bands' colours by height, kern/pen.h rockTable). */

#ifndef GROUND_RB_UNROLL
#define GROUND_RB_UNROLL 0
#endif
#ifndef GTABLES_U
#define GTABLES_U 0
#endif
#ifndef GROUND_NO_RB
#define GROUND_NO_RB 0 /* (#642 ground lean: 1 = no rock bands, exact while rockK.w <= 0, as everywhere the place has none) */
#endif
#if GTABLES_U
vec4 rockBand(int i) { return materialParams.gTablesU[48 + i]; } /* (terrain_low's GTABLES_U candidates: the rows as a uniform array) */
#else
vec4 rockBand(int i) { return texelFetch(materialParams_gTables, ivec2(i, 2), 0); }
#endif

float rkN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(dot(i, vec2(127.1, 311.7)) + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }

vec3 rockBands(vec3 c, vec3 n, highp vec3 p, highp vec3 cam) {
    vec4 rockK = materialParams.rockK, rockSun = materialParams.rockSun, rockRim = materialParams.rockRim, rockCliff = materialParams.rockCliff, rockOpt = materialParams.rockOpt;
    vec4 rockShd = materialParams.rockShd, rockLit = materialParams.rockLit, rockVeg = materialParams.rockVeg, rockFace = materialParams.rockFace;
    highp vec3 vd = cam - p; float dist = length(vd);
    highp float y = p.y - dot(p.xz, rockK.xy) - rockK.z;
    float fw = mix(fwidth(y), dist * 0.0016 / max(abs(dot(n, vd)) / max(dist, 1.0), 0.25), rockShd.w);
    if (rockK.w <= 0.0 || p.y < 1.0) return c;
    float st = 1.0 - n.y, lc = dot(c, vec3(0.2126, 0.7152, 0.0722)), top = smoothstep(-30.0, 30.0, y - rockOpt.w);
    c = mix(c, lc * rockRim.rgb, rockRim.w * top * (1.0 - smoothstep(0.05, 0.2, st)));
    float a = rockK.w * max(smoothstep(rockOpt.y, rockOpt.z, st), rockOpt.x * (1.0 - top));
    /* (snow and ice that hang on a steep face stay what the photograph has there: brighter than any rock of a place with such faces) */
    float snow = smoothstep(0.5, 0.72, lc) * step(0.001, rockShd.w) * smoothstep(1700.0, 2300.0, p.y); a *= 1.0 - snow;
    if (a <= 0.0 && st <= 0.114) return c; /* (no rock in it, and too flat for a wall or a ledge: all below leaves it as it is) */
    /* (what a place's walls have besides layers and ledges, looks.h rock.face: streaks, rust, growth, crooked beds. A place with none, the Canyon, is spared its noise) */
    /* (and neither that nor the layers where there is no rock, a 0: on the Alps' slopes of 28 to 44 degrees, most of a valley's sides, it all came to nothing. 1 ms of 35, Adreno 619) */
    bool face = rockShd.w > 0.0 && a > 0.0; float n1 = 0.5, m = 0.5, fs = 0.0, streak = 0.0, rust = 0.0;
    if (face) {
        highp vec2 q = p.xz + 16.0 * sin(p.zx * vec2(0.0131, 0.0097) + y * vec2(0.0061, -0.0047) + vec2(0.0, 1.9)); fs = 1.0 - smoothstep(2.0, 8.0, fw);
        n1 = rkN(q * 0.043); m = rkN((p.xz + y * vec2(0.55, -0.4)) * 0.0085 + 7.3);
        streak = smoothstep(0.86 - 0.36 * m, 0.98 - 0.36 * m, n1); rust = smoothstep(0.55, 0.85, m) * smoothstep(0.55, 0.3, n1) * (1.0 - streak);
    }
    if (a > 0.0) {
#if GTABLES_U
    vec3 b = rockBand(0).rgb;
#if GROUND_RB_UNROLL
    /* the bands' loop written out (#642 pixel cost candidate: CONVENTIONS.md "Loops"): the same 9 steps in order */
#define RB_STEP(i) { vec4 rb = rockBand(i); b = mix(b, rb.rgb, clamp((y - rb.w) * 0.125 + 0.5, 0.0, 1.0)); }
    RB_STEP(1) RB_STEP(2) RB_STEP(3) RB_STEP(4) RB_STEP(5) RB_STEP(6) RB_STEP(7) RB_STEP(8) RB_STEP(9)
#undef RB_STEP
#else
    for (int i = 1; i < 10; i++) { vec4 rb = rockBand(i); b = mix(b, rb.rgb, clamp((y - rb.w) * 0.125 + 0.5, 0.0, 1.0)); }
#endif
#else
    /* (the same by a table, two reads for eleven: 3.4 ms of a 54 ms picture at the Canyon, Adreno 619. kern/pen.h rockTable: every 2 m from 0 up) */
    highp float hy = clamp(float(y) * 0.5, 0.0, 2046.99); int hi_ = int(hy);
    vec3 b = mix(texelFetch(materialParams_gTables, ivec2(hi_, 3), 0).rgb, texelFetch(materialParams_gTables, ivec2(hi_ + 1, 3), 0).rgb, hy - float(hi_));
#endif
    b *= 1.0 + 0.06 * sin(y * 0.55 + rockFace.z * 5.0 * n1) * (1.0 - rockFace.z * smoothstep(0.75, 0.35, m)) * (1.0 - smoothstep(1.5, 4.0, fw));
    float lb = dot(b, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, b * clamp(mix(1.0, lc / max(lb, 1e-3), 0.3), 0.75, 1.35), a);
    }
    float wall = smoothstep(0.2, 0.55, st) * rockSun.w * (1.0 - snow), sl = smoothstep(-0.1, 0.5, dot(n, rockSun.xyz));
    highp float yy = y + 1.5 * sin(p.x * 0.031 + p.z * 0.023), cy = yy / rockCliff.x;
    float f = fract(cy), h = fract(floor(cy) * 0.618034);
    float cliff = clamp(st * 3.5 - 0.4, 0.0, 1.0), kL = cliff * clamp(1.52 - 4.35 * fw / rockCliff.x, 0.0, 1.0), kJ = cliff * clamp(1.5 - fw, 0.0, 1.0);
    if (kL + kJ > 0.0) { /* (ledges and cracks, as far as a pixel can show one) */
        float lt = 0.35 + 0.5 * h, bench = clamp((f - lt) * 10.0, 0.0, 1.0), u = clamp((0.12 - f) * 10.0, 0.0, 1.0), lip = clamp((f - lt) * 12.5 + 1.0, 0.0, 1.0) - bench;
        highp float t = mix(p.x, p.z, step(abs(n.z), abs(n.x)));
        float sk = clamp(sin(t * (0.35 + 0.3 * h) + h * 6.0 + yy * 0.05) * 1.4 - 0.4, 0.0, 1.0);
        float bw = clamp((y - rockFace.w) / 30.0 + 0.5, 0.0, 1.0), bed = kL * bw;
        float tone = rockCliff.y * bed * (0.3 + 0.7 * h) * (0.25 * lip - 0.47 * u + 0.23 * bench - 0.18)
            - rockCliff.z * kJ * sk * (0.4 - 0.22 * bw - 0.18 * bench) + rockCliff.w * bed * (0.1 * h - 0.05 + 0.05 * sin(yy * 2.9));
        c *= (1.0 + tone) * (1.0 + rockCliff.w * bed * (vec3(-0.07, -0.04, 0.03) + h * vec3(0.09, 0.03, -0.08) - bench * vec3(0.12, 0.13, 0.27)));
    }
    if (face) {
        float rk = a / rockK.w, rk2 = rk * rk * cliff, yb = yy + 9.0 * (n1 - 0.5);
        c *= (1.0 + rockFace.x * rk2 * (0.4 + 0.6 * m) * (0.6 * sin(yb * 0.11) + 0.4 * fs * sin(yb * 0.37 + h * 3.0))) * (1.0 - rockLit.w * rk2 * streak) * (1.0 + rockFace.y * rk2 * rust * vec3(0.06, -0.03, -0.12));
        c = mix(c, rockVeg.rgb * (0.75 + 0.5 * m), rockVeg.w * (1.0 - smoothstep(1700.0, 2300.0, p.y)) * cliff * rk * (1.0 - rk) * 3.0 * smoothstep(0.35, 0.6, n1 * 0.6 + m * 0.4));
    }
    return c * mix(vec3(1.0), mix(rockShd.rgb, rockLit.rgb, sl), wall);
}

/* no ground is whiter than .92; what comes near it goes there ever more slowly, so that snow keeps its hollows and furrows
   (and white: a place's tint is for its meadows and rock) */
vec3 groundTop(vec3 c) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, l * vec3(0.97, 1.0, 1.07), 0.85 * smoothstep(0.6, 1.0, min(c.r, min(c.g, c.b)))); vec3 e = max(c - 0.5, 0.0); return c - e + e / (1.0 + e * 1.7); }

/* (snow up in a mountain place: the photograph has it as white as it can be, and the game's sun on that was past what a screen shows: one flat, yellowish white with no hollow or furrow in it. Up there what is bright is eased
   down, always the brighter the brighter it was, and the paler the nearer it is to snow's own cool white: #1069) */
vec3 snowTop(vec3 c, float y) {
    float up = smoothstep(1700.0, 2300.0, y) * step(0.001, materialParams.rockShd.w); if (up <= 0.0) return c;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), to = 0.5 * (1.0 - exp(-l * 2.3)), w = smoothstep(0.22, 0.5, min(c.r, min(c.g, c.b)));
    return mix(c, mix(c * min(to / max(l, 1e-3), 1.0), to * vec3(0.95, 1.0, 1.09), w), up);
}

vec3 realGround(vec3 c, vec3 n, highp vec3 p, highp vec3 cam) {
    vec3 satSun = materialParams.satSun; float satGain = materialParams.sat.x, satDeshade = materialParams.sat.y;
    float lit = max(dot(n, satSun), 0.0) * 0.75 + 0.25, ref = max(satSun.y, 0.2) * 0.75 + 0.25;
    float k = mix(1.0, clamp(ref / lit, 0.65, 2.0), satDeshade);
    float sh = smoothstep(1.0, 1.6, k);
    float veg = 1.0 - smoothstep(0.08, 0.3, dot(c, vec3(0.3, 0.59, 0.11)));
    c *= vec3(1.0 + 0.05 * veg, 1.0 + 0.02 * veg, 1.0 - 0.2 * veg);
    float cliff = smoothstep(0.42, 0.7, 1.0 - n.y) * (1.0 - smoothstep(0.35, 0.6, dot(c, vec3(0.3, 0.59, 0.11))));
    c = mix(c, materialParams.satCliff.rgb * (0.8 + 0.4 * fract(sin(dot(floor(n.xz * 9.0), vec2(12.9, 78.2))) * 43758.5)), cliff * materialParams.satCliff.a);
#if !GROUND_NO_RB
    c = rockBands(c, n, p, cam);
#endif
    c *= vec3(1.0 + 0.06 * sh, 1.0 + 0.03 * sh, 1.0 - 0.3 * sh);
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, materialParams.satWB.w);
    return snowTop(min(groundTop(c * k * satGain * materialParams.satWB.rgb), vec3(0.92)), p.y);
}

/* realGround with its normal-dependent terms from the vertex stage (#642 ground lean candidates): k (the deshade from the
   normal against satSun), cw (the cliff weight from the normal's slope) and ct (the cliff tint's hash of the normal's
   cell, 0.8 + 0.4 h), interpolated; no rock bands. The colour-dependent terms stay per pixel, as realGround has them */
vec3 realGroundV(vec3 c, float k, float cw, float ct) {
    float sh = smoothstep(1.0, 1.6, k);
    float veg = 1.0 - smoothstep(0.08, 0.3, dot(c, vec3(0.3, 0.59, 0.11)));
    c *= vec3(1.0 + 0.05 * veg, 1.0 + 0.02 * veg, 1.0 - 0.2 * veg);
    float cliff = cw * (1.0 - smoothstep(0.35, 0.6, dot(c, vec3(0.3, 0.59, 0.11))));
    c = mix(c, materialParams.satCliff.rgb * ct, cliff * materialParams.satCliff.a);
    c *= vec3(1.0 + 0.06 * sh, 1.0 + 0.03 * sh, 1.0 - 0.3 * sh);
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, materialParams.satWB.w);
    return min(groundTop(c * k * materialParams.sat.x * materialParams.satWB.rgb), vec3(0.92));
}
