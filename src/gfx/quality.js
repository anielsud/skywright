// New mode's quality features above Low (#642 Medium), each a run-time switch of the core, wired to the tier here.
// Future dynamic quality (#584) flips the switches (Layers.setShadows) instead of restarting; a tier only sets where
// each starts and its settings. Low has none of them: no light, no shadow pass, no `_sh` program, no warm entry.
//
//   shadows  the sun's shadow map (gfx/core/shadows.inl, stock Filament): one cascade round the camera, as Classic's
//            Medium has one 1024 map +-60 m round the camera's focus (world.js). Receivers: the ground's and the
//            streets' outputs drawn as their `_sh` twins (gfx/materials materials.json "shadowOf"; CONVENTIONS.md
//            "Shadows above Low"); casters: the layers in CASTERS (what Classic's Medium casts: the player's vehicle
//            and crew, the near trees), the rest neither (Classic's Medium buildings cast nothing either).
export const SHADOWS = {
  low: null,
  medium: { mapSize: 1024, cascades: 1, far: 160, constantBias: 0.002, normalBias: 1.5 },
  high: { mapSize: 2048, cascades: 2, far: 600, constantBias: 0.002, normalBias: 1.5, splits: [0.15, 0, 0] },
  ultra: { mapSize: 2048, cascades: 4, far: 2000, constantBias: 0.002, normalBias: 1.5 },
};
/* (the layers whose drawables cast, all of them; flora casts its near models only: it says so per drawable) */
export const CASTERS = new Set(['F.ac.root', 'F.ac.crew']);
/* the run-time state (a developer or a future quality governor may flip it; the tier's table says what it starts as) */
export const QUALITY = { shadows: true };
export const shadowCfg = (tier) => (tier && SHADOWS[tier]) || null;
