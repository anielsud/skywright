/* The Skywright render core: decodes packets (skygfx.h) into stock Filament 1.82.0 C++ calls.
   Platform-neutral: no browser, no GL context creation here (core_web.cpp does that on the web).
   Single-threaded: on a build without threads (wasm today) Filament runs its driver on this thread and
   sg_frame calls Engine::execute(); on native threaded builds execute() is not called. */
#include "skygfx.h"
#include "sg_platform.h" /* C2h: platform glue (context loss, program counter) */

#include <filament/Camera.h>
#include <filament/Engine.h>
#include <filament/IndexBuffer.h>
#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <filament/RenderableManager.h>
#include <filament/Renderer.h>
#include <filament/RenderTarget.h> /* C2 */
#include <filament/Scene.h>
#include <filament/SwapChain.h>
#include <filament/Texture.h>
#include <filament/TextureSampler.h>
#include <filament/TransformManager.h>
#include <filament/VertexBuffer.h>
#include <filament/View.h>
#include <filament/Viewport.h>
#include <filament/Box.h>
#include <filament/MaterialEnums.h>
#include <filament/SkinningBuffer.h> /* C2g, C2h */
#include <filament/Fence.h>
#include <filament/LightManager.h> /* #642 Medium: the sun's shadow map (shadows.inl) */
#include <filament/ColorGrading.h> /* #642 Medium 2: post-processing (post.inl) */
#include <filament/ToneMapper.h>
#include <filament/ColorSpace.h>
#include <filament/Frustum.h>

#include <utils/EntityManager.h>
#include <utils/compiler.h>
#include <math/mat3.h>
#include <math/mat4.h>

#include <chrono>
#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

using namespace filament;
using namespace filament::math;
using utils::Entity;
using utils::EntityManager;

static_assert(sizeof(SgPacketHeader) == 16, "packet header");
static_assert(sizeof(SgRecordHeader) == 8, "record header");
static_assert(sizeof(SgAttrib) == 12, "attrib");
static_assert(sizeof(SgMeshCreate) == 40, "mesh create");
static_assert(sizeof(SgMeshData) == 16, "mesh data");
static_assert(sizeof(SgTextureCreate) == 20, "texture create");
static_assert(sizeof(SgTextureData) == 36, "texture data");
static_assert(sizeof(SgParamBind) == 12, "param bind");
static_assert(sizeof(SgMiParam) == 12, "mi param");
static_assert(sizeof(SgMiTexture) == 16, "mi texture");
static_assert(sizeof(SgMiState) == 28, "mi state");
static_assert(sizeof(SgInstancesCreate) == 52, "instances create");
static_assert(sizeof(SgInstancesBounds) == 28, "instances bounds");
static_assert(sizeof(SgInstancesBlocks) == 16 && sizeof(SgInstanceBlock) == 32, "instance blocks");
static_assert(sizeof(SgDrawableCreate) == 92, "drawable create");
static_assert(sizeof(SgCamera) == 280, "camera");
static_assert(sizeof(SgClear) == 24, "clear");
static_assert(sizeof(SgViewport) == 20, "viewport");
static_assert(sizeof(SgXform) == 68, "xform");
static_assert(sizeof(SgGlobal) == 20, "global");
static_assert(sizeof(SgEvError) == 20, "ev error");
static_assert(sizeof(SgFramePolicy) == 16, "frame policy"); /* G1 */

namespace {

/* ---------------- object tables ---------------- */
struct Mesh {
    bool live = false;
    VertexBuffer* vb = nullptr;
    IndexBuffer* ib = nullptr;
    uint32_t vertexCount = 0, indexCount = 0;
    uint8_t indexSize = 2, primitive = SG_TRIANGLES, bufferCount = 0;
    std::vector<uint32_t> bufferBytes; /* size of each vertex buffer (from the layout) */
    Box aabb;
    uint32_t refs = 0;
};
struct Tex {
    bool live = false;
    Texture* t = nullptr;
    uint32_t w = 0, h = 0, d = 1, levels = 1;
    uint8_t format = 0;
    uint32_t refs = 0;
    uint8_t kind = 0, usage = 0; /* C2: SgTexKind, SgTexUsage */
    bool mipmappable = false;    /* C2: built with GEN_MIPMAPPABLE */
    uint32_t glName = 0;         /* C2: GL name of an SG_TU_WEB_UPLOAD texture (the core made it) */
};
struct Param {
    std::string name;         /* empty = unbound */
    bool sampler = false;
    backend::UniformType type = backend::UniformType::FLOAT;
    uint32_t count = 1;
};
struct Mat {
    bool live = false;
    Material* m = nullptr;
    std::vector<Param> params; /* by caller param id */
    uint32_t refs = 0;
    int8_t shade = -1;         /* whether it reads the buildings' shade (core_globals.inc c2ShadeGive), -1 not looked up yet */
    int8_t globals = -1;       /* C2: how it takes the global slots (core_globals.inc SgGlobalsRoute), -1 not looked up yet */
    uint8_t globalsCount = 0;  /* C2: uniform route: elements of its gGlobals array (slots 4 .. 4 + count - 1) */
};
struct Mi {
    bool live = false;
    MaterialInstance* mi = nullptr;
    uint32_t material = 0;
    std::vector<uint32_t> textures; /* by param id: bound texture id (for refcounts) */
    std::vector<uint32_t> samplers; /* C2: by param id: the sampler bits as sent (re-applied when SAMPLER_LIMITS changes) */
    uint32_t refs = 0;
    uint32_t instanceSet = 0;       /* C2: instance set whose row texture is bound here (then used by one drawable only) */
    int instanceParam = -1;         /* C2: ... under this sampler param id */
    bool shade = false;             /* its material reads the buildings' shade (core_globals.inc) */
    uint8_t globalsCount = 0;       /* C2: >0: its material takes the global slots as a uniform array of this many float4 */
};
struct Drawable {
    bool live = false;
    Entity e;
    uint32_t mesh = 0, mi = 0;
    uint32_t offset = 0, count = 0;
    uint8_t layers = 1, order = 0;
    bool visible = true;
    bool inScene = false;           /* in the Filament scene: exactly while shown (applyLayerMask) */
    bool casts = false;             /* asked to throw a shadow (it does while what it wears is solid: shadows.inl shadowCasterMaterial) */
    bool inPost = false;            /* ... that scene being the screen pass's, not the world's: an overlay while POST_SCREEN draws (post.inl) */
    bool culled = false;            /* DRAW_BOX: outside the camera's frustum this frame (drawbox.inl) */
    uint8_t boxFlags = 0;           /* DRAW_BOX flags, 0 = no box */
    uint32_t boxIndex = 0;          /* its place in gBoxed while it has a box */
    float box[6] = {};              /* DRAW_BOX: world min, max */
    float boxFar = 0;               /* DRAW_BOX SG_BOX_FAR: culled past this horizontal distance (0: no limit) */
    float boxNear = 0;              /* DRAW_BOX SG_BOX_NEAR: culled within this horizontal distance (0: no limit) */
    bool ownCulling = true;         /* DRAW_BOX ranked: its Filament culling while the core ranks it (drawbox.inl) */
    bool occluded = false;          /* OCC_*: behind the city's occluders this frame (occlusion.inl) */
    bool occTested = false, occLive = false; /* OCC_DRAW: has bounds; OCC_LIVE: its occluders count */
    uint32_t occIndex = 0;          /* its place in the occlusion's tested list */
    bool empty = false;             /* C2: instanced with no instances (INSTANCES_COUNT 0): out of the scene as a hidden one
                                       (Filament issues no draw for it, but walks every entity of the scene each frame: the
                                       street's ~150 car models out of view, #642 vertex cost) */
    bool shown() const { return visible && !culled && !occluded && !empty; }
    uint32_t parts = 0;             /* DRAW_PARTS: its parts' set (drawbox.inl gPartSets index + 1), 0 = none */
    bool splitOn = false;           /* DRAW_PARTS: its parts drawn this frame instead of it (out of the scene) */
    uint32_t denseIndex = 0;
    uint32_t instances = 0;         /* C2: instance set id, 0 = drawn once */
    uint32_t seenMi = 0; uint8_t seenVariant = 0; /* #642 D1: the (instance, variant) the first-draw ledger last saw it drawn with (warm.inl) */
};

template<typename T>
struct Table {
    std::vector<T> v;
    T* get(uint32_t id) { return id && id < v.size() && v[id].live ? &v[id] : nullptr; }
    T* slotFor(uint32_t id) {
        if (!id || id >= SG_MAX_ID) return nullptr;
        if (id >= v.size()) v.resize(std::max<size_t>(id + 1, v.size() * 2));
        return &v[id];
    }
};

struct Core {
    Engine* engine = nullptr;
    SwapChain* swapChain = nullptr;
    Renderer* renderer = nullptr;
    Scene* scene = nullptr;
    View* view = nullptr;
    Camera* camera = nullptr;
    Entity cameraEntity;
    uint32_t width = 0, height = 0;
    uint8_t viewLayers = 0xFF;
    double camWorld[16] = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 }, camProj[16] = {}, camNear = 0.1; /* view 1's CAMERA as sent (occlusion.inl) */

    Table<Mesh> meshes;
    Table<Tex> textures;
    Table<Mat> materials;
    Table<Mi> mis;
    Table<Drawable> drawables;
    std::vector<uint32_t> liveDrawables; /* dense list for stats */

    SgStats stats{};
    std::vector<uint8_t> events;
    std::string lastError;
    uint32_t recordIndex = 0;
    uint16_t recordOp = 0;

    struct C2State* c2 = nullptr; /* C2: textures, targets, views, readback, globals (core_views.inc) */
};
Core* C = nullptr;
/* C2 hooks (core_textures.inc, core_views.inc, core_globals.inc) */
void c2MiCreated(uint32_t miId);
void c2TextureDestroyed(Tex& t);
void c2ShadeGone(uint32_t id, Texture* t);
std::string gNoCoreError = "core not created";

/* ---------------- errors ---------------- */
int fail(int code, uint32_t id, const char* fmt, ...) __attribute__((format(printf, 3, 4)));
int fail(int code, uint32_t id, const char* fmt, ...) {
    char buf[256];
    va_list ap; va_start(ap, fmt); vsnprintf(buf, sizeof buf, fmt, ap); va_end(ap);
    if (!C) { gNoCoreError = buf; return code; }
    C->lastError = buf;
    C->stats.errors++;
    uint32_t len = (uint32_t)strlen(buf), padded = (len + 3) & ~3u;
    SgRecordHeader h{ (uint16_t)SG_EV_ERROR, 0, (uint32_t)(sizeof(SgEvError) + padded) };
    SgEvError e{ code, C->recordOp, C->recordIndex, id, len };
    if (C->events.size() < (4u << 20)) { /* cap the queue if nobody drains it */
        size_t at = C->events.size();
        C->events.resize(at + sizeof h + sizeof e + padded, 0);
        memcpy(&C->events[at], &h, sizeof h);
        memcpy(&C->events[at + sizeof h], &e, sizeof e);
        memcpy(&C->events[at + sizeof h + sizeof e], buf, len);
    }
    return code;
}

/* ---------------- helpers ---------------- */
template<typename T> bool readAt(const uint8_t* p, uint32_t size, T& out) {
    if (size < sizeof(T)) return false;
    memcpy(&out, p, sizeof(T));
    return true;
}
/* a record whose data lies elsewhere in this memory (SG_FAR): where; null: it follows the record's fields */
const uint8_t* gFar = nullptr; bool gOwn = false; /* (gOwn: a block of its own, the core's to free) */
inline const uint8_t* dataOf(const uint8_t* p, size_t fields) { return gFar ? gFar : p + fields; }
/* bytes for Filament to keep till they're uploaded (freeCb): a block given to the core as it is, else a copy */
void* copyBytes(const uint8_t* src, size_t n) { if (gOwn && src == gFar) { gOwn = false; return const_cast<uint8_t*>(src); } void* p = malloc(n ? n : 1); memcpy(p, src, n); return p; }
void freeCb(void* buffer, size_t, void*) { free(buffer); }

bool attribType(uint8_t t, VertexBuffer::AttributeType& out, uint32_t& bytes) {
    using A = VertexBuffer::AttributeType;
    uint32_t kind = t >> 2, n = (t & 3) + 1;
    static const A table[8][4] = {
        { A::FLOAT, A::FLOAT2, A::FLOAT3, A::FLOAT4 },
        { A::HALF, A::HALF2, A::HALF3, A::HALF4 },
        { A::BYTE, A::BYTE2, A::BYTE3, A::BYTE4 },
        { A::UBYTE, A::UBYTE2, A::UBYTE3, A::UBYTE4 },
        { A::SHORT, A::SHORT2, A::SHORT3, A::SHORT4 },
        { A::USHORT, A::USHORT2, A::USHORT3, A::USHORT4 },
        { A::INT, A::INT, A::INT, A::INT },   /* (Filament has scalar INT/UINT only) */
        { A::UINT, A::UINT, A::UINT, A::UINT },
    };
    static const uint32_t size[8] = { 4, 2, 1, 1, 2, 2, 4, 4 };
    if (kind > 7 || (kind >= 6 && n != 1)) return false;
    out = table[kind][n - 1];
    bytes = size[kind] * n;
    return true;
}

backend::UniformType uniformOf(uint8_t t, bool& ok) {
    using U = backend::UniformType;
    ok = true;
    switch (t) {
        case SG_P_FLOAT: return U::FLOAT; case SG_P_FLOAT2: return U::FLOAT2;
        case SG_P_FLOAT3: return U::FLOAT3; case SG_P_FLOAT4: return U::FLOAT4;
        case SG_P_INT: return U::INT; case SG_P_INT2: return U::INT2; case SG_P_INT3: return U::INT3; case SG_P_INT4: return U::INT4;
        case SG_P_UINT: return U::UINT; case SG_P_UINT2: return U::UINT2; case SG_P_UINT3: return U::UINT3; case SG_P_UINT4: return U::UINT4;
        case SG_P_BOOL: return U::BOOL; case SG_P_MAT3: return U::MAT3; case SG_P_MAT4: return U::MAT4;
        default: ok = false; return U::FLOAT;
    }
}
uint32_t uniformWords(backend::UniformType u) {
    using U = backend::UniformType;
    switch (u) {
        case U::FLOAT2: case U::INT2: case U::UINT2: return 2;
        case U::FLOAT3: case U::INT3: case U::UINT3: return 3;
        case U::FLOAT4: case U::INT4: case U::UINT4: return 4;
        case U::MAT3: return 9; case U::MAT4: return 16;
        default: return 1;
    }
}

mat4f mat4fFrom(const float* m) { mat4f r; memcpy(&r, m, 64); return r; }

/* A hidden drawable is also out of the scene (#642, draw-side CPU): Filament walks every entity of a scene every frame
   (FScene::prepare copies each one's transform, box and state, then the culler and the partition run over them all),
   hidden or not, and the NYC flight holds ~4,500 drawables of which ~470 are drawn. Its layer mask stays 0 as well,
   so nothing else about it changes; showing it puts it back. */
bool postOverlay(Drawable const& d); Scene* postScene(); /* post.inl: what is drawn over the screen pass, not in view 1 */
void applyLayerMask(Drawable& d) {
    auto& rm = C->engine->getRenderableManager();
    const bool on = d.shown() && !d.splitOn; /* (split: its parts drawn instead, drawbox.inl) */
    const bool post = on && postOverlay(d); /* (#642 Ultra post) */
    rm.setLayerMask(rm.getInstance(d.e), 0xFF, post ? 1 : on ? d.layers : 0);
    if (on == d.inScene && post == d.inPost) return;
    if (d.inScene) (d.inPost ? postScene() : C->scene)->remove(d.e);
    if (on) (post ? postScene() : C->scene)->addEntity(d.e);
    d.inScene = on; d.inPost = post;
}

TextureSampler samplerFrom(uint32_t bits) {
    using Min = TextureSampler::MinFilter; using Mag = TextureSampler::MagFilter; using W = TextureSampler::WrapMode;
    static const Min mins[6] = { Min::NEAREST, Min::LINEAR, Min::NEAREST_MIPMAP_NEAREST, Min::LINEAR_MIPMAP_NEAREST,
                                 Min::NEAREST_MIPMAP_LINEAR, Min::LINEAR_MIPMAP_LINEAR };
    static const W wraps[3] = { W::CLAMP_TO_EDGE, W::REPEAT, W::MIRRORED_REPEAT };
    uint32_t mi = bits & 7, ws = (bits >> 4) & 3, wt = (bits >> 6) & 3, wr = (bits >> 8) & 3, an = (bits >> 10) & 7;
    TextureSampler s(mins[mi < 6 ? mi : 1], (bits >> 3) & 1 ? Mag::LINEAR : Mag::NEAREST,
                     wraps[ws < 3 ? ws : 0], wraps[wt < 3 ? wt : 0], wraps[wr < 3 ? wr : 0]);
    if (an) s.setAnisotropy(float(1u << an));
    return s;
}

/* C2g hooks, defined in skin.inl (included below) */
int skinCheckAttrib(uint32_t mesh, uint32_t i, SgAttrib const& a);
void skinNoteMesh(uint32_t mesh, uint32_t seenSlots);
void skinOnDrawableDestroy(uint32_t drawable);
/* #642 D1 hooks, defined in warm.inl */
void warmOnMaterialCreate(uint32_t id);
void warmOnMaterialDestroy(uint32_t id);

/* ---------------- record handlers ---------------- */
int opMeshCreate(const uint8_t* p, uint32_t size) {
    SgMeshCreate h;
    if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "MESH_CREATE: short record");
    if (size != sizeof h + 12u * h.attribCount) return fail(SG_E_RECORD, h.id, "MESH_CREATE: size %u for %u attribs", size, h.attribCount);
    Mesh* m = C->meshes.slotFor(h.id);
    if (!m) return fail(SG_E_ID, h.id, "MESH_CREATE: bad id %u", h.id);
    if (m->live) return fail(SG_E_LIVE, h.id, "MESH_CREATE: mesh %u is live", h.id);
    if (!h.vertexCount || !h.indexCount) return fail(SG_E_VALUE, h.id, "MESH_CREATE: empty mesh");
    if (h.indexType != SG_INDEX_U16 && h.indexType != SG_INDEX_U32) return fail(SG_E_VALUE, h.id, "MESH_CREATE: index type %u", h.indexType);
    if (h.bufferCount < 1 || h.bufferCount > 8 || h.attribCount < 1 || h.attribCount > 16)
        return fail(SG_E_VALUE, h.id, "MESH_CREATE: %u buffers, %u attribs", h.bufferCount, h.attribCount);
    switch (h.primitive) { case SG_POINTS: case SG_LINES: case SG_LINE_STRIP: case SG_TRIANGLES: case SG_TRIANGLE_STRIP: break;
        default: return fail(SG_E_VALUE, h.id, "MESH_CREATE: primitive %u", h.primitive); }

    VertexBuffer::Builder vb;
    vb.vertexCount(h.vertexCount).bufferCount(h.bufferCount);
    std::vector<uint32_t> bytes(h.bufferCount, 0);
    uint32_t seen = 0;
    for (uint32_t i = 0; i < h.attribCount; i++) {
        SgAttrib a; memcpy(&a, p + sizeof h + 12 * i, 12);
        VertexBuffer::AttributeType at; uint32_t eb;
        if (a.slot > 15 || a.slot == 7) return fail(SG_E_VALUE, h.id, "attrib %u: slot %u", i, a.slot);
        if (seen & (1u << a.slot)) return fail(SG_E_VALUE, h.id, "attrib %u: slot %u twice", i, a.slot);
        if (a.buffer >= h.bufferCount) return fail(SG_E_VALUE, h.id, "attrib %u: buffer %u", i, a.buffer);
        if (!attribType(a.type, at, eb)) return fail(SG_E_VALUE, h.id, "attrib %u: type %u", i, a.type);
        if (a.flags & SG_ATTR_INTEGER) return fail(SG_E_UNSUPPORTED, h.id, "attrib %u: integer attributes not implemented", i);
        if (int e = skinCheckAttrib(h.id, i, a)) return e; /* C2g */
        uint32_t stride = a.stride ? a.stride : eb;
        /* Filament: 4-byte alignment for every attribute and stride; strides fit in a byte */
        if ((a.offset & 3) || (stride & 3) || (eb & 3 && !a.stride))
            return fail(SG_E_VALUE, h.id, "attrib %u: offset %u / stride %u / size %u not 4-byte aligned (pad on the build side)", i, a.offset, stride, eb);
        if (stride > 255 || stride < eb) return fail(SG_E_VALUE, h.id, "attrib %u: stride %u", i, stride);
        seen |= 1u << a.slot;
        vb.attribute(VertexAttribute(a.slot), a.buffer, at, a.offset, uint8_t(stride));
        if (a.flags & SG_ATTR_NORMALIZED) vb.normalized(VertexAttribute(a.slot), true);
        uint64_t need = uint64_t(a.offset) + uint64_t(stride) * (h.vertexCount - 1) + eb;
        if (need > 0xFFFFFFFFull) return fail(SG_E_VALUE, h.id, "attrib %u: buffer too large", i);
        if (need > bytes[a.buffer]) bytes[a.buffer] = uint32_t(need);
    }
    for (uint32_t b = 0; b < h.bufferCount; b++)
        if (!bytes[b]) return fail(SG_E_VALUE, h.id, "buffer %u has no attributes", b);

    /* bounds: finite, half extents >= 0 (Filament culls with them; NaN or infinite boxes cull wrongly or not at all) */
    for (int k = 0; k < 3; k++)
        if (!std::isfinite(h.aabbCenter[k]) || !std::isfinite(h.aabbHalf[k]) || !(h.aabbHalf[k] >= 0))
            return fail(SG_E_VALUE, h.id, "MESH_CREATE: bounds center %g,%g,%g half %g,%g,%g (finite, half >= 0)", h.aabbCenter[0], h.aabbCenter[1], h.aabbCenter[2], h.aabbHalf[0], h.aabbHalf[1], h.aabbHalf[2]);

    m->vb = vb.build(*C->engine);
    m->ib = IndexBuffer::Builder().indexCount(h.indexCount)
        .bufferType(h.indexType == SG_INDEX_U32 ? IndexBuffer::IndexType::UINT : IndexBuffer::IndexType::USHORT)
        .build(*C->engine);
    if (!m->vb || !m->ib) return fail(SG_E_FILAMENT, h.id, "MESH_CREATE: Filament refused the buffers");
    m->live = true;
    m->vertexCount = h.vertexCount; m->indexCount = h.indexCount;
    m->indexSize = h.indexType == SG_INDEX_U32 ? 4 : 2;
    m->primitive = h.primitive; m->bufferCount = h.bufferCount;
    m->bufferBytes = std::move(bytes);
    m->aabb = Box{ float3(h.aabbCenter[0], h.aabbCenter[1], h.aabbCenter[2]), float3(h.aabbHalf[0], h.aabbHalf[1], h.aabbHalf[2]) };
    m->refs = 0;
    skinNoteMesh(h.id, seen); /* C2g */
    return SG_OK;
}

int opMeshData(const uint8_t* p, uint32_t size) {
    SgMeshData h;
    if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "MESH_DATA: short record");
    if (size != sizeof h + ((h.byteLength + 3) & ~3u)) return fail(SG_E_RECORD, h.mesh, "MESH_DATA: size %u for %u bytes", size, h.byteLength);
    Mesh* m = C->meshes.get(h.mesh);
    if (!m) return fail(SG_E_DEAD, h.mesh, "MESH_DATA: mesh %u not live", h.mesh);
    if ((h.byteOffset & 3) || !h.byteLength) return fail(SG_E_VALUE, h.mesh, "MESH_DATA: offset %u / length %u", h.byteOffset, h.byteLength);
    const uint8_t* src = dataOf(p, sizeof h);
    if (h.buffer == SG_MESH_INDEX_BUFFER) {
        uint64_t cap = uint64_t(m->indexCount) * m->indexSize;
        if (uint64_t(h.byteOffset) + h.byteLength > cap || (h.byteLength % m->indexSize))
            return fail(SG_E_VALUE, h.mesh, "MESH_DATA: index bytes [%u, +%u) outside %llu", h.byteOffset, h.byteLength, (unsigned long long)cap);
        /* every index must address a vertex: Filament/GL would read out of bounds otherwise */
        uint32_t n = h.byteLength / m->indexSize;
        for (uint32_t i = 0; i < n; i++) {
            uint32_t v = 0;
            if (m->indexSize == 4) memcpy(&v, src + 4 * i, 4); else { uint16_t s; memcpy(&s, src + 2 * i, 2); v = s; }
            if (v >= m->vertexCount) return fail(SG_E_VALUE, h.mesh, "MESH_DATA: index %u = %u >= vertexCount %u", i, v, m->vertexCount);
        }
        m->ib->setBuffer(*C->engine, IndexBuffer::BufferDescriptor(copyBytes(src, h.byteLength), h.byteLength, freeCb), h.byteOffset);
        return SG_OK;
    }
    if (h.buffer >= m->bufferCount) return fail(SG_E_VALUE, h.mesh, "MESH_DATA: buffer %u of %u", h.buffer, m->bufferCount);
    if (uint64_t(h.byteOffset) + h.byteLength > m->bufferBytes[h.buffer])
        return fail(SG_E_VALUE, h.mesh, "MESH_DATA: bytes [%u, +%u) outside buffer %u (%u bytes)", h.byteOffset, h.byteLength, h.buffer, m->bufferBytes[h.buffer]);
    m->vb->setBufferAt(*C->engine, uint8_t(h.buffer), VertexBuffer::BufferDescriptor(copyBytes(src, h.byteLength), h.byteLength, freeCb), h.byteOffset);
    return SG_OK;
}

int opMeshDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MESH_DESTROY: size"); memcpy(&h, p, 4);
    Mesh* m = C->meshes.get(h.id);
    if (!m) return fail(SG_E_DEAD, h.id, "MESH_DESTROY: mesh %u not live", h.id);
    if (m->refs) return fail(SG_E_IN_USE, h.id, "MESH_DESTROY: mesh %u used by %u drawables", h.id, m->refs);
    C->engine->destroy(m->vb); C->engine->destroy(m->ib);
    *m = Mesh{};
    return SG_OK;
}

int opTextureDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "TEXTURE_DESTROY: size"); memcpy(&h, p, 4);
    Tex* t = C->textures.get(h.id);
    if (!t) return fail(SG_E_DEAD, h.id, "TEXTURE_DESTROY: texture %u not live", h.id);
    if (t->refs) return fail(SG_E_IN_USE, h.id, "TEXTURE_DESTROY: texture %u bound in %u places", h.id, t->refs);
    c2ShadeGone(h.id, t->t);
    C->engine->destroy(t->t);
    c2TextureDestroyed(*t);
    *t = Tex{};
    return SG_OK;
}

int opMaterialCreate(const uint8_t* p, uint32_t size, uint16_t pad) {
    SgId h;
    if (size < 8 || pad > 3) return fail(SG_E_RECORD, 0, "MATERIAL_CREATE: size");
    memcpy(&h, p, 4);
    Mat* m = C->materials.slotFor(h.id);
    if (!m) return fail(SG_E_ID, h.id, "MATERIAL_CREATE: bad id");
    if (m->live) return fail(SG_E_LIVE, h.id, "MATERIAL_CREATE: material %u is live", h.id);
    const uint8_t* pkg = p + 4; uint32_t n = size - 4 - pad;
    /* Filament aborts (a failed postcondition, no exceptions) on a package it cannot use: check what it checks
       first. The container is chunks of {u64 tag, u32 size, bytes}; we need the version chunk to match this
       Filament and a shader chunk for the OpenGL backend. (A package corrupted inside a chunk can still abort.) */
    bool glsl = false; uint32_t version = 0;
    for (uint32_t at = 0; at < n;) {
        if (n - at < 12) return fail(SG_E_VALUE, h.id, "MATERIAL_CREATE: not a .filamat (torn chunk at %u)", at);
        uint32_t cs; memcpy(&cs, pkg + at + 8, 4);
        if (cs > n - at - 12) return fail(SG_E_VALUE, h.id, "MATERIAL_CREATE: not a .filamat (chunk size %u at %u)", cs, at);
        if (!memcmp(pkg + at, "SREV_TAM", 8) && cs == 4) memcpy(&version, pkg + at + 12, 4);
        if (!memcmp(pkg + at, "LSLG_TAM", 8) || !memcmp(pkg + at, "1SSE_TAM", 8)) glsl = true;
        at += 12 + cs;
    }
    if (version != MATERIAL_VERSION)
        return fail(SG_E_VALUE, h.id, "MATERIAL_CREATE: material version %u, this Filament needs %u (recompile with its matc)", version, (unsigned)MATERIAL_VERSION);
    if (!glsl) return fail(SG_E_VALUE, h.id, "MATERIAL_CREATE: no OpenGL shaders in the package (matc -a opengl)");
    m->m = Material::Builder().package(pkg, n).build(*C->engine);
    if (!m->m) return fail(SG_E_FILAMENT, h.id, "MATERIAL_CREATE: Filament refused the package (wrong matc version or backend?)");
    m->live = true; m->params.clear(); m->refs = 0;
    warmOnMaterialCreate(h.id); /* #642 D1 */
    return SG_OK;
}

int opMaterialParam(const uint8_t* p, uint32_t size) {
    SgParamBind h;
    if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "MATERIAL_PARAM: short record");
    if (size != sizeof h + ((h.nameLength + 3) & ~3u) || !h.nameLength || h.nameLength > 128) return fail(SG_E_RECORD, h.material, "MATERIAL_PARAM: size");
    Mat* m = C->materials.get(h.material);
    if (!m) return fail(SG_E_DEAD, h.material, "MATERIAL_PARAM: material %u not live", h.material);
    if (h.param >= 256) return fail(SG_E_VALUE, h.material, "MATERIAL_PARAM: param id %u >= 256", h.param);
    std::string name((const char*)p + sizeof h, h.nameLength);
    size_t n = m->m->getParameterCount();
    std::vector<Material::ParameterInfo> info(n);
    m->m->getParameters(info.data(), n);
    for (auto const& pi : info) {
        if (name != pi.name) continue;
        if (pi.isSubpass) return fail(SG_E_UNSUPPORTED, h.material, "MATERIAL_PARAM: %s is a subpass input", name.c_str());
        if (h.param >= m->params.size()) m->params.resize(h.param + 1);
        Param& q = m->params[h.param];
        q.name = name; q.sampler = pi.isSampler; q.count = pi.count ? pi.count : 1;
        if (!pi.isSampler) {
            q.type = pi.type;
            if (pi.type == backend::UniformType::STRUCT || (pi.type >= backend::UniformType::BOOL2 && pi.type <= backend::UniformType::BOOL4))
                return fail(SG_E_UNSUPPORTED, h.material, "MATERIAL_PARAM: %s has an unsupported type", name.c_str());
        }
        return SG_OK;
    }
    return fail(SG_E_VALUE, h.material, "MATERIAL_PARAM: material %u has no parameter '%s'", h.material, name.c_str());
}

int opMaterialDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MATERIAL_DESTROY: size"); memcpy(&h, p, 4);
    Mat* m = C->materials.get(h.id);
    if (!m) return fail(SG_E_DEAD, h.id, "MATERIAL_DESTROY: material %u not live", h.id);
    if (m->refs) return fail(SG_E_IN_USE, h.id, "MATERIAL_DESTROY: material %u has %u instances", h.id, m->refs);
    warmOnMaterialDestroy(h.id); /* #642 D1: its warm draw and warm instance first */
    C->engine->destroy(m->m);
    *m = Mat{};
    return SG_OK;
}

int opMiCreate(const uint8_t* p, uint32_t size) {
    SgMiCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MI_CREATE: size"); memcpy(&h, p, sizeof h);
    Mi* mi = C->mis.slotFor(h.id);
    if (!mi) return fail(SG_E_ID, h.id, "MI_CREATE: bad id");
    if (mi->live) return fail(SG_E_LIVE, h.id, "MI_CREATE: instance %u is live", h.id);
    Mat* m = C->materials.get(h.material);
    if (!m) return fail(SG_E_DEAD, h.id, "MI_CREATE: material %u not live", h.material);
    mi->mi = m->m->createInstance();
    if (!mi->mi) return fail(SG_E_FILAMENT, h.id, "MI_CREATE: Filament refused");
    mi->live = true; mi->material = h.material; mi->textures.clear(); mi->samplers.clear(); mi->refs = 0;
    m->refs++;
    c2MiCreated(h.id);
    return SG_OK;
}

Param* boundParam(Mi* mi, uint32_t param) {
    Mat* m = C->materials.get(mi->material);
    if (!m || param >= m->params.size() || m->params[param].name.empty()) return nullptr;
    return &m->params[param];
}

int opMiParam(const uint8_t* p, uint32_t size) {
    SgMiParam h;
    if (!readAt(p, size, h)) return fail(SG_E_RECORD, 0, "MI_PARAM: short record");
    Mi* mi = C->mis.get(h.mi);
    if (!mi) return fail(SG_E_DEAD, h.mi, "MI_PARAM: instance %u not live", h.mi);
    Param* q = boundParam(mi, h.param);
    if (!q) return fail(SG_E_VALUE, h.mi, "MI_PARAM: param id %u not bound on material %u", h.param, mi->material);
    bool ok; backend::UniformType u = uniformOf(h.type, ok);
    if (!ok || q->sampler || u != q->type) return fail(SG_E_VALUE, h.mi, "MI_PARAM: '%s': type %u does not match the material", q->name.c_str(), h.type);
    if (!h.count || h.count > q->count) return fail(SG_E_VALUE, h.mi, "MI_PARAM: '%s': count %u (declared %u)", q->name.c_str(), h.count, q->count);
    uint32_t words = uniformWords(u) * h.count;
    if (size != sizeof h + 4 * words) return fail(SG_E_RECORD, h.mi, "MI_PARAM: '%s': size %u for %u values", q->name.c_str(), size, words);
    const uint8_t* v = p + sizeof h;
    MaterialInstance* M = mi->mi;
    const char* nm = q->name.c_str(); size_t nl = q->name.size();
    /* values are copied into aligned storage first (the packet is only 4-byte aligned) */
    std::vector<uint32_t> buf(words); memcpy(buf.data(), v, 4 * words);
    const void* d = buf.data();
    using U = backend::UniformType;
#define SG_SET(T) do { if (h.count == 1) M->setParameter<T>(nm, nl, *(const T*)d); else M->setParameter<T>(nm, nl, (const T*)d, h.count); } while (0)
    switch (u) {
        case U::FLOAT: SG_SET(float); break; case U::FLOAT2: SG_SET(float2); break;
        case U::FLOAT3: SG_SET(float3); break; case U::FLOAT4: SG_SET(float4); break;
        case U::INT: SG_SET(int32_t); break; case U::INT2: SG_SET(int2); break;
        case U::INT3: SG_SET(int3); break; case U::INT4: SG_SET(int4); break;
        case U::UINT: SG_SET(uint32_t); break; case U::UINT2: SG_SET(uint2); break;
        case U::UINT3: SG_SET(uint3); break; case U::UINT4: SG_SET(uint4); break;
        case U::MAT4: SG_SET(mat4f); break;
        case U::MAT3: { std::vector<mat3f> ms(h.count); memcpy(ms.data(), d, 36 * h.count);
                        if (h.count == 1) M->setParameter<mat3f>(nm, nl, ms[0]); else M->setParameter<mat3f>(nm, nl, ms.data(), h.count); break; }
        case U::BOOL: { bool* bs = new bool[h.count]; for (uint32_t i = 0; i < h.count; i++) bs[i] = buf[i] != 0;
                        if (h.count == 1) M->setParameter<bool>(nm, nl, bs[0]); else M->setParameter<bool>(nm, nl, bs, h.count);
                        delete[] bs; break; }
        default: return fail(SG_E_UNSUPPORTED, h.mi, "MI_PARAM: type");
    }
#undef SG_SET
    return SG_OK;
}

int opMiDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "MI_DESTROY: size"); memcpy(&h, p, 4);
    Mi* mi = C->mis.get(h.id);
    if (!mi) return fail(SG_E_DEAD, h.id, "MI_DESTROY: instance %u not live", h.id);
    if (mi->refs) return fail(SG_E_IN_USE, h.id, "MI_DESTROY: instance %u used by %u drawables", h.id, mi->refs);
    for (uint32_t tid : mi->textures) if (Tex* t = C->textures.get(tid)) t->refs--;
    if (Mat* m = C->materials.get(mi->material)) m->refs--;
    C->engine->destroy(mi->mi);
    *mi = Mi{};
    return SG_OK;
}

RenderableManager::PrimitiveType primOf(uint8_t p) {
    using P = RenderableManager::PrimitiveType;
    switch (p) { case SG_POINTS: return P::POINTS; case SG_LINES: return P::LINES; case SG_LINE_STRIP: return P::LINE_STRIP;
                 case SG_TRIANGLE_STRIP: return P::TRIANGLE_STRIP; default: return P::TRIANGLES; }
}

bool shadowReceiverMaterial(Mi const& mi); bool shadowCasterMaterial(Mi const& mi); /* shadows.inl */
int opDrawableCreate(const uint8_t* p, uint32_t size) {
    SgDrawableCreate h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAWABLE_CREATE: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.slotFor(h.id);
    if (!d) return fail(SG_E_ID, h.id, "DRAWABLE_CREATE: bad id");
    if (d->live) return fail(SG_E_LIVE, h.id, "DRAWABLE_CREATE: drawable %u is live", h.id);
    Mesh* m = C->meshes.get(h.mesh);
    if (!m) return fail(SG_E_DEAD, h.id, "DRAWABLE_CREATE: mesh %u not live", h.mesh);
    Mi* mi = C->mis.get(h.mi);
    if (!mi) return fail(SG_E_DEAD, h.id, "DRAWABLE_CREATE: instance %u not live", h.mi);
    if (mi->instanceSet) return fail(SG_E_IN_USE, h.id, "DRAWABLE_CREATE: instance %u holds the rows of instances %u", h.mi, mi->instanceSet); /* C2 */
    if (h.scene > 1) return fail(SG_E_UNSUPPORTED, h.id, "DRAWABLE_CREATE: scene %u (only the main scene)", h.scene);
    if (h.order > 63) return fail(SG_E_VALUE, h.id, "DRAWABLE_CREATE: order %u > 63", h.order);
    uint32_t count = h.count == SG_WHOLE ? (h.offset <= m->indexCount ? m->indexCount - h.offset : 0) : h.count;
    if (uint64_t(h.offset) + count > m->indexCount) return fail(SG_E_VALUE, h.id, "DRAWABLE_CREATE: range %u+%u > %u", h.offset, count, m->indexCount);

    Entity e = EntityManager::get().create();
    C->engine->getTransformManager().create(e, {}, mat4fFrom(h.xform));
    /* (#642 Medium 2: Filament refuses an empty box on a shadow caster or receiver, even unculled (RenderableManager
       build: "AABB can't be empty"); a shadow twin's drawable receives always, and an instanced one gets its box from
       its instances later (instancing.inl): until then a unit box round its origin) */
    const bool shadowy = (h.flags & (SG_D_CAST_SHADOWS | SG_D_RECEIVE_SHADOWS)) != 0 || shadowReceiverMaterial(*mi);
    const Box box = shadowy && m->aabb.isEmpty() ? Box{ float3(0.0f), float3(0.5f) } : m->aabb;
    RenderableManager::Builder(1)
        .boundingBox(box)
        .material(0, mi->mi)
        .geometry(0, primOf(m->primitive), m->vb, m->ib, h.offset, count)
        .layerMask(0xFF, (h.flags & SG_D_HIDDEN) ? 0 : (h.layers ? h.layers : 1))
        .channel(h.order >> 3)
        .priority(h.order & 7)
        .culling((h.flags & SG_D_CULLING) != 0)
        .castShadows((h.flags & SG_D_CAST_SHADOWS) != 0 && shadowCasterMaterial(*mi))
        .receiveShadows((h.flags & SG_D_RECEIVE_SHADOWS) != 0 || shadowReceiverMaterial(*mi)) /* (#642 Medium: shadows.inl's receive rule) */
        .build(*C->engine, e);
    d->live = true; d->e = e; d->mesh = h.mesh; d->mi = h.mi; d->offset = h.offset; d->count = count;
    d->layers = h.layers ? h.layers : 1; d->order = h.order; d->visible = !(h.flags & SG_D_HIDDEN); d->casts = (h.flags & SG_D_CAST_SHADOWS) != 0;
    d->inScene = d->visible; if (d->visible) C->scene->addEntity(e); /* (hidden: out of the scene, applyLayerMask) */
    if (postOverlay(*d)) applyLayerMask(*d);
    d->denseIndex = (uint32_t)C->liveDrawables.size(); C->liveDrawables.push_back(h.id);
    m->refs++; mi->refs++;
    return SG_OK;
}

void drawBoxDrop(Drawable& d); /* drawbox.inl */
void shadowOnSetMi(Drawable& d, Mi& mi); /* shadows.inl */
void partsFree(Drawable& d); void partsXform(Drawable& d); void partsSetMi(Drawable& d); /* drawbox.inl: the near split's parts */
void occOnDestroy(uint32_t id, Drawable& d); /* occlusion.inl */
void destroyDrawable(uint32_t id, Drawable* d) {
    skinOnDrawableDestroy(id); /* C2g */
    partsFree(*d);
    if (d->boxFlags) drawBoxDrop(*d);
    occOnDestroy(id, *d);
    if (d->inScene) (d->inPost ? postScene() : C->scene)->remove(d->e);
    C->engine->getRenderableManager().destroy(d->e);
    C->engine->getTransformManager().destroy(d->e);
    EntityManager::get().destroy(d->e);
    if (Mesh* m = C->meshes.get(d->mesh)) m->refs--;
    if (Mi* mi = C->mis.get(d->mi)) mi->refs--;
    uint32_t last = C->liveDrawables.back();
    C->liveDrawables[d->denseIndex] = last;
    C->drawables.v[last].denseIndex = d->denseIndex;
    C->liveDrawables.pop_back();
    (void)id;
    *d = Drawable{};
}

int opDrawableDestroy(const uint8_t* p, uint32_t size) {
    SgId h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAWABLE_DESTROY: size"); memcpy(&h, p, 4);
    Drawable* d = C->drawables.get(h.id);
    if (!d) return fail(SG_E_DEAD, h.id, "DRAWABLE_DESTROY: drawable %u not live", h.id);
    if (d->instances) return fail(SG_E_IN_USE, h.id, "DRAWABLE_DESTROY: drawable %u has instances %u (destroy them first)", h.id, d->instances); /* C2 */
    destroyDrawable(h.id, d);
    return SG_OK;
}

int opXformList(const uint8_t* p, uint32_t size) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 68ull * n) return fail(SG_E_RECORD, 0, "XFORM_LIST: size");
    auto& tm = C->engine->getTransformManager();
    int bad = 0;
    for (uint32_t i = 0; i < n; i++) {
        SgXform x; memcpy(&x, p + 4 + 68 * i, 68);
        Drawable* d = C->drawables.get(x.drawable);
        if (!d) { bad = fail(SG_E_DEAD, x.drawable, "XFORM_LIST[%u]: drawable %u not live", i, x.drawable); continue; }
        tm.setTransform(tm.getInstance(d->e), mat4fFrom(x.m)); partsXform(*d);
    }
    return bad;
}

int opXformRange(const uint8_t* p, uint32_t size) {
    SgXformRange h; if (!readAt(p, size, h) || size != 8 + 64ull * h.count) return fail(SG_E_RECORD, 0, "XFORM_RANGE: size");
    auto& tm = C->engine->getTransformManager();
    int bad = 0;
    for (uint32_t i = 0; i < h.count; i++) {
        Drawable* d = C->drawables.get(h.first + i);
        if (!d) { bad = fail(SG_E_DEAD, h.first + i, "XFORM_RANGE: drawable %u not live", h.first + i); continue; }
        float m[16]; memcpy(m, dataOf(p, 8) + 64 * i, 64);
        tm.setTransform(tm.getInstance(d->e), mat4fFrom(m)); partsXform(*d);
    }
    return bad;
}

int opVisibility(const uint8_t* p, uint32_t size) {
    uint32_t n; if (!readAt(p, size, n) || size != 4 + 4ull * n) return fail(SG_E_RECORD, 0, "VISIBILITY: size");
    int bad = 0;
    for (uint32_t i = 0; i < n; i++) {
        uint32_t v; memcpy(&v, p + 4 + 4 * i, 4);
        uint32_t id = v & ~SG_VISIBLE;
        Drawable* d = C->drawables.get(id);
        if (!d) { bad = fail(SG_E_DEAD, id, "VISIBILITY[%u]: drawable %u not live", i, id); continue; }
        bool vis = (v & SG_VISIBLE) != 0;
        if (vis != d->visible) { d->visible = vis; if (!d->culled && !d->occluded) applyLayerMask(*d); }
    }
    return bad;
}

int opDrawRange(const uint8_t* p, uint32_t size) {
    SgDrawRange h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAW_RANGE: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_RANGE: drawable %u not live", h.drawable);
    Mesh* m = C->meshes.get(d->mesh);
    uint32_t count = h.count == SG_WHOLE ? (h.offset <= m->indexCount ? m->indexCount - h.offset : 0) : h.count;
    if (uint64_t(h.offset) + count > m->indexCount) return fail(SG_E_VALUE, h.drawable, "DRAW_RANGE: %u+%u > %u", h.offset, count, m->indexCount);
    auto& rm = C->engine->getRenderableManager();
    rm.setGeometryAt(rm.getInstance(d->e), 0, primOf(m->primitive), m->vb, m->ib, h.offset, count);
    d->offset = h.offset; d->count = count;
    return SG_OK;
}

int opDrawOrder(const uint8_t* p, uint32_t size, uint16_t flags) {
    SgDrawOrder h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAW_ORDER: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_ORDER: drawable %u not live", h.drawable);
    /* bits 0-5 channel/priority, 16-30 blend order (C2); record flags SG_ORDER_GLOBAL_BLEND */
    if (h.order & 0x8000FFC0u) return fail(SG_E_VALUE, h.drawable, "DRAW_ORDER: 0x%08x has bits outside 0-5 and 16-30", h.order);
    if (flags & ~SG_ORDER_GLOBAL_BLEND) return fail(SG_E_VALUE, h.drawable, "DRAW_ORDER: flags 0x%x", flags);
    auto& rm = C->engine->getRenderableManager(); auto ri = rm.getInstance(d->e);
    uint32_t order = h.order & 63;
    rm.setChannel(ri, uint8_t(order >> 3)); rm.setPriority(ri, uint8_t(order & 7));
    rm.setBlendOrderAt(ri, 0, uint16_t(h.order >> 16));
    rm.setGlobalBlendOrderEnabledAt(ri, 0, (flags & SG_ORDER_GLOBAL_BLEND) != 0);
    d->order = uint8_t(order);
    if (d->inScene && postOverlay(*d) != d->inPost) applyLayerMask(*d); /* (#642 Ultra post) */
    return SG_OK;
}

int opDrawLayers(const uint8_t* p, uint32_t size) {
    SgDrawLayers h; if (size != sizeof h) return fail(SG_E_RECORD, 0, "DRAW_LAYERS: size"); memcpy(&h, p, sizeof h);
    Drawable* d = C->drawables.get(h.drawable);
    if (!d) return fail(SG_E_DEAD, h.drawable, "DRAW_LAYERS: drawable %u not live", h.drawable);
    d->layers = uint8_t(h.layers ? h.layers : 1);
    applyLayerMask(*d);
    return SG_OK;
}

/* ---- C2 drawing features (separate files, same translation unit) ---- */
#include "instancing.inl"
#include "drawstate.inl"
#include "drawbox.inl"  /* #642: DRAW_BOX, culling and near-first order by the core */
#include "occlusion.inl" /* #642: the city's occlusion culling (OCC_*) */
/* ---- C2g skinning, C2h pre-warm and frame stats (own files; after the drawing features: they use instancesDrawn) ---- */
#include "shadows.inl" /* #642 Medium: the sun's shadow map (SHADOW_CONFIG, DRAW_SHADOWS) */
#include "post.inl"    /* #642 Medium 2: post-processing (POST_CONFIG) */
#include "skin.inl"
#include "prewarm.inl"
#include "warm.inl" /* #642 D1: the warm-up pass and the first-draw ledger */
#include "frame_stats.inl"
#include "frame_policy.inl" /* G1 */
/* ---- C2: textures, offscreen targets, extra views, readback, globals. Separate files, one compilation unit. ---- */
#include "core_textures.inc"
#include "core_views.inc"
#include "core_globals.inc"

int dispatch(uint16_t op, uint16_t flags, const uint8_t* p, uint32_t size) {
    switch (op) {
        case SG_OP_MESH_CREATE: return opMeshCreate(p, size);
        case SG_OP_MESH_DATA: return opMeshData(p, size);
        case SG_OP_MESH_DESTROY: return opMeshDestroy(p, size);
        case SG_OP_TEXTURE_CREATE: return opTextureCreate(p, size);
        case SG_OP_TEXTURE_DATA: return opTextureData(p, size);
        case SG_OP_TEXTURE_DESTROY: return opTextureDestroy(p, size);
        case SG_OP_MATERIAL_CREATE: return opMaterialCreate(p, size, flags);
        case SG_OP_MATERIAL_PARAM: return opMaterialParam(p, size);
        case SG_OP_MATERIAL_DESTROY: return opMaterialDestroy(p, size);
        case SG_OP_MI_CREATE: return opMiCreate(p, size);
        case SG_OP_MI_PARAM: return opMiParam(p, size);
        case SG_OP_MI_TEXTURE: return opMiTexture(p, size);
        case SG_OP_MI_DESTROY: return opMiDestroy(p, size);
        case SG_OP_DRAWABLE_CREATE: return opDrawableCreate(p, size);
        case SG_OP_DRAWABLE_DESTROY: return opDrawableDestroy(p, size);
        case SG_OP_CAMERA: return opCamera(p, size);
        case SG_OP_CLEAR: return opClear(p, size);
        case SG_OP_VIEW_LAYERS: return opViewLayers(p, size);
        case SG_OP_VIEWPORT: return opViewport(p, size);
        case SG_OP_XFORM_LIST: return opXformList(p, size);
        case SG_OP_XFORM_RANGE: return opXformRange(p, size);
        case SG_OP_VISIBILITY: return opVisibility(p, size);
        case SG_OP_DRAW_RANGE: return opDrawRange(p, size);
        case SG_OP_DRAW_ORDER: return opDrawOrder(p, size, flags);
        case SG_OP_DRAW_LAYERS: return opDrawLayers(p, size);
        case SG_OP_DRAW_BOX: return opDrawBox(p, size);
        case SG_OP_DRAW_PARTS: return opDrawParts(p, size);
        case SG_OP_OCC_CONFIG: return opOccConfig(p, size);
        case SG_OP_OCC_BOXES: return opOccBoxes(p, size);
        case SG_OP_OCC_DRAW: return opOccDraw(p, size);
        case SG_OP_OCC_LIVE: return opOccLive(p, size);
        case SG_OP_OCC_DEAD: return opOccDead(p, size, flags);
        /* C2 drawing features */
        case SG_OP_MI_STATE: return opMiState(p, size);
        case SG_OP_DRAWABLE_SET_MI: return opDrawableSetMi(p, size);
        case SG_OP_INSTANCES_CREATE: return opInstancesCreate(p, size);
        case SG_OP_INSTANCES_DATA: return opInstancesData(p, size);
        case SG_OP_INSTANCES_COUNT: return opInstancesCount(p, size);
        case SG_OP_INSTANCES_DESTROY: return opInstancesDestroy(p, size);
        case SG_OP_INSTANCES_BOUNDS: return opInstancesBounds(p, size);
        case SG_OP_INSTANCES_BLOCKS: return opInstancesBlocks(p, size);
        /* C2g skinning, C2h pre-warm */
        case SG_OP_SKIN_CREATE: return opSkinCreate(p, size);
        case SG_OP_SKIN_BONES: return opSkinBones(p, size);
        case SG_OP_SKIN_DESTROY: return opSkinDestroy(p, size);
        case SG_OP_SKIN_ATTACH: return opSkinAttach(p, size);
        case SG_OP_MATERIAL_COMPILE: return opMaterialCompile(p, size, flags);
        case SG_OP_MATERIAL_WARM: return opMaterialWarm(p, size); /* #642 D1 */
        case SG_OP_LOAD_PHASE: return opLoadPhase(p, size);
        case SG_OP_STATS_CONFIG: return opStatsConfig(p, size);
        case SG_OP_FRAME_POLICY: return opFramePolicy(p, size); /* G1 */
        case SG_OP_SHADOW_CONFIG: return opShadowConfig(p, size); /* #642 Medium */
        case SG_OP_DRAW_SHADOWS: return opDrawShadows(p, size);
        case SG_OP_POST_CONFIG: return opPostConfig(p, size); /* #642 Medium 2 */
        case SG_OP_POST_SCREEN: return opPostScreen(p, size); /* #642 Ultra post */
        /* C2 */
        case SG_OP_TEXTURE_MIPMAPS: return opTextureMipmaps(p, size);
        case SG_OP_SAMPLER_LIMITS: return opSamplerLimits(p, size);
        case SG_OP_TARGET_CREATE: return opTargetCreate(p, size);
        case SG_OP_TARGET_DESTROY: return opTargetDestroy(p, size);
        case SG_OP_READBACK: return opReadback(p, size);
        case SG_OP_VIEW_CREATE: return opViewCreate(p, size);
        case SG_OP_VIEW_DESTROY: return opViewDestroy(p, size);
        case SG_OP_VIEW_RENDER: return opViewRender(p, size);
        case SG_OP_GLOBALS: return opGlobals(p, size, flags);
        /* specified, not implemented */
        case SG_OP_TILE_BEGIN: case SG_OP_TILE_END: case SG_OP_TILE_DESTROY:
            return fail(SG_E_UNSUPPORTED, 0, "op 0x%04x is specified but not implemented", op);
        default:
            return fail(SG_E_UNKNOWN_OP, 0, "unknown op 0x%04x", op);
    }
}

/* one record: a far one's data found first (checked against the memory there is), its size then what it would be in place */
int applyOne(uint16_t op, uint16_t flags, const uint8_t* p, uint32_t size) {
    if (!(flags & SG_FAR)) return dispatch(op, flags, p, size);
#ifdef __wasm__
    if (op != SG_OP_MESH_DATA && op != SG_OP_TEXTURE_DATA && op != SG_OP_INSTANCES_DATA && op != SG_OP_INSTANCES_BLOCKS && op != SG_OP_XFORM_RANGE && op != SG_OP_SKIN_BONES)
        return fail(SG_E_RECORD, 0, "op 0x%x takes no data from elsewhere", op);
    uint32_t w[2]; if (size < 8) return fail(SG_E_RECORD, 0, "far record: size %u", size); memcpy(w, p + size - 8, 8);
    const bool own = w[1] & 1; w[1] &= ~1u;
    if (!w[0] || (w[1] & 3) || uint64_t(w[0]) + w[1] > uint64_t(__builtin_wasm_memory_size(0)) << 16 || w[1] > 0xffffff00u - size) return fail(SG_E_VALUE, 0, "far record: %u bytes at %u", w[1], w[0]);
    gFar = reinterpret_cast<const uint8_t*>(uintptr_t(w[0])); gOwn = own && op != SG_OP_INSTANCES_DATA; /* (that one goes up in parts) */
    const int r = dispatch(op, uint16_t(flags & ~SG_FAR), p, size - 8 + w[1]);
    if (gOwn || (own && op == SG_OP_INSTANCES_DATA)) free(const_cast<uint8_t*>(gFar)); /* (not taken: refused, or read already) */
    gFar = nullptr; gOwn = false; return r;
#else
    return fail(SG_E_UNSUPPORTED, 0, "far record");
#endif
}
/* `count` records in n bytes, a packet's or a tape's; walked once first to check the framing, so a torn one applies nothing */
int32_t apply(const uint8_t* bytes, uint32_t n, uint32_t want) {
    uint32_t at = 0, count = 0;
    while (at < n) {
        SgRecordHeader rh;
        if (n - at < sizeof rh) return fail(SG_E_PACKET, 0, "packet: torn record header at %u", at);
        memcpy(&rh, bytes + at, sizeof rh);
        if ((rh.size & 3) || rh.size > n - at - sizeof rh) return fail(SG_E_PACKET, 0, "packet: record %u size %u at %u", count, rh.size, at);
        at += sizeof rh + rh.size; count++;
    }
    if (count != want) return fail(SG_E_PACKET, 0, "packet: %u records, header says %u", count, want);
    int failed = 0;
    at = 0;
    for (uint32_t i = 0; i < count; i++) {
        SgRecordHeader rh; memcpy(&rh, bytes + at, sizeof rh);
        C->recordIndex = i; C->recordOp = rh.op;
        if (applyOne(rh.op, rh.flags, bytes + at + sizeof rh, rh.size) < 0) failed++;
        at += sizeof rh + rh.size;
    }
    return failed;
}
int32_t submit(const uint8_t* bytes, uint32_t n) {
    if (!C) return fail(SG_E_STATE, 0, "core not created");
    if (!bytes || !n) return 0;
    SgPacketHeader ph;
    if (n < sizeof ph) return fail(SG_E_PACKET, 0, "packet: %u bytes", n);
    memcpy(&ph, bytes, sizeof ph);
    if (ph.magic != SG_MAGIC || ph.version != SG_VERSION || ph.bytes != n || (n & 3))
        return fail(SG_E_PACKET, 0, "packet: magic %08x version %u bytes %u/%u", ph.magic, ph.version, ph.bytes, n);
    return apply(bytes + sizeof ph, n - sizeof ph, ph.records);
}

void countStats() {
    auto& s = C->stats;
    s.drawables = (uint32_t)C->liveDrawables.size();
    s.draws = 0; s.triangles = 0;
    for (int i = 0; i < 8; i++) { s.layerDraws[i] = 0; s.layerTriangles[i] = 0; s.layerGpuMs[i] = -1; }
    const bool shOn = shadowOn(); uint32_t casters = 0, casterTris = 0; /* (#642 Medium: only while the sun's shadow map is on) */
    for (uint32_t id : C->liveDrawables) {
        Drawable const& d = C->drawables.v[id];
        uint8_t on = d.shown() ? (d.layers & C->viewLayers) : 0;
        uint32_t copies = instancesDrawn(d); /* C2: one draw call for all instances; 0 instances = no draw */
        if (!on || !d.count || !copies) continue;
        { uint32_t pd, pt; if (splitCounts(d, pd, pt)) { /* (split: the parts it drew, drawbox.inl) */
            s.draws += pd; s.triangles += pt; for (int b = 0; b < 8; b++) if (on & (1 << b)) { s.layerDraws[b] += pd; s.layerTriangles[b] += pt; } continue; } }
        Mesh const& m = C->meshes.v[d.mesh];
        uint32_t tris = m.primitive == SG_TRIANGLES ? d.count / 3 : m.primitive == SG_TRIANGLE_STRIP ? (d.count >= 3 ? d.count - 2 : 0) : 0;
        tris *= copies;
        s.draws++; s.triangles += tris;
        if (shOn) { auto& rm = C->engine->getRenderableManager(); if (rm.isShadowCaster(rm.getInstance(d.e))) { casters++; casterTris += tris; } } /* (#642 Medium) */
        for (int b = 0; b < 8; b++) if (on & (1 << b)) { s.layerDraws[b]++; s.layerTriangles[b] += tris; }
    }
    shadowStats(s, casters, casterTris);
    postStats(s);
}

} /* namespace */

/* ---------------- C ABI ---------------- */
extern "C" {

uint32_t sg_version(void) { return SG_VERSION; }
#ifndef __EMSCRIPTEN__
} /* (the include has its own) */
#include "native.inl"
extern "C" {
#endif

int32_t sg_create(void* nativeWindow, uint32_t width, uint32_t height, uint32_t flags) {
    (void)flags;
    if (C) return fail(SG_E_STATE, 0, "sg_create: already created");
    if (!width || !height) return fail(SG_E_VALUE, 0, "sg_create: size %ux%u", width, height);
    /* C2h: amortized shader compilation on. Without a parallel-compile path (WebGL without
       KHR_parallel_shader_compile: the tablet) Filament's default makes Material::compile a no-op and every program
       compiles at its first draw; with it, MATERIAL_COMPILE queues programs and links one per 17 ticks
       (gfx/core/prewarm.inl). With the extension (desktop Chrome) the flag changes nothing. */
    /* The handle arena (Filament's default for GL: 4 MiB) overflowed over New York at High, every later handle a heap
       allocation ("HandleAllocator arena is full"): #642. */
    Engine::Config config;
    config.driverHandleArenaSizeMB = 16;
    Engine* engine = Engine::Builder().backend(Engine::Backend::OPENGL).config(&config)
#ifndef SG_FILAMENT_DEFAULT_COMPILE /* (test-only: Filament's default, to measure it) */
        .feature("backend.disable_amortized_shader_compile", false)
#endif
        .build();
    if (!engine) { gNoCoreError = "Engine::create failed (no GL context current?)"; return SG_E_FILAMENT; }
    C = new Core();
    C->engine = engine;
#ifdef __EMSCRIPTEN__
    C->swapChain = engine->createSwapChain(nativeWindow); /* (the canvas: its context's own antialiasing) */
#else
    gNativeFlags = flags; sgNativeEngine(engine->getPlatform()); /* (compiled programs kept: core_native.cpp) */
    C->swapChain = engine->createSwapChain(nativeWindow, (flags & 1) && SwapChain::isMSAASwapChainSupported(*engine, 4) ? SwapChain::CONFIG_MSAA_4_SAMPLES : 0);
#endif
    C->renderer = engine->createRenderer();
    C->scene = engine->createScene();
    C->view = engine->createView();
    C->cameraEntity = EntityManager::get().create();
    C->camera = engine->createCamera(C->cameraEntity);
    C->view->setCamera(C->camera);
    C->view->setScene(C->scene);
    C->view->setViewport({ 0, 0, width, height });
    C->width = width; C->height = height;
    /* Low tier: nothing the game's Low frame doesn't have. Post-processing off means materials write the
       final colour (no tone mapping, grading, dithering, FXAA); MSAA, if any, is the default framebuffer's. */
    C->view->setPostProcessingEnabled(false);
    C->view->setShadowingEnabled(false);
    C->view->setAntiAliasing(View::AntiAliasing::NONE);
    C->view->setDithering(View::Dithering::NONE);
    /* Filament's View draws only layer 1 by default (View.h: visibleLayers 0x1); the interface's default is all 8,
       which is what viewLayers (and the stats) already assumed (C2, found by gfx/test/order.html) */
    C->view->setVisibleLayers(0xFF, C->viewLayers);
    Renderer::ClearOptions o; o.clearColor = float4(0, 0, 0, 1); o.clear = true; o.discard = true;
    C->renderer->setClearOptions(o);
    C->stats = SgStats{};
    framePolicyReset(); /* G1 */
    c2Create(); /* C2: views, globals texture, caps event */
    return SG_OK;
}

int32_t sg_destroy(void) {
    if (!C) return SG_OK;
    Engine* e = C->engine;
    /* dependency order: instances (C2, they use drawables), drawables, material instances, materials, textures,
       meshes, then the frame objects */
    destroyAllInstances();
    for (size_t i = C->liveDrawables.size(); i-- > 0;) {
        uint32_t id = C->liveDrawables[i]; destroyDrawable(id, &C->drawables.v[id]);
    }
    warmTeardown(e);        /* #642 D1: its renderables and instances (before the materials) */
    skinTeardown(e);        /* C2g: after the drawables */
    shadowTeardown(e);      /* #642 Medium: the sun light */
    postTeardown(e);        /* #642 Medium 2: the colour grading */
    frameStatsTeardown(e);  /* C2h: outstanding frame fences */
    occTeardown();          /* #642: the occlusion pass's state (after the drawables) */
    c2DestroyViews(); /* C2: extra views, targets (they reference textures) */
    for (auto& mi : C->mis.v) if (mi.live) { e->destroy(mi.mi); mi = Mi{}; }
    instancesTeardownBlank(e); /* (the blank rows texel: after the material instances that may hold it) */
    for (auto& m : C->materials.v) if (m.live) { e->destroy(m.m); m = Mat{}; }
#ifndef SG_TEST_LEAK
    for (auto& t : C->textures.v) if (t.live) { e->destroy(t.t); c2TextureDestroyed(t); t = Tex{}; }
#else /* test-only negative check of Filament's debug leak report: leave the textures to Engine::destroy */
    for (auto& t : C->textures.v) t = Tex{};
#endif
    for (auto& m : C->meshes.v) if (m.live) { e->destroy(m.vb); e->destroy(m.ib); m = Mesh{}; }
    e->destroyCameraComponent(C->cameraEntity);
    EntityManager::get().destroy(C->cameraEntity);
    e->destroy(C->view);
    e->destroy(C->scene);
    e->destroy(C->renderer);
    e->destroy(C->swapChain);
    c2DestroyEngineObjects(); /* C2: the globals texture (before Engine::destroy) */
    Engine::destroy(&e);
    c2Release(); /* C2: GL names of web-upload textures, pending readbacks */
    delete C; C = nullptr;
    return SG_OK;
}

int32_t sg_submit(const uint8_t* packet, uint32_t bytes) { return submit(packet, bytes); }
int32_t sg_tape(const uint8_t* records, uint32_t bytes, uint32_t count) {
    if (!C) return fail(SG_E_STATE, 0, "core not created");
    if (!records || !bytes) return 0;
    if (bytes & 3) return fail(SG_E_PACKET, 0, "tape: %u bytes", bytes);
    return apply(records, bytes, count);
}

int32_t sg_frame(const uint8_t* packet, uint32_t bytes) {
    if (!C) return fail(SG_E_STATE, 0, "sg_frame: core not created");
    auto t0 = std::chrono::steady_clock::now();
    int32_t r = packet ? submit(packet, bytes) : 0;
    auto t1 = std::chrono::steady_clock::now(); /* C2h */
    drawBoxFrame(); /* #642: DRAW_BOX culling and near-first priorities from this frame's camera */
    instBlocksFrame(); /* #642 cull2: instance blocks in view, packed (instancing.inl) */
    occFrame();     /* #642: the city's occlusion, after the frustum test (occlusion.inl) */
    drawBoxRank();  /* #642: the ranked near-first order of what is drawn (drawbox.inl) */
    partsCullFrame(); /* #642 cull2: cull pieces, the runs in view (drawbox.inl) */
    countStats();
    frameStatsCull(); /* C2h */
    C->stats.rendered = 0;
    c2BeforeFrame(); /* C2: globals texture upload */
    shadowBeforeFrame(); /* #642 Medium: the sun's direction, while its shadow map is on */
    screenBeforeFrame(); /* #642 Ultra post: view 1's way to the screen, its targets and this frame's numbers */
#ifndef __EMSCRIPTEN__
    warmAsk(); /* #1088 */
#endif
    warmBefore(); /* #642 D1: the next warm draws into the scene */
    if (frameStatsCanRender() && framePolicyBegin()) { /* C2h: not while the context is lost; G1: beginFrame, frame_policy.inl */
        c2RenderViews(); /* C2: offscreen views, view 1, screen overlays, readbacks (was: render(C->view)) */
        C->renderer->endFrame();
#ifndef __EMSCRIPTEN__
        sg_platform_ended();
#endif
        C->stats.rendered = 1;
        C->stats.frame++;
    }
    warmAfter(C->stats.rendered != 0); /* #642 D1: warmed pairs, and the first-draw ledger */
    auto t2 = std::chrono::steady_clock::now(); /* C2h */
#if !UTILS_HAS_THREADING
    C->engine->execute();
#endif
    c2AfterExecute(); /* C2: GL names freed after the commands that used them ran */
    auto t3 = std::chrono::steady_clock::now(); /* C2h */
    frameStatsEnd(t0, t1, t2, t3, C->stats.rendered != 0); /* C2h: fences, GPU time, split timings */
#if UTILS_HAS_THREADING
    C->engine->flush(); /* (this frame's fence on its way to the driver's thread now: nothing else sends it while frames are held back waiting for it) */
#endif
    C->stats.cpuMs = std::chrono::duration<float, std::milli>(std::chrono::steady_clock::now() - t0).count();
    return r;
}

int32_t sg_frame_ready(void) { return framePolicyReady(); }

uint32_t sg_occ_info(uint32_t* out, uint32_t cap) {
    if (!out || cap < 8) return 0;
    if (!C || !gOcc) { memset(out, 0, 32); return 0; }
    const OccState& O = *gOcc; const uint32_t n = (uint32_t)std::min<size_t>(O.last.size(), cap - 8);
    out[0] = O.on; out[1] = O.sCands; out[2] = O.sOccluders; out[3] = O.sCorners; out[4] = O.sPixels; out[5] = O.sTested; out[6] = O.sHidden; out[7] = n;
    memcpy(out + 8, O.last.data(), 4ull * n);
    return n;
} /* G1: frame_policy.inl */

uint32_t sg_rank_info(uint32_t* out, uint32_t cap) {
    if (!out || cap < 4) return 0;
    if (!C) { memset(out, 0, 16); return 0; }
    const uint32_t n = (uint32_t)std::min<size_t>(gRankLast.size() / 2, (cap - 4) / 2);
    out[0] = gRankInfo.ranked; out[1] = gRankInfo.slots; out[2] = gRankInfo.overflow; out[3] = n;
    memcpy(out + 4, gRankLast.data(), 8ull * n);
    return n;
}
uint32_t sg_warm_marks(uint8_t* out, uint32_t cap) { return C ? warmMarks(out, cap) : 0; } /* #642 D1 */
uint32_t sg_warm_info(uint32_t* out, uint32_t cap) { if (!C) { if (out && cap >= 8) memset(out, 0, 32); return 0; } return warmInfo(out, cap); } /* #642 D1 */
uint32_t sg_split_info(uint32_t* out) {
    if (!out) return 0;
    if (!C) { memset(out, 0, 16); return 0; }
    uint32_t made = 0; for (PartSet const& ps : gPartSets) for (Part const& q : ps.p) made += q.made ? 1 : 0;
    out[0] = gSplitInfo.split; out[1] = gSplitInfo.parts; out[2] = gSplitInfo.tris; out[3] = made;
    return gSplitInfo.split;
}
uint32_t sg_cull_info(uint32_t* out) {
    if (!out) return 0;
    if (!C) { memset(out, 0, 44); return 0; }
    out[10] = gCullInfo.levelTris; /* (#642 lod-far: triangles of pieces left out by their distance level) */
    out[0] = gCullInfo.drawables; out[1] = gCullInfo.pieces; out[2] = gCullInfo.runs; out[3] = gCullInfo.tris; out[4] = gCullInfo.culledTris;
    out[5] = gBlockInfo.sets; out[6] = gBlockInfo.blocks; out[7] = gBlockInfo.drawn; out[8] = gBlockInfo.culled; out[9] = gBlockInfo.packs;
    return out[0];
}

void sg_stats(SgStats* out) { if (out) { if (C) { statsOnRead(); /* C2h */ *out = C->stats; } else *out = SgStats{}; } }

uint32_t sg_events(uint8_t* out, uint32_t cap) {
    if (!C || !out) return 0;
    uint32_t at = 0;
    while (at + sizeof(SgRecordHeader) <= C->events.size()) {
        SgRecordHeader h; memcpy(&h, &C->events[at], sizeof h);
        uint32_t n = sizeof h + h.size;
        if (at + n > cap) {
            if (!at) return SG_EVENTS_TOO_BIG | n; /* C2: the first event (a readback) needs a bigger buffer */
            break;
        }
        at += n;
    }
    memcpy(out, C->events.data(), at);
    C->events.erase(C->events.begin(), C->events.begin() + at);
    return at;
}

/* C2h: platform glue (sg_platform.h) */
void sg_platform_context(int lost) { frameStatsContext(lost); }
void sg_platform_program_counter(uint32_t (*fn)(void)) { gFrame.programs = fn; }
void sg_platform_gpu_timer(int (*begin)(void), void (*end)(void), float (*lastMs)(void)) { gFrame.timerBegin = begin; gFrame.timerEnd = end; gFrame.timerLast = lastMs; }

const char* sg_last_error(void) { return C ? C->lastError.c_str() : gNoCoreError.c_str(); }

} /* extern "C" */
