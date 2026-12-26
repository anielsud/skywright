// The way over in the browser: the game is in this very page (kern/border.h), so a crossing takes the page's block in, runs the game's frame, and has that frame's packet, where it lies.
import { noWorld } from './worldK.js';

export let here = null; // (the last made: the game's side of the page writes its sections into this one, { E, p, shelf })

// shelf: what the game lends the page to read where it lies, by name (link.borrow): { sheet: () => ImageData }
// frame: the game's own, between what the page sent and what goes back (or the shelf's: runK.js hook, put there once there's a game); clock: the game's, s; ms: the real one
export function linkWasm({ E = noWorld().E, frame = null, clock = () => performance.now() / 1000, ms = () => performance.now() } = {}) {
  const p = E.borderNew() >>> 0, room = E.borderAt(p, 0) >>> 0, packet = E.borderAt(p, 1) >>> 0, shelf = {};
  here = { E, p, shelf };
  return { how: 'here', E, p, shelf, borrow: (name) => shelf[name]?.() ?? null, cross(b) {
    if (b) { new Uint8Array(E.memory.buffer, room, b.length).set(b); E.borderTakes(p, b.length); } E.borderIn(p); E.borderHear(p); (frame || shelf.frame)?.(); E.borderOut(p, clock(), ms());
    return b ? new Uint8Array(E.memory.buffer, packet, E.borderGives(p)) : null;
  } };
}
