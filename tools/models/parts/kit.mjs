// What the builders share.
// Cosmetic meshes (lights, decals) are skipped by partInfo so they never change hull points or mass centre.
export const cosmetic = (m) => { m.userData.cosmetic = true; m.castShadow = false; return m; };
