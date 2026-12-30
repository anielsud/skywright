/* wood_far.glsl: past `full`, where all the trees are drawn, fewer and fewer are: at D a share of (D / full) ^ (-16 / 3) (kern/grove.h falls). Those that stay stand for the others: wider,
   and a little taller, by as much as the wood would be thinner, so that it covers as much from afar (to WOOD_WIDE: more, and a tree on its own looks wrong) */
const float WOOD_WIDE = 2.1, WOOD_TALL = 0.4;
vec2 woodFar(highp float D, highp float full) { float w = clamp(pow(max(D / full, 1.0), 2.6667), 1.0, WOOD_WIDE); return vec2(w, 1.0 + (w - 1.0) * WOOD_TALL); }
