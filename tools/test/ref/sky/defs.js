// The layers of this folder: the sky, clouds, water and weather as JavaScript drew them, before kern/skies.h and kern/waters.h did, for tools/test/airdraw.js to run
// beside the C++. As they were but for where their things come from: DEFS here (not the page's layers), the air's numbers from ../air.js, the World's old
// objects from world.js here.
export { ORDER, BITS } from '../../../../src/gfx/layers.js';
export const DEFS = new Map();
export const registerLayer = (def) => { DEFS.set(def.id, { life: 'flight', bits: 1, ...def }); };
