// The far forest canopy (#513): a real place's forests drawn past the reach of the trees' own pictures (flora.js), to the edge of its data square,
// from a baked file (tools/realworld/canopy.py: canopy.bin.gz). Asked for and opened by kern/placeTrees.h; which blocks are drawn, their meshes and their drawing are C++
// (kern/canopy.h), handed on by gfx/layers/flora.js. Settings > Whole city to the horizon (CANOPY_ON, with the far city's FAR_ON) turns it off:
// Flora's trees then reach as far as they did before.
import { Place } from './place.js';
import { noWorld } from './worldK.js';

// Settings > Whole city and forests to the horizon (main.js sets it with farCity.js FAR_ON): off, none drawn, Flora's trees as far as before
export const CANOPY_ON = { on: true };

export class FarCanopy {
  // world: its group to draw in; p: where it lies (made of its file by kern/placeTrees.h canopyOf), this one's from here on; startR: how far off it begins (m)
  constructor(world, p, startR) { this.startR = startR; this.off = this.held = this.gone = false; /* (off: this one hidden, whatever the setting: a test's A/B) */ this.E = noWorld().E; this.group = new Place('canopy'); world.group.add(this.group); this.p = p; }
  get on() { return CANOPY_ON.on && !this.off; }
  // its layer (gfx/layers/flora.js) draws it from here on; and has let it go
  hold() { this.held = true; }
  let() { this.held = false; if (this.gone) this.dispose(); }
  dispose() { this.group.removeFromParent(); this.gone = true; if (this.p && !this.held) { this.E.cnFree(this.p); this.p = 0; } }
}
