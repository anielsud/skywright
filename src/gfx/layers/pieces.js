// Whether what is drawn is cut into cull pieces, each with its box (#642 cull2: DRAW_PARTS with cull, gfx/core/drawbox.inl partsCullFrame)
/* (every #642 cull2 switch's start: off with the page global __skyCull2 = false, which a tool sets before the game loads
   (tools/gfx/vertcount.py --off: the same build counted without them, on any place)) */
export const CULL2 = { on: globalThis.__skyCull2 !== false };
