// What a vehicle that can't stand by itself is shown on: a launcher on its launch stand (made here), a motorbike on a bike stand, a boat on its trailer.
import * as THREE from 'three';
import { analyze } from '../../../../src/design.js';
import { M } from '../../../../src/materials.js';
import { Bag, bar } from '../../../../src/partDetail.js';
import { bikeStand } from './bikeStand.js';
import { boatTrailer } from './boatTrailer.js';

const ringOut = (Rf) => Rf * 1.12 + 0.15, towerAt = (Rf) => { const tw = 0.6 + Rf * 0.25, off = (ringOut(Rf) + tw * 0.5 + 0.6) * Math.SQRT1_2; return { tw, tx: off, tz: -off }; };
// What the launch stand is sized by, measured from the vehicle standing nose up: its middle (c), the footprint of its lower
// third (Rf), its lowest and highest points (y0, y1), where it rests (yRest) and how far the swing arm reaches from the tower to its skin
export function standFit(built) { return built.stood(); }

// A vertical launcher (a rocket with no main wing: analyze().vertical) is shown standing on its tail, the way it
// launches, on a launch stand sized from the vehicle itself: a deck ring it rests on by its lowest points outside the
// ring's hole (fins, a skirt), with nozzles and anything narrower hanging down into the hole over a flame deflector;
// splayed, braced legs; and a lattice service tower with a swing arm beside it. root: the group it stands in, turned as it
// needs; opts.built: the vehicle there. Returns null for anything else, else { stand, y, info }: the stand (world space: add it to the scene) and the
// height to set root.position.y to. The flight's launch pad (launchpad.js) stands the same stand on its pad: opts.floor
// drops the flame deflector's foot into its flame trench, stand.userData.arm is the swing arm (a group pivoting at the
// tower, so it can swing away at ignition) and info gives the shapes it collides with (deck ring, tower).
// opts.fit: the vehicle's measurements when they're known (standFit: the pad's stock Rocket, launchpad.js), built then not looked at.
export function uprightStage(design, root, stats = analyze(design), { floor = 0, fit = null, built = null } = {}) {
  root.rotation.set(0, 0, 0); root.position.set(0, 0, 0);
  if (!stats.vertical || !design.parts.length) { root.updateMatrixWorld(true); return stats.bike ? bikeStand(design, root, built) : stats.boat ? boatTrailer(design) : null; } // a motorbike stands on a stand, a boat sits on its trailer
  root.rotation.x = Math.PI / 2; root.updateMatrixWorld(true); // nose up
  const S = fit || standFit(built); if (!S) return null;
  const { c, Rf, yRest, y0, y1, reach } = S, rIn = Rf * 0.55;
  const hang = yRest - y0, t = 0.1 + 0.03 * Rf, H = Math.max(0.7, hang + 0.35) + t, rOut = ringOut(Rf);
  const stand = new THREE.Group(), b = new Bag(), deck = M.paint(0x5d6168, 'metal'), red = M.paint(0xb8321f, 'gloss'), soot = M.paint(0x2a2622, 'matte'), steel = M.steel();
  const V3 = (x, y, z) => new THREE.Vector3(c.x + x, y, c.z + z), rl = (rIn + rOut) / 2, lw = 0.08 + Rf * 0.05;
  const ring = new THREE.LatheGeometry([new THREE.Vector2(rIn, -t), new THREE.Vector2(rOut, -t), new THREE.Vector2(rOut, 0), new THREE.Vector2(rIn, 0), new THREE.Vector2(rIn, -t)], 40);
  ring.translate(c.x, H, c.z); b.add(ring, deck);
  const rim = new THREE.TorusGeometry(rIn, 0.03 + Rf * 0.01, 6, 40); rim.rotateX(Math.PI / 2); rim.translate(c.x, H, c.z); b.add(rim, M.paint(0xf2b705, 'gloss'));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), a2 = a + Math.PI / 2;
    const top = V3(ca * rl, H - t, sa * rl), foot = V3(ca * (rl + H * 0.25), 0, sa * (rl + H * 0.25));
    b.add(bar(top, foot, lw, lw), red);
    const pad = new THREE.BoxGeometry(lw * 2.2, 0.04, lw * 2.2); pad.translate(foot.x, 0.02, foot.z); b.add(pad, steel);
    const nt = V3(Math.cos(a2) * rl, H - t, Math.sin(a2) * rl), nf = V3(Math.cos(a2) * (rl + H * 0.25), 0, Math.sin(a2) * (rl + H * 0.25));
    b.add(bar(top.clone().lerp(foot, 0.15), nf.clone().lerp(nt, 0.85), lw * 0.5, lw * 0.5, true, 6), red); // X braces between neighbouring legs
    b.add(bar(foot.clone().lerp(top, 0.15), nt.clone().lerp(nf, 0.85), lw * 0.5, lw * 0.5, true, 6), red);
    const cl = new THREE.BoxGeometry(0.12 + Rf * 0.04, 0.1 + Rf * 0.04, 0.12 + Rf * 0.04); cl.translate(c.x + ca * (rIn + 0.1), H + 0.05, c.z + sa * (rIn + 0.1)); b.add(cl, steel); // hold-down clamps
  }
  const dh = Math.min(H - t, rIn) * 0.8, defl = new THREE.ConeGeometry(rIn * 0.95, dh - floor, 24); defl.translate(c.x, (dh + floor) / 2, c.z); b.add(defl, soot); // flame deflector
  // service tower (to one side of both the hangar view and the picture view): four posts, a cross-braced lattice every
  // ~1.5 m, a swing arm out to the vehicle two thirds of the way up
  const { tw, tx, tz } = towerAt(Rf), pr = 0.035 + Rf * 0.01, top = H + (y1 - yRest) * 0.8;
  const P = (i, y) => V3(tx + (i & 1 ? tw : -tw) / 2, y, tz + (i & 2 ? tw : -tw) / 2), order = [0, 1, 3, 2];
  for (let i = 0; i < 4; i++) b.add(bar(P(i, 0), P(i, top), pr * 2, pr * 2), red);
  const lv = Math.max(2, Math.round(top / 1.5));
  for (let k = 0; k <= lv; k++) for (let s = 0; s < 4; s++) {
    const y0 = (k / lv) * top, y1 = ((k + 1) / lv) * top, i = order[s], j = order[(s + 1) % 4];
    b.add(bar(P(i, y0), P(j, y0), pr * 1.4, pr * 1.4, true, 5), red);
    if (k < lv) b.add(bar(P(i, y0), P(j, y1), pr, pr, true, 5), red);
  }
  // swing arm: from the tower towards the vehicle's axis, stopping at its skin
  const ya = H + (y1 - yRest) * 0.62, from = V3(tx, ya, tz), dirA = new THREE.Vector3(-tx, 0, -tz).normalize();
  const end = from.clone().addScaledVector(dirA, Math.max(0.2, reach)), pivot = V3(tx, 0, tz), arm = new THREE.Group(), ab = new Bag();
  ab.add(bar(from, end, tw * 0.35, tw * 0.25).translate(-pivot.x, 0, -pivot.z), red); ab.add(bar(from.clone().setY(ya + tw * 0.25), end.clone().setY(ya + tw * 0.25), pr, pr, true, 5).translate(-pivot.x, 0, -pivot.z), steel);
  arm.position.copy(pivot); ab.to(arm); stand.add(arm); stand.userData.arm = arm;
  b.to(stand); stand.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const info = { c: new THREE.Vector2(c.x, c.z), H, rIn, rOut, legR: rl + H * 0.25, tower: { x: c.x + tx, z: c.z + tz, w: tw, top } };
  return { stand, y: H - yRest, info };
}
