/* fog_vertex.glsl: the game's Low fog, evaluated PER VERTEX (vertex block only).

   Source: the FOG_LITE chunk of src/shaders.js (installFog) as it appears in the final GLSL of every Low program:
   fogLiteColor() and fogLiteV() are kept as the game has them, only their inputs renamed to the packed fog
   parameters below. The result is transmittance T (rgb) and in-scattered light I (rgb): 6 floats, carried to the
   fragment in two variable slots and applied after tone mapping and sRGB encoding (output.glsl: finishColor).

   Parameters (declared in every material that includes this file, via ${FOG_PARAMS} from params/fog.params):
     fogLin   float4  rgb = linear-fog colour, a = fogNear. fogNear < 0 selects the "lite" fog below; fogNear >= 0
                      selects linear fog by view depth between fogNear and fogFar (the game's fallback mode).
     fogMode  float4  x = fogFar, y = fogLite (> 0.5: lite fog on), z = fogLE0, w unused
     fogSun   float4  xyz = sun direction (world), w unused
     fogLA, fogLB, fogLC, fogLP, fogLZ, fogLExt, fogLGlow   float3  sky-colour polynomial, zenith, extinction, glow
     fogLSF   float4  xy = fogLSunH (sun heading, xz), zw = fogLF (far fade: dist * z - w)
     fogLH    float4  x = height falloff k, y = base height, z = density, w = min integral

   Positions here are USER world space (the game's world): pass getUserWorldFromWorldMatrix() * worldPosition. */

vec3 fogLiteColor(vec3 vd, float glow) {
    float c = dot(vd.xz, materialParams.fogLSF.xy) * inversesqrt(max(dot(vd.xz, vd.xz), 1e-6)), p = max(c, 0.0), p2 = p * p, p4 = p2 * p2;
    return mix(materialParams.fogLA + c * (materialParams.fogLB + c * materialParams.fogLC) + p4 * p4 * materialParams.fogLP,
               materialParams.fogLZ, sqrt(clamp(vd.y - 0.03, 0.0, 1.0))) + materialParams.fogLGlow * glow;
}

void fogLiteV(highp vec3 wp, highp vec3 cam, out vec3 T, out vec3 I) {
    highp vec3 rd = wp - cam;
    highp float d2 = max(dot(rd, rd), 1e-6), ir = inversesqrt(d2), dist = d2 * ir;
    highp float k = max(materialParams.fogLH.x, 1e-7), dh = rd.y;
    highp float integ = abs(dh) > 1.0 ? (materialParams.fogMode.z - exp(-k * max(wp.y - materialParams.fogLH.y, -200.0))) / (k * dh) : materialParams.fogMode.z;
    highp float od = materialParams.fogLH.z * dist * clamp(integ, materialParams.fogLH.w, 4.0);
    highp float fe = clamp(dist * materialParams.fogLSF.z - materialParams.fogLSF.w, 0.0, 1.0);
    od += fe * fe * 8.0;
    vec3 vd = rd * ir;
    float s = max(dot(vd, materialParams.fogSun.xyz), 0.0), s2 = s * s, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s48 = s16 * s16 * s16;
    vec3 fc = fogLiteColor(vd, s8 * 0.55 + s48 * 0.6);
    T = exp2(-od * materialParams.fogLExt);
    I = fc * (1.0 - T);
}

/* fog for one vertex: wp and cam in user world space, viewZ = -(view-space z) (positive in front of the camera) */
void fogVertex(highp vec3 wp, highp vec3 cam, highp float viewZ, out vec3 T, out vec3 I) {
    T = vec3(1.0); I = vec3(0.0);
    if (materialParams.fogLin.w < 0.0) {
        if (materialParams.fogMode.y > 0.5) fogLiteV(wp, cam, T, I);
    } else {
        T = vec3(1.0 - smoothstep(materialParams.fogLin.w, materialParams.fogMode.x, viewZ));
        I = materialParams.fogLin.rgb * (1.0 - T);
    }
}
