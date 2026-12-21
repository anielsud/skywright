// Development aid, not a game layer (#642 T1): a ground grid and axes at the flight's start, the first layer drawn by
// the render core in the real game and the parity tool's demonstration (tools/test/parity.py --layers dev.grid). It
// shows the convention every port follows (src/gfx/LAYERS.md):
//   build side   gridData(): plain arrays, no three and no core (a worker could make them)
//   New          registerLayer below: a lines mesh, one drawable, the core's test material sg_test_color (unlit
//                vertex colour x tint)
//   Classic      classic(): the same arrays as a three LineSegments named 'dev.grid' (the layer's owner name).
//                Classic never loads this file; parity.py adds it to a Classic flight to compare.
// Off in play (#642 looks rest: it showed in every New flight): made and drawn only once something shows it (Layers.show('dev.grid',
// true) from the console, parity.py --layers dev.grid), so a normal flight neither draws it nor loads the test material.
import { registerLayer, ORDER, BITS, TEST_MATERIAL_DIR } from '../layers.js';

export const ID = 'dev.grid';
const SIZE = 400, STEP = 20, AXIS = 60, LIFT = 0.3; // metres: a 400 m grid of 20 m squares, 60 m axes, just above the ground
// colours: sRGB bytes, what is on screen (the core's material writes them as given; three's side converts them)
const GRID = [40, 56, 80], MAJOR = [255, 220, 64], X = [255, 48, 48], Y = [48, 255, 48], Z = [64, 96, 255];

// where: the flight's start (its vehicle's position as the flight is made, snapped to 10 m), on the ground there
export function centreOf(F) {
  const x = Math.round(F.ac.x.x / 10) * 10, z = Math.round(F.ac.x.z / 10) * 10;
  const y = F.world.groundAt?.(x, z, 1e4)?.h ?? F.world.heightAt?.(x, z) ?? 0;
  return [x, y + LIFT, z];
}

// build side: line-list vertices in object space (the centre is the transform), sRGB colours, u16 indices
export function gridData() {
  const P = [], C = [], H = SIZE / 2, line = (a, b, col) => { P.push(...a, ...b); C.push(...col, 255, ...col, 255); };
  for (let i = -H; i <= H; i += STEP) { const col = i === 0 ? MAJOR : GRID; line([i, 0, -H], [i, 0, H], col); line([-H, 0, i], [H, 0, i], col); }
  line([0, 0.05, 0], [AXIS, 0.05, 0], X); line([0, 0, 0], [0, AXIS, 0], Y); line([0, 0.05, 0], [0, 0.05, AXIS], Z);
  const n = P.length / 3, index = new Uint16Array(n); for (let i = 0; i < n; i++) index[i] = i;
  return { positions: new Float32Array(P), colors: new Uint8Array(C), index, count: n, half: [H, AXIS / 2, H] };
}
const translate = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

registerLayer({
  id: ID, views: ['flight'], order: ORDER.ground, bits: BITS.debug, on: false,
  create(ctx) { ctx.made = null; },
  update(ctx) { if (ctx.on && !ctx.made) ctx.made = make(ctx).catch((e) => console.error('dev.grid: ' + (e?.message || e))); },
});
async function make(ctx) {
  const d = gridData(), centre = (ctx.centre = centreOf(ctx.flight));
  const material = await ctx.material('test_color', TEST_MATERIAL_DIR);
  const mi = ctx.instance(material);
  ctx.gfx.setParam(mi, 'tint', 'float4', [1, 1, 1, 1]);
  const mesh = ctx.mesh({ vertexCount: d.count, indexCount: d.count, primitive: 'lines',
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'color', type: 'u8x4', normalized: true, buffer: 1, offset: 0, stride: 4 }],
    buffers: [d.positions, d.colors], indices: d.index, aabb: { center: [0, d.half[1], 0], half: d.half } });
  ctx.drawable({ mesh, mi, transform: translate(centre) });
}

// Classic draw side (parity.py only): the same lines through three
export function classic(THREE, F) {
  const d = gridData(), g = new THREE.BufferGeometry(), lin = new Float32Array(d.colors.length / 4 * 3), c = new THREE.Color();
  for (let i = 0; i < d.count; i++) { c.setRGB(d.colors[4 * i] / 255, d.colors[4 * i + 1] / 255, d.colors[4 * i + 2] / 255, THREE.SRGBColorSpace); lin[3 * i] = c.r; lin[3 * i + 1] = c.g; lin[3 * i + 2] = c.b; }
  g.setAttribute('position', new THREE.BufferAttribute(d.positions, 3)); g.setAttribute('color', new THREE.BufferAttribute(lin, 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1));
  const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
  o.name = ID; o.position.set(...centreOf(F)); o.frustumCulled = false;
  return o;
}
