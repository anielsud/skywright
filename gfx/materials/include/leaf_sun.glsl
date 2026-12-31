/* leaf_sun.glsl: how much of the sun is taken from a plant at p (the world's place), 0..1: by the hills (the terrain's sun shadow,
   tShadow and tsh) and by the buildings (shade_in.glsl, 0.8 of it). For the vertex stage: a corner of a tree is as fine as either
   picture is, and reading the hills' for every pixel of every leaf was a good part of what trees cost on the tablet (#940). */
float leafSunTaken(highp vec3 p) {
    highp vec4 S = materialParams.tsh; highp vec2 st = (p.xz - S.xy) / S.z; float ts = 1.0;
    if (st.x > 0.0 && st.y > 0.0 && st.x < 1.0 && st.y < 1.0) ts = mix(1.0, textureLod(materialParams_tShadow, st, 0.0).r, S.w);
    return 1.0 - ts * (1.0 - 0.8 * shadeIn(p - getUserWorldFromWorldMatrix()[3].xyz));
}
