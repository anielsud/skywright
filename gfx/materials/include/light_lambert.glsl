/* light_lambert.glsl: three r170's MeshLambertMaterial lighting at Low, in WORLD space (fragment block).

   The game's Low scene has one directional light (the sun), one hemisphere light and an ambient term; no shadows
   at Low. three evaluates them in view space with view-space light directions; here every direction is world space
   (the core passes sunDir / hemiDir in world space), which gives the same dot products.

   Needs parameters from params/light.params: sunDir, sunColor, hemiDir, hemiSky, hemiGround, ambient. */

const float RECIPROCAL_PI = 0.3183098861837907;

vec3 hemiIrradiance(vec3 n) {
    return mix(materialParams.hemiGround, materialParams.hemiSky, 0.5 * dot(n, materialParams.hemiDir) + 0.5);
}

/* direct (sun) diffuse radiance for albedo `diffuse`, normal n; sunScale scales the light (terrain's shadow map) */
vec3 lambertDirect(vec3 diffuse, vec3 n, float sunScale) {
    return clamp(dot(n, materialParams.sunDir), 0.0, 1.0) * materialParams.sunColor * sunScale * (RECIPROCAL_PI * diffuse);
}

/* ambient + hemisphere irradiance plus an extra term (the game's lean sky fill) */
vec3 lambertIrradiance(vec3 n, vec3 extra) {
    return materialParams.ambient + hemiIrradiance(n) + extra;
}
