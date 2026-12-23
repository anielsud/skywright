// Node suite: what the draw side sends only when it changed is sent when it did: a vehicle's part table from the parts its batches
// say moved (acBatch.js B.moved, layers/vehicle.js partRow) against all of it read again, through its controls, gear and parts that
// go; and a standard material's parameters (layers/traffic.js stdParams): nothing sent twice, each thing it reads sent when it changes.
export const nodeSuite = { files: ['src/acBatch.js', 'src/gfx/layers/vehicle.js', 'src/gfx/layers/traffic.js', 'src/layout/runtime.js', 'tools/test/sendonce.js'], headless: true };
export const cases = () => [{ id: 'parts', cost: 2 }, { id: 'materials', cost: 1 }, { id: 'water', cost: 1 }];
export async function runCase(c) {
  const THREE = await import('three'), out = [], ok = (name, good, detail = '') => out.push({ name, ok: !!good, detail: String(detail) });
  if (c.id === 'parts') {
    const { batchAircraft, syncBatch } = await import('../../src/acBatch.js'), { partRow } = await import('../../src/gfx/layers/vehicle.js'), { mulberry32 } = await import('../../src/noise.js'), R = mulberry32(3);
    /* (a tree of 60 meshes on 20 joints three deep, some mirrored) */
    const root = new THREE.Group(), J = [], M = [], mats = [0xff0000, 0x00ff00, 0x222222].map((color, i) => new THREE.MeshStandardMaterial({ color, roughness: 0.3 + i * 0.2, transparent: i === 2, opacity: i === 2 ? 0.5 : 1 }));
    for (let i = 0; i < 20; i++) { const g = new THREE.Group(); g.position.set(R() * 4, R() * 2, R() * 6); if (i % 5 === 4) g.scale.x = -1; (i % 3 ? J[i - 1] : root).add(g); J.push(g); }
    for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1 + i % 4, 1, 1), mats[i % 3]); m.position.set(R(), R(), R()); J[i % 20].add(m); M.push(m); }
    const B = batchAircraft({ root, parts: [] }), items = [], itemOf = new Map(); let row = 0; for (const batch of B.batches) { const it = { batch, base: row, ranges: batch._instanceInfo.map((_, id) => ({ id })) }; items.push(it); itemOf.set(batch, it); row += batch._instanceInfo.length; }
    const b = { itemOf, tw: 64 * 4, table: new Float32Array(64 * 4 * 4 * Math.ceil(row / 64)) }, full = () => { const f = { itemOf, tw: b.tw, table: new Float32Array(b.table.length) }; for (const it of items) for (const r of it.ranges) partRow(f, it, r.id); return f.table; };
    b.table.set(full()); for (const e of B.moved) e.told = false; B.moved.length = 0; let bad = 0, rows = 0, gone = 0; const n = B.entries.length;
    for (let f = 0; f < 400; f++) {
      root.position.set(f, 2, R()); root.rotation.set(R(), R(), R()); for (const j of [J[1], J[7]]) j.rotation.x += 0.1; if (R() < 0.1) J[(R() * 20) | 0].visible = R() < 0.5; if (R() < 0.05) J[(R() * 20) | 0].position.y += 0.3;
      if (f % 90 === 89) { M[(f / 9) | 0].material = mats[0].clone(); gone++; } const whole = f % 50 === 0; syncBatch(B, whole);
      const L = B.moved; for (const e of L) { e.told = false; partRow(b, itemOf.get(e.batch), e.id); } rows += L.length; L.length = 0; const w = full(); for (let k = 0; k < w.length; k++) if (w[k] !== b.table[k]) { bad++; break; }
    }
    ok('the table from the parts that moved is the table read whole, every frame', !bad && n === 60, `${bad} of 400 frames, ${n} parts`); ok('only the parts that moved', rows > 800 && rows < 400 * 30, `${(rows / 400).toFixed(1)} a frame of ${n}`); ok('a part that goes leaves an empty row', B.entries.length === n - gone, `${B.entries.length} left`);
  }
  if (c.id === 'materials') {
    const { stdParams } = await import('../../src/gfx/layers/traffic.js'); let sends = 0; const gfx = { setState() { sends++; }, setTexture() { sends++; } }, sent = new Map(), was = new Map(); let ready = true;
    const kit = { gfx, sentOf: () => sent, bind(mi, name, t) { if (!ready) return false; const k = t.id + ':' + t.version; if (sent.get(name) !== k) { sent.set(name, k); sends++; } return true; }, set(mi, L) { for (const [k, v] of L) { const s = v.join(); if (was.get(k) !== s) { was.set(k, s); sends++; } } } };
    const tex = () => { const t = new THREE.Texture(); t.image = { width: 1, height: 1 }; return t; }, m = new THREE.MeshStandardMaterial({ color: 0x336699, map: tex(), roughnessMap: tex(), emissiveMap: tex(), emissive: 0x111111 }), ask = (o) => { sends = 0; stdParams(kit, 1, m, 9, o); return sends; };
    ready = false; ask(); ready = true; ok('a picture still on its way is asked for again', ask() > 0); ok('nothing changed: nothing sent', ask() === 0);
    const each = { colour: () => { m.color.g = 0.9; }, opacity: () => { m.opacity = 0.4; }, glow: () => { m.emissive.r = 0.5; }, 'glow strength': () => { m.emissiveIntensity = 3; }, roughness: () => { m.roughness = 0.2; }, metalness: () => { m.metalness = 0.7; }, map: () => { m.map = tex(); }, 'map redrawn': () => { m.map.needsUpdate = true; }, 'map moved': () => { m.map.offset.x = 0.25; }, 'map scaled': () => { m.map.repeat.y = 3; },
      'roughness map': () => { m.roughnessMap = tex(); }, 'glow map': () => { m.emissiveMap = tex(); }, sides: () => { m.side = THREE.DoubleSide; }, 'depth write': () => { m.depthWrite = false; }, 'depth test': () => { m.depthTest = false; }, offset: () => { m.polygonOffset = true; m.polygonOffsetFactor = -1; }, 'offset units': () => { m.polygonOffsetUnits = -2; }, cutout: () => { m.alphaTest = 0.5; }, tone: () => { m.toneMapped = false; }, fog: () => { m.fog = false; }, 'no map': () => { m.map = null; } };
    const miss = []; for (const [k, f] of Object.entries(each)) { f(); const a = ask(), z = ask(); if (!a || z) miss.push(`${k} ${a} ${z}`); } ok(`each of ${Object.keys(each).length} changes is sent, once`, !miss.length, miss.join(', ')); ok('asked another way (a colour each): sent', ask({ instColor: true }) > 0 && ask({ instColor: true }) === 0);
  }
  /* (the sea is cut out under a layout chunk that is drawn: its own water must be there all the while, and the draw side told of every change) */
  if (c.id === 'water') {
    const { Layout } = await import('../../src/layout/runtime.js'), L = Object.create(Layout.prototype), w = () => ({ pos: new Float32Array(9), dep: new Float32Array(3), idx: new Uint16Array([0, 1, 2]) });
    const sk = { E: { stShow() {}, stStep: () => 0, stDrop() {} }, p: 1, drawn: () => true };
    Object.assign(L, { sk, mats: { water: new THREE.MeshBasicMaterial() }, group: new THREE.Group(), cliffGroup: new THREE.Group(), blocks: new Map(), blocksDirty: new Set(), waterVer: 0, byNum: [], eager: () => false });
    const C = [0, 1].map((i) => ({ n: i, k: i + ',0', ix: i, iz: 0, L: { ix: i, iz: 0 }, d: { fine: { water: w() }, coarse: { surf: {}, water: w() } } })), has = () => { const s = []; L.group.traverse((o) => { if (o.name.startsWith('layout water')) s.push(o.geometry.uuid); }); return s.sort().join(); };
    let seen = has(), ver = 0, untold = 0, dry = 0; const step = (f) => { f(); const s = has(); if (s !== seen && L.waterVer === ver) untold++; seen = s; ver = L.waterVer; for (const c of C) if (c.shown && !c.mesh.children.length && ![...L.blocks.values()].some((B) => B.water && B.water.count.includes(c))) dry++; };
    const merge = () => { for (const k of L.blocksDirty) { const B = L.blocks.get(k); if (B) { L.blockMesh(B); if (B.water) B.water.count = [...B.cs]; } } L.blocksDirty.clear(); };
    for (const c of C) step(() => L.show(c, 'fine')); ok('fine: each its own', C.every((c) => c.mesh.children.length === 1));
    step(() => L.show(C[0], 'coarse')); ok('turning coarse, its water stays till the block has it', C[0].mesh.children.length === 1); step(merge); ok('then it is the block\'s, once', !C[0].mesh.children.length && seen.split(',').length === 2, seen);
    step(() => L.show(C[1], 'coarse')); step(merge); step(() => L.show(C[0], 'fine')); step(merge); step(() => L.show(C[0], 'coarse')); step(() => L.show(C[0], 'fine')); step(merge);
    ok('never a drawn chunk without water', !dry, dry); ok('every change told', !untold, untold);
  }
  return out;
}
