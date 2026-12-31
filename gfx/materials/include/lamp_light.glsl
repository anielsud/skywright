/* lamp_light.glsl: the street lamps' and floodlights' light by night on what stands or drives under them (#1011): warm, from above, some of it thrown back up by the lit ground, as squares_low.mat
   lights the ground itself (its glow); and in what shines the row of lamps overhead, a soft band. on: global slot 31 (CONVENTIONS.md): x in the streets, y where the player's vehicle is. 0 by day: nothing added */
vec3 lampLight(vec3 albedo, float rough, float metal, vec3 N, vec3 V, float on) {
    if (on <= 0.0) return vec3(0.0);
    vec3 R = reflect(-V, N); float band = smoothstep(0.12, 0.5, R.y) * (1.0 - 0.6 * smoothstep(0.75, 1.0, R.y)), dim = 0.30 + 0.25 * R.y;
    float f = exp2((-5.55473 * max(dot(N, V), 0.0) - 6.98316) * max(dot(N, V), 0.0)) * (1.0 - 0.7 * rough);
    vec3 spec = mix(vec3(0.04), albedo, metal) * (1.0 - f) + f;
    return vec3(1.0, 0.86, 0.66) * on * (albedo * (1.0 - metal) * max(0.42 + 0.44 * N.y, 0.1) + spec * mix(band, dim, clamp(rough * 1.6, 0.0, 1.0)));
}
