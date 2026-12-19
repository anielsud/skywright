/* sg_instances.glsl: read this instance's record from the core's instance table (INSTANCES_* records, C2a).
   Vertex stage. The table is a record table as CONVENTIONS.md "Data textures" defines it (datatex.glsl's
   recordFetch reads the same texel): texel c of record i at ((i % RECORDS_PER_ROW) * texels + c, i / RECORDS_PER_ROW).

   The material needs `instanced : true`, a float sampler for the table, for example
       { type : sampler2d, name : sgInstances, format : float, precision : high }
   and, in the vertex block, BEFORE including this file:
       #define SG_INSTANCE_TEXELS 4                       texels per record (INSTANCES_CREATE.texels)
       #define SG_INSTANCES materialParams_inst           optional: the sampler (default materialParams_sgInstances)
       #define RECORDS_PER_ROW 256                        optional: default 256 (INSTANCES_CREATE.recordsPerRow 0)
       #include "include/sg_instances.glsl"               (path relative to the .mat)

   The caller passes the param id it bound to that sampler name as INSTANCES_CREATE.samplerParam (gfx.js:
   createInstances({ sampler: 'inst' })). What the texels mean is the family's own layout, written in its header;
   the core never interprets them. Everything here is highp: positions need it. */
#ifndef SG_INSTANCE_TEXELS
#error "define SG_INSTANCE_TEXELS (float4 texels per instance record) before including sg_instances.glsl"
#endif
#ifndef SG_INSTANCES
#define SG_INSTANCES materialParams_sgInstances
#endif
#ifndef RECORDS_PER_ROW
#define RECORDS_PER_ROW 256
#endif

/* texel k (0 .. SG_INSTANCE_TEXELS-1) of this instance's record */
highp vec4 sgInstanceTexel(int k) {
    highp int i = getInstanceIndex();
    return texelFetch(SG_INSTANCES, ivec2((i % RECORDS_PER_ROW) * SG_INSTANCE_TEXELS + k, i / RECORDS_PER_ROW), 0);
}

/* texels k .. k+3 are the COLUMNS of a 4x4 matrix (column-major, as transforms are everywhere in the interface) */
highp mat4 sgInstanceMat4(int k) {
    return mat4(sgInstanceTexel(k), sgInstanceTexel(k + 1), sgInstanceTexel(k + 2), sgInstanceTexel(k + 3));
}

/* texels k .. k+2 are the three ROWS of an affine 3x4 matrix (rotation and scale | translation): 25% fewer bytes */
highp mat4 sgInstanceAffine(int k) {
    highp vec4 r0 = sgInstanceTexel(k), r1 = sgInstanceTexel(k + 1), r2 = sgInstanceTexel(k + 2);
    return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 1.0));
}

/* world position of this vertex: drawable transform x instance transform x mesh position. Assign it to
   material.worldPosition in materialVertex(). */
highp vec4 sgInstanceWorldPosition(highp mat4 instanceFromModel) {
    highp vec3 p = (instanceFromModel * vec4(getPosition().xyz, 1.0)).xyz;
    return mulMat4x4Float3(getWorldFromModelMatrix(), p);
}

/* a model-space direction (normal) to world space, assuming the instance transform has uniform scale */
highp vec3 sgInstanceWorldDirection(highp mat4 instanceFromModel, highp vec3 n) {
    return getWorldFromModelNormalMatrix() * (mat3(instanceFromModel) * n);
}
