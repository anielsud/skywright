// src/gfx/gfx.js postScreen() as it was in JavaScript, for tools/test/fxdraw.js: P, a renderer's packet
const OP = { POST_SCREEN: 0x0252 };
export const postScreenOf = (P) => ({
    /* #642 Ultra post: the screen effects over view 1, absolute state (sent again when anything in it changes): mats
       { screen, ao, aoBlur, shafts, shafts2 } material ids (none: everything let go of), each effect an object while it is
       wanted, else null: ao { radiusK, rMin, rMax, maxDist, strength }, shafts { u, v, k, tint: [3] }, shock (a number, 0
       off), shimmer { time, seg: 16 floats, par: 8 }. No effect: view 1 is drawn as without it. INTERFACE.md POST_SCREEN */
    postScreen(mats, { ao = null, shafts = null, shock = 0, shimmer = null } = {}) {
      const m = mats || {}, A = ao || {}, S = shafts || {}, Z = shimmer || {};
      P.begin(OP.POST_SCREEN).u32(mats ? (ao ? 1 : 0) | (shafts ? 2 : 0) | (shock > 0 ? 4 : 0) | (shimmer ? 8 : 0) : 0).u32(m.screen || 0).u32(m.ao || 0).u32(m.aoBlur || 0).u32(m.shafts || 0).u32(m.shafts2 || 0)
        .f32(A.radiusK ?? 0).f32(A.rMin ?? 0).f32(A.rMax ?? 0).f32(A.maxDist ?? 1).f32(A.strength ?? 0)
        .f32(S.u ?? 0).f32(S.v ?? 0).f32(S.k ?? 0).f32s(S.tint || [0, 0, 0], 3).f32(shock).f32(Z.time ?? 0).f32s(Z.seg || new Float32Array(16), 16).f32s(Z.par || new Float32Array(8), 8).end();
    },
}).postScreen;
