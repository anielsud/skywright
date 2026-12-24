// The people's body as it was read, mixed and measured in JavaScript (src/body.js), before kern/folk/body.h: for the references beside it
// The people's body: one skinned human mesh (MakeHuman base mesh, CC0; assets/people/body.*, made by
// tools/people/mh_convert.py), posed onto the crew rig (crew.js) when a figure is built.
//
// The source is standing in MakeHuman's rest pose with its own 163-bone skeleton. Each source bone belongs to one rig
// segment (hips, spine, head, upper arm, forearm, hand, thigh, shin). A segment's frame in the source (origin at its
// root joint, +Y along it, -Z to the front / the inside of the bend, as the rig's bones) is moved onto the rig bone's
// rest transform, stretched along its length to the rig's limb length, so the rig's IK still puts the hands on the
// grips and the feet on the pedals. The hand goes to the rig's hand bone, which the rig places on its grip from this
// hand's measured parameters (handModel); the fingers wrap the grip's bar (its radius from the rig). Vertices blend
// the segment transforms with the source's own skin weights (linear blend skinning), then those weights are summed
// per rig bone for the runtime skeleton. Everything is computed once per figure kind and cached by crew.js.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let BODY = null;
export const bodyReady = (async () => {
  try {
    const base = new URL('../../../assets/people/', import.meta.url);
    const targetsBin = fetch(new URL('targets.bin', base)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))); // (alongside the mesh, not after it)
    targetsBin.catch(() => {}); // (handled below, if the mesh has targets)
    const [meta, bin] = await Promise.all([fetch(new URL('body.json', base)).then((r) => r.json()), fetch(new URL('body.bin', base)).then((r) => r.arrayBuffer())]);
    const n = meta.verts, t = meta.tris * 3; let o = 0;
    const pos = new Float32Array(bin, o, n * 3); o += n * 12;
    const idx = new Uint16Array(bin, o, t); o += t * 2;
    const bi = new Uint8Array(bin, o, n * 4); o += n * 4;
    const bw = new Uint8Array(bin, o, n * 4); o += n * 4;
    const eye = new Uint8Array(bin, o, n); o += n; o += (4 - (o % 4)) % 4;
    const jn = meta.jointVerts || 0, jpos = jn ? new Float32Array(bin, o, jn * 3) : null;
    const bones = meta.bones, byName = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    for (const b of bones) { b.h = V(...b.head); b.t = V(...b.tail); }
    let targets = null;
    if (meta.targets?.length) try {
      const tb = await targetsBin, per = (n + jn) * 3;
      targets = Object.fromEntries(meta.targets.map((t, k) => [t.name, { d: new Int8Array(tb, k * per, per), s: t.scale }]));
    } catch (e) { console.warn('body targets unavailable: one body shape for everyone', e); }
    BODY = { id: 'base', n, pos, idx, bi, bw, eye, bones, byName, jn, jpos, joints: meta.joints, targets };
  } catch (e) { console.warn('body mesh unavailable: seats with their controls only', e); }
  return BODY;
})();
export const body = () => BODY;

// A person: the base body morphed by MakeHuman's macro targets, the way MakeHuman mixes them. p: { anc: [african,
// asian, caucasian] (weights, summing to 1), male (0..1), age (0 young .. 1 old), muscle, weight, height (-1..1) }.
// The skeleton's joints are re-derived from the morphed joint helpers, so the bones fit the new body. Cached by its
// parameters; without targets everyone is the base body.
const people = new Map();
export function person(p) {
  if (!BODY) return null; if (!BODY.targets || !p) return BODY;
  const key = JSON.stringify(p); if (people.has(key)) return people.get(key);
  const T = BODY.targets, n = BODY.n, jn = BODY.jn, w = [], add = (name, k) => { if (k > 1e-4 && T[name]) w.push([T[name], k]); };
  const m = p.male ?? 0.5, sexes = [['male', m], ['female', 1 - m]], age = p.age ?? 0;
  ['african', 'asian', 'caucasian'].forEach((r, k) => { for (const [sx, ws] of sexes) { add(`${r}-${sx}-young`, p.anc[k] * ws * (1 - age)); add(`${r}-${sx}-old`, p.anc[k] * ws * age); } });
  for (const [sx, ws] of sexes) {
    add(`universal-${sx}-young-averagemuscle-maxweight`, ws * Math.max(0, p.weight || 0));
    add(`universal-${sx}-young-minmuscle-minweight`, ws * Math.max(0, -(p.weight || 0)));
    add(`universal-${sx}-young-maxmuscle-averageweight`, ws * Math.max(0, p.muscle || 0));
    add(`height-${sx}-maxheight`, ws * Math.max(0, p.height || 0)); add(`height-${sx}-minheight`, ws * Math.max(0, -(p.height || 0)));
  }
  const pos = new Float32Array(BODY.pos), jp = new Float32Array(BODY.jpos);
  for (const [t, k] of w) { const f = t.s * k, d = t.d; for (let i = 0; i < n * 3; i++) pos[i] += d[i] * f; for (let i = 0; i < jn * 3; i++) jp[i] += d[n * 3 + i] * f; }
  const J = {}; for (const [name, ix] of Object.entries(BODY.joints)) { const c = V(); for (const i of ix) c.add(V(jp[i * 3], jp[i * 3 + 1], jp[i * 3 + 2])); J[name] = c.multiplyScalar(1 / ix.length); }
  const bones = BODY.bones.map((b) => ({ ...b, h: J[b.hj].clone(), t: J[b.tj].clone() }));
  const out = { ...BODY, id: key, pos, bones }; people.set(key, out); return out;
}

// source bone -> rig segment
export function segmentOf(name) {
  const side = name.endsWith('.R') ? 'R' : name.endsWith('.L') ? 'L' : '';
  if (/^(root|pelvis)/.test(name) || name === 'spine05') return 'hips';
  if (/^(spine0[1-4]|clavicle|shoulder01|breast)/.test(name)) return 'spine';
  if (name === 'neck01') return 'spine';
  if (/^upperarm/.test(name)) return 'uArm' + side;
  if (/^lowerarm/.test(name)) return 'fArm' + side;
  if (/^(wrist|metacarpal|finger)/.test(name)) return 'hand' + side;
  if (/^upperleg/.test(name)) return 'thigh' + side;
  if (/^(lowerleg|foot|toe)/.test(name)) return 'shin' + side;
  return 'head'; // neck02/03, head, jaw, eyes, tongue, face muscles
}

// A frame: origin o, +Y along `dir`, +Z = -front (the rig's bones look down local -Z), as a matrix
export function frame(o, dir, front) {
  const y = dir.clone().normalize(), z = front.clone().negate(); z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize(); z.crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o);
}

// ---- the hand as parameters measured from the mesh, per side, in the hand's frame (origin at the wrist, +Y to the
// middle knuckle, +Z the back of the hand, X along the knuckle line; the rig's hand bones use the same frame) ----
//   gx, gy: where a gripped bar's axis crosses the palm (mid-knuckle line, across the distal palm crease 1.2 cm short
//           of the knuckles); palm: skin depth of the palm below the bone line there; finger: the finger's palm-side
//           flesh depth below its bone line;
//   thumb: which way along X the thumb lies (+1 / -1); G(r): the bar's centre for a bar of radius r (palm on it).
const handCache = new Map();
export function handModel(S = BODY, scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale; if (handCache.has(key)) return handCache.get(key);
  const { bones: SB, byName: N } = S, J = (n, end = 'h') => SB[N[n]][end].clone().multiplyScalar(scale), out = {};
  for (const s of ['R', 'L']) {
    const wr = J('wrist.' + s), k2 = J('finger2-1.' + s), k5 = J('finger5-1.' + s), fy = J('finger3-1.' + s).sub(wr).normalize();
    const back = new THREE.Vector3().crossVectors(k5.clone().sub(k2), fy).normalize(); if (back.y < 0) back.negate(); // (the back of the hand is up in the rest pose)
    const src = frame(wr, fy, back.clone().negate()), inv = src.clone().invert(), L = (p) => p.clone().applyMatrix4(inv);
    const kn = [2, 3, 4, 5].map((f) => L(J(`finger${f}-1.${s}`)));
    const gx = (kn[0].x + kn[3].x) / 2, gy = kn.reduce((a, p) => a + p.y, 0) / 4 - 0.012;
    const thumb = Math.sign(L(J('finger1-2.' + s)).x - gx) || 1;
    const isPalm = SB.map((b) => segmentOf(b.name) === 'hand' + s && !/^finger/.test(b.name)), f32 = N['finger3-2.' + s];
    const a = J('finger3-2.' + s), ab = J('finger3-2.' + s, 't').sub(a), abl = ab.length(); ab.normalize();
    let palm = 0, fr = 0, fn = 0; const v = V();
    for (let i = 0; i < S.n; i++) {
      let wh = 0, wf = 0;
      for (let k = 0; k < 4; k++) { const w = S.bw[i * 4 + k] / 255, bi = S.bi[i * 4 + k]; if (isPalm[bi]) wh += w; if (bi === f32) wf += w; }
      if (wh < 0.5 && wf < 0.6) continue;
      v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale);
      if (wh >= 0.5) { const l = L(v); if (Math.abs(l.y - gy) < 0.012 && Math.abs(l.x - gx) < 0.03) palm = Math.max(palm, -l.z); }
      if (wf >= 0.6) { const d = v.clone().sub(a), t = d.dot(ab); if (t > 0.2 * abl && t < 0.8 * abl) { const off = d.addScaledVector(ab, -t); if (off.dot(back) < 0) { fr = Math.max(fr, -off.dot(back)); fn = 1; } } } // (the palm-side flesh: what touches the bar)
    }
    out[s] = { src, inv, gx, gy, palm, finger: fn ? fr : 0.009, thumb, G: (r) => V(gx, gy, -(palm + r)) };
  }
  handCache.set(key, out); return out;
}

// The body's own proportions, measured from its joints (the rig takes them, so nothing is stretched): limb lengths,
// the shoulder and hip joints in the spine / hips frames, the thigh's top surface (above its bone, two thirds down)
// and the ankle's height above the sole.
const dimCache = new Map();
export function bodyDims(S = BODY, scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale; if (dimCache.has(key)) return dimCache.get(key);
  const { bones: SB, byName: N } = S, J = (n) => SB[N[n]].h.clone().multiplyScalar(scale), FRONT = V(0, 0, -1);
  const hipC = J('upperleg01.L').add(J('upperleg01.R')).multiplyScalar(0.5), neckB = J('neck01'), up = neckB.clone().sub(hipC);
  const sh = J('upperarm01.R'), el = J('lowerarm01.R'), wr = J('wrist.R'), hp = J('upperleg01.R'), kn = J('lowerleg01.R'), an = J('foot.R');
  const spine = up.length() - 0.03, shL = sh.clone().applyMatrix4(frame(hipC.clone().add(V(0, 0.03, 0)), up, FRONT).invert());
  const thF = frame(hp, kn.clone().sub(hp), FRONT).invert(), thigh = kn.distanceTo(hp), segOf = SB.map((b) => segmentOf(b.name));
  let thighTop = 0, sole = Infinity;
  for (let i = 0; i < S.n; i++) {
    const b = S.bi[i * 4], g = segOf[b]; if (g !== 'thighR' && g !== 'shinR') continue;
    const v = V(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale);
    if (g === 'thighR') { const l = v.clone().applyMatrix4(thF); if (l.y > 0.55 * thigh && l.y < 0.72 * thigh) thighTop = Math.max(thighTop, -l.z); }
    else sole = Math.min(sole, v.y);
  }
  const d = { upper: el.distanceTo(sh), fore: wr.distanceTo(el), thigh, shin: an.distanceTo(kn), spine, shoulderW: Math.abs(shL.x), shoulderUp: shL.y, shoulderZ: shL.z,
    hipW: Math.abs(hp.x - hipC.x), thighTop, ankleH: an.y - sole };
  dimCache.set(key, d); return d;
}

// A seated spine: the bend spread evenly over the four vertebra joints (spine04..spine01) about the body's side axis
// (flex, radians in all, forward), and the collarbones swung forward about the vertical (protract) as the shoulder
// blades come round when reaching. Returns per-bone source-space transforms (for the spine segment's bones) and where
// that leaves the shoulder joints and the neck, in the spine segment's frame (the rig puts its joints there).
const spineCache = new Map();
export function spinePose(DIM, flex = 0, protract = 0, S = BODY, scale = 1.07) {
  if (!S) return null; const key = [S.id, DIM.spine, flex, protract, scale].join('|'); if (spineCache.has(key)) return spineCache.get(key); if (spineCache.size > 200) spineCache.clear();
  const { bones: SB, byName: N } = S, J = (n) => SB[N[n]].h.clone().multiplyScalar(scale), FRONT = V(0, 0, -1);
  const rotAt = (P, axis, a) => new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
  const local = SB.map((b) => { // the rotation each bone itself contributes at its head
    if (/^spine0[1-4]$/.test(b.name)) return rotAt(b.h.clone().multiplyScalar(scale), V(1, 0, 0), -flex / 4);
    if (/^clavicle\./.test(b.name)) return rotAt(b.h.clone().multiplyScalar(scale), V(0, 1, 0), protract * Math.sign(b.t.x));
    return null; });
  const M = SB.map(() => null), world = (i) => { // the product down the chain (rest-pose pivots: root-most applied last)
    if (M[i]) return M[i]; const b = SB[i], par = b.parent != null && N[b.parent] != null ? world(N[b.parent]) : new THREE.Matrix4();
    return (M[i] = local[i] ? par.clone().multiply(local[i]) : par.clone()); };
  const boneM = SB.map((b, i) => (segmentOf(b.name) === 'spine' ? world(i) : null));
  const hipC = J('upperleg01.L').add(J('upperleg01.R')).multiplyScalar(0.5), up = J('neck01').sub(hipC);
  const Ls = new THREE.Matrix4().makeScale(1, DIM.spine / (up.length() - 0.03), 1).multiply(frame(hipC.clone().add(V(0, 0.03, 0)), up, FRONT).invert());
  const at = (joint, via) => J(joint).applyMatrix4(world(N[via])).applyMatrix4(Ls);
  const out = { boneM, sh: { R: at('upperarm01.R', 'shoulder01.R'), L: at('upperarm01.L', 'shoulder01.L') }, neck: at('neck01', 'neck01'), key };
  spineCache.set(key, out); return out;
}

// The arm's rest relationships (the body's own rest pose, where nothing is twisted), per side: the upper arm's
// orientation in the spine's frame (uInSpine), and the hand's turn about the forearm's axis (twist0: the angle from
// the forearm frame's X to the hand frame's X, about the forearm's Y). A posed arm's real twists are measured against
// these: the humerus turning about its own axis, and the forearm (radius over ulna) between elbow and hand.
const restCache = new Map();
export function armRest(S = BODY, scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale; if (restCache.has(key)) return restCache.get(key);
  const { bones: SB, byName: N } = S, J = (n, end = 'h') => SB[N[n]][end].clone().multiplyScalar(scale), FRONT = V(0, 0, -1), HM = handModel(S, scale);
  const hipC = J('upperleg01.L').add(J('upperleg01.R')).multiplyScalar(0.5), up = J('neck01').sub(hipC);
  const qOf = (M) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M));
  const spineQ = qOf(frame(hipC.clone().add(V(0, 0.03, 0)), up, FRONT)), out = {};
  for (const s of ['R', 'L']) {
    const sh = J('upperarm01.' + s), el = J('lowerarm01.' + s), wr = J('wrist.' + s);
    const uQ = qOf(frame(sh, el.clone().sub(sh), FRONT)), fQ = qOf(frame(el, wr.clone().sub(el), FRONT)), hQ = qOf(HM[s].src);
    const hx = V(1, 0, 0).applyQuaternion(fQ.clone().invert().multiply(hQ));
    out[s] = { uInSpine: spineQ.clone().invert().multiply(uQ), twist0: Math.atan2(-hx.z, hx.x) };
  }
  restCache.set(key, out); return out;
}

// Which part of the body a point is (the numbers kern/cloth.h knows them by: the left one of a pair is odd)
export const PARTS = ['hips', '', 'spine', '', 'head', '', 'uArmR', 'uArmL', 'fArmR', 'fArmL', 'handR', 'handL', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL'];
const P_SPINE = 2, P_HEAD = 4, P_THIGH = 12;

// The head's size, measured from the mesh: the box round the head's vertices above the jaw (more than 6 cm up the head
// bone), as { centre, radii } in the head bone's frame (origin at the neck joint, +Y up the head, -Z to the face), the
// same measure poseBody gives for helmets and hair, but from the rest mesh (the head isn't stretched or bent), so the
// posture solve can use it as an obstacle sphere without posing the whole body.
const headCache = new Map();
export function headSize(S = BODY, scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale; if (headCache.has(key)) return headCache.get(key);
  const { bones: SB, byName: N } = S, J = (n, end = 'h') => SB[N[n]][end].clone().multiplyScalar(scale), neckB = J('neck01');
  const inv = frame(neckB, J('head', 't').sub(neckB), V(0, 0, -1)).invert(), segOf = SB.map((b) => segmentOf(b.name)), hb = new THREE.Box3(), v = V();
  for (let i = 0; i < S.n; i++) {
    let wh = 0; for (let k = 0; k < 4; k++) if (segOf[S.bi[i * 4 + k]] === 'head') wh += S.bw[i * 4 + k]; if (wh < 128) continue;
    v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale).applyMatrix4(inv); if (v.y > 0.06) hb.expandByPoint(v);
  }
  const out = { centre: hb.getCenter(V()), radii: hb.getSize(V()).multiplyScalar(0.5) }; headCache.set(key, out); return out;
}

// The limbs' thickness, measured from the mesh: for the upper arm, forearm, thigh and shin (right side), over the
// middle of the bone's length (30 to 70% along) in its segment's frame (as the rig's bone: +Y along it, -Z to the front),
// the middle of the flesh's cross-section (off: [x, z], it isn't centred on the bone: the calf is behind the shin bone)
// and the furthest the skin gets from that line (r). A limb is then a capsule round the bone, offset by off (the posture
// solve keeps those capsules out of the cockpit's walls and panels).
const limbCache = new Map();
export function limbRadii(S = BODY, scale = 1.07) {
  if (!S) return null; const key = S.id + '|' + scale; if (limbCache.has(key)) return limbCache.get(key);
  const { bones: SB, byName: N } = S, J = (n) => SB[N[n]].h.clone().multiplyScalar(scale), segOf = SB.map((b) => segmentOf(b.name));
  const ends = { uArmR: ['upperarm01.R', 'lowerarm01.R'], fArmR: ['lowerarm01.R', 'wrist.R'], thighR: ['upperleg01.R', 'lowerleg01.R'], shinR: ['lowerleg01.R', 'foot.R'] };
  const out = {}, v = V();
  for (const [g, [a0, b0]] of Object.entries(ends)) {
    const a = J(a0), b = J(b0), L = a.distanceTo(b), inv = frame(a, b.clone().sub(a), V(0, 0, -1)).invert(), pts = [];
    for (let i = 0; i < S.n; i++) {
      let w = 0; for (let k = 0; k < 4; k++) if (segOf[S.bi[i * 4 + k]] === g) w += S.bw[i * 4 + k]; if (w < 160) continue;
      v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale).applyMatrix4(inv); if (v.y >= 0.3 * L && v.y <= 0.7 * L) pts.push([v.x, v.z]);
    }
    let cx = 0, cz = 0; for (const [x, z] of pts) { cx += x; cz += z; } cx /= pts.length || 1; cz /= pts.length || 1;
    let r = 0; for (const [x, z] of pts) r = Math.max(r, Math.hypot(x - cx, z - cz));
    out[g.slice(0, -1)] = { r, off: [cx, cz] };
  }
  // the foot (standing, flat): below the ankle joint, its heel and toe (z, from the ankle; -z forward), the sole's depth
  // under the ankle and half its width, for a capsule along it
  { const an = J('foot.R'); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity;
    for (let i = 0; i < S.n; i++) { if (segOf[S.bi[i * 4]] !== 'shinR') continue; v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).multiplyScalar(scale).sub(an); if (v.y > 0) continue;
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); y0 = Math.min(y0, v.y); }
    out.foot = { toe: z0, heel: z1, sole: -y0, r: (x1 - x0) / 2 }; }
  limbCache.set(key, out); return out;
}
