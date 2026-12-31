// The building atlas's cells and the facade programs: plain data, no three.js, so the code that writes buildings can
// run in a worker (realCity.js's city worker). buildings.js draws them (FAC_TEX over FAC_DATA, onFacade) and re-exports
// all of this. The program tables: Facades below.

// 8 x 9 cells, each cell = one 3 m x 3 m facade bay (one window, one floor), 3 m x 3 m of roof or of ground.
export const C = {
  PLAIN: 0, WIN_GREEN: 1, WIN_BLUE: 2, WIN: 3, DOOR: 4, WOOD_WIN: 5, WOOD: 6, STONE_WIN: 7,
  ADOBE_WIN: 8, ADOBE: 9, ADOBE_DOOR: 10, APT: 11, WTANK: 12, GLASS: 13, BALCONY: 14, BOARDS: 15,
  METAL: 16, HANGAR_DOOR: 17, TILES: 18, SLATE: 19, SEAM: 20, GRAVEL: 21, SHINGLE: 22, BRICK: 23,
  DARKWOOD: 24, CONCRETE: 25, CHURCH_WIN: 26, GARAGE: 27, THATCH: 28, LOG: 29, STONE: 30, BRICK_WIN: 31,
  CLAP: 32, CLAP_WIN: 33, SHOPFRONT: 34, COBBLE: 35, PAVERS: 36, ASPHALT: 37, DARKTILE: 38, WIN_TALL: 39,
  FRAME: 40, LOUVRE: 41, ADOBE_WIN2: 42, SHOP_DOOR: 43, TIMBER_WIN: 44, MASONRY_WIN: 45, RAIL_WOOD: 46, RAIL_IRON: 47,
  LOG_WIN: 48, TRIM: 49, RUST: 50, MOTEL_DOOR: 51, RUST_DOOR: 52, CLAP_DOOR: 53, WOOD_DOOR: 54, MASONRY_DOOR: 55,
  ROOF_STONES: 56, ROOF_MEMBRANE: 57, SHOP3_N: 58, // (SHOP3_N: a glass tower's lobby)
  LIME: 59, LIME_WIN: 60, BROWN_WIN: 61, // smooth cut stone (ashlar), tinted: limestone / brownstone, tall windows with lintels
  ROOF_TAR: 62, ROOF_GRAVEL: 63, // flat roofs: the tint decides the colour (the ground cells keep most of the photo's)
  // New York's later walls and its lofts (kern/cityBuild.h chooses by when a building went up): WHITE_WIN glazed white brick, POST_WIN plain brick with wide low windows, IRON_WIN a SoHo cast-iron front, LOFT_WIN
  // three windows between brick piers, RIBBON windows from end to end, SLEEK panes edge to edge with thin joints, BRONZE dark glass between ribs, SLAB flats of glass between floor slabs, a balcony before some
  WHITE_WIN: 64, POST_WIN: 65, IRON_WIN: 66, LOFT_WIN: 67, RIBBON: 68, SLEEK: 69, BRONZE: 70, SLAB: 71,
  // (LOG / LOG_WIN: round logs, Grand Canyon cabins and lodges; TIMBER_WIN: light timber, no flower box (Bora Bora);
  // MASONRY_WIN: a chalet's whitewashed ground floor; MOTEL_DOOR: a motel room's door and window off its walkway)
  // ground floors (facade programs below): SHOPFRONT / SHOP_DOOR a New York storefront's display window / its door
  // (frame and fascia take the shop's colour); RUST / RUST_DOOR a rusticated stone base, a barred window / the entrance;
  // MASONRY_DOOR a chalet's door in its whitewashed ground floor
  // roofs and what stands on them: WTANK a New York water tank's staves and hoops (v 0..1: the whole tank); FRAME its
  // steel stand (cut out: legs, girts and cross bracing, one cell a side); LOUVRE plant rooms, cooling units and a
  // tower's mechanical screen; ROOF_STONES an alpine shingle roof weighted with stones on poles (Legschindeldach);
  // ROOF_MEMBRANE a flat roof's light sheet membrane (seams, patches, a drain)
};
export const NCELL = 72; /* (8 x 9 atlas cells: buildings.js COLS x ROWS) */
/* New's lean facade (gfx/materials/facade_lean.mat, src/gfx/layers/leanAtlas.js, #642 facade detail): the array's layers past the
   cells' codes, each a code's texels with a sub-texture of Classic's composed path baked in: corn a moulded cornice (dentils, brackets,
   the corona's shadow: the first 0.23 of a floor over the top line), band a moulded string course (its bed mould and wash, over
   a piece whose v runs 0..1 across the band), awn a shop's striped awning over the transom (the stripes take the shop's colour).
   A piece reads one through its piece byte (CUSTOM0 w: 1 + the layer, at v >= its top line atl.w; a band or a town's piece: atl.w
   0, so all of it); the city's ground floors find their awning layer in lcodes (row 1 w). Layer NCELL + i is LEAN_VAR[i] */
export const LEAN_VAR = [['corn', C.LIME], ['band', C.LIME], ['band', C.METAL], ['band', C.PLAIN], ['awn', C.SHOPFRONT], ['clothes', C.SHOPFRONT], ['cafe', C.SHOPFRONT], ['counter', C.SHOPFRONT]];
export const leanVar = (kind, code) => { for (let i = 0; i < LEAN_VAR.length; i++) if (LEAN_VAR[i][0] === kind && LEAN_VAR[i][1] === code) return NCELL + i; return -1; };
export const LY0 = 4, LYS = 4; // atl.z holds the height above a building's floor, (h + LY0) * LYS: from LY0 m below it (walls go on down into the ground) to 60 m up

// ---------------- facade programs ----------------
// A wall quad written with a program id (past the atlas's cells: from NCELL) is drawn as a whole facade, picked in the shader from
// the fragment's height above the building's floor (atl.z) and its bay (u): no extra vertices for any of it.
//  - the ground floor, its first gH metres: its own cell stretched over that height (or metric: a plinth); a door
//    cell in bay 0 (the writer puts bay 0 where the door goes: -u0), another every `every` bays (shops)
//  - a string course / storefront cornice, band metres above it: a moulded band (the shader shades its profile)
//  - the upper floors: `upper`
//  - the top: past floor line atl.w (the eave, in the wall's v: floors), the parapet (the walls go on up past the
//    flat roof): a moulded cornice there, or plain coping
// Each program is 4 texels of FAC_TEX (row = id): [upper, ground, door, door2] [gH * 20, band * 80, every, flags]
// [band colour, band cell] [ground colour, parapet cell] (colours: linear bytes, as given). flags: 1 the ground cell is metric (a plinth: 3 m tiles),
// 2 the ground takes a shop colour (per shop: three bays), 4 the ground takes its own colour, 8 the band and cornice
// take their own colour (else the building's), 16 a moulded cornice at the top (else plain), 32 the door is the whole
// first floor's bay 0 (v 0..1), over any plinth (gH: a plinth, not a floor), 64 floodlit at night (a tower's crown: lit
// from below, brightest at the foot of each tier; see floodlit())
export const NFAC = 256, FAC_DATA = new Uint8Array(4 * NFAC * 4);
// A program table (#402): ids handed out in the order programs are first asked for. The page's (FACADES) writes each
// program into FAC_DATA and tells its listeners (buildings.js: FAC_TEX re-uploaded). A city worker keeps a mirror of
// it, grown only by the programs the page sends, and builds each job on a fork of that mirror: the programs a job makes
// get ids past the mirror's and go back to the page, which gives them its own ids (kern/cityStream.h: remapped in
// the vertices). A job given up leaves nothing behind in the mirror, so page and worker never drift apart.
export class Facades {
  constructor(page = false) { this.page = page; this.ids = new Map(); this.spec = []; this.opts = []; this.listen = []; this.wc = []; }
  // the game's own list is its module's (kern/village.h facadeAdd), once that is there (worldK.js lets it be known): E. Here is a copy, brought up to date when it is asked for, and one added here is added there
  pull() { const { E } = this; if (!E) return this; const n = E.facadeN(), was = this.opts.length; if (n > was) for (const o of facOpts(new Float64Array(E.memory.buffer, E.facadeRows() >>> 0, n * 16).slice(was * 16))) this.put(o); return this; }
  of(E) { for (const o of this.opts) this.ask(E, o); this.E = E; }
  ask(E, o) { const p = E.halloc(128) >>> 0, D = new Float64Array(16); facRow(o, D, 0); new Float64Array(E.memory.buffer, p, 16).set(D); const id = E.facadeAdd(p); E.hfree(p); if (id < 0) throw new Error('facade programs: table full'); return id; }
  get count() { return this.pull().opts.length; } // (programs: ids NCELL .. NCELL + count - 1)
  facade(opts) { if (!this.E) return this.put(opts); const id = this.ask(this.E, opts); this.pull(); return id; }
  put(opts) {
    const { upper, ground = upper, gH = 0, door = -1, door2 = -1, every = 0, band = 0, bandCell = C.LIME, bandCol = null, groundCol = null, shop = false, metric = false, doorUp = false, top = -1, cornice = false, flood = false } = opts;
    const key = [upper, ground, gH, door, door2, every, band, bandCell, bandCol, groundCol, shop, metric, doorUp, top, cornice, flood].join();
    let id = this.ids.get(key); if (id != null) return id;
    id = NCELL + this.opts.length; if (id >= NFAC) throw new Error('facade programs: table full');
    this.ids.set(key, id); this.spec.push({ upper, ground, gH, door, door2, every, band, top, cornice, flood }); this.opts.push({ ...opts });
    if (!this.page) return id;
    FAC_DATA.set(facWords(opts), id * 16);
    for (const f of this.listen) f(id);
    return id;
  }
  specOf(id) { return this.pull().spec[id - NCELL] ?? null; }
  words(id) { const o = this.optsOf(id); return o ? (this.wc[id] ||= facWords(o)) : null; } /* (a program's 16 bytes, as FAC_DATA holds them: New's wall cut, cityBuild.js MeshW.wall) */
  optsOf(id) { return this.pull().opts[id - NCELL]; }
  list(from = 0) { return this.pull().opts.slice(from); } // (the programs from the from-th on, in order)
  sync(list) { return list.map((o) => this.facade(o)); } // (register another table's programs in order: their ids here)
  fork() { this.pull(); const F = new Facades(); F.wc = this.wc.slice(); F.ids = new Map(this.ids); F.spec = this.spec.slice(); F.opts = this.opts.slice(); return F; } // (a job's: the same programs, its own from here on)
}
/* a program's 16 bytes (the shader's four words, FAC_TEX): [upper, ground, door, door2] [gH * 20, band * 80, every, flags]
   [band colour, band cell] [ground colour, parapet cell] */
export function facWords(opts) {
  const { upper, ground = upper, gH = 0, door = -1, door2 = -1, every = 0, band = 0, bandCell = C.LIME, bandCol = null, groundCol = null, shop = false, metric = false, doorUp = false, top = -1, cornice = false, flood = false } = opts;
  const D = new Uint8Array(16), lin = (h, k) => { h = h ?? 0xffffff; D[k] = (h >> 16) & 255; D[k + 1] = (h >> 8) & 255; D[k + 2] = h & 255; }; // (colours as stored: linear, like MeshW's)
  D[0] = upper; D[1] = gH > 0 ? ground : upper; D[2] = door < 0 ? 255 : door; D[3] = door2 < 0 ? 255 : door2;
  D[4] = Math.round(gH * 20); D[5] = Math.round(band * 80); D[6] = every;
  D[7] = (metric ? 1 : 0) | (shop ? 2 : 0) | (groundCol != null ? 4 : 0) | (bandCol != null ? 8 : 0) | (cornice ? 16 : 0) | (doorUp ? 32 : 0) | (flood ? 64 : 0);
  lin(bandCol, 8); D[11] = bandCell; lin(groundCol, 12); D[15] = top < 0 ? upper : top;
  return D;
}
export const FACADES = new Facades(true);
// the table the builders' facade() asks (FACADES but while a worker job runs: withFacades)
let CUR = FACADES;
export function withFacades(F, fn) { const was = CUR; CUR = F; try { return fn(); } finally { CUR = was; } }
export const facade = (opts) => CUR.facade(opts);
export const facadeSpec = (id) => CUR.specOf(id);
export const facadeWords = (id) => CUR.words(id);
// the same wall (an atlas cell or a program), floodlit at night: a landmark tower's crown (realCity.js crown())
export const floodlit = (id) => facade(id < NCELL ? { upper: id, flood: true } : { ...CUR.optsOf(id), flood: true });
/* (an sRGB colour as the linear bytes a facade takes, like Builder's vertex colours: three's Color.set and SRGBToLinear, without three) */
const toLin = (c) => (c < 0.04045 ? 0.0773993808 * c : Math.pow(0.9478672986 * c + 0.0521327014, 2.4));
export const linHex = (h) => (Math.round(toLin(((h >> 16) & 255) / 255) * 255) << 16) | (Math.round(toLin(((h >> 8) & 255) / 255) * 255) << 8) | Math.round(toLin((h & 255) / 255) * 255);
// a wall id's [ground floor, upper floors] cells (an atlas cell: itself twice)
export const tierCells = (cell) => { const f = CUR.specOf(cell); return f ? [f.gH > 0 ? f.ground : f.upper, f.upper] : [cell, cell]; };
// Two-tier walls (the first programs): a chalet's masonry ground floor under its timber, a lodge's stone base under its logs
export const TIER = { CHALET: facade({ upper: C.WOOD_WIN, ground: C.MASONRY_WIN, gH: 2.8 }), LODGE: facade({ upper: C.LOG_WIN, ground: C.STONE_WIN, gH: 3 }) };

// the page's programs, in order (from NCELL: what a worker's mirror is sent), and its listeners
export const facadeTable = () => FACADES.list();
export const facadeSync = (list) => FACADES.sync(list);
export const onFacade = (fn) => { FACADES.listen.push(fn); }; // (fn(id) whenever the page's table gets a program: buildings.js FAC_TEX re-uploaded)

// ---- a facade program as 16 numbers (facades.js facade's options; NaN: none) and back
const FN = 16, B01 = (v) => (v ? 1 : 0), OR = (v) => v ?? NaN, NU = (v) => (v === v ? v : null);
export function facRow(o, D, k) {
  const { upper, ground = upper, gH = 0, door = -1, door2 = -1, every = 0, band = 0, bandCell = C.LIME, bandCol = null, groundCol = null, shop, metric, doorUp, top = -1, cornice, flood } = o;
  D.set([upper, ground, gH, door, door2, every, band, bandCell, OR(bandCol), OR(groundCol), B01(shop), B01(metric), B01(doorUp), top, B01(cornice), B01(flood)], k);
}
export const facOpts = (D) => { const out = []; for (let k = 0; k < D.length; k += FN) { const [upper, ground, gH, door, door2, every, band, bandCell, bandCol, groundCol, shop, metric, doorUp, top, cornice, flood] = D.slice(k, k + FN); out.push({ upper, ground, gH, door, door2, every, band, bandCell, bandCol: NU(bandCol), groundCol: NU(groundCol), shop: !!shop, metric: !!metric, doorUp: !!doorUp, top, cornice: !!cornice, flood: !!flood }); } return out; };
