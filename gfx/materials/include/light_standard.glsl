/* light_standard.glsl: three r170's MeshStandardMaterial lighting at Low, plus the game's `envLite` (fragment).

   At Low the game has no environment map: its envLite patch (src/shaders.js) stands in for image-based light with
   a three-colour sky (horizon, zenith, ground): diffuse irradiance from the normal's height, a reflected colour
   from the reflection vector's height, blurred towards the irradiance with roughness. The rest is three's own
   physical model as captured: GGX specular + Lambert diffuse from the sun, hemisphere and ambient, the
   multi-scattering split of the indirect light (computeMultiscattering), geometric roughness from the screen
   derivatives of the normal. All directions world space; the derivative term uses the VIEW-space normal as three
   does (the per-component maximum is not rotation invariant).

   Parameters: params/light.params, plus params/standard.params: envLite float4 (rgb horizon, a strength K),
   envZen float3, envGnd float3, rough float2 (x roughness, y metalness). */

float pow2(const in float x) { return x * x; }

vec3 F_Schlick(const in vec3 f0, const in float f90, const in float dotVH) {
    float fresnel = exp2((-5.55473 * dotVH - 6.98316) * dotVH);
    return f0 * (1.0 - fresnel) + (f90 * fresnel);
}
float V_GGX_SmithCorrelated(const in float alpha, const in float dotNL, const in float dotNV) {
    float a2 = pow2(alpha);
    float gv = dotNL * sqrt(a2 + (1.0 - a2) * pow2(dotNV));
    float gl = dotNV * sqrt(a2 + (1.0 - a2) * pow2(dotNL));
    return 0.5 / max(gv + gl, 1e-6);
}
float D_GGX(const in float alpha, const in float dotNH) {
    float a2 = pow2(alpha);
    float denom = pow2(dotNH) * (a2 - 1.0) + 1.0;
    return 0.3183098861837907 * a2 / pow2(denom);
}
vec3 BRDF_GGX(vec3 L, vec3 V, vec3 N, vec3 f0, float f90, float roughness) {
    float alpha = pow2(roughness);
    vec3 H = normalize(L + V);
    float dotNL = clamp(dot(N, L), 0.0, 1.0), dotNV = clamp(dot(N, V), 0.0, 1.0), dotNH = clamp(dot(N, H), 0.0, 1.0), dotVH = clamp(dot(V, H), 0.0, 1.0);
    return F_Schlick(f0, f90, dotVH) * (V_GGX_SmithCorrelated(alpha, dotNL, dotNV) * D_GGX(alpha, dotNH));
}
vec2 DFGApprox(vec3 N, vec3 V, float roughness) {
    float dotNV = clamp(dot(N, V), 0.0, 1.0);
    const vec4 c0 = vec4(-1, -0.0275, -0.572, 0.022);
    const vec4 c1 = vec4(1, 0.0425, 1.04, -0.04);
    vec4 r = roughness * c0 + c1;
    float a004 = min(r.x * r.x, exp2(-9.28 * dotNV)) * r.x + r.y;
    return vec2(-1.04, 1.04) * a004 + r.zw;
}

/* outgoing radiance of a standard material: albedo, roughnessFactor, metalnessFactor, world normal N (already
   perturbed), nGeo = the unperturbed world normal (for the derivative term), V = direction to the camera */
vec3 standardLight(vec3 albedo, float roughnessFactor, float metalnessFactor, vec3 N, vec3 nGeo, vec3 V, vec3 emissive) {
    vec3 diffuseColor = albedo * (1.0 - metalnessFactor);
    vec3 nView = mat3(getViewFromWorldMatrix()) * nGeo;
    vec3 dxy = max(abs(dFdx(nView)), abs(dFdy(nView)));
    float roughness = min(max(roughnessFactor, 0.0525) + max(max(dxy.x, dxy.y), dxy.z), 1.0);
    vec3 specularColor = mix(vec3(0.04), albedo, metalnessFactor);
    const float specularF90 = 1.0;
    /* sun */
    vec3 L = materialParams.sunDir;
    vec3 irrSun = clamp(dot(N, L), 0.0, 1.0) * materialParams.sunColor;
    vec3 directSpecular = irrSun * BRDF_GGX(L, V, N, specularColor, specularF90, roughness);
    vec3 directDiffuse = irrSun * (RECIPROCAL_PI * diffuseColor);
    /* ambient + hemisphere */
    vec3 irradiance = materialParams.ambient + hemiIrradiance(N);
    vec3 indirectDiffuse = irradiance * (RECIPROCAL_PI * diffuseColor);
    /* envLite: the sky stand-in for image-based light */
    vec3 iblIrradiance = vec3(0.0), radiance = vec3(0.0);
    float K = materialParams.envLite.a;
    if (K > 0.0) {
        vec3 hz = materialParams.envLite.rgb, zen = materialParams.envZen, gnd = materialParams.envGnd;
        vec3 eSky = (hz + zen) * 0.5;
        iblIrradiance += (3.141592653589793 * K) * mix(gnd, eSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 eR = reflect(-V, N);
        vec3 eC = mix(gnd, mix(hz, zen, sqrt(clamp(eR.y, 0.0, 1.0))), smoothstep(-0.04, 0.04, eR.y));
        eC = mix(eC, mix(gnd, eSky, clamp(eR.y * 0.5 + 0.5, 0.0, 1.0)), roughness);
        radiance += K * eC;
    }
    /* three's RE_IndirectSpecular_Physical with multi-scattering */
    vec2 fab = DFGApprox(N, V, roughness);
    vec3 FssEss = specularColor * fab.x + specularF90 * fab.y;
    float Ems = 1.0 - (fab.x + fab.y);
    vec3 Favg = specularColor + (1.0 - specularColor) * 0.047619;
    vec3 multiScattering = FssEss * Favg / (1.0 - Ems * Favg) * Ems;
    vec3 totalScattering = FssEss + multiScattering;
    vec3 cosineWeighted = iblIrradiance * RECIPROCAL_PI;
    vec3 indirectSpecular = radiance * FssEss + multiScattering * cosineWeighted;
    indirectDiffuse += diffuseColor * (1.0 - max(max(totalScattering.r, totalScattering.g), totalScattering.b)) * cosineWeighted;
    return directDiffuse + indirectDiffuse + directSpecular + indirectSpecular + emissive;
}
