// Where a flight's things are kept (#642). A Place is a list of things standing in world coordinates, shown or not as one:
// it has no position of its own. The World is one, and so are its towns, roads, layout, tiles... A thing's world matrix is
// made once, as it is added; nothing walks a Place to make them again. What moves after that is added with addMoving, and
// only those are done each frame (update).
// The things themselves are still three.js meshes: a Place answers as their parent (parent.visible, removeFromParent,
// matrixWorld), and sits in another Place's list.
import { Matrix4, Layers } from 'three';
const HERE = Object.freeze(new Matrix4()), ALL = Object.freeze(new Layers());

export class Place {
  constructor(name = '') { this.name = name; this.visible = true; this.high = false; this.parent = null; this.children = []; this.moving = new Set(); this.userData = {}; this.onAdd = this.onRemove = null; }
  add(...things) {
    for (const o of things) {
      if (o.parent) o.parent.remove(o);
      o.parent = this; this.children.push(o); if (o.isPlace) { if (o.moving.size) this.stir(o); } else o.updateMatrixWorld(true); this.onAdd?.(o);
    }
    return this;
  }
  addMoving(...things) { this.add(...things); for (const o of things) this.stir(o); return this; }
  stir(o) { this.moving.add(o); this.parent?.stir(this); } // (o, a thing or a Place with some in it, moves)
  remove(...things) {
    for (const o of things) { const i = this.children.indexOf(o); if (i < 0) continue; this.children.splice(i, 1); this.moving.delete(o); o.parent = null; this.onRemove?.(o); }
    return this;
  }
  removeFromParent() { this.parent?.remove(this); return this; }
  clear() { return this.remove(...this.children); }
  traverse(f) { f(this); for (const o of this.children) o.traverse(f); }
  find(name) { return this.children.find((o) => o.name === name); }
  // the frame's: the matrices of what moves, here and in the Places under it
  update() { for (const o of this.moving) if (o.isPlace) o.update(); else o.updateMatrixWorld(); }
  updateMatrixWorld() {} updateWorldMatrix() {} updateMatrix() {}
}
Object.assign(Place.prototype, { isPlace: true, matrixWorld: HERE, matrix: HERE, layers: ALL, raycast() {} });

// What a frame draws: a flight's (the World's Place and the flight's own things: vehicles, traffic, debris, the mission,
// which all move), the hangar's or the wind tunnel's. With the fog, and how dark it is (userData.nightK, environmentIntensity) for the lamps and lit windows.
export class Stage extends Place {
  constructor() { super('stage'); this.fog = null; this.background = null; this.environmentIntensity = 1; }
  update() { for (const o of this.children) if (o.isPlace) o.update(); else o.updateMatrixWorld(); }
}

// a thing or a Place drawn at all: it and everything it is in shown (high: a Place not drawn now, seen from high up:
// World.highHide)
export const shown = (o) => { for (; o; o = o.parent) if (!o.visible || o.high) return false; return true; };
