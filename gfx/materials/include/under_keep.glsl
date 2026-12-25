/* under_keep.glsl: how much of its light a face keeps in shadow (shadow_out.glsl sgShadeKeepN), one that looks down all of it (under_light.glsl) */
highp vec3 underKeep(vec3 n) { return mix(sgShadeKeepN(n, G_LEANK.w * G_LEANSKY), vec3(1.0), smoothstep(0.2, 0.7, -n.y)); }
