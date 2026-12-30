// What each button and stick of a game controller does: the layout everybody starts with (an Xbox controller's), the player's own changes to it, kept for each controller, and the controllers there are.
// What is done with them is the game's (kern/controls.h Does, padIs); choosing them is Settings' (page/padPage.js).
export const HALF = 101, WHOLE = 201, AXES = 10, BUTTONS = 20; // (what does a thing: 1 + a button; HALF + 2 * an axis, + 1 for its other way; WHOLE + the same: from one end to the other, as some triggers are; 0: nothing)
const stick = (axis, less) => HALF + 2 * axis + (less ? 1 : 0), button = (n) => n + 1;
// in kern/controls.h Does' order: its name here, what the player reads, what does it to begin with
export const DOES = [
  ['left', 'Steer or roll left', stick(0, true)], ['right', 'Steer or roll right', stick(0)], ['ahead', 'Nose down, walk ahead', stick(1, true)], ['back', 'Nose up, walk back', stick(1)],
  ['seeLeft', 'Look left', stick(2, true)], ['seeRight', 'Look right', stick(2)], ['seeUp', 'Look up', stick(3, true)], ['seeDown', 'Look down', stick(3)],
  ['yawLeft', 'Rudder left', button(4)], ['yawRight', 'Rudder right', button(5)], ['more', 'Gas, more power', button(7)], ['less', 'Brake and reverse, less power', button(6)],
  ['stop', 'Brakes, handbrake', button(0)], ['run', 'Run', button(10)], ['jump', 'Jump', button(0)], ['gear', 'Landing gear', button(1)], ['flaps', 'Flaps', button(13)], ['smoke', 'Smoke', button(2)],
  ['camera', 'Change camera', button(8)], ['lights', 'Lights', button(12)], ['exit', 'Get in or out', button(3)], ['repair', 'Repair', button(2)], ['map', 'Map', button(14)], ['hud', 'Hide the instruments', button(15)],
  ['pause', 'Pause', button(9)], ['straight', 'Look straight ahead', button(11)],
];
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Xbox button'], STICKS = ['Left stick', 'Right stick'];
// what the player reads for one: by an Xbox controller's names if the browser knows this one's layout, by number if not
export function named(by, known = true) {
  if (!by) return 'nothing'; if (by < HALF) return (known && XBOX[by - 1]) || `Button ${by}`;
  const whole = by >= WHOLE, k = by - (whole ? WHOLE : HALF), axis = k >> 1, less = k & 1; if (whole) return `Trigger ${axis + 1}`;
  return known && axis < 4 ? `${STICKS[axis >> 1]} ${axis & 1 ? (less ? 'up' : 'down') : less ? 'left' : 'right'}` : `Stick ${axis + 1} ${less ? '−' : '+'}`;
}
const start = () => ({ by: {}, dead: 0.12, over: false });
// a controller's own changes, out of the settings (settings.pads, by the name the browser gives it)
export const layoutOf = (settings, id) => { const q = settings?.pads?.[id]; return { ...start(), ...q, by: { ...q?.by } }; };
export const table = (layout) => DOES.map(([name, , first]) => (Number.isInteger(layout.by[name]) ? layout.by[name] : first));
// a controller as it is now, in the game's order: its axes, then its buttons
export const readPad = (g) => [...Array.from({ length: AXES }, (_, i) => g.axes[i] || 0), ...Array.from({ length: BUTTONS }, (_, i) => { const b = g.buttons[i]; return b ? b.value || (b.pressed ? 1 : 0) : 0; })];
// which one the player has just pressed or pushed, `rest` being the controller when nothing was: null if none yet
export function chosen(rest, now) {
  for (let i = 0; i < BUTTONS; i++) if (now[AXES + i] > 0.6 && rest[AXES + i] < 0.3) return button(i);
  let best = null, far = 0.6;
  for (let i = 0; i < AXES; i++) { const d = now[i] - rest[i]; if (Math.abs(d) <= far) continue; far = Math.abs(d); best = (Math.abs(rest[i]) > 0.7 ? WHOLE : HALF) + 2 * i + (d < 0 ? 1 : 0); }
  return best;
}

// The controllers there are. The browser says so only after a first press on one (gamepadconnected), so until then there is nothing to ask for: asking costs every frame (#469)
export class Pads {
  constructor() { this.count = 0; this.now = null; this.was = new Map(); this.moved = new Map(); }
  listen(w) { w.addEventListener('gamepadconnected', () => this.count++); w.addEventListener('gamepaddisconnected', (e) => { this.count = Math.max(0, this.count - 1); this.was.delete(e?.gamepad?.index); this.moved.delete(e?.gamepad?.index); }); }
  // the one in use: the last that anything was pressed or pushed on. -> { id, known, v } or null
  read() {
    if (!this.count || typeof navigator === 'undefined' || !navigator.getGamepads) return (this.now = null); let mine = null, first = null;
    for (const g of navigator.getGamepads()) {
      if (!g) continue; const at = g.index ?? 0, v = readPad(g), was = this.was.get(at), q = { at, id: g.id || 'controller', known: g.mapping === 'standard', v }; this.was.set(at, v); first ??= q;
      const moved = this.moved.get(at) ?? 0; let m = moved; for (let i = 0; i < AXES; i++) if (v[i]) m |= 1 << i; this.moved.set(at, m); q.moved = m;
      if (at === this.now?.at) mine = mine?.fresh ? mine : q; if (at !== this.now?.at && was && v.some((x, i) => Math.abs(x - was[i]) > 0.3)) mine = { ...q, fresh: true };
    }
    return (this.now = mine ?? first);
  }
}
export const pads = new Pads(); if (typeof window !== 'undefined') pads.listen(window);
// what the game is told of it: a trigger that is an axis says 0, its middle, until it is first touched: it is let go till then
export const told = (q, by) => { const v = q.v.slice(); for (const b of by) if (b >= WHOLE && !(q.moved >> ((b - WHOLE) >> 1) & 1)) v[(b - WHOLE) >> 1] = (b - WHOLE) & 1 ? 1 : -1; return v; };
