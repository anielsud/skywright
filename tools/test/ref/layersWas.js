// Layer plug-in convention for the render core (#642 T1; how to port a layer: src/gfx/LAYERS.md). Each game layer's
// draw side for the core is one module under src/gfx/layers/ that calls registerLayer({...}) and is listed in
// layers/index.js. coreLoop.js runs the registry inside core.frame, once per drawn frame, between the frame's camera
// and clear records and the send, so a layer's records go into the frame's one packet.
//
// A layer definition:
//   id        the layer's name: the owner name Classic's tools use for the same objects (gpuBench.js ownerLabels:
//             'world.<key>' / 'F.<key>', else the top-level object's .name), so tools/test/parity.py shows and hides
//             the same thing in both modes by one name
//   views     where it lives: ['flight'] (default), 'hangar', 'tunnel'
//   order     default draw order of its drawables: ORDER below (the game's draw order, src/drawOrder.js, as core
//             channels), or orderOf3(renderOrder) for an object that had a three renderOrder
//   bits      default layer bits (BITS: world, cockpit, hud, debug)
//   on        shown when created (default true); Layers.show(id, on) changes it at any time
//   create(ctx)          once per flight (per scene for the hangar and tunnel), may be async; ctx below
//   update(ctx, frame)   every drawn frame once create has finished: per-frame records (transforms, visibility,
//                        draw ranges, parameters) through ctx.gfx; frame: { camera, globals, n, draw }. Not run on a
//                        page frame the core will not draw (coreLoop.js, G1): an update must catch up from the game's
//                        state, never rely on seeing every page frame
//   stream(ctx, frame)   optional: every page frame, drawn or not, before update: work that is not drawing (uploads
//                        on a byte budget a frame: buildings.js), so it keeps its pace while the GPU is behind
//   dispose(ctx)         optional: anything of its own; what it made through ctx is destroyed after, users first
//   life      'world': the layer lives as long as the flight's World, not the flight (#642 keep meshes): a restart on
//             the same World (Fly again, a respawn, a vehicle switch) keeps it whole, everything it made in the core
//             included, instead of disposing it and making it again. Between the flights it is held (Layers.held: the
//             World's holder, by layer id) with its drawables hidden and nothing of it run; the next flight on that
//             World takes it back (ctx.flight swapped, the drawables it wants shown shown again, resume(ctx) if it has
//             one). It is disposed when the World is (back in the hangar, another place) or another World's flight
//             starts. Only for a layer that reads the World alone (static scenery): one that reads the flight (F.ac,
//             F.traffic, the effects) is made per flight as before
//   resume(ctx)          optional, a 'world' layer: taken back by the next flight on its World (ctx.flight is that flight)
//
// ctx.gfx is the layer's own view of the core's API (Layers.gxOf): the same calls, counted (Layers.sentReport: bytes and
// objects each layer sent, the restart guard's figures) and with its drawables' wanted visibility kept, so a held layer
// hides them and shows them again as they were without the layer knowing. Hand it on as it is (kits take its .raw).
//
// ctx (one per live layer):
//   gfx                  the core's API (src/gfx/gfx.js): every call appends to the frame's packet
//   flight, scene, view  main.js's F (in a flight), the three scene the game drew, the view name
//   hangar               main.js's Hangar (in the hangar: its design group, environment, overlays; src/gfx/layers/hangar.js)
//   tunnel               main.js's WindTunnel (in the wind tunnel: its set, model, smoke, arrows; src/gfx/layers/tunnel.js)
//   material(name, dir?) async: the compiled material <dir>/<name>.filamat (dir: Layers' materialDir, the owned
//                        materials; TEST_MATERIAL_DIR for the core's test ones), loaded once and shared by every layer
//                        that asks (released when the last user is disposed)
//   mesh(desc), instance(material), texture(desc), drawable(desc), instances(desc)
//                        gfx's create* calls (instances: createInstances), owned by the layer (destroyed for it, users
//                        first); drawable() fills in the layer's order and bits and starts hidden if the layer is
//   drawables            the ids of its drawables (Layers.show hides and shows them all)
// Ids: the core wants caller-chosen dense ids, one space per type; gfx.js allocates them (a free list per type) and
// every layer allocates through it, so ids stay dense across layers. A contiguous block per type (tile blobs,
// INTERFACE.md section 9) is not in gfx.js yet.
import { paramsOf } from '../../../src/gfx/matNames.js';
import { LATE, WATER_ORDER } from '../../../src/drawOrder.js';
import { MAX_INSTANCES, WARM } from '../../../src/gfx/gfx.js';
import { coreSent, coreSentTex } from '../../../src/gpuFree.js';
import { show } from '../../../src/showK.js';
import { shadowCfg, postCfg, gradeOf, castersOf, QUALITY, NIGHT_SUN, HDR, HDR_GAIN, BLOOM_K, SHADE, PTS, LOOK, lookCfg, GROUND_LOOK, groundCfg } from '../../../src/gfx/quality.js?was';

// Draw order: channel * 8 + priority (INTERFACE.md section 7: channels draw in turn, lower first). The game's opaque
// order (drawOrder.js): the opaque world first (renderOrder 0: buildings, trees, vehicles), then
// the water (WATER_ORDER), then the ground (LATE: terrain, roads, the layout's surfaces), then anything with an order
// of its own (renderOrder 1..), the sky last (renderOrder 1e4), overlays (cockpit HUD, debug on top) after it.
/* (the sky, 47: last of channel 5's opaque draws, so before every blended draw of that channel; blended draws must share
   channel 5 with it, INTERFACE.md section 7: a blended draw in an earlier channel writes no depth and the sky paints over it) */
export const ORDER = { world: 8, water: 16, ground: 24, ordered: 32, transparent: 40, sky: 47, overlay: 63 };
export const orderOf3 = (renderOrder = 0) => (!renderOrder ? ORDER.world : renderOrder <= WATER_ORDER ? ORDER.water : renderOrder <= LATE ? ORDER.ground
  : renderOrder >= 1e4 ? ORDER.sky : ORDER.ordered + Math.min(7, Math.round(renderOrder)));
// Layer bits (8 in Filament; the view draws drawable.layers & view.layers): coarse classes, not visibility. All 8 are
// taken. View 1 (the screen) draws every bit but the offscreen ones (coreLoop.js).
/* (ground, city: stats classes besides world: the core counts draws and triangles per bit, SgStats layerDraws /
   layerTriangles, so a port's figures can be read per family: the ground's layers (#642 P1), the city's buildings (P2).
   offscreen, offscreenHigh: drawn only by a layer's own offscreen views, never by view 1: bake passes' full-screen quads,
   two so that two passes in one frame don't draw each other's (layers/sky.js). A later port that wants its own stats
   class shares one of ground / city or takes one over for a measurement: src/gfx/LAYERS.md "Bits") */
export const BITS = { world: 1, cockpit: 2, hud: 4, debug: 8, ground: 16, city: 32, offscreenHigh: 64, offscreen: 128 };
// Compiled materials: the owned ones (gfx/materials/*.mat baked into assets/gfx/materials/, #642 S1), and the core's test
// materials (gfx/test/materials/: development aids only; gfx/ is not in the Android shell's bundled copy,
// native/scripts/sync-www.mjs copies src, vendor, tex and assets)
export const MATERIAL_DIR = new URL('../../../assets/gfx/materials/', import.meta.url).href;
export const TEST_MATERIAL_DIR = new URL('../../../gfx/test/materials/', import.meta.url).href;

/* The warm-up (#642 D1, src/gfx/LAYERS.md "Warm-up"): every output a layer can ever draw is declared as static data next
   to it (OUTPUTS in its module, read by tools/gfx/warm_manifest.mjs into assets/gfx/materials/warm.json). When a view's
   layers are made, Layers loads every output the manifest lists for them (this map, this tier), keeps it for the page's
   life and has the core warm-draw each (material, variant) once (gfx.warmMaterials): the loading screen waits on
   warming. ctx.material refuses an output its layer did not declare (strict: throws; else a console error and a warm
   draw of it on the spot). A layer with no entry in the manifest (not converted yet) goes by the compatibility path:
   whatever it obtains is warm-drawn when it arrives, unskinned. The core's first-draw ledger (gfx.warmInfo) counts any
   (material, variant) first drawn after loading without a warm draw: Layers.warmReport() names them. */
export const WARM_MANIFEST = new URL('../../../assets/gfx/materials/warm.json', import.meta.url).href;
const DEFS = new Map();
export function registerLayer(def) {
  if (!def?.id || typeof def.create !== 'function') throw new Error('registerLayer: needs an id and create()');
  if (DEFS.has(def.id)) throw new Error(`registerLayer: ${def.id} twice`);
  DEFS.set(def.id, { views: ['flight'], order: ORDER.world, bits: BITS.world, on: true, place: DEFS.size, ...def });
}
export const layerDefs = () => [...DEFS.values()];

/* What an entry's needs are read against (src/gfx/LAYERS.md "Warm-up"): facts of the flight, known when its layers are
   made (time of day and weather are fixed per World; the World and the vehicle are built). The world's facts are here; a
   layer module adds its own with registerFacts((globals, add) => ...), add(name, true or false). A need is a fact's
   name, '!name' its negation. A fact nobody stated holds: a need nothing answers is warmed, never skipped. */
const FACTS = [];
export function registerFacts(fn) { FACTS.push(fn); }
export function warmFacts(globals) {
  const f = new Map(), add = (k, v) => f.set(k, !!v), F = globals.flight, W = F?.world;
  if (W) {
    const lk = W.lightsK ?? 0, wx = W.W || {}, storm = (wx.dark || 0) > 0 || (wx.storm || 0) > 0; /* (lightning lights a stormy World again: both sides of every switch) */
    add('city', W.loc?.city); add('rock', W.detailU?.rockK?.value?.w > 0); add('reef', W.loc?.waterReef);
    add('shore', W.shoreWater); add('falls', W.falls?.falls?.length > 0); add('streams', W.streams);
    add('rockveg', (W.flora?.groups || []).some((g) => g?.rock)); add('crowd', W.crowd?.on);
    add('lamps', lk > 0.29 || storm); add('unlit', lk < 0.31 || storm); /* (street lamps: ROAD_U.rLamp = smoothstep(0.3, 0.55, lightsK), world.js applyLighting) */
    add('lights', W.night || (wx.dark || 0) > 0.5 || storm); /* (the night lights: W.lightsMat, the cars' lamps) */
    add('navnight', (W.scene?.userData?.nightK ?? 1) > 0.001); add('cover', (wx.cover || 0) > 0.01 || (W.cover || 0) > 0.01);
    add('rain', (wx.rain || 0) > 0); add('snow', (wx.snow || 0) > 0);
  }
  for (const fn of FACTS) { try { fn(globals, add); } catch (e) { console.warn('warm-up facts: ' + (e?.message || e)); } }
  return f;
}
const holds = (facts, n) => { const neg = n[0] === '!', k = neg ? n.slice(1) : n; return !facts.has(k) ? true : facts.get(k) !== neg; };
const variantBits = (o) => (o.variants || ['plain']).reduce((b, v) => b | WARM[v], 0);
/* the warm-up's pace: warm draws a drawn frame (0: the core's own, 4). A measurement sets window.__skyWarmPerFrame (tools); not a player switch.
   16: a program costs the same whatever the pace, but each frame behind the loading screen costs a whole frame besides (the tablet:
   ~850 ms each, 19-23 of them, most only there to draw the next 4) */
export const WARM_PACE = { perFrame: 16 };

/* (#642 readiness 2) a material download's tries after a network failure (material): 0.5 s, 1, 2, 4, 8, then every 15 s,
   about a minute in all, the layer's create waiting meanwhile (made late, not failed: the city, or the player's vehicle,
   no longer gone for the whole flight on a flaky connection). Made again rather than retried, a layer that keeps ids on
   its build side's objects would write to the first attempt's */
export const RETRY = { fetch: 9 };
const netError = (e) => e instanceof TypeError || /HTTP (5\d\d|408|429)|Failed to fetch|NetworkError|network/i.test(String(e?.message || e));

export class Layers {
  constructor(gfx, { materialDir = MATERIAL_DIR } = {}) {
    this.gfx = gfx; this.materialDir = materialDir;
    this.live = new Map(); // id -> { def, ctx, ready, failed }
    this.key = null; // (what the live layers belong to: the flight, else the scene)
    this.mats = new Map(); // name -> { id: Promise<material id>, users }
    this.shown = new Map(); // id -> on (Layers.show, kept across flights)
    this.n = 0;
    /* (the warm-up: the manifest (coreLoop.js loads it), outputs warmed or being warmed (url -> variant bits), the outputs
       held for the page's life, what each layer obtained, refusals; strict: an undeclared output throws) */
    this.casters = new Set(); this.pp = null; this.ppKey = ''; this.antialias = true; this.sunUp = true; /* (#642 Medium 2: the view's post-processing settings (quality.js POST by tier; null at Low), the record last sent; Smooth edges; the sun casts a visible shadow) */
    this.sh = null; this.shOn = false; /* (#642 Medium: the flight's shadow settings (quality.js SHADOWS by tier; null at Low and off the flight) and the core's switch as last sent) */
    this.manifest = null; this.warmed = new Map(); this.pin = { material: [] }; this.obtained = new Map(); this.refused = []; this.compat = new Set(); this.pending = 0;
    this.strict = /^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || '');
    /* (instanced drawables: per layer the largest set made (capacity) and count sent, since the page loaded, and each
       drawable's owner; gfx.js createInstances reports a set over MAX_INSTANCES loudly. instanceReport() lists them) */
    this.drawOwner = new Map(); this.instHW = new Map();
    /* (#642 keep meshes: the World's holder, { world, layers: id -> L }: the 'world' layers held between two flights on
       one World; each layer's counted view of the core (gxOf), kept for the page's life; the visibility each drawable's
       layer last asked for, by drawable id) */
    this.held = null; this.gxs = new Map(); this.want = new Uint8Array(4096); this.made = new Map(); this.resumed = new Map(); /* (made / resumed: per layer, how often create ran and how often a held layer was taken back: sentReport) */
    gfx.onInstances = (d, cap, count) => {
      const id = this.drawOwner.get(d) || this.cur || '(no layer)'; let h = this.instHW.get(id); /* (a drawable made with gfx directly: the layer whose update or create is running) */
      if (!h) this.instHW.set(id, (h = { capacity: 0, count: 0, sets: 0 }));
      if (cap) { h.sets++; if (cap > h.capacity) h.capacity = cap; }
      if (count > h.count) h.count = count;
    };
  }
  // per layer: the largest instance set made (capacity) and drawn (count) on one drawable, sets made; and the sets the
  // core refused for their size (gfx.instanceLimit)
  instanceReport() { return { limit: MAX_INSTANCES, layers: Object.fromEntries(this.instHW), refused: this.gfx.instanceLimit?.over.slice() || [] }; }

  // the frame: (re)make the layers when the flight or scene changed, then each ready layer's update
  // (draw false: the core will not draw this frame, coreLoop.js: only the stream hooks run)
  frame(camera, globals = {}, draw = true) {
    const key = globals.flight || globals.scene || null;
    if (key !== this.key) { this.disposeAll(); this.key = key; if (key) this.createAll(globals); }
    if (this.held?.world.disposed) this.dropHeld(); /* (the held layers' World gone: back in the hangar, or another place) */
    const frame = { camera, globals, n: this.n++, draw };
    if (this.globals && globals.tier && globals.tier !== this.globals.tier) this.globals = { ...this.globals, tier: globals.tier }; /* (the hangar's quality changed with its layers kept: outputs made from now on are warmed for the new tier) */
    if (this.sh) this.nightCheck(globals); /* (#642 Medium 2: above Low only) */
    if (this.pp) this.applyPost(globals);
    const P = this.gfx.packet;
    for (const L of this.live.values()) {
      if (!L.ready || L.failed || !(L.def.update && draw) && !L.def.stream) continue;
      if (P) P.tag = L.def.id; /* (each record is tagged with the layer that wrote it: gfx.js's trail, for a dead core's report) */
      this.cur = L.def.id;
      try { if (L.def.stream) L.def.stream(L.ctx, frame); if (draw && L.def.update) L.def.update(L.ctx, frame); } catch (e) { this.fail(L, e); }
      this.cur = null;
    }
    if (P) P.tag = '';
    if (draw) show().frame(this.gfx, frame, (id, e) => { const L = this.live.get(id); if (L) this.fail(L, e); else console.error(`render core layer ${id}: ${e?.message || e}`); }); /* (what the layers drawn in C++ have: src/showK.js) */
  }

  createAll(globals) {
    const tier = globals?.tier ?? globals?.flight?.world?.qName ?? null;
    this.sh = globals.view === 'flight' ? shadowCfg(tier) : null; /* (#642 Medium: quality.js; Low: null, nothing is sent) */
    this.casters = castersOf(this.sh ? tier : null); /* (#642 Medium 2: by tier, quality.js CASTERS_BY_TIER) */
    if (this.sh) this.sunUp = this.sunLight(globals) >= NIGHT_SUN; /* (#642 Medium 2: a night start draws no shadow pass) */
    if (this.sh) Object.assign(SHADE, { on: true, fill: this.sh.fillKeep || 0 }); else if (SHADE.on) SHADE.fill = 0; /* (#642 Medium 3: the fill a shadow keeps, slot 28: frameGlobals.js) */
    this.applyShadows();
    { const lk = globals.view === 'flight' ? lookCfg(tier) : null; if (lk) Object.assign(LOOK, { on: true, env: lk.env, glass: lk.glass }); else if (LOOK.on) Object.assign(LOOK, { env: 0, glass: 0 }); } /* (#642 low sun: the facades' light above Low, slot 29: frameGlobals.js; quality.js LOOK) */
    Object.assign(GROUND_LOOK, { pave: 0, hemi: 1, env: 1 }, globals.view === 'flight' ? groundCfg(tier) : null); /* (#642 ultra ground: quality.js GROUNDS; Low: the plain values) */
    this.pp = globals.view === 'flight' || globals.view === 'hangar' ? postCfg(tier) : null; /* (#642 Medium 2: quality.js POST; Low: null, nothing is sent) */
    this.applyPost(globals);
    this.warmView(globals);
    const W = globals.view === 'flight' ? globals.flight?.world ?? null : null;
    if (W && this.held && this.held.world !== W) this.dropHeld(); /* (another World's flight: what was held for the last one goes first) */
    for (const def of DEFS.values()) {
      if (!def.views.includes(globals.view)) continue;
      const H = W && this.held?.world === W ? this.held.layers.get(def.id) : null;
      if (H) { this.held.layers.delete(def.id); this.resume(H, globals); continue; }
      const ctx = this.context(def, globals), L = { def, ctx, ready: false, failed: null, free: [] }; this.made.set(def.id, (this.made.get(def.id) || 0) + 1);
      /* (#642 keep meshes: ctx.letGo(geometry): the layer has sent it to the core and keeps what it made for as long as
         the geometry lives (a 'world' layer: the World's life; a flight's layer: a geometry of that flight's own, e.g. the
         street traffic's batch), so the build side's arrays go (gpuFree.js coreSent: only what the build side marked).
         Once the layer is up: a layer still being made when its flight ends is made again by the next flight, from them) */
      ctx.letGo = (o, tex = false) => { if (!L.ready) L.free.push([o, tex]); else if (tex) coreSentTex(o); else coreSent(o); };
      this.live.set(def.id, L);
      Promise.resolve().then(() => { const P = this.gfx.packet; if (P) P.tag = def.id + ':create'; try { return def.create(ctx); } finally { if (P) P.tag = ''; } }).then(() => { if (this.live.get(def.id) === L) { L.ready = true; for (const [o, tex] of L.free.splice(0)) if (tex) coreSentTex(o); else coreSent(o); } else this.release(L); }, (e) => { this.fail(L, e); if (this.live.get(def.id) !== L) this.release(L); });
    }
    if (W && this.held?.world === W && !this.held.layers.size) this.held = null; /* (all taken back: the holder lets go of the World) */
  }

  fail(L, e) { this.gfx.packet?.mend?.(); L.failed = String(e?.message || e); console.error(`render core layer ${L.def.id}: ${L.failed}`); if (globalThis.__skyStack) console.error(String(e?.stack).slice(0, 600)); }

  context(def, globals) {
    const own = { instances: [], drawable: [], mi: [], texture: [], mesh: [], material: [] }, layers = this, gx = this.gxOf(def);
    const ctx = {
      gfx: gx, def, flight: globals.flight ?? null, hangar: globals.hangar ?? null, tunnel: globals.tunnel ?? null, scene: globals.scene ?? null, view: globals.view, own, drawables: own.drawable,
      get on() { return layers.isShown(def.id); }, get casts() { return !!layers.sh; }, get caster() { return !!layers.sh && layers.casters.has(def.id); }, pen: null, /* (pen: its C++'s, pen.js) */
      material: (name, dir = this.materialDir, { twin = true } = {}) => { layers.declared(def.id, name, dir); return this.material((twin && dir === this.materialDir && layers.twin(name)) || name, dir, own); }, /* (#642 Medium: an output's shadow twin in its place, twin(); twin: false, the output itself (#642 Medium content: the ground cover, which receives no shadow: its entry's twin: false warms that)) */
      instances: (d) => { const id = gx.createInstances(d); own.instances.push(id); return id; },
      mesh: (d) => { const id = gx.createMesh(d); own.mesh.push(id); return id; },
      texture: (d) => { const id = gx.createTexture(d); own.texture.push(id); return id; },
      instance: (material) => { const id = gx.createInstance(material); own.mi.push(id); return id; },
      drawable: (d) => { const id = gx.createDrawable({ order: def.order, layers: def.bits, ...d, cast: !!layers.sh && (d.cast ?? layers.casters.has(def.id)), hidden: d.hidden || !layers.isShown(def.id) }); own.drawable.push(id); layers.drawOwner.set(id, def.id); return id; }, /* (#642 Medium: casters, quality.js) */
    };
    return ctx;
  }
  /* #642 keep meshes: a layer's own view of the core's API, made once for the page (a layer may keep it across flights:
     tiles.js, buildings.js), with every call the core's, and:
       - counted: what the layer sent (bytes of mesh, texture and instance data; meshes, textures, drawables, instance
         sets, material instances made), for sentReport() and the restart guard (tools/test/jobs/hangar_new.js);
       - its drawables' visibility as the layer last asked (want), and the drawables it has (drawn): while it is held
         between flights (parked) a visibility it sends is only noted and a drawable it makes starts hidden; held, its
         shown drawables are hidden; taken back, shown again. Its own record of what it sent stays true;
       - #642 Medium 2: on a flight whose tier casts and a caster layer (quality.js CASTERS_BY_TIER), createDrawable casts
         by default (the city and the roads' structures make theirs with gfx itself). Asked at each call.
     .raw is the core's API itself (groundKit.js: a kit is shared by layers) */
  gxOf(def) {
    let x = this.gxs.get(def.id); if (x) return x;
    const g = this.gfx, layers = this, drawn = new Set(), n = { meshBytes: 0, meshWrites: 0, texBytes: 0, instBytes: 0, meshes: 0, textures: 0, drawables: 0, sets: 0, mis: 0 }; /* (meshBytes: all mesh data; meshWrites: what went by meshData, a mesh's ranges and rewrites, not createMesh's own) */
    const want = (id, v) => { let w = layers.want; if (id >= w.length) { const b = new Uint8Array(Math.max(id + 1, w.length * 2)); b.set(w); w = layers.want = b; } w[id] = v ? 1 : 0; };
    x = Object.create(g);
    Object.assign(x, {
      raw: g, drawn, sent: n, parked: false,
      createMesh(d) { n.meshes++; if (d.buffers) for (const b of d.buffers) if (b) n.meshBytes += b.byteLength; if (d.indices) n.meshBytes += d.indices.byteLength; return g.createMesh(d); },
      meshData(mesh, buffer, data, off) { n.meshBytes += data.byteLength; n.meshWrites += data.byteLength; return g.meshData(mesh, buffer, data, off); },
      meshBuffers(mesh, L) { for (const b of L) { n.meshBytes += b.byteLength; n.meshWrites += b.byteLength; } return g.meshBuffers(mesh, L); },
      createTexture(d) { n.textures++; return g.createTexture(d); },
      textureData(t, data, o) { n.texBytes += data.byteLength; return g.textureData(t, data, o); },
      uploadImage(t, src, o = {}) { n.texBytes += 4 * (o.width ?? src.width) * (o.height ?? src.height); return g.uploadImage(t, src, o); },
      createInstance(m) { n.mis++; return g.createInstance(m); },
      createInstances(d) { n.sets++; return g.createInstances(d); },
      instanceData(s, first, count, texels, rows, off) { n.instBytes += 16 * texels * count; return g.instanceData(s, first, count, texels, rows, off); },
      createDrawable(d) {
        n.drawables++; const id = g.createDrawable({ ...d, cast: d.cast ?? (!!layers.sh && layers.casters.has(def.id)), hidden: d.hidden || x.parked });
        drawn.add(id); want(id, !d.hidden); return id;
      },
      destroyDrawable(id) { drawn.delete(id); want(id, false); return g.destroyDrawable(id); },
      visibility(ids, v) {
        const many = Array.isArray(v); for (let i = 0; i < ids.length; i++) want(ids[i], many ? v[i] : v);
        if (!x.parked) g.visibility(ids, v);
      },
      visibilityRaw(words) { for (let i = 0; i < words.length; i++) want(words[i] & 0x7fffffff, words[i] >>> 31); if (!x.parked) g.visibilityRaw(words); },
    });
    this.gxs.set(def.id, x);
    return x;
  }
  /* what each layer has sent the core since the page loaded (gxOf's counts), with its life ('world' or 'flight') and
     whether it is held now; tools/test/jobs/hangar_new.js reads it around restarts */
  sentReport() {
    const out = {};
    for (const [id, x] of this.gxs) out[id] = { life: DEFS.get(id)?.life === 'world' ? 'world' : 'flight', held: !!this.held?.layers.has(id), live: this.live.has(id), made: this.made.get(id) || 0, resumed: this.resumed.get(id) || 0, ...x.sent };
    return out;
  }
  /* the World's holder: which layers are held between flights, for which World (tools) */
  heldReport() { return this.held ? { layers: [...this.held.layers.keys()], disposed: !!this.held.world.disposed } : null; }
  /* a 'world' layer at its flight's end, its World kept: held, its drawables hidden (gxOf), nothing of it run till the
     next flight on that World takes it back (createAll) or the World goes (dropHeld) */
  park(L) {
    const W = L.ctx.flight?.world;
    if (this.held && this.held.world !== W) this.dropHeld();
    if (!this.held) this.held = { world: W, layers: new Map() };
    this.held.layers.set(L.def.id, L);
    const x = L.ctx.gfx, w = this.want, ids = [];
    for (const id of x.drawn) if (w[id]) ids.push(id);
    if (ids.length) x.raw.visibility(ids, false);
    L.ctx.pen?.park(true); x.parked = true;
  }
  resume(L, globals) {
    const ctx = L.ctx, x = ctx.gfx, w = this.want, ids = [];
    ctx.flight = globals.flight ?? null; ctx.scene = globals.scene ?? null; this.resumed.set(L.def.id, (this.resumed.get(L.def.id) || 0) + 1);
    x.parked = false;
    for (const id of x.drawn) if (w[id]) ids.push(id);
    if (ids.length) x.raw.visibility(ids, true);
    ctx.pen?.park(false);
    this.live.set(L.def.id, L);
    if (L.def.resume) { const P = this.gfx.packet; if (P) P.tag = L.def.id + ':resume'; try { L.def.resume(ctx); } catch (e) { this.fail(L, e); } finally { if (P) P.tag = ''; } }
  }
  /* the held layers disposed (their World gone, or another World's flight starting) */
  dropHeld() {
    const H = this.held; if (!H) return; this.held = null;
    for (const L of H.layers.values()) { L.ctx.gfx.parked = false; this.release(L); }
  }
  /* a layer that may be held at its flight's end: a 'world' layer made and running, its World kept for a next flight */
  holdable(L) { const W = L.ctx.flight?.world; return L.def.life === 'world' && L.ready && !L.failed && L.ctx.view === 'flight' && !!W && !W.disposed; }

  isShown(id) { return this.shown.has(id) ? this.shown.get(id) : (DEFS.get(id)?.on ?? true); }
  // show or hide a layer (now and in later flights): every drawable it made through ctx.drawable. Only a change does
  // anything: a layer that sets its drawables' visibility itself (the game's own hiding: the decks in clear weather, the
  // rain, culled far-canopy blocks) and sends only changes keeps them right as long as a show that changes nothing is
  // not sent (parity.py's Layers.only shows every wanted layer again before each shot). Hidden to shown: every drawable
  // shown here, and the layer's next update hides again what it hides (its wasOn / per-frame visibility).
  show(id, on) {
    on = !!on; const was = this.isShown(id);
    this.shown.set(id, on);
    if (was === on) return;
    const L = this.live.get(id) || this.held?.layers.get(id); /* (a held layer: noted, shown or not as it is taken back) */
    if (L?.ctx.drawables.length) L.ctx.gfx.visibility(L.ctx.drawables, on);
  }
  // only these layers shown (tools/test/parity.py); the rest hidden
  only(ids) { const want = new Set(ids); for (const id of DEFS.keys()) this.show(id, want.has(id)); }

  /* a layer's declared outputs (its manifest entry, every one: what ctx.material allows), or null: not converted */
  declOf(id) { return this.manifest?.layers?.[id]?.outputs || null; }
  /* the declared outputs of a layer that this map, tier and flight can draw (its entries whose maps, tiers and needs
     hold), or null: not converted */
  outputsOf(id, globals = this.globals) {
    const L = this.declOf(id); if (!L) return null;
    const map = globals?.flight?.cfg?.location ?? null, tier = globals?.tier ?? globals?.flight?.world?.qName ?? null, facts = this.factsOf(globals);
    return L.filter((o) => (!o.maps || !map || o.maps.includes(map)) && (!o.tiers || !tier || o.tiers.includes(tier)) && (!o.needs || o.needs.every((n) => holds(facts, n))));
  }
  /* the facts an entry's needs are read against (warmFacts), made once per flight or scene */
  factsOf(globals) {
    const key = globals?.flight || globals?.scene || null;
    if (this.factKey !== key || !this.facts) { this.factKey = key; this.facts = warmFacts(globals || {}); }
    return this.facts;
  }
  /* a view's layers are being made: load every output they can draw here and warm-draw each (material, variant) once */
  warmView(globals) {
    this.globals = globals; this.facts = null; if (!this.manifest) return;
    const want = new Map();
    for (const def of DEFS.values()) {
      if (!def.views.includes(globals.view)) continue;
      for (const o of this.outputsOf(def.id, globals) || []) if (o.warm !== false) for (const [name, bits] of this.warmPairs(def.id, o.output, variantBits(o), o.twin === false)) want.set(name, (want.get(name) || 0) | bits);
    }
    const nb = (b) => { let n = 0; for (; b; b &= b - 1) n++; return n; };
    this.lastWarm = { view: globals.view, map: globals.flight?.cfg?.location ?? null, outputs: want.size, programs: [...want.values()].reduce((n, b) => n + nb(b), 0), shadows: this.shOn, facts: Object.fromEntries(this.facts || []) };
    for (const [name, bits] of want) this.warmOne(name, this.materialDir, bits);
  }
  /* #642 Medium: what a declared (output, variant bits) is warmed as. With shadows on this flight's tier: an output with
     a shadow twin is drawn as the twin (twin()), so the twin is warmed, its shadowed program while the switch is on
     (WARM.shadow), its plain one while off; a caster layer's outputs (quality.js CASTERS; the trees' near models) also
     their depth program (WARM.caster / casterSkinned) while on. Low: [[output, bits]] as before */
  warmPairs(id, output, bits, own = false) {
    if (own) return [[output, bits]]; /* (#642 Medium content: an entry with twin: false is drawn as itself, no twin, no depth program) */
    const h = this.hdrTwin(output); /* (#642 Medium 3: a glow twin draws the base's variants) */
    if (!this.sh) return [[h || output, bits]];
    const t = this.shTwin(output), on = this.shOn, out = [[t || h || output, t ? (on ? WARM.shadow : WARM.plain) | (bits & WARM.skinned) : bits]];
    if (on && (this.casters.has(id) || (id === 'world.flora.group' && output.startsWith('veg_low')))) out[0][1] |= (bits & WARM.plain ? WARM.caster : 0) | (bits & WARM.skinned ? WARM.casterSkinned : 0);
    return out;
  }
  /* #642 Medium: the shadow twin an output is drawn as on this flight (warm.json "shadow": materials.json shadowOf), or null */
  twin(output) { return this.shTwin(output) || this.hdrTwin(output); }
  shTwin(output) { return (this.sh && this.manifest?.shadow?.[output]) || null; }
  /* #642 Medium 3: the glow twin an output is drawn as in this view (warm.json "hdr": materials.json hdrTwin) where the
     tier's post-processing has bloom (quality.js POST), or null (Low: never) */
  hdrTwin(output) { return (this.pp?.bloom && this.manifest?.hdr?.[output]) || null; }
  /* the core's switch from this flight's settings and QUALITY.shadows: sent only when it changes (never at Low) */
  applyShadows() {
    const on = !!this.sh && QUALITY.shadows !== false && this.sunUp;
    if (on === this.shOn) return;
    this.shOn = on; this.gfx.shadows(on, this.sh || {});
  }
  /* the run-time switch (#642 Medium: dynamic quality later; tools now): on or off at once, the new state's programs
     warm-drawn on the next frames (a toggle in play links them then: desktops only, Low never has shadows). Returns
     whether this flight has shadows at all */
  setShadows(on) {
    QUALITY.shadows = !!on; return this.reswitch();
  }
  /* the shadow switch's new state sent, and that state's programs warm-drawn in its first frame */
  reswitch() {
    const was = this.shOn; this.applyShadows();
    if (this.sh && this.globals && this.shOn !== was) for (const def of DEFS.values()) {
      if (!def.views.includes(this.globals.view)) continue;
      for (const o of this.outputsOf(def.id) || []) if (o.warm !== false) for (const [name, bits] of this.warmPairs(def.id, o.output, variantBits(o), o.twin === false)) this.warmOne(name, this.materialDir, bits, 256); /* (all in the toggle's first frame: its loaded materials resolve before that frame's packet goes, so the core warm-draws them in the frame the switch takes effect and none is a first draw in play) */
    }
    return !!this.sh;
  }
  /* #642 Medium 2: the sun's (at night the moon's: world.js applyLighting moves the light to it) irradiance on an upward
     surface, luminance x intensity x height: what a shadow would take away */
  sunLight(globals) {
    const W = globals?.flight?.world, sun = W?.sun; if (!sun) return 1;
    const y = Math.max(0, W.lightDir?.y ?? W.sunDir?.y ?? 1);
    return sun.visible === false ? 0 : (0.2126 * sun.color.r + 0.7152 * sun.color.g + 0.0722 * sun.color.b) * sun.intensity * y;
  }
  /* the night switch: the shadow pass off while that light leaves no visible shadow (quality.js NIGHT_SUN). The time of
     day is fixed in a flight (tools change it): this changes state only then */
  nightCheck(globals) {
    const e = this.sunLight(globals), up = this.sunUp ? e >= NIGHT_SUN * 0.7 : e >= NIGHT_SUN * 1.3;
    if (up !== this.sunUp) { this.sunUp = up; this.reswitch(); }
  }
  /* #642 Medium 2: view 1's post-processing from this view's settings, QUALITY.post, Smooth edges and the game's grade
     this frame (main.js passes Classic's Post as globals.look: its grade's numbers by the time of day); the record is
     sent only when something in it changed */
  applyPost(globals) {
    const on = !!this.pp && QUALITY.post !== false;
    const lb = globals?.look?.bloom, bl = on && this.pp.bloom ? { ...this.pp.bloom, strength: Math.round(Math.min(1, (lb?.strength ?? 0.5) * BLOOM_K) * 100) / 100 } : null; /* (#642 Medium 3: Classic's strength by the hour, main.js post.look) */
    const o = on ? { ...this.pp, bloom: bl, fxaa: this.antialias, grade: gradeOf(globals?.look) } : null;
    PTS.k = on && this.antialias ? PTS.fxaa : 1; /* (#642 High looks: the lamp points kept through FXAA, quality.js PTS) */
    if (!this.pp?.bloom && HDR.on) HDR.gain = 0;
    else if (this.pp?.bloom) Object.assign(HDR, { on: true, gain: bl ? HDR_GAIN : 0, threshold: Math.round((lb?.threshold ?? 4) * 10) / 10 }); /* (the glow twins' slot 27: frameGlobals.js) */
    const key = on ? JSON.stringify(o) : 'off';
    if (key === this.ppKey) return;
    if (!on && !this.ppKey) return; /* (never on: nothing to turn off, nothing sent: Low) */
    this.ppKey = key; this.gfx.post(on, o || {});
  }
  /* the run-time switch for post-processing (dynamic quality later; tools now). Returns whether this view has it */
  setPost(on) { QUALITY.post = !!on; if (this.globals) this.applyPost(this.globals); return !!this.pp; }
  /* (#642 Ultra post: the screen effects' switches, { ao, shafts, shock, shimmer }: quality.js SCREEN; from the next frame) */
  setScreen(o = {}) { for (const k in QUALITY.screen) if (o[k] != null) QUALITY.screen[k] = !!o[k]; return { ...QUALITY.screen }; }
  /* #642 low sun: the facades' light above Low (quality.js LOOK: { env, glass } 0 or 1, k, sheen), at once (slot 29, the next frame).
     Returns whether this view has it (Low: no) */
  /* (#642 ultra ground: the lots' paving and the sky light's colour, { pave, hemi, env }: quality.js GROUND_LOOK; pave only on a tier that warmed it) */
  setGround(o = {}) { for (const k of ['pave', 'hemi', 'env']) if (o[k] != null) GROUND_LOOK[k] = +o[k]; return { ...GROUND_LOOK }; }
  setLook(o = {}) { if (LOOK.on) for (const k of ['env', 'glass', 'k', 'sheen']) if (o[k] != null) LOOK[k] = +o[k]; return LOOK.on; }
  warmOne(name, dir, bits, perFrame = 0) {
    if (globalThis.__skyNoWarm) return; /* (a measurement: the warm-up off, the ledger on: what a build without it draws first in play) */
    const url = new URL(name + '.filamat', dir).href, had = this.warmed.get(url) || 0, add = bits & ~had;
    if (!add) return;
    this.warmed.set(url, had | add); this.pending++;
    this.material(name, dir, this.pin).then((material) => { this.gfx.warmMaterials([{ material, variants: add }], perFrame || (globalThis.__skyWarmPerFrame ?? WARM_PACE.perFrame)); }, () => {}).finally(() => this.pending--);
  }
  /* ctx.material's check: a declared layer may obtain only what it declared (all of it, whatever this flight can draw);
     what it obtains is warmed only if this flight can draw it (its entry's maps, tiers and needs) */
  declared(id, name, dir) {
    let o = this.obtained.get(id); if (!o) this.obtained.set(id, (o = new Set())); o.add(name);
    const all = this.declOf(id);
    if (!all && dir === this.materialDir && this.manifest) this.compat.add(id); /* (a layer with no OUTPUTS obtaining a game output: the jobs list it) */
    if (!all) { this.warmOne(name, dir, WARM.plain); return; } /* (the compatibility path) */
    if (dir !== this.materialDir) return;
    if (!all.some((x) => x.output === name)) {
      const msg = `render core layer ${id}: output ${name} is not in its OUTPUTS (src/gfx/LAYERS.md "Warm-up")`;
      this.refused.push({ id, name });
      if (this.strict) throw new Error(msg);
      console.error(msg); this.warmOne(name, dir, WARM.plain); return;
    }
    const e = this.outputsOf(id)?.find((x) => x.output === name);
    if (!e || e.warm === false) return; /* (declared, but not drawable on this flight (its needs) or a diagnostic's only: not warmed) */
    for (const [n, b] of this.warmPairs(id, name, variantBits(e))) this.warmOne(n, dir, b);
  }
  /* true while the loading screen should wait: outputs still loading, or warm draws still queued in the core */
  get warming() { if (this.pending > 0) return true; const w = this.gfx.warmInfo(); return !!w && w.queued > 0; }
  /* the warm-up's progress (the loading screen's line) and the ledger with names: { outputs, queued, drawn, unwarmed,
     list: [{ output, variant, frame }] } */
  warmReport() {
    const w = this.gfx.warmInfo() || { list: [] };
    const byId = (id) => { for (const [url, m] of this.mats) if (m.idNow === id) return url.replace(/^.*\//, '').replace(/\.filamat$/, ''); return '#' + id; };
    /* (warmed and not drawn since: load time and memory this session did not need) */
    const mk = this.gfx.warmMarks() || [], never = [];
    for (const [url, bits] of this.warmed) { const id = this.mats.get(url)?.idNow, m = mk[id] || 0, name = url.replace(/^.*\//, '').replace(/\.filamat$/, '');
      for (const [b, v] of [[WARM.plain, 'plain'], [WARM.skinned, 'skinned']]) if (bits & b && !(m & (b << 4))) never.push(v === 'plain' ? name : name + ':skinned'); }
    return { outputs: this.warmed.size, pending: this.pending, ...w, list: w.list.map((e) => ({ ...e, output: byId(e.material) })), refused: this.refused.slice(), compat: [...this.compat], neverDrawn: never };
  }

  material(name, dir, own) {
    const url = new URL(name + '.filamat', dir).href;
    let m = this.mats.get(url);
    if (!m) {
      /* (#642 cull2: created in the order asked for, the fetches still in parallel: Filament orders equal opaque draws by material
         id, its creation order, so a ranked slot's two halves (buildings.js LEAN: the walls, then the ground floors) keep one order
         whatever fetch lands first) */
      /* (#642 readiness 2: a download that fails on the network is tried again (RETRY); one that still fails is forgotten,
         so the next flight's ask downloads it again, where before the failure was kept for the page's life) */
      const get = (n) => fetch(url).then((r) => { if (!r.ok) throw new Error(`material ${name}: HTTP ${r.status}`); return r.arrayBuffer(); })
        .catch((e) => (n < RETRY.fetch && netError(e) ? new Promise((res) => setTimeout(res, Math.min(15000, 500 * 2 ** n))).then(() => get(n + 1)) : Promise.reject(e)));
      const bytes = get(0), prev = this.matChain || Promise.resolve(); bytes.catch(() => {}); /* (its failure is m.id's, below) */
      m = { users: 0, idNow: 0, id: prev.then(() => bytes, () => bytes).then((b) => (m.idNow = this.gfx.createMaterial(b, paramsOf(name)))) };
      this.matChain = m.id.catch(() => {});
      m.id.catch(() => { if (this.mats.get(url) === m) this.mats.delete(url); });
      this.mats.set(url, m);
    }
    m.users++; own.material.push(url);
    return m.id;
  }

  release(L) {
    const g = L.ctx.gfx, o = L.ctx.own; /* (the layer's view: its drawables' records go with them) */
    try { L.ctx.pen?.drop(); L.def.dispose?.(L.ctx); } catch (e) { this.fail(L, e); }
    for (const id of o.instances.splice(0)) g.destroyInstances(id); /* (users first, INTERFACE.md section 3: a drawable with instances is refused) */
    for (const id of o.drawable.splice(0)) g.destroyDrawable(id);
    for (const id of o.mi.splice(0)) { L.ctx.kit?.forget?.(id); g.destroyInstance(id); } /* (its number goes to another: what the World's kit sent to this one isn't on that) */
    for (const id of o.texture.splice(0)) g.destroyTexture(id);
    for (const id of o.mesh.splice(0)) g.destroyMesh(id);
    for (const url of o.material.splice(0)) {
      const m = this.mats.get(url); if (!m || --m.users > 0) continue;
      this.mats.delete(url); m.id.then((id) => g.destroyMaterial(id), () => {});
    }
  }

  disposeAll() {
    for (const L of this.live.values()) if (this.holdable(L)) this.park(L); else if (L.ready || L.failed) this.release(L); /* (one still creating is released when it finishes; #642 keep meshes: a 'world' layer whose World stays is held) */
    this.live.clear();
  }

  // what each live layer has (tools, LAYERS.md's checks)
  report() {
    return Object.fromEntries([...this.live].map(([id, L]) => [id, { ready: L.ready, failed: L.failed, shown: this.isShown(id), drawables: L.ctx.drawables.length + (L.ctx.pen?.drawables || 0), meshes: L.ctx.own.mesh.length + (L.ctx.pen?.meshes || 0), life: L.def.life === 'world' ? 'world' : 'flight' }]));
  }
}
