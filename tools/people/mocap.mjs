#!/usr/bin/env node
// Gait clips from motion capture (#625): a walk and a run from the CMU Graphics Lab Motion Capture Database
// (mocap.cs.cmu.edu: free for any use; acknowledgement in README / main.js), turned into what the crew rig's standing
// mode plays (crew.js Rig.standFrame): one stride of each, as the directions of the body's segments.
//
//   node tools/people/mocap.mjs            downloads the clips (into .cache/mocap, once) and writes assets/people/gait.json
//   node tools/people/mocap.mjs --report   also prints each clip's strides, speed and the chosen stride
//
// Each clip: the ASF skeleton and AMC frames (120 a second) read and posed (forward kinematics, as the ASF/AMC spec:
// a bone's world rotation = parent's * C * dof rotation * C^-1, C from its axis; its end = start + rotation * its rest
// direction * length). One whole stride is cut from the steady middle of the clip (from the right ankle's farthest
// forward to the next), turned so the walk goes along -Z (the rig's forward), the forward progress taken out (it
// becomes the walker's own motion), and resampled to N frames that loop. What's kept per frame, in the body's frame
// (+X right, +Y up, -Z forward), all unit vectors except the hips:
//   hips   the pelvis centre: x, z its sway and to-and-fro (the steady progress removed), y its height over the floor (the
//          lowest the feet reach in the stride), in leg lengths
//   hipAx  left hip joint -> right hip joint (the pelvis's turn and tilt); shAx: left shoulder -> right shoulder
//   spine  pelvis centre -> base of the neck; head: base of the neck -> top of the head
//   thigh, shin, foot (ankle -> ball of the foot), uArm, fArm   per side (R, L)
// and per clip: stride (whole-stride length in leg lengths) and speed (leg lengths a second) as captured.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../vendor/three.module.min.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), CACHE = REPO + '.cache/mocap/', OUT = REPO + 'assets/people/gait.json';
// [name, subject, trial, which stride (0 = the middle one; ±k: k strides later / earlier)]
const CLIPS = [['walk', '07', '01', 0], ['run', '09', '01', 0]];
const N = 40; // frames a stride
const report = process.argv.includes('--report');

async function fetchOnce(sub, file) {
  const p = CACHE + file; if (existsSync(p)) return readFileSync(p, 'utf8');
  mkdirSync(CACHE, { recursive: true });
  const r = await fetch(`http://mocap.cs.cmu.edu/subjects/${sub}/${file}`); if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const t = await r.text(); writeFileSync(p, t); return t;
}
const D2R = Math.PI / 180;
const eul = (x, y, z) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x * D2R, y * D2R, z * D2R, 'ZYX')); // (static xyz: Rz Ry Rx)

function parseASF(txt) {
  const bones = {}, order = []; let cur = null, sec = '', hier = false;
  for (const raw of txt.split('\n')) {
    const l = raw.trim(); if (!l || l.startsWith('#')) continue;
    if (l.startsWith(':')) { sec = l.split(/\s+/)[0]; hier = sec === ':hierarchy'; continue; }
    if (sec === ':bonedata') {
      const w = l.split(/\s+/);
      if (w[0] === 'begin') cur = { dof: [] };
      else if (w[0] === 'end') { bones[cur.name] = cur; order.push(cur.name); cur = null; }
      else if (w[0] === 'name') cur.name = w[1];
      else if (w[0] === 'direction') cur.dir = new THREE.Vector3(+w[1], +w[2], +w[3]);
      else if (w[0] === 'length') cur.len = +w[1];
      else if (w[0] === 'axis') { cur.C = eul(+w[1], +w[2], +w[3]); cur.Ci = cur.C.clone().invert(); }
      else if (w[0] === 'dof') cur.dof = w.slice(1);
    } else if (hier && !l.startsWith('begin') && !l.startsWith('end')) { const [p, ...kids] = l.split(/\s+/); for (const k of kids) (bones[k] ||= {}).parent = p; }
  }
  for (const n of order) bones[n].parent = bones[n].parent; // (filled from :hierarchy, which follows :bonedata)
  return { bones, order };
}
// hierarchy comes after bonedata: parse twice is simplest
function parseASF2(txt) { const a = parseASF(txt); const h = parseASF(txt); for (const n of a.order) a.bones[n].parent = h.bones[n].parent; return a; }

function parseAMC(txt) {
  const frames = []; let f = null;
  for (const raw of txt.split('\n')) {
    const l = raw.trim(); if (!l || l.startsWith('#') || l.startsWith(':')) continue;
    if (/^\d+$/.test(l)) { f = {}; frames.push(f); continue; }
    const w = l.split(/\s+/); f[w[0]] = w.slice(1).map(Number);
  }
  return frames;
}
// world joint positions for one frame: { name: end point }, and 'root'
function pose(S, fr) {
  const P = {}, R = {}, r = fr.root;
  P.root = new THREE.Vector3(r[0], r[1], r[2]); R.root = eul(r[3], r[4], r[5]);
  const done = new Set(['root']);
  const go = (n) => {
    if (done.has(n)) return; const b = S.bones[n]; go(b.parent);
    const v = fr[n] || [], d = { rx: 0, ry: 0, rz: 0 }; b.dof.forEach((k, i) => (d[k] = v[i] || 0));
    const M = R[b.parent].clone().multiply(b.C).multiply(eul(d.rx, d.ry, d.rz)).multiply(b.Ci);
    R[n] = M; P[n] = P[b.parent].clone().add(b.dir.clone().transformDirection(M).multiplyScalar(b.len)); done.add(n);
  };
  for (const n of S.order) go(n);
  return P;
}

const DIRS = ['hipAx', 'shAx', 'spine', 'head', 'thighR', 'shinR', 'footR', 'uArmR', 'fArmR', 'thighL', 'shinL', 'footL', 'uArmL', 'fArmL'];
function segments(P) {
  const d = (a, b) => b.clone().sub(a).normalize();
  const hipR = P.rhipjoint, hipL = P.lhipjoint, mid = hipR.clone().add(hipL).multiplyScalar(0.5);
  return { mid, ankR: P.rtibia, ankL: P.ltibia, low: Math.min(P.rfoot.y, P.lfoot.y, P.rtoes.y, P.ltoes.y, P.rtibia.y, P.ltibia.y),
    hipAx: d(hipL, hipR), shAx: d(P.lclavicle, P.rclavicle), spine: d(mid, P.thorax), head: d(P.thorax, P.head),
    thighR: d(hipR, P.rfemur), shinR: d(P.rfemur, P.rtibia), footR: d(P.rtibia, P.rfoot), uArmR: d(P.rclavicle, P.rhumerus), fArmR: d(P.rhumerus, P.rradius),
    thighL: d(hipL, P.lfemur), shinL: d(P.lfemur, P.ltibia), footL: d(P.ltibia, P.lfoot), uArmL: d(P.lclavicle, P.lhumerus), fArmL: d(P.lhumerus, P.lradius) };
}

async function clip([name, sub, trial, pick]) {
  const S = parseASF2(await fetchOnce(sub, `${sub}.asf`)), F = parseAMC(await fetchOnce(sub, `${sub}_${trial}.amc`));
  const segs = F.map((fr) => segments(pose(S, fr)));
  const legLen = S.bones.rfemur.len + S.bones.rtibia.len;
  // the walking direction (over the whole clip), level
  const fwd = segs.at(-1).mid.clone().sub(segs[0].mid).setY(0).normalize();
  // strides: the right ankle at its farthest forward of the pelvis (just before it lands)
  const ahead = segs.map((s) => s.ankR.clone().sub(s.mid).dot(fwd)), peaks = [];
  for (let i = 3; i < ahead.length - 3; i++) if (ahead[i] >= Math.max(...ahead.slice(i - 3, i + 4)) && ahead[i] > 0) { if (!peaks.length || i - peaks.at(-1) > 20) peaks.push(i); }
  if (peaks.length < 2) throw new Error(`${name}: fewer than two strides found`);
  const k = Math.max(0, Math.min(peaks.length - 2, Math.floor((peaks.length - 2) / 2) + pick)), i0 = peaks[k], i1 = peaks[k + 1];
  // turn the walking direction to -Z: a rotation about +Y
  const yaw = Math.atan2(-fwd.x, -fwd.z), Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const turn = (v) => v.clone().applyQuaternion(Q);
  const ground = Math.min(...segs.slice(i0, i1 + 1).map((s2) => s2.low)); // (the lowest the feet go in the stride: the floor)
  const span = segs[i1].mid.clone().sub(segs[i0].mid).setY(0).length(), secs = (i1 - i0) / 120;
  const frames = [];
  for (let j = 0; j < N; j++) {
    const t = i0 + (j / N) * (i1 - i0), a = Math.floor(t), u = t - a, A = segs[a], B = segs[Math.min(a + 1, segs.length - 1)];
    const lerpV = (k2) => A[k2].clone().lerp(B[k2], u);
    const out = {};
    for (const k2 of DIRS) out[k2] = turn(lerpV(k2)).normalize();
    // the pelvis's to-and-fro about the steady progress (leg lengths)
    const base = segs[i0].mid.clone().lerp(segs[i1].mid, j / N), m = turn(lerpV('mid').sub(base));
    out.hips = new THREE.Vector3(m.x / legLen, (lerpV('mid').y - ground) / legLen, m.z / legLen); // (y: the hip joints' height over the ground)
    frames.push(out);
  }
  // close the loop: ease the last quarter towards the first frame (the stride's end and start differ a little)
  for (let j = Math.floor(N * 0.75); j < N; j++) {
    const w = (j - N * 0.75) / (N * 0.25), e = w * w * (3 - 2 * w) * ((j + 1) / N >= 1 ? 1 : 0.5 + 0.5 * w);
    for (const k2 of DIRS) frames[j][k2].lerp(frames[0][k2], e * 0.5).normalize();
  }
  const right = frames[0].hipAx.x;
  if (report) console.log(`${name} (${sub}_${trial}): ${F.length} frames, strides at ${peaks.join(', ')}; using ${i0}-${i1}: ${secs.toFixed(2)} s, ${(span / legLen).toFixed(2)} leg lengths, ${(span / legLen / secs).toFixed(2)} leg lengths/s; hip axis x ${right.toFixed(2)} (should be > 0: right is +X)`);
  if (right < 0.5) throw new Error(`${name}: the right hip isn't on +X (${right.toFixed(2)}): check the turn`);
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  return { name, source: `CMU mocap subject ${sub}, trial ${trial}`, stride: r4(span / legLen), speed: r4(span / legLen / secs),
    frames: frames.map((f) => Object.fromEntries(Object.entries(f).map(([k2, v]) => [k2, [r4(v.x), r4(v.y), r4(v.z)]]))) };
}

const clips = {};
for (const c of CLIPS) clips[c[0]] = await clip(c);
writeFileSync(OUT, JSON.stringify({ about: 'Gait clips for the crew rig standing (crew.js). Motion capture from the CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu (created with funding from NSF EIA-0196217). Made by tools/people/mocap.mjs.', n: N, clips }) + '\n');
console.log(`wrote ${OUT.replace(REPO, '')}: ${Object.keys(clips).join(', ')}`);
