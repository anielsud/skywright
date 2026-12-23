// Anisotropic filtering at Low (#480). Ground, roads and facades are seen at a slant from the air, where 8x anisotropic
// filtering takes up to 8 trilinear lookups per texture read; on a tablet's GPU the ground is texture-bound (5 reads a
// pixel). The render core's layers cap their samplers at this there. Far ground a little blurrier at a slant.
export const LOW_ANISO = 2;
