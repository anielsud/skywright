// Where the C++ that writes the renderer's records (kern/pen.h) gets the numbers of what it makes: from the renderer the page has now, in blocks
// (gfx/gfx.js reserveIds), so that both can make things. core: which renderer it is: a new one's numbers start again. Without one (Node): counted here.
const TYPE = ['mesh', 'texture', 'mi', 'drawable', 'instances', 'target', 'view', 'skin', 'material'];
let gfx = null; const at = TYPE.map(() => 1);
export const IDS = { core: 0, take: (kind, n) => { if (gfx) return gfx.reserveIds(TYPE[kind], n); const a = at[kind]; at[kind] += n; return a; } };
export const idsFrom = (g) => { gfx = g; IDS.core++; };
