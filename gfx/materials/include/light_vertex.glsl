/* light_vertex.glsl: the Low lighting evaluated in the VERTEX stage, as factors of the albedo (#642 ground lean).

   The ground programs light an albedo that the pixel computes (texture, pattern, paint) with light that depends only on
   the normal (and, for the standard model, the view direction). With metalness 0 both models split exactly into
       lit = albedo * A + S          (+ the material's emissive, added in the fragment)
   where A and S do not depend on the albedo. The vertex stage evaluates A and S and passes them in variables; the
   fragment does one multiply-add. Exact on a planar triangle for Lambert (A and S depend on the normal only); for the
   standard model the view-dependent parts (GGX, the envLite reflection, the DFG fit) are interpolated linearly across
   the triangle (Gouraud), and the roughness takes no screen-derivative term (zero on a planar triangle anyway).
   Candidates only (#642 ground lean; CONVENTIONS.md "Cheap ground programs"). Needs light_lambert.glsl (included). */
#include "light_lambert.glsl"

/* terrain_low's Lambert with the game's small lift from direct and sky light (sunScale: the terrain shadow, 1 without):
   lit = diffuse * a + e */
void lambertFactors(vec3 n, float sunScale, out vec3 a, out vec3 e) {
    vec3 sun = clamp(dot(n, G_SUNDIR), 0.0, 1.0) * G_SUNCOLOR * sunScale;
    vec3 irr = lambertIrradiance(n, G_LEANK.w * G_LEANSKY);
    a = (sun + irr) * RECIPROCAL_PI;
    e = 0.012 * RECIPROCAL_PI * sun + 0.008 * RECIPROCAL_PI * vec3(dot(irr, vec3(0.2126, 0.7152, 0.0722)));
}

float lvPow2(float x) { return x * x; }

/* light_standard.glsl's standardLight with metalness 0 (specular colour 0.04, f90 1), split into a (times the albedo)
   and s (added): the same terms in the same order */
void standardFactors(vec3 N, vec3 V, float roughnessFactor, out vec3 a, out vec3 s) {
    float roughness = min(max(roughnessFactor, 0.0525), 1.0);
    const vec3 specularColor = vec3(0.04);
    const float specularF90 = 1.0;
    vec3 L = G_SUNDIR;
    vec3 irrSun = clamp(dot(N, L), 0.0, 1.0) * G_SUNCOLOR;
    float alpha = lvPow2(roughness), a2 = lvPow2(alpha);
    vec3 H = normalize(L + V);
    float dotNL = clamp(dot(N, L), 0.0, 1.0), dotNV = clamp(dot(N, V), 0.0, 1.0), dotNH = clamp(dot(N, H), 0.0, 1.0), dotVH = clamp(dot(V, H), 0.0, 1.0);
    float fresnel = exp2((-5.55473 * dotVH - 6.98316) * dotVH);
    vec3 F = specularColor * (1.0 - fresnel) + (specularF90 * fresnel);
    float gv = dotNL * sqrt(a2 + (1.0 - a2) * lvPow2(dotNV)), gl = dotNV * sqrt(a2 + (1.0 - a2) * lvPow2(dotNL));
    float Vis = 0.5 / max(gv + gl, 1e-6), D = 0.3183098861837907 * a2 / lvPow2(lvPow2(dotNH) * (a2 - 1.0) + 1.0);
    vec3 directSpecular = irrSun * F * (Vis * D);
    vec3 irradiance = G_AMBIENT + hemiIrradiance(N);
    vec3 iblIrradiance = vec3(0.0), radiance = vec3(0.0);
    float K = G_ENVLITE.a;
    if (K > 0.0) {
        vec3 hz = G_ENVLITE.rgb, zen = G_ENVZEN, gnd = G_ENVGND;
        vec3 eSky = (hz + zen) * 0.5;
        iblIrradiance += (3.141592653589793 * K) * mix(gnd, eSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 eR = reflect(-V, N);
        vec3 eC = mix(gnd, mix(hz, zen, sqrt(clamp(eR.y, 0.0, 1.0))), smoothstep(-0.04, 0.04, eR.y));
        eC = mix(eC, mix(gnd, eSky, clamp(eR.y * 0.5 + 0.5, 0.0, 1.0)), roughness);
        radiance += K * eC;
    }
    const vec4 c0 = vec4(-1, -0.0275, -0.572, 0.022);
    const vec4 c1 = vec4(1, 0.0425, 1.04, -0.04);
    vec4 r = roughness * c0 + c1;
    float a004 = min(r.x * r.x, exp2(-9.28 * dotNV)) * r.x + r.y;
    vec2 fab = vec2(-1.04, 1.04) * a004 + r.zw;
    vec3 FssEss = specularColor * fab.x + specularF90 * fab.y;
    float Ems = 1.0 - (fab.x + fab.y);
    vec3 Favg = specularColor + (1.0 - specularColor) * 0.047619;
    vec3 multiScattering = FssEss * Favg / (1.0 - Ems * Favg) * Ems;
    vec3 totalScattering = FssEss + multiScattering;
    vec3 cosineWeighted = iblIrradiance * RECIPROCAL_PI;
    a = irrSun * RECIPROCAL_PI + irradiance * RECIPROCAL_PI + (1.0 - max(max(totalScattering.r, totalScattering.g), totalScattering.b)) * cosineWeighted;
    s = directSpecular + radiance * FssEss + multiScattering * cosineWeighted;
}
