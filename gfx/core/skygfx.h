/* skygfx.h: the Skywright render core's interface (C ABI). See gfx/INTERFACE.md for the prose.

   One entry point carries everything: a PACKET of RECORDS (sg_submit, sg_frame). The same bytes are meant to
   cross a web-view-to-native bridge unchanged, so a packet holds no pointers, only little-endian scalars,
   caller-chosen integer handles and inline data. Nothing here assumes a browser; the browser-only part is
   sg_web_create (core_web.cpp).

   Status of each record: [IMPL] implemented and exercised by gfx/test, [IMPL-U] implemented but not exercised
   by the test page, [SPEC] specified only (decoder returns SG_E_UNSUPPORTED). Changing a record's layout is a
   version bump (SG_VERSION); adding a new op is not. */
#ifndef SKYGFX_H
#define SKYGFX_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define SG_VERSION 1u
#define SG_MAGIC 0x31504753u /* 'SGP1' little-endian */

/* ------------------------------------------------------------------------------------------------
   Packet = SgPacketHeader + records. Record = SgRecordHeader + payload; payload size is a multiple of 4
   and records start 4-byte aligned. Everything little-endian. f64 fields are only 4-byte aligned in the
   packet: the decoder reads them with memcpy. Records apply in order; a bad record is skipped, reported
   (event SG_EV_ERROR) and the rest still apply.
   ------------------------------------------------------------------------------------------------ */
typedef struct SgPacketHeader {
    uint32_t magic;    /* SG_MAGIC */
    uint16_t version;  /* SG_VERSION */
    uint16_t flags;    /* 0 */
    uint32_t bytes;    /* total, header included */
    uint32_t records;  /* record count (checked) */
} SgPacketHeader;      /* 16 bytes */

typedef struct SgRecordHeader {
    uint16_t op;       /* SgOp */
    uint16_t flags;    /* op-specific, 0 unless stated */
    uint32_t size;     /* payload bytes after this header, multiple of 4 */
} SgRecordHeader;      /* 8 bytes */
/* Record flag: the data isn't after the record's fields but elsewhere in the core's own memory, where a guest module made it (src/lentK.js):
   in its place the payload ends with u32 address, u32 bytes (a multiple of 4). Read while the record is applied, not after; bytes | 1: a block
   of malloc's given to the core, which frees it once uploaded. For MESH_DATA,
   TEXTURE_DATA, INSTANCES_DATA, INSTANCES_BLOCKS, XFORM_RANGE, SKIN_BONES. In a browser only. */
#define SG_FAR 0x8000

/* ------------------------------------------------------------------------------------------------
   Handles: caller-chosen uint32 ids, one id space per object type, 0 = none. Ids should be dense (the core
   indexes tables by id; max SG_MAX_ID). An id is live from its CREATE record to its DESTROY record and may be
   reused by a later CREATE. Creating a live id or using a dead one is an error. Destroying an object that a
   live object still uses (a mesh or material instance under a drawable, a material with instances, a texture
   bound to an instance) is refused (SG_E_IN_USE): destroy users first. Because ids are chosen by the caller,
   creation never needs a reply, so creation streams across a bridge without round trips.
   ------------------------------------------------------------------------------------------------ */
#define SG_MAX_ID (1u << 20)

enum SgOp {
    /* --- resources (creation stream; may also appear in a frame packet) --- */
    SG_OP_MESH_CREATE        = 0x0101, /* [IMPL]   SgMeshCreate + SgAttrib[attribCount] */
    SG_OP_MESH_DATA          = 0x0102, /* [IMPL]   SgMeshData + bytes: vertex buffer or index data, at a byte offset (range updates: same op) */
    SG_OP_MESH_DESTROY       = 0x0103, /* [IMPL-U] SgId (the refusal path is exercised) */
    SG_OP_TEXTURE_CREATE     = 0x0110, /* [IMPL]   SgTextureCreate (C2: every SgTexFormat, 2D and 2D array; cube/3D SPEC) */
    SG_OP_TEXTURE_DATA       = 0x0111, /* [IMPL]   SgTextureData + bytes: a region of one level (partial updates: same op) */
    SG_OP_TEXTURE_DESTROY    = 0x0112, /* [IMPL]   SgId */
    SG_OP_TEXTURE_MIPMAPS    = 0x0113, /* [IMPL]   SgId: generate the mip chain on the GPU */
    SG_OP_SAMPLER_LIMITS     = 0x0114, /* [IMPL]   SgSamplerLimits: anisotropy cap (quality setting), re-applied to bound samplers */
    SG_OP_MATERIAL_CREATE    = 0x0120, /* [IMPL]   SgId + .filamat bytes (padded to 4; flags = pad byte count) */
    SG_OP_MATERIAL_PARAM     = 0x0121, /* [IMPL]   SgParamBind + name bytes: bind a caller param id to a parameter name */
    SG_OP_MATERIAL_COMPILE   = 0x0122, /* [IMPL]   SgMaterialCompile: pre-warm (Material::compile), event SG_EV_COMPILED; flags bit 0 = high priority */
    SG_OP_MATERIAL_DESTROY   = 0x0123, /* [IMPL-U] SgId */
    SG_OP_MATERIAL_WARM      = 0x0124, /* [IMPL]   SgMaterialWarm + SgWarmItem[count]: warm draws at the loading screen (#642 D1, warm.inl) */
    SG_OP_LOAD_PHASE         = 0x0125, /* [IMPL]   SgLoadPhase: the loading phase on or off (the first-draw ledger, warm.inl) */
    SG_OP_MI_CREATE          = 0x0130, /* [IMPL]   SgMiCreate */
    SG_OP_MI_PARAM           = 0x0131, /* [IMPL]   SgMiParam + values (frame packets too) */
    SG_OP_MI_TEXTURE         = 0x0132, /* [IMPL]   SgMiTexture */
    SG_OP_MI_STATE           = 0x0133, /* [IMPL]   SgMiState: culling, depth write/test/func, colour write, polygon offset, transparency, double-sided, mask threshold (C2) */
    SG_OP_MI_DESTROY         = 0x0134, /* [IMPL-U] SgId */
    SG_OP_DRAWABLE_CREATE    = 0x0140, /* [IMPL]   SgDrawableCreate */
    SG_OP_DRAWABLE_DESTROY   = 0x0141, /* [IMPL-U] SgId */
    SG_OP_DRAWABLE_SET_MI    = 0x0142, /* [IMPL]   SgDrawableSetMi: swap material instance (damage swaps, LOD materials) (C2) */
    /* --- instancing (C2): rows of float4 texels in a core-owned RGBA32F data texture, read by getInstanceIndex() --- */
    SG_OP_INSTANCES_CREATE   = 0x0150, /* [IMPL]   SgInstancesCreate: make a drawable instanced (capacity, texels per row, bounds) */
    SG_OP_INSTANCES_DATA     = 0x0151, /* [IMPL]   SgInstancesData + f32[4*texels*count]: rows first..first+count-1 (frame packets too) */
    SG_OP_INSTANCES_COUNT    = 0x0152, /* [IMPL]   SgInstancesCount: instances drawn (<= capacity, 0 = none) */
    SG_OP_INSTANCES_DESTROY  = 0x0153, /* [IMPL]   SgId */
    SG_OP_INSTANCES_BOUNDS   = 0x0154, /* [IMPL]   SgInstancesBounds: culling box covering all instances (drawable object space) */
    SG_OP_INSTANCES_BLOCKS   = 0x0155, /* [IMPL]   SgInstancesBlocks + SgInstanceBlock[count]: blocks of records with world boxes, culled by the core (#642 cull2) */
    SG_OP_SKIN_CREATE        = 0x0160, /* [IMPL]   SgSkinCreate: bone palette (Filament SkinningBuffer), 1..256 bones */
    SG_OP_SKIN_BONES         = 0x0161, /* [IMPL]   SgSkinBones + f32[16*count] (frame packets too) */
    SG_OP_SKIN_DESTROY       = 0x0162, /* [IMPL]   SgId (refused while drawables use it) */
    SG_OP_SKIN_ATTACH        = 0x0163, /* [IMPL]   SgSkinAttach: skin a drawable (0 = unskin); rebuilds its renderable */
    SG_OP_TARGET_CREATE      = 0x0170, /* [IMPL]   SgTargetCreate: offscreen colour (+depth) target, optional MSAA */
    SG_OP_TARGET_DESTROY     = 0x0171, /* [IMPL]   SgId */
    SG_OP_READBACK           = 0x0172, /* [IMPL]   SgReadback: async pixel read, event SG_EV_READBACK */
    SG_OP_VIEW_CREATE        = 0x0180, /* [IMPL]   SgViewCreate: extra view (target, scene). View 1 / scene 1 = the screen, implicit */
    SG_OP_VIEW_DESTROY       = 0x0181, /* [IMPL]   SgId */
    SG_OP_VIEW_RENDER        = 0x0182, /* [IMPL]   SgViewRender: render once next frame / every frame / stop */
    SG_OP_TILE_BEGIN         = 0x0190, /* [SPEC]   SgTileBegin: following creations belong to tile id; ids offset by bases */
    SG_OP_TILE_END           = 0x0191, /* [SPEC]   SgId */
    SG_OP_TILE_DESTROY       = 0x0192, /* [SPEC]   SgId: destroy everything the tile created */

    /* --- per-frame state (the frame packet) --- */
    SG_OP_CAMERA             = 0x0201, /* [IMPL]   SgCamera (any live view) */
    SG_OP_CLEAR              = 0x0202, /* [IMPL]   SgClear (per view) */
    SG_OP_VIEW_LAYERS        = 0x0203, /* [IMPL]   SgViewLayers: which of the 8 layers a view draws */
    SG_OP_VIEWPORT           = 0x0204, /* [IMPL]   SgViewport (resize; any live view) */
    SG_OP_XFORM_LIST         = 0x0210, /* [IMPL]   u32 count + SgXform[count] */
    SG_OP_XFORM_RANGE        = 0x0211, /* [IMPL]   SgXformRange + f32[16*count]: drawables first..first+count-1 */
    SG_OP_VISIBILITY         = 0x0212, /* [IMPL]   u32 count + u32[count] (drawable id | SG_VISIBLE) */
    SG_OP_DRAW_RANGE         = 0x0213, /* [IMPL]   SgDrawRange */
    SG_OP_DRAW_ORDER         = 0x0214, /* [IMPL]   SgDrawOrder (+ blend order; record flags SG_ORDER_*) */
    SG_OP_DRAW_LAYERS        = 0x0215, /* [IMPL]   SgDrawLayers */
    SG_OP_DRAW_BOX           = 0x0216, /* [IMPL]   SgDrawBox: a world box the core culls by and orders near-first by, every frame (#642) */
    SG_OP_OCC_CONFIG         = 0x0217, /* [IMPL]   SgOccConfig: the occlusion pass's switch and settings (#642, occlusion.inl) */
    SG_OP_OCC_BOXES          = 0x0218, /* [IMPL]   u32 drawable, u32 count + SgOccluder[count]: the drawable's occluders (replaced) */
    SG_OP_OCC_DRAW           = 0x0219, /* [IMPL]   u32 drawable, u32 count + f64[6 * count]: world boxes it is tested by */
    SG_OP_OCC_LIVE           = 0x021A, /* [IMPL]   u32 count + u32[count] (drawable id | SG_VISIBLE): its occluders count */
    SG_OP_OCC_DEAD           = 0x021B, /* [IMPL]   u32 count + u32[count] (damage key | SG_VISIBLE = damaged); flags SG_OCC_DEAD_RESET */
    SG_OP_DRAW_SHADOWS       = 0x021D, /* [IMPL]   u32 count + { u32 drawable, u32 flags (SG_D_CAST_SHADOWS) }[count]: who casts, at run time (#642 Medium, shadows.inl) */
    SG_OP_SHADOW_CONFIG      = 0x0250, /* [IMPL]   SgShadowConfig: the sun's shadow map on / off and its settings, at run time (#642 Medium, shadows.inl) */
    SG_OP_POST_CONFIG        = 0x0251, /* [IMPL]   SgPostConfig: view 1's post-processing (grade, bloom, vignette, FXAA) on / off and its settings, at run time (#642 Medium 2, post.inl) */
    SG_OP_POST_SCREEN        = 0x0252, /* [IMPL]   SgPostScreen: view 1 drawn into the core's own colour and depth and put on the screen with ambient occlusion, sun shafts, shock, shimmer (#642 Ultra post, post.inl) */
    SG_OP_DRAW_PARTS         = 0x021C, /* [IMPL]   SgDrawParts + SgDrawPart[count]: index ranges of a ranked drawable drawn on their own near the camera (#642 near split, drawbox.inl) */
    SG_OP_LOD_CONFIG         = 0x0240, /* [IMPL]   SgLodConfig: the city's distance levels' settings (#642, citylod.inl); flags SG_LOD_RESET forgets every group */
    SG_OP_LOD_GROUP          = 0x0241, /* [IMPL]   SgLodGroup + u32 cells[nCells] + u32 furn[nFurn]: a tall group (replaced) */
    SG_OP_LOD_CELL           = 0x0242, /* [IMPL]   SgLodCell: a cell of a group, its far copies' sectors (replaced: answered again) */
    SG_OP_LOD_FURN           = 0x0243, /* [IMPL]   SgLodFurn: a roof furniture kind's box (group -1: a low tile's) */
    SG_OP_LOD_DROP           = 0x0244, /* [IMPL]   u32 count + u32 furn[count]: roof furniture gone */
    SG_OP_GLOBALS            = 0x0220, /* [IMPL]   u32 count + SgGlobal[count]; record flags = view (0 = all): sun, fog, time... */
    SG_OP_STATS_CONFIG       = 0x0230, /* [IMPL]   SgStatsConfig: optional stats (C2h); off by default */
    SG_OP_FRAME_POLICY       = 0x0231, /* [IMPL]   SgFramePolicy: whether a frame Filament declines is drawn (G1) */
};

/* ---------------- payload structs (all fields 4-byte aligned; sizes fixed by static_assert in core) ---------------- */
typedef struct SgId { uint32_t id; } SgId;

/* Attribute types: kind << 2 | (components - 1). Our own numbering, mapped to Filament's in the core. */
enum SgAttribKind { SG_F32 = 0, SG_F16 = 1, SG_I8 = 2, SG_U8 = 3, SG_I16 = 4, SG_U16 = 5, SG_I32 = 6, SG_U32 = 7 };
#define SG_ATTRIB_TYPE(kind, n) ((uint8_t)(((kind) << 2) | ((n) - 1)))
enum SgAttribFlags { SG_ATTR_NORMALIZED = 1, SG_ATTR_INTEGER = 2 /* [SPEC] read as int in the shader */ };

/* Vertex slots = Filament's VertexAttribute numbering (stable: it is the shader location). */
enum SgSlot {
    SG_SLOT_POSITION = 0, SG_SLOT_TANGENTS = 1, SG_SLOT_COLOR = 2, SG_SLOT_UV0 = 3, SG_SLOT_UV1 = 4,
    SG_SLOT_BONE_INDICES = 5, SG_SLOT_BONE_WEIGHTS = 6, SG_SLOT_CUSTOM0 = 8 /* .. SG_SLOT_CUSTOM7 = 15 */
};
enum SgPrimitive { SG_POINTS = 0, SG_LINES = 1, SG_LINE_STRIP = 3, SG_TRIANGLES = 4, SG_TRIANGLE_STRIP = 5 };
enum SgIndexType { SG_INDEX_U16 = 1, SG_INDEX_U32 = 2 };

typedef struct SgAttrib {
    uint8_t slot;      /* SgSlot */
    uint8_t buffer;    /* vertex buffer index, < bufferCount */
    uint8_t type;      /* SG_ATTRIB_TYPE */
    uint8_t flags;     /* SgAttribFlags */
    uint32_t offset;   /* byte offset of the first element in its buffer; multiple of 4 */
    uint32_t stride;   /* bytes between elements; multiple of 4; 0 = tightly packed (element size, must be 4n) */
} SgAttrib;            /* 12 bytes */

typedef struct SgMeshCreate {
    uint32_t id;
    uint32_t vertexCount;
    uint32_t indexCount;     /* required (Filament draws indexed only): non-indexed geometry sends 0..n-1 */
    uint8_t indexType;       /* SgIndexType */
    uint8_t primitive;       /* SgPrimitive */
    uint8_t bufferCount;     /* 1..8 */
    uint8_t attribCount;     /* 1..16, followed by SgAttrib[attribCount] */
    float aabbCenter[3];     /* object-space bounds (frustum culling) */
    float aabbHalf[3];
} SgMeshCreate;              /* 40 bytes + 12 * attribCount */

#define SG_MESH_INDEX_BUFFER 0xFFu
typedef struct SgMeshData {
    uint32_t mesh;
    uint32_t buffer;         /* vertex buffer index, or SG_MESH_INDEX_BUFFER */
    uint32_t byteOffset;     /* into that buffer; multiple of 4 */
    uint32_t byteLength;     /* followed by the bytes, padded to 4 */
} SgMeshData;                /* 16 bytes + data */

/* Texture formats (C2). Bytes per texel in TEXTURE_DATA: RGBA8/SRGB8_A8 4, R8 1, RG8 2, R16F 2, RG16F 4, RGBA16F 8
   (half floats as raw u16), R32F 4, RGBA32F 16, RGBA32UI 16. DEPTH24 / DEPTH32F are render-target depth only (no data,
   not sampleable). 32F formats filter linearly only where SG_CAP_FLOAT_LINEAR is set; integer formats never. */
enum SgTexFormat { SG_TEX_RGBA8 = 1, SG_TEX_SRGB8_A8 = 2, SG_TEX_RGBA16F = 3, SG_TEX_RGBA32F = 4,
                   SG_TEX_R8 = 5, SG_TEX_RG8 = 6, SG_TEX_R32F = 7, SG_TEX_RGBA32UI = 8 /* IMPL-U */,
                   SG_TEX_DEPTH24 = 9, SG_TEX_R16F = 10, SG_TEX_RG16F = 11, SG_TEX_DEPTH32F = 12 /* IMPL-U */ };
enum SgTexKind { SG_TEX_2D = 0, SG_TEX_2D_ARRAY = 1, SG_TEX_CUBE = 2 /* SPEC */, SG_TEX_3D = 3 /* SPEC */ };
enum SgTexUsage {
    SG_TU_TARGET = 1,     /* render-target attachment (colour, or depth for the DEPTH formats) */
    SG_TU_WEB_UPLOAD = 2, /* web only: the core makes the GL texture itself and imports it into Filament
                             (Texture::Builder::import), so gfx.js can fill it from a canvas / ImageBitmap with
                             texSubImage2D. RGBA8 / SRGB8_A8 2D only; SG_E_UNSUPPORTED where SG_CAP_WEB_UPLOAD is off */
};
typedef struct SgTextureCreate {
    uint32_t id;
    uint32_t width, height, depth;  /* depth = layers for arrays, 1 otherwise */
    uint8_t format;                 /* SgTexFormat */
    uint8_t kind;                   /* SgTexKind */
    uint8_t levels;                 /* mip levels, >= 1 (levels > 1 also allows TEXTURE_MIPMAPS where the format can) */
    uint8_t usage;                  /* SgTexUsage bits */
} SgTextureCreate;                  /* 20 bytes */

/* pixel data layout of TEXTURE_DATA: implied by the texture's format (bytes per texel above), rows tightly
   packed (no row alignment), first row = top of the image as given (texture row 0, sampled at v = 0); no flip.
   For 2D arrays, z / depth select layers. */
typedef struct SgTextureData {
    uint32_t texture;
    uint32_t level;
    uint32_t x, y, z;
    uint32_t width, height, depth;
    uint32_t byteLength;            /* followed by the bytes, padded to 4 */
} SgTextureData;                    /* 36 bytes + data */

/* Parameter types: our own numbering. */
enum SgParamType {
    SG_P_FLOAT = 1, SG_P_FLOAT2 = 2, SG_P_FLOAT3 = 3, SG_P_FLOAT4 = 4,
    SG_P_INT = 5, SG_P_INT2 = 6, SG_P_INT3 = 7, SG_P_INT4 = 8,
    SG_P_UINT = 9, SG_P_UINT2 = 10, SG_P_UINT3 = 11, SG_P_UINT4 = 12,
    SG_P_BOOL = 13, SG_P_MAT3 = 14, SG_P_MAT4 = 15, SG_P_SAMPLER = 16
};
typedef struct SgParamBind {
    uint32_t material;
    uint32_t param;          /* caller-chosen param id for this material, < 256 */
    uint32_t nameLength;     /* followed by the UTF-8 name (no terminator), padded to 4 */
} SgParamBind;               /* 12 bytes + name */

typedef struct SgMaterialCompile { uint32_t material; uint32_t variants; /* 0 = all */ } SgMaterialCompile;
/* #642 D1 warm-up (warm.inl). A program variant key: what makes a distinct GL program for one material in this core
   (every owned material is unlit, no shadows, no fog, no post-processing: Filament's variant is the skinning bit
   alone). SG_WARM_PLAIN: an unskinned renderable; SG_WARM_SKINNED: a skinned one. */
/* #642 Medium: with the sun's shadow map on (SHADOW_CONFIG) two more kinds of program exist. SG_WARM_SHADOW: the
   shadowed program of a shadow-multiplier material (`_sh` outputs: Filament's directional-light and shadow-receiver
   spec key), what its drawables draw with while the sun is on (unskinned only). SG_WARM_CASTER / _SKINNED: a
   material's depth program in the shadow map pass, for a drawable that casts. Each is warm-drawn only while shadows
   are on (else skipped and not marked: nothing could draw it). */
enum SgWarmVariant { SG_WARM_PLAIN = 1, SG_WARM_SKINNED = 2, SG_WARM_SHADOW = 4, SG_WARM_CASTER = 8, SG_WARM_CASTER_SKINNED = 16 };
typedef struct SgMaterialWarm { uint32_t count; uint32_t perFrame; /* warm draws a drawn frame, 0 = 4 */ } SgMaterialWarm;
typedef struct SgWarmItem { uint32_t material; uint32_t variants; /* SgWarmVariant bits */ } SgWarmItem;
/* #642 Medium: SHADOW_CONFIG. flags: SG_SHADOW_ON (off: the light out of the scene, view 1's shadowing off; the other
   fields are ignored and the last settings kept), SG_SHADOW_STABLE (Filament's stable cascades), SG_SHADOW_NO_LISPSM.
   mapSize a power of two 8..4096, cascades 1..4; a float field of 0 keeps Filament's default (shadowFar 0: the
   camera's far plane; splits 0: Filament's positions). */
enum SgShadowFlags { SG_SHADOW_ON = 1, SG_SHADOW_STABLE = 2, SG_SHADOW_NO_LISPSM = 4 };
typedef struct SgShadowConfig {
    uint32_t flags, mapSize, cascades, reserved;
    float shadowFar, nearHint, farHint, constantBias, normalBias;
    float splits[3];
} SgShadowConfig;            /* 48 bytes */
/* #642 Medium 2: POST_CONFIG. flags: SG_POST_ON (off: view 1 draws straight to the canvas again; the other fields are
   ignored and the last settings kept), SG_POST_FXAA, SG_POST_BLOOM, SG_POST_BLOOM_THRESHOLD (only what is over 1.0
   blooms), SG_POST_BLOOM_ADD (added by strength; else interpolated). bloomResolution 0 (Filament's 384) or 64..2048,
   bloomLevels 0 (Filament's 6) or 1..11, lutSize 0 (Filament's 32) or 16..64: the grading LUT's size. The grade, in
   display space (the owned materials' output): saturation and contrast (1 = none), warmth (0 = none), as Classic's
   post.js grade. vignette: Filament's midPoint (0 = off), roundness, feather. */
enum SgPostFlags { SG_POST_ON = 1, SG_POST_FXAA = 2, SG_POST_BLOOM = 4, SG_POST_BLOOM_THRESHOLD = 8, SG_POST_BLOOM_ADD = 16 };
typedef struct SgPostConfig {
    uint32_t flags, bloomResolution, bloomLevels, lutSize;
    float bloomStrength, saturation, contrast, warmth, vignette, vignetteRoundness, vignetteFeather, reserved;
} SgPostConfig;              /* 48 bytes */
/* #642 Ultra post: POST_SCREEN. flags: the effects wanted this frame (absolute state: sent again when anything changes);
   0: none, view 1 is drawn as without this record. The materials (post_screen always; post_ao and post_ao_blur for
   SG_SCREEN_AO; post_shafts and post_shafts2 for SG_SCREEN_SHAFTS) are held (MATERIAL_DESTROY refused) until a record names
   others; a record with screen 0 lets go of everything: materials, views, targets. */
enum SgPostScreenFlags { SG_SCREEN_AO = 1, SG_SCREEN_SHAFTS = 2, SG_SCREEN_SHOCK = 4, SG_SCREEN_SHIMMER = 8 };
typedef struct SgPostScreen {
    uint32_t flags, screen, ao, aoBlur, shafts, shafts2; /* SgPostScreenFlags; material ids */
    float aoRadiusK, aoMin, aoMax, aoFar, aoStrength;    /* the radius as a share of the distance, its limits (m); how far it reaches (m) */
    float sunUv[2], shaftsK, sunTint[3];
    float shock, time;                                   /* the shock's strength; the shimmer's clock (s) */
    float seg[4][4], par[4][2];                          /* the shimmer's capsules: end to end (uv); radius (screen heights), strength */
} SgPostScreen;              /* 172 bytes */
typedef struct SgLoadPhase { uint32_t loading; /* 1 on, 0 off */ } SgLoadPhase;

typedef struct SgMiCreate { uint32_t id; uint32_t material; } SgMiCreate;

typedef struct SgMiParam {
    uint32_t mi;
    uint16_t param;          /* bound param id */
    uint8_t type;            /* SgParamType, must match the material's declaration */
    uint8_t reserved;
    uint32_t count;          /* array elements (1 for scalars); followed by count values (bool as u32;
                                mat3 as 9 floats, column-major; mat4 as 16) */
} SgMiParam;                 /* 12 bytes + values */

/* Sampler bits: min filter (bits 0-2), mag filter (3), wrap s (4-5), wrap t (6-7), wrap r (8-9), anisotropy log2 (10-12) */
enum SgFilter { SG_NEAREST = 0, SG_LINEAR = 1, SG_NEAREST_MIP_NEAREST = 2, SG_LINEAR_MIP_NEAREST = 3,
                SG_NEAREST_MIP_LINEAR = 4, SG_LINEAR_MIP_LINEAR = 5 };
enum SgWrap { SG_CLAMP = 0, SG_REPEAT = 1, SG_MIRROR = 2 };
typedef struct SgMiTexture {
    uint32_t mi;
    uint32_t param;          /* bound sampler param id */
    uint32_t texture;
    uint32_t sampler;        /* sampler bits */
} SgMiTexture;               /* 16 bytes */

/* Render state of a material instance (C2). Blending is NOT here: it is fixed by the material (`blending:` in the
   .mat), so each blend mode the game uses is its own material. Fields apply only where their mask bit is set. */
enum SgCull { SG_CULL_NONE = 0, SG_CULL_BACK = 1, SG_CULL_FRONT = 2, SG_CULL_BOTH = 3 };  /* FRONT = back faces only */
enum SgMiStateMask { SG_MS_CULL = 1, SG_MS_DEPTH_WRITE = 2, SG_MS_DEPTH_TEST = 4, SG_MS_COLOR_WRITE = 8,
                     SG_MS_POLY_OFFSET = 16, SG_MS_TRANSPARENCY = 32, SG_MS_DEPTH_FUNC = 64, SG_MS_DOUBLE_SIDED = 128,
                     SG_MS_MASK_THRESHOLD = 256 };
/* Depth functions in the game's (GL / three.js) convention; the core maps them to Filament's reversed Z. */
enum SgDepthFunc { SG_DEPTH_LEQUAL = 0, SG_DEPTH_LESS = 1, SG_DEPTH_GEQUAL = 2, SG_DEPTH_GREATER = 3,
                   SG_DEPTH_EQUAL = 4, SG_DEPTH_NOTEQUAL = 5, SG_DEPTH_ALWAYS = 6, SG_DEPTH_NEVER = 7 };
typedef struct SgMiState {
    uint32_t mi;
    uint32_t mask;           /* SgMiStateMask: which fields apply */
    uint8_t cull;            /* SgCull */
    uint8_t depthWrite;      /* 0 / 1 */
    uint8_t depthTest;       /* 0 = always pass (setDepthCulling(false)), 1 = test (LEQUAL unless depthFunc is given) */
    uint8_t colorWrite;      /* 0 / 1 */
    uint8_t transparency;    /* 0 default, 1 two passes back faces first, 2 two passes one side (depth prepass) */
    uint8_t depthFunc;       /* SgDepthFunc */
    uint8_t doubleSided;     /* 0 / 1: only for materials declared `doubleSided : true` (else SG_E_VALUE) */
    uint8_t reserved;
    float polyOffset[2];     /* slope scale, constant: GL / three.js signs (negative pulls toward the camera) */
    float maskThreshold;     /* MASKED materials only: alpha below it is discarded */
} SgMiState;                 /* 28 bytes */

enum SgDrawableFlags { SG_D_CULLING = 1, SG_D_CAST_SHADOWS = 2, SG_D_RECEIVE_SHADOWS = 4, SG_D_HIDDEN = 8 };
#define SG_WHOLE 0xFFFFFFFFu
typedef struct SgDrawableCreate {
    uint32_t id;
    uint32_t mesh;
    uint32_t mi;
    uint32_t scene;          /* 0 or 1 = the main scene; others [SPEC] */
    uint32_t offset;         /* first index drawn */
    uint32_t count;          /* indices drawn; SG_WHOLE = mesh indexCount - offset */
    uint8_t layers;          /* layer bits (8 layers); 0 is promoted to 1 */
    uint8_t order;           /* 0..63: channel = order >> 3, priority = order & 7; lower draws first */
    uint8_t flags;           /* SgDrawableFlags */
    uint8_t reserved;
    float xform[16];         /* world-from-object, column-major */
} SgDrawableCreate;          /* 92 bytes */

typedef struct SgDrawableSetMi { uint32_t drawable; uint32_t mi; } SgDrawableSetMi;

/* Instancing (C2, gfx/INTERFACE.md section 8). An instance set turns one drawable into `count` copies drawn by one
   draw call. Each instance owns a RECORD of `texels` float4 texels in a core-owned RGBA32F texture laid out as
   gfx/materials' record tables (CONVENTIONS.md, include/datatex.glsl): texel c of record i at
   ((i % recordsPerRow) * texels + c, i / recordsPerRow). What the texels mean (a 3x4 or 4x4 transform, colour,
   size, atlas cell, wind phase...) belongs to the material family, which reads them in its vertex stage with
   getInstanceIndex() (include/sg_instances.glsl or recordFetch). The core binds the texture to the drawable's
   material instance under `samplerParam`, so that material instance must be used by this drawable alone.
   Culling uses the instance set's box, never the mesh's. */
typedef struct SgInstancesCreate {
    uint32_t id;
    uint32_t drawable;       /* live, not instanced yet, its material instance used by no other drawable */
    uint32_t capacity;       /* 1..32767 (Filament's per-renderable instance limit) */
    uint32_t texels;         /* float4 texels per record, 1..64 */
    uint32_t recordsPerRow;  /* the material's RECORDS_PER_ROW; 0 = 256 (datatex.glsl's default). records * texels <= 2048 */
    uint32_t samplerParam;   /* bound param id of a sampler2d (format float, precision high) on the drawable's material */
    uint32_t count;          /* instances drawn at first (<= capacity) */
    float aabbCenter[3];     /* box covering every instance, drawable object space */
    float aabbHalf[3];
} SgInstancesCreate;         /* 52 bytes */
typedef struct SgInstancesData { uint32_t id; uint32_t first; uint32_t count; } SgInstancesData; /* + f32[4*texels*count] */
typedef struct SgInstancesCount { uint32_t id; uint32_t count; } SgInstancesCount;
typedef struct SgInstancesBounds { uint32_t id; float aabbCenter[3]; float aabbHalf[3]; } SgInstancesBounds; /* 28 bytes */
/* INSTANCES_BLOCKS (#642 cull2): blocks of an instance set's records (first, count: in record order, not overlapping),
   each with a world box; replaces any it had (count 0: none, the records as written drawn again). Every frame the set's
   drawable is visible and not culled, the core tests each block's box against the frustum (and, far > 0, the camera's
   horizontal distance to it against far) and draws only the blocks in view: their records packed to the front of the
   table (uploaded only when the set of blocks in view or the records changed) and the instance count set to them.
   The core keeps the records from the first INSTANCES_BLOCKS on (so send it before INSTANCES_DATA); while blocks are set,
   INSTANCES_DATA writes that copy and INSTANCES_COUNT says how many of the records exist (blocks past it are cut). */
typedef struct SgInstancesBlocks { uint32_t id; uint32_t count; float far; uint32_t reserved; } SgInstancesBlocks; /* 16 bytes, then count x SgInstanceBlock */
typedef struct SgInstanceBlock { uint32_t first; uint32_t count; float min[3]; float max[3]; } SgInstanceBlock; /* 32 bytes */
/* Skinning (C2g, gfx/INTERFACE.md section 8). A skin is one bone palette, shared by every drawable of one skeleton.
   Bone matrices are f32 column-major OBJECT-FROM-BIND transforms in the drawable's object space (three.js:
   bindMatrixInverse * boneMatrixWorld * boneInverse). The mesh must have BONE_INDICES (slot 5: u8x4 or u16x4, not
   normalized: read as integers) and BONE_WEIGHTS (slot 6: f32x4, f16x4, or u8x4 / u16x4 normalized, summing to 1). */
typedef struct SgSkinCreate { uint32_t id; uint32_t boneCount; } SgSkinCreate;            /* boneCount 1..256 */
typedef struct SgSkinBones { uint32_t id; uint32_t first; uint32_t count; } SgSkinBones;  /* + f32[16*count] */
typedef struct SgSkinAttach { uint32_t drawable; uint32_t skin; } SgSkinAttach;          /* skin 0 = unskin */
/* ---- C2: offscreen targets, extra views, readback, sampler limits (gfx/core/core_views.inc, core_textures.inc) ---- */
/* A target is ONE colour texture (+ optional depth) at one mip level / array layer. Stock Filament 1.82 surface
   materials write at most one colour output, so there are no multiple colour attachments (INTERFACE.md section 8). */
typedef struct SgTargetCreate {
    uint32_t id;
    uint32_t colorTexture;   /* texture with SG_TU_TARGET and a colour format */
    uint32_t depthTexture;   /* 0 = no depth, else a DEPTH24/DEPTH32F texture with SG_TU_TARGET, same size */
    uint32_t samples;        /* 0/1 = none, 2/4/8 = MSAA, resolved into the colour texture at the end of each pass */
    uint32_t level;          /* colour mip level rendered into */
    uint32_t layer;          /* array layer (2D array colour textures) */
} SgTargetCreate;            /* 24 bytes */
/* Readback: target 0 = the screen (view 1's swap chain). Answered with SG_EV_READBACK frames later. The pixels come
   back as RGBA8 for 8-bit targets and RGBA32F for float targets, top row first; x, y count from the bottom-left. */
typedef struct SgReadback { uint32_t requestId; uint32_t target; uint32_t x, y, width, height; } SgReadback;
enum SgViewFlags { SG_VIEW_CONTINUOUS = 1, /* render every frame from creation (else only on VIEW_RENDER) */
                   SG_VIEW_MIPMAPS = 2     /* regenerate the target colour texture's mip chain after each render */ };
typedef struct SgViewCreate {
    uint32_t id;             /* 2.. (1 is the screen view) */
    uint32_t scene;          /* 0/1 = the main scene (others SPEC); a view picks what it draws with VIEW_LAYERS */
    uint32_t target;         /* offscreen target id; 0 = the screen, drawn over view 1 */
    uint32_t flags;          /* SgViewFlags */
} SgViewCreate;
enum SgViewRenderMode { SG_VIEW_ONCE = 0, SG_VIEW_EVERY_FRAME = 1, SG_VIEW_STOP = 2 };
typedef struct SgViewRender { uint32_t view; uint32_t mode; } SgViewRender;
typedef struct SgSamplerLimits { uint32_t maxAnisotropy; /* 1, 2, 4, 8 or 16: every sampler's anisotropy is capped to this */ } SgSamplerLimits;
typedef struct SgTileBegin { uint32_t tile; uint32_t meshBase, textureBase, miBase, drawableBase, instancesBase; } SgTileBegin;

typedef struct SgCamera {
    uint32_t view;           /* 0 or 1 = main view */
    uint32_t reserved;
    double worldFromCamera[16]; /* column-major (the camera's model matrix; f64 for large worlds) */
    double projection[16];      /* column-major, OpenGL clip conventions (as three.js builds them) */
    double nearFar[2];          /* used by Filament for culling / depth */
} SgCamera;                     /* 8 + 256 + 16 = 280 bytes */

typedef struct SgClear {
    uint32_t view;
    uint32_t flags;          /* bit 0: clear colour, bit 1: discard (no clear, keep nothing) */
    float rgba[4];           /* written to the target as given (no colour conversion) */
} SgClear;                   /* 24 bytes */

typedef struct SgViewLayers { uint32_t view; uint32_t layers; } SgViewLayers;
typedef struct SgViewport { uint32_t view; int32_t x, y; uint32_t width, height; } SgViewport;

typedef struct SgXform { uint32_t drawable; float m[16]; } SgXform;           /* 68 bytes */
typedef struct SgXformRange { uint32_t first; uint32_t count; } SgXformRange; /* + f32[16*count] */
#define SG_VISIBLE 0x80000000u
typedef struct SgDrawRange { uint32_t drawable; uint32_t offset; uint32_t count; } SgDrawRange;
/* order bits 0-5: channel << 3 | priority (as in DRAWABLE_CREATE). Bits 16-30: blend order 0..32767 (blended
   materials only: within a channel and priority, lower draws first among equal distances, or always when the
   record flags have SG_ORDER_GLOBAL_BLEND, which ignores distance). Other bits must be 0. */
#define SG_ORDER_GLOBAL_BLEND 1u
typedef struct SgDrawOrder { uint32_t drawable; uint32_t order; } SgDrawOrder;
typedef struct SgDrawLayers { uint32_t drawable; uint32_t layers; } SgDrawLayers;
/* DRAW_BOX (#642, draw-side CPU: what a layer's update did per drawable per frame, done by the core from the camera):
   a world-space box round what the drawable draws now (its draw range, or all its instances), min then max, kept until
   the next DRAW_BOX. Every frame, after the packet and before the frame's stats:
     SG_BOX_CULL        outside view 1's frustum: not drawn and not counted, as if hidden (its VISIBILITY unchanged);
     SG_BOX_NEAR_FIRST  drawn nearest first. With SG_BOX_CULL (ranked): every shown such drawable sorted by the camera's
                        distance to the nearest point of its box (ties: to its centre, then the box), equal boxes in one
                        slot, drawn in slot order (the core sets the priority 0-6, interleaved in 0 with the channel's
                        other drawables by depth, and a stand-in Filament box for the depth bucket, Filament's culling off while ranked:
                        drawbox.inl). Without SG_BOX_CULL (rings): its priority (order bits 0-2) from the camera's distance
                        r to the box: 0 inside it (r < 1 m), else min(7, 1 + floor(log2(1 + r / 64))). Without the flag,
                        the priority DRAWABLE_CREATE / DRAW_ORDER gave.
     SG_BOX_FAR         (with SG_BOX_CULL; #642 road structures) the record is 36 bytes, an f32 `far` after the box: also
                        culled while the camera's horizontal (x, z) distance to the box is over far m (a layer's draw
                        distance by tile: what roads.js did in JavaScript each time the camera moved 20 m)
     SG_BOX_NEAR        (with SG_BOX_CULL; #642 looks rest) the record is 40 bytes, f32 `far` (0 without SG_BOX_FAR) and f32
                        `near` after the box: also culled while the camera's horizontal (x, z) distance to the box is under
                        near m. With SG_BOX_FAR on the next level: distance levels (a THREE.LOD's, the Statue of Liberty's)
                        switched by the core, the two levels' bands meeting exactly
   flags 0 takes the box away. */
#define SG_BOX_CULL       1u
#define SG_BOX_NEAR_FIRST 2u
#define SG_BOX_FAR        4u
#define SG_BOX_NEAR       8u
typedef struct SgDrawBox { uint32_t drawable; uint32_t flags; float min[3]; float max[3]; } SgDrawBox; /* 32 bytes (36 with SG_BOX_FAR: + f32 far; 40 with SG_BOX_NEAR: + f32 far, f32 near) */
/* DRAW_PARTS (#642 near split): a ranked drawable's (DRAW_BOX cull + near first) parts, replacing any it had (count 0:
   none). Each part is an index range of the drawable's mesh (absolute offset, count) with a world box. While the
   camera is within `near` m of the drawable's box (nearest point) and the drawable is shown (visible, in the frustum,
   not occluded), the core draws its parts instead of it: each part clipped to the drawable's current draw range, its
   own frustum test on its box, ranked by its box like any ranked drawable (equal boxes share a slot), with the
   drawable's material instance, transform, layers and channel. Farther, the drawable draws whole again. The parts'
   Filament renderables are made the first frame it splits and dropped once the camera is past 2 x near.
   flags (#642 cull2): SG_PARTS_CULL (bit 0) makes them cull pieces instead: any drawable not instanced (not ranked while
   it has them), drawn as its pieces in view every frame it is shown, whatever the distance (`near` unused): each
   piece's box against the frustum and the drawable's SG_BOX_FAR distance, consecutive visible pieces (and two runs with
   at most `gap` culled triangles between them: bits 8-31) drawn as one run, a renderable over the joined range with
   the drawable's material instance, transform, layers, order (channel and priority) and its own box (drawbox.inl
   partsCullFrame). Pieces are sorted by offset; order them in space so neighbours join. SG_PARTS_FAR (bit 1) on a ranked
   drawable: its parts are the near split's within `near` m (ranked, as without flags) and cull pieces beyond it (the
   same parts as runs, the drawable not ranked there). SG_PARTS_WITHIN (bit 2) / SG_PARTS_BEYOND (bit 3) with
   SG_PARTS_CULL alone (#642 lod-far: distance levels by piece): a piece is drawn only while the camera is within
   `near` m of its box (nearest point, 3D) / at near m or more. Two drawables over two levels of the same triangles,
   their pieces sent with the same boxes and the same near, one WITHIN and one BEYOND, draw each piece's area exactly
   once, at one level. */
#define SG_PARTS_CULL 1u
#define SG_PARTS_FAR 2u
#define SG_PARTS_WITHIN 4u
#define SG_PARTS_BEYOND 8u
/* SG_PARTS_LEVELS (bit 4, #642 vehicles rest: the towns' far walls) with SG_PARTS_CULL or SG_PARTS_FAR (not WITHIN /
   BEYOND): a float follows the header, the level distance lv; each part's count carries its level in its top two bits (0
   at any distance, 1 only while the camera is within lv m of its box, 2 only at lv or more): one drawable's index holds
   the triangles both levels share and each level's own, ranked near split and cull pieces alike */
#define SG_PARTS_LEVELS 16u
typedef struct SgDrawParts { uint32_t drawable; uint32_t count; float near; uint32_t flags; } SgDrawParts; /* 16 bytes, then count x SgDrawPart */
typedef struct SgDrawPart { uint32_t offset; uint32_t count; float min[3]; float max[3]; } SgDrawPart; /* 32 bytes */
/* Occlusion culling of the city's buildings (#642, draw-side CPU; gfx/core/occlusion.inl, INTERFACE.md section 7):
   src/occlusion.js's algorithm, every drawn frame from view 1's camera, after DRAW_BOX's frustum test. Each frame
   with SG_OCC_ON: the occluders (OCC_BOXES) of the tiles within r of the camera whose drawable is live (OCC_LIVE)
   and whose damage key is not damaged (OCC_DEAD), in front of the camera and the camera not inside their building,
   sorted by a / max(d^2, 1) (ties: tile i, tile j, ord), up to 2 max of them drawn into a 128 x 64 depth buffer
   until max are drawn or corners corner depths are worked out; then every drawable with bounds (OCC_DRAW), shown and
   inside the frustum, is occluded (as if hidden, its VISIBILITY kept) when every box of its bounds is behind them at
   every pixel it covers (all of them off screen: not occluded). Without SG_OCC_ON nothing is occluded. */
#define SG_OCC_ON 1u
#define SG_OCC_DEAD_RESET 1u
typedef struct SgOccConfig { uint32_t flags; uint32_t max; uint32_t corners; uint32_t reserved; double r; double tile; double x0; double z0; } SgOccConfig; /* 48 bytes */
/* an occluder: a box centre c, horizontal axis (ux, uz), half sizes hl (along), hw (across), hh (up); r its reach (in
   front of the camera: its centre at most r behind the camera's plane), a its weight (footprint area); b its
   building's box (centre x, z, axis x, z, half sizes along and across, top y: the camera inside it skips it); its
   tile (ti, tj) and ord (its place in that tile's lists: the visiting order ties are broken by); dk its damage key
   (0 = none) */
/* The city's distance levels (#642, draw-side CPU; gfx/core/citylod.inl, INTERFACE.md section 7): src/realCity.js
   update's per-move pass over the tall groups, decided by the core from the camera the caller passes to sg_city_lod
   (synchronous: the game reads some of the answer back at once). levelD[levels]: the group levels' distances
   (descending); furnD the roof furniture's and the near cells' furniture indices' reach; farD a cell's far distance
   (from its box); groupR what a group's distance is less (m); furnFar the furniture's far level; visMove the gate (m
   moved before it is worked out again). SG_LOD_FAR_SET: two or more far cells of a group draw as its far set. */
#define SG_LOD_SECT 16
#define SG_LOD_FAR_SET 1u
#define SG_LOD_RESET 2u
#define SG_LOD_HAS_FAR 1u
typedef struct SgLodConfig { uint32_t levels; uint32_t flags; uint32_t reserved[2]; double levelD[4]; double furnD, farD, groupR, furnFar, visMove; } SgLodConfig; /* 88 bytes */
/* a group: its centre (x, z), lv[levels] its own far mesh's index count per level, its cells' and furniture's ids */
typedef struct SgLodGroup { uint32_t group; uint32_t nCells; uint32_t nFurn; uint32_t reserved; int32_t lv[4]; double x, z; } SgLodGroup; /* 48 bytes */
/* a cell: its world box; main / all its near mesh's index count without / with the roof furniture's indices; with
   SG_LOD_HAS_FAR its far mesh: oE its first run's end, off[SECT + 1] its sectors' starts, (fcx, fcz) its middle, fr its reach */
typedef struct SgLodCell { uint32_t cell; uint32_t flags; int32_t main, all, oE; uint32_t reserved; double box[6]; double fcx, fcz, fr; int32_t off[SG_LOD_SECT + 1]; uint32_t pad; } SgLodCell; /* 168 bytes */
typedef struct SgLodFurn { uint32_t furn; int32_t group; double bb[6]; double cx, cz; } SgLodFurn; /* 72 bytes: bb about (cx, 0, cz) */
/* the answer's flags (sg_city_lod) */
#define SG_LOD_G_NEAR 1u
#define SG_LOD_G_ONE 2u
#define SG_LOD_G_FURN 4u
#define SG_LOD_G_SHADOW 8u
#define SG_LOD_G_FAR_CHANGED 16u
#define SG_LOD_C_FAR 1u
#define SG_LOD_C_NEAR_SHOWN 2u
#define SG_LOD_C_FAR_SHOWN 4u
#define SG_LOD_C_NEAR_RANGE 8u
#define SG_LOD_C_FAR_RANGE 16u
#define SG_LOD_C_HAS_FAR 32u
#define SG_LOD_F_SHOWN 1u
#define SG_LOD_F_FAR 2u
#define SG_LOD_F_SET_SHOWN 4u
typedef struct SgOccluder { double c[3]; double ux, uz, hl, hw, hh, r, a; double b[7]; int32_t ti, tj; uint32_t ord, dk; } SgOccluder; /* 152 bytes */

/* Globals (C2, gfx/core/core_globals.inc; INTERFACE.md section 7): 32 float4 slots.
   Slots 0-3 are Filament's per-view material globals (View::setMaterialGlobal; read: getMaterialGlobal0..3()), and a
   GLOBALS record whose flags name a view sets slots 0-3 on that view only. Slots 4-31 are frame-wide, delivered by the
   route the material declares: `float4[N] gGlobals` (N <= 28, element i = slot 4 + i; the uniform route, the default:
   the core gives every live instance the array on a frame where a slot 4-31 changed, and new instances at creation)
   or `sampler2d gGlobals` (the texture route: the core's RGBA32F 32x1 texture, texel k = slot k, bound at creation;
   read: texelFetch(materialParams_gGlobals, ivec2(slot, 0), 0)).
   Slot names are PROVISIONAL (S1 sets the final ones): rename here and in INTERFACE.md only. */
enum SgGlobalId { SG_G_SUN_DIR = 0, SG_G_SUN_COLOR = 1, SG_G_FOG_COLOR = 2, SG_G_VIEW_PARAMS = 3, /* fast, per view */
                  SG_G_FOG_PARAMS = 4, SG_G_AMBIENT_SKY = 5, SG_G_AMBIENT_GROUND = 6, SG_G_TIME = 7, SG_G_WEATHER = 8,
                  SG_G_CAMERA_ORIGIN = 9, SG_G_COUNT = 32 };
typedef struct SgGlobal { uint32_t id; float v[4]; } SgGlobal;  /* 20 bytes */

/* ------------------------------------------------------------------------------------------------
   Errors and events. Every record that fails is skipped and reported as an SG_EV_ERROR event; sg_submit and
   sg_frame return the number of failed records (negative = the packet itself was rejected). The core never
   aborts on caller input: it validates before calling Filament (a failed Filament precondition aborts the
   module in a no-exceptions build).
   ------------------------------------------------------------------------------------------------ */
enum SgError {
    SG_OK = 0,
    SG_E_PACKET = -1,        /* bad magic/version/size: whole packet rejected */
    SG_E_RECORD = -2,        /* record size wrong for its op */
    SG_E_UNKNOWN_OP = -3,
    SG_E_UNSUPPORTED = -4,   /* op or value specified but not implemented yet */
    SG_E_ID = -5,            /* id 0 / out of range */
    SG_E_LIVE = -6,          /* create on a live id */
    SG_E_DEAD = -7,          /* use of a dead id */
    SG_E_IN_USE = -8,        /* destroy refused: still referenced */
    SG_E_VALUE = -9,         /* bad field value (type, count, alignment, range) */
    SG_E_FILAMENT = -10,     /* Filament refused (e.g. material package invalid) */
    SG_E_STATE = -11,        /* core not created / already destroyed */
};

/* Events: a byte stream of SgRecordHeader + payload, core -> caller, drained by sg_events. */
enum SgEvent { SG_EV_ERROR = 0x0901, SG_EV_READBACK = 0x0902, SG_EV_COMPILED = 0x0903,
               SG_EV_FRAME_DONE = 0x0904, SG_EV_CONTEXT = 0x0905, SG_EV_CAPS = 0x0906 /* C2 */ };
typedef struct SgEvError {
    int32_t code;            /* SgError */
    uint32_t op;             /* failing record's op */
    uint32_t record;         /* its index in the packet */
    uint32_t id;             /* first u32 of its payload (usually the id), 0 if none */
    uint32_t messageLength;  /* followed by UTF-8, padded to 4 */
} SgEvError;

/* C2h events. COMPILED: a MATERIAL_COMPILE request finished (Filament's callback); ms = wall time from the record.
   FRAME_DONE: the GPU finished frame `frame` (a Filament fence per rendered frame, polled each sg_frame; frames
   complete in order); latencyMs = from the end of that sg_frame to the sg_frame that saw the fence signalled, so
   it is quantised to the caller's frame interval. CONTEXT: the GL context was lost (state 1) or restored (0). */
enum SgStatsFlags { SG_STATS_CULLED = 1 /* visible / visibleTriangles / layerVisible: the core's own frustum test,
                                            about 0.1 us per drawn drawable on an M1 (frame.html) */ };
typedef struct SgStatsConfig { uint32_t flags; } SgStatsConfig;
/* G1: FRAME_POLICY. Filament's Renderer::beginFrame returns false when its FrameSkipper (latency 2) finds the frame
   before last still unfinished on the GPU; Filament allows the caller to draw such a frame anyway.
   mode SG_FRAME_PENDING (the default since G1's tablet run): draw when Filament says yes or while fewer than maxPending
   (default 2) of the core's own frame fences are unsignalled; when neither holds and no frame has been drawn for the
   escape interval (escapeMs, 0 = 250), draw one anyway (a fence that never signals must not stop the picture), the
   interval doubling with each escape in a row up to 4x escapeMs and back to escapeMs at the next ordinary draw (so a
   GPU slower than the interval still cannot build a queue). SG_FRAME_FILAMENT: Filament's decision alone (no escape);
   SG_FRAME_ALWAYS: every sg_frame draws (no bound: diagnostics only). The stats count declined (Filament said no),
   skipped (not drawn) and escaped (drawn by the escape). flags: SG_FRAME_TEST_DEAD_FENCES (tests only): every fence,
   the core's and Filament's, is treated as never signalling. */
enum SgFrameMode { SG_FRAME_FILAMENT = 0, SG_FRAME_ALWAYS = 1, SG_FRAME_PENDING = 2 };
enum SgFrameFlags { SG_FRAME_TEST_DEAD_FENCES = 1 };
typedef struct SgFramePolicy { uint32_t mode; uint32_t maxPending; uint32_t escapeMs; uint32_t flags; } SgFramePolicy;
typedef struct SgEvCompiled { uint32_t material; uint32_t variants; uint32_t frame; float ms; } SgEvCompiled;
typedef struct SgEvFrameDone { uint32_t frame; float latencyMs; } SgEvFrameDone;
typedef struct SgEvContext { uint32_t state; uint32_t frame; } SgEvContext;
/* SG_EV_READBACK payload (C2): followed by byteLength bytes (RGBA8 or RGBA32F rows, top row first), padded to 4. */
typedef struct SgEvReadback {
    uint32_t requestId;
    uint32_t width, height;
    uint32_t format;         /* SG_TEX_RGBA8 or SG_TEX_RGBA32F: what the bytes are */
    uint32_t frameRequested; /* number of the sg_frame call that read the pixels (calls counted from 1) */
    uint32_t frameDelivered; /* number of the sg_frame call during which the bytes reached the core */
    uint32_t byteLength;
} SgEvReadback;              /* 28 bytes + data */

/* SG_EV_CAPS (C2): queued once by sg_create, so the caller learns limits without a query call (section 10). */
enum SgCapFlags { SG_CAP_FLOAT_LINEAR = 1,   /* 32F textures may filter linearly (OES_texture_float_linear) */
                  SG_CAP_COLOR_FLOAT = 2,    /* 16F / 32F colour targets and their mipmaps (EXT_color_buffer_float) */
                  SG_CAP_WEB_UPLOAD = 4,     /* SG_TU_WEB_UPLOAD textures available (web build) */
                  SG_CAP_ANISOTROPY = 8 };   /* EXT_texture_filter_anisotropic */
typedef struct SgEvCaps {
    uint32_t flags;          /* SgCapFlags */
    uint32_t maxTextureSize;
    uint32_t maxArrayLayers;
    uint32_t maxSamples;     /* MSAA samples for targets */
    uint32_t maxDrawBuffers; /* informational: a target has one colour attachment */
    float maxAnisotropy;     /* device limit (the SAMPLER_LIMITS cap applies below it) */
} SgEvCaps;                  /* 24 bytes */

/* Stats of the last sg_frame. Counts are the core's own bookkeeping of what it submitted to Filament
   (visible drawables whose layers the view draws), before Filament's frustum culling. */
typedef struct SgStats {
    uint32_t frame;          /* frames rendered */
    uint32_t rendered;       /* 1 if the last sg_frame drew (Filament may skip a frame when the GPU is behind) */
    uint32_t drawables;      /* live drawables */
    uint32_t draws;          /* draw calls submitted last frame */
    uint32_t triangles;      /* triangles submitted last frame (points/lines count 0) */
    uint32_t errors;         /* records failed since sg_create */
    float cpuMs;             /* wall time inside the last sg_frame (apply + render + execute) */
    float gpuMs;             /* [SPEC] GPU frame time when the platform reports it, else -1 */
    uint32_t layerDraws[8];  /* draws per layer bit (a drawable on several layers counts in each) */
    uint32_t layerTriangles[8];
    float layerGpuMs[8];     /* [SPEC] -1 */
    /* --- C2h: culling, timing, GPU progress, memory (appended; offsets above unchanged) --- */
    uint32_t visible;            /* drawn drawables after the core's own frustum test (as Filament culls: world AABB);
                                    only with STATS_CONFIG SG_STATS_CULLED, else 0xFFFFFFFF */
    uint32_t visibleTriangles;
    uint32_t layerVisible[8];    /* visible draws per layer bit, after the frustum test */
    float applyMs;               /* sg_frame: applying the packet */
    float renderMs;              /* sg_frame: Renderer beginFrame/render/endFrame (Filament's CPU side) */
    float executeMs;             /* sg_frame: Engine::execute (the GL calls, single-threaded builds) */
    float statsMs;               /* sg_frame: collecting these stats (counts, frustum test if on, fence poll, GPU timer) */
    uint32_t gpuDoneFrame;       /* highest `frame` the GPU has finished (fence); frame - gpuDoneFrame = backlog */
    float gpuLatencyMs;          /* that frame's submit-to-seen latency (see SG_EV_FRAME_DONE), -1 none yet */
    uint32_t gpuPending;         /* fences not yet signalled */
    uint32_t meshBytes;          /* vertex + index bytes of live meshes (the core's bookkeeping) */
    uint32_t textureBytes;       /* texel bytes of live textures, mip chains included */
    uint32_t skinBytes;          /* GPU bytes of live skins (Filament: 16 KiB per skin, whatever its bone count) */
    uint32_t skins;              /* live skins */
    uint32_t skinnedDrawables;   /* live drawables with a skin */
    uint32_t bonesUploaded;      /* bone matrices sent to the GPU last frame */
    uint32_t programs;           /* GL programs linked since create (platform count; 0xFFFFFFFF = unknown) */
    uint32_t compilesPending;    /* MATERIAL_COMPILE requests not yet answered */
    uint32_t contextLost;        /* 1 while the GL context is lost (frames are not rendered) */
    uint32_t filament[8];        /* Filament's live objects: vertex buffers, index buffers, textures, materials,
                                    skinning buffers, buffer objects, render targets, views */
    uint32_t skipped;            /* frames not drawn since create (FRAME_POLICY said no: the GPU is behind; G1: was
                                    FrameSkipper) - the main GPU-overload signal; frames while the context is lost
                                    are not counted */
    /* --- C2: global slots, uniform route (appended; offsets above unchanged) --- */
    uint32_t globalsFanout;      /* material instances given the global slots' new values last frame (0: no slot 4-31
                                    changed, so no instance's uniform buffer was touched) */
    float globalsMs;             /* the core's CPU time for that fan-out (the uniform-buffer uploads themselves are
                                    Filament's, inside renderMs / executeMs) */
    /* --- G1: frame policy (appended; offsets above unchanged) --- */
    uint32_t declined;           /* frames Filament's beginFrame declined since create (drawn or not: FRAME_POLICY) */
    uint32_t framePolicy;        /* the FRAME_POLICY mode in force */
    uint32_t escaped;            /* frames drawn by FRAME_POLICY's time escape since create (PENDING mode, blocked) */
    /* --- #642 Medium: the sun's shadow map (appended; offsets above unchanged) --- */
    uint32_t shadowOn;           /* 1 while SHADOW_CONFIG has the shadow map on */
    uint32_t shadowMapBytes;     /* the shadow maps' texels x 2 bytes (DEPTH16) x cascades: an estimate of Filament's */
    uint32_t shadowCasters;      /* shown drawables that cast, last frame (0 while off) */
    uint32_t shadowCasterTriangles; /* their triangles (before Filament's shadow culling; x cascades for the passes) */
    /* --- #642 Medium 2: post-processing (appended) --- */
    uint32_t postOn;             /* 1 while POST_CONFIG has view 1's post-processing on */
    uint32_t postTargetBytes;    /* its colour buffer (RGBA16F, the viewport) and the bloom pyramid: an estimate of Filament's */
    uint32_t postLutBuilds;      /* colour grading LUTs built since create (one per grade change) */
    /* --- #642 Ultra post: POST_SCREEN (appended) --- */
    uint32_t screenPasses;       /* full-screen passes of the core's own last frame (0: view 1 drawn as without it) */
    uint32_t screenBytes;        /* its targets' bytes (view 1's colour and depth, AO, shafts), held for a while after the last use */
} SgStats;

/* ---------------- calls ---------------- */
/* Create the core on an existing GL context / native window. On the web, use sg_web_create instead. */
int32_t sg_create(void* nativeWindow, uint32_t width, uint32_t height, uint32_t flags);
/* Tear everything down in dependency order, then Engine::destroy. Safe to call twice. */
int32_t sg_destroy(void);
/* Apply a packet. Returns failed record count, or a negative SgError for a rejected packet. */
int32_t sg_submit(const uint8_t* packet, uint32_t bytes);
/* Apply `count` records with no packet header, where a guest module wrote them (kern/record.h Tape). Same return convention. */
int32_t sg_tape(const uint8_t* records, uint32_t bytes, uint32_t count);
/* Apply a packet (may be null) and render one frame. Same return convention. */
int32_t sg_frame(const uint8_t* packet, uint32_t bytes);
/* G1: whether the next sg_frame will draw under FRAME_POLICY, decided now and kept for that sg_frame (which then
   draws exactly when this said 1). The answer uses only what the next sg_frame would see (the fences as of the last
   sg_frame's execute, Filament's skipper, the clock), so a caller can ask before preparing the frame and leave out
   work that only feeds the drawing. 0 while there is no core or the context is lost. */
int32_t sg_frame_ready(void);
/* Copy the last frame's stats. */
void sg_stats(SgStats* out);
/* Move up to cap bytes of pending events into out (whole events only). Returns bytes written. */
uint32_t sg_events(uint8_t* out, uint32_t cap);
/* (C2) If the first pending event alone is larger than cap (a big readback), sg_events copies nothing and returns
   SG_EVENTS_TOO_BIG | its size: call again with a buffer at least that large. */
#define SG_EVENTS_TOO_BIG 0x80000000u
/* Message of the most recent error (UTF-8, NUL-terminated, valid until the next call). */
const char* sg_last_error(void);
uint32_t sg_version(void);
/* (#642) The last drawn frame's occlusion pass, for checks and diagnostics: out[0..7] = on, candidates, occluders drawn,
   corners, pixels written, drawables tested, hidden, n; then n words (drawable id | SG_VISIBLE when it was occluded),
   at most cap - 8 of them. Returns n. */
uint32_t sg_occ_info(uint32_t* out, uint32_t cap);
/* (#642 city order) The last drawn frame's ranked near-first order (DRAW_BOX with SG_BOX_CULL | SG_BOX_NEAR_FIRST), for
   checks and diagnostics: out[0..3] = drawables ranked, slots used, ranked past the last slot, n; then n pairs (drawable
   id, slot) nearest first, at most (cap - 4) / 2 of them; a part of a split drawable (DRAW_PARTS) as (drawable id |
   (part + 1) << 20, slot). Returns n. */
uint32_t sg_rank_info(uint32_t* out, uint32_t cap);
/* (#642 near split) The last drawn frame's split drawables (DRAW_PARTS), for checks and diagnostics: out[0..3] =
   drawables split, parts drawn, their triangles, part renderables made (now). Returns the drawables split. */
uint32_t sg_split_info(uint32_t* out);
/* (#642 cull2) The last drawn frame's cull pieces and instance blocks, for checks and diagnostics: out[0..7] =
   drawables drawn as cull pieces, pieces in view, runs drawn, their triangles, triangles culled by piece; instance sets
   with blocks drawn, blocks in view, instances drawn of them, instances culled by block; uploads (packs) this frame;
   out[10] (#642 lod-far) triangles of pieces in view left out by their distance level (SG_PARTS_WITHIN / BEYOND).
   Returns out[0]. out must hold 11 words. */
uint32_t sg_cull_info(uint32_t* out);
/* (#642 D1) The warm-up and the first-draw ledger (warm.inl): out[0..7] = loading phase on, warm draws queued (not
   yet drawn), warm draws drawn, (material, variant) pairs drawn for real, of them first drawn while loading, first drawn
   after loading without a warm draw (the count that must stay 0), n, warm draws skipped (already drawn); then n
   triples (material id, variant SgWarmVariant, frame) of those un-warmed first draws, at most (cap - 8) / 3. Returns n. */
uint32_t sg_warm_info(uint32_t* out, uint32_t cap);
/* (#642 D1) The ledger's marks, one byte per material id from 0 (bits 0-1 warmed plain / skinned, bits 4-5 drawn plain /
   skinned), at most cap. Returns how many were written. */
uint32_t sg_warm_marks(uint8_t* out, uint32_t cap);
/* (#642) The city's distance levels for the camera at (x, y, z) (LOD_*): groups the caller's group count, shadows its
   shadow switch, force 1 to work them out whatever the gate says. Returns the answer's length in int32 words; the
   answer is at sg_city_lod_out() until the next call: [moved, nGroups, nCells, nFurn], then nGroups x [group, flags
   SG_LOD_G_*, its own far mesh's count, the far city's class 1-4], nCells x [cell, flags SG_LOD_C_*, near count, far
   start, far count] (only cells whose answer changed), nFurn x [furn, flags SG_LOD_F_*] (only changed). Not moved:
   [0, 0, 0, 0]. */
int32_t sg_city_lod(double x, double y, double z, uint32_t groups, uint32_t shadows, uint32_t force);
const int32_t* sg_city_lod_out(void);

#if defined(__EMSCRIPTEN__)
/* Web only: make a WebGL 2 context on the canvas matching the CSS selector, then sg_create.
   flags bit 0 antialias (MSAA on the default framebuffer), bit 1 alpha, bit 2 preserveDrawingBuffer. */
int32_t sg_web_create(const char* canvasSelector, uint32_t width, uint32_t height, uint32_t flags);
#endif

/* Platform hooks (C2), implemented by the platform glue (core_web.cpp on the web); the core has weak defaults that
   report "not available", so a native build links without them until its glue provides them. Not for callers. */
typedef struct SgPlatformCaps { uint32_t flags; uint32_t maxSamples; uint32_t maxDrawBuffers; float maxAnisotropy; } SgPlatformCaps;
void sg_platform_caps(SgPlatformCaps* out);
/* make a GL texture (2D, immutable storage) for SG_TU_WEB_UPLOAD; returns its GL name or 0 */
uint32_t sg_platform_texture_make(uint32_t width, uint32_t height, uint32_t levels, uint32_t srgb);
void sg_platform_texture_free(uint32_t glName);

#if defined(__EMSCRIPTEN__)
/* Web only: sg_destroy, then release the WebGL context. */
int32_t sg_web_destroy(void);
/* Web only (C2): the GL texture name (Emscripten GL table index) of a live SG_TU_WEB_UPLOAD texture, else 0. gfx.js
   uploads canvases / ImageBitmaps into it with texSubImage2D, restoring the GL state Filament caches. */
uint32_t sg_web_texture_gl(uint32_t texture);
#endif

#ifdef __cplusplus
}
#endif
#endif
