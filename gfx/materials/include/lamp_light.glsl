/* lamp_light.glsl: the street lamps' and floodlights' light by night on what stands or drives under them (#1011): warm, from above, some of it thrown back up by the lit ground, as squares_low.mat
   lights the ground itself (its glow); and in what shines the row of lamps overhead, a soft band. on: global slot 31 (CONVENTIONS.md): x in the streets, y where the player's vehicle is. 0 by day: nothing added.
   (no branch: the tablet's chip pays for both sides of one) */
vec3 lampLit(vec3 albedo, vec3 N, float on) { return vec3(1.0, 0.86, 0.66) * (on * max(0.42 + 0.44 * N.y, 0.1)) * albedo; } // (what doesn't shine: people)
vec3 lampLight(vec3 albedo, float rough, float metal, vec3 N, vec3 V, float on) {
    float nv = max(dot(N, V), 0.0), up = 2.0 * nv * N.y - V.y, g = 1.0 - nv, f = g * g; f = f * f * (1.0 - 0.7 * rough);
    float band = clamp(up * 2.6 - 0.31, 0.0, 1.0) * (1.6 - 0.8 * max(up, 0.25)), dim = 0.30 + 0.25 * up;
    vec3 spec = mix(vec3(0.04), albedo, metal) * (1.0 - f) + f;
    return vec3(1.0, 0.86, 0.66) * on * (albedo * ((1.0 - metal) * max(0.42 + 0.44 * N.y, 0.1)) + spec * mix(band, dim, clamp(rough * 1.6, 0.0, 1.0)));
}
