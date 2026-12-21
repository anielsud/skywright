/* vehicle_lean.glsl: the lean vehicle lighting (#642 vehicle lean), one function for the vertex and the fragment stage.

   vehicle_low's three physical lighting at Low (sun GGX, ambient + hemisphere, envLite's sky reflection and irradiance,
   the DFG fit, clearcoat), with the albedo factored out so that
       lit = albedo * A + S
   is exact for this model at any metalness (the specular colour mix(0.04, albedo, metal) is linear in the albedo).
   Left out against vehicle_low: three's multiple-scattering energy term (a few percent on rough metal), the specular
   intensity / IOR / specular colour parameters (every vehicle part has three's defaults: 1, 1.5, white), sheen, the
   cabin light's scaling of the indirect terms, and the envLite branch (written as multiplies by K: K = 0 is off).
   geomR: three's geometry roughness (the normal's screen derivative; 0 in the vertex stage); ao: the skin's AO (scales the
   indirect terms, as three's aoMap; 1 without). Needs globals.glsl. */
float vlPow2(float x) { return x * x; }
void vehicleLight(vec3 N, vec3 Nc, vec3 V, float roughIn, float metal, float cc, float ccRoughIn, float geomR, float ao, out vec3 A, out vec3 S) {
    const float RPI = 0.3183098861837907;
    float rough = min(max(roughIn, 0.0525) + geomR, 1.0);
    vec3 L = G_SUNDIR;
    float dotNL = clamp(dot(N, L), 0.0, 1.0), dotNV = clamp(dot(N, V), 0.0, 1.0);
    vec3 H = normalize(L + V);
    float dotNH = clamp(dot(N, H), 0.0, 1.0), dotVH = clamp(dot(V, H), 0.0, 1.0);
    vec3 irrSun = dotNL * G_SUNCOLOR;
    /* sun GGX: Smith-correlated visibility x D, Schlick's Fresnel split as f0 (1 - fr) + fr */
    float a2 = vlPow2(vlPow2(rough));
    float gv = dotNL * sqrt(a2 + (1.0 - a2) * vlPow2(dotNV)), gl = dotNV * sqrt(a2 + (1.0 - a2) * vlPow2(dotNL));
    float VD = (0.5 / max(gv + gl, 1e-6)) * (RPI * a2 / vlPow2(vlPow2(dotNH) * (a2 - 1.0) + 1.0));
    float fr = exp2((-5.55473 * dotVH - 6.98316) * dotVH);
    /* ambient + hemisphere; envLite (the sky reflection stand-in) */
    vec3 irr = ao * (G_AMBIENT + mix(G_HEMIGROUND, G_HEMISKY, 0.5 * dot(N, G_HEMIDIR) + 0.5));
    float K = G_ENVLITE.a * ao;
    vec3 hz = G_ENVLITE.rgb, zen = G_ENVZEN, gnd = G_ENVGND, eSky = (hz + zen) * 0.5;
    vec3 ibl = (3.141592653589793 * K) * mix(gnd, eSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 eR = reflect(-V, N);
    vec3 eC = mix(gnd, mix(hz, zen, sqrt(clamp(eR.y, 0.0, 1.0))), smoothstep(-0.04, 0.04, eR.y));
    vec3 rad = K * mix(eC, mix(gnd, eSky, clamp(eR.y * 0.5 + 0.5, 0.0, 1.0)), rough);
    /* the DFG fit */
    vec4 r = rough * vec4(-1, -0.0275, -0.572, 0.022) + vec4(1, 0.0425, 1.04, -0.04);
    vec2 fab = vec2(-1.04, 1.04) * (min(r.x * r.x, exp2(-9.28 * dotNV)) * r.x + r.y) + r.zw;
    float d0 = 0.04 * (1.0 - metal);
    A = (1.0 - metal) * RPI * (irrSun + irr + ibl * (1.0 - (d0 * fab.x + fab.y))) + metal * (irrSun * (VD * (1.0 - fr)) + rad * fab.x);
    S = irrSun * (VD * (d0 * (1.0 - fr) + fr)) + rad * (d0 * fab.x + fab.y);
#if LEAN_CC
    /* clearcoat: a 0.04 lacquer over it (three's: the base dimmed by its Fresnel, its own sun GGX and sky), on the normal
       before the bump (Nc: three's clearcoatNormal without a clearcoat normal map; #642 vehicle lean adopt: the bumped one
       lit the panel seams' edges in the hangar); its sky the base's reflection, as vehicle_low's ccRadiance */
    float ccR = min(max(ccRoughIn, 0.0525) + geomR, 1.0), c2 = vlPow2(vlPow2(ccR));
    float cNL = clamp(dot(Nc, L), 0.0, 1.0), cNV = clamp(dot(Nc, V), 0.0, 1.0), cNH = clamp(dot(Nc, H), 0.0, 1.0);
    float cgv = cNL * sqrt(c2 + (1.0 - c2) * vlPow2(cNV)), cgl = cNV * sqrt(c2 + (1.0 - c2) * vlPow2(cNL));
    float cVD = (0.5 / max(cgv + cgl, 1e-6)) * (RPI * c2 / vlPow2(vlPow2(cNH) * (c2 - 1.0) + 1.0));
    vec4 cr = ccR * vec4(-1, -0.0275, -0.572, 0.022) + vec4(1, 0.0425, 1.04, -0.04);
    vec2 cfab = vec2(-1.04, 1.04) * (min(cr.x * cr.x, exp2(-9.28 * cNV)) * cr.x + cr.y) + cr.zw;
    float Fcc = 0.04 + 0.96 * exp2((-5.55473 * cNV - 6.98316) * cNV);
    float keep = 1.0 - cc * Fcc;
    A *= keep;
    S = S * keep + cc * (cNL * G_SUNCOLOR * (cVD * (0.04 * (1.0 - fr) + fr)) + rad * (0.04 * cfab.x + cfab.y));
#endif
}
