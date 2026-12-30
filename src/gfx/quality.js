// New mode's quality features above Low (#642 Medium), each a run-time switch of the core, wired to the tier here.
// Future dynamic quality (#584) flips the switches (Layers.setShadows) instead of restarting; a tier only sets where
// each starts and its settings. Low has none of them: no light, no shadow pass, no `_sh` program, no warm entry.
//
//   shadows  the sun's shadow map (gfx/core/shadows.inl, stock Filament): one cascade round the camera, as Classic's
//            Medium has one 1024 map +-60 m round the camera's focus (world.js). Receivers: the ground's and the
//            streets' outputs drawn as their `_sh` twins (gfx/materials materials.json "shadowOf"; CONVENTIONS.md
//            "Shadows above Low"); casters: the layers in CASTERS (what Classic's Medium casts: the player's vehicle
//            and crew, the near trees), the rest neither (Classic's Medium buildings cast nothing either).
const FILL_KEEP = 0.5, NEAR_HINT = 20;
export const SHADOWS = {
  low: null,
  medium: null, /* (#642 tiers: playable on the tablet, where the cheapest shadow map cost 25-40 ms a frame, dmxy5bpg2) */
  high: { mapSize: 2048, cascades: 2, far: 600, constantBias: 0.002, normalBias: 1.5, splits: [0.15, 0, 0], fillKeep: FILL_KEEP, nearHint: NEAR_HINT },
  ultra: { mapSize: 2048, cascades: 3, far: 2000, constantBias: 0.002, normalBias: 1.5, fillKeep: FILL_KEEP, nearHint: NEAR_HINT },
};
/* (#642 High looks, nearHint: Filament's shadowNearHint, where LiSPSM's warp starts (its default 1 m). High and Ultra's ground cover
   receives the shadow (kern/setup.h greens): its tufts round the camera made the nearest receivers a metre or so
   away, the warp then spent the map's texels on the first metres, and the trees' shadows on the road beside the grass went faint
   and soft (islands village, High, 9 h: nearHint 1 / 5 faint, 20 / 60 as crisp as with the cover unshaded; LiSPSM off soft).
   20 m: the chase camera's distance, so the vehicle's own shadow keeps its share */
/* (#642 Medium 3, fillKeep: the share of the lean sky fill a shadow keeps (global slot 28, include/shadow_out.glsl
   sgShadeKeepN). Medium 0: #642 Medium 2's measure on the runway (Classic's shadow as dark and blue). Above Medium the
   buildings cast, and a street in their shadow in Classic High keeps the sky and reflection light the fill stands in
   for (measured at nyc_street 7.6 h with Classic's shadow box on the street: STATUS.md "Medium 3"). SHADE: as last set
   by Layers (frameGlobals.js sends slot 28 only once a view with shadows set it: Low never) */
export const SHADE = { on: false, fill: 0 };
/* (the layers whose drawables cast, all of them, by tier; flora casts its near models only: it says so per drawable).
   Medium: Classic's Medium casters (world.js: the vehicle, its crew, the near trees and the airport's shell, #642
   Medium 2). High, the first step (#642 Medium 2): + the city's and the towns' buildings, the landmark bridges, the
   squares' streets (their poles, gantries, bridges), debris and the radar, as Classic's High casts (realBuildings.js,
   realCity.js, destruction.js): measured in STATUS.md "Medium and above" */
const MEDIUM_CASTERS = ['F.ac.root', 'F.ac.crew', 'world.airportLOD', 'world.parked'];
const HIGH_CASTERS = [...MEDIUM_CASTERS, 'world.towns.city', 'world.towns.chunks', 'world.towns.bridges', 'world.squares', 'world.destruct.group', 'world.radar'];
export const CASTERS_BY_TIER = { low: [], medium: MEDIUM_CASTERS, high: HIGH_CASTERS, ultra: HIGH_CASTERS };
export const CASTERS = new Set(MEDIUM_CASTERS);
export const castersOf = (tier) => new Set(CASTERS_BY_TIER[tier] || []);
//   night    the shadow pass is off while the sun's light is too weak to leave a visible shadow (#642 Medium 2): its
//            irradiance on an upward surface (luminance x intensity x height: world.js applyLighting's sun, noon about
//            2.7) under NIGHT_SUN. At night the sun's light is the moon's (world.js: 0.1 + 1.3 x the moon's light, its
//            height held at 0.22 or more): a bright moon (about 0.2-0.4) still casts, as in Classic; a new moon or
//            starlight (0.015) does not; nor does the sun at the horizon. With hysteresis (x 0.7 / 1.3). Absolute, not
//            a share of the sky's light: at night the sky is darker still, and a share would keep the pass on and take
//            the street lamps' light out of the ground under a shadow.
export const NIGHT_SUN = 0.05;
//   post     view 1's post-processing (gfx/core/post.inl, stock Filament), as Classic's Medium has it (post.js: bloom,
//            the grade, the vignette, FXAA-lite with Smooth edges): Filament's bloom, a grading LUT made from the
//            game's own grade numbers each frame (main.js post.look: saturation, contrast, warmth by the time of day;
//            sent only when they change), Filament's vignette and FXAA (with Smooth edges: the canvas's MSAA does not
//            reach a post-processed view). The owned materials are untouched (no twin, no warm entry).
//            Bloom (#642 Medium 3): on, the glow twins only (below). Before: off. Classic's blooms only what is over 4 before its tone mapping (main.js post.look: the sun, lamps,
//            glints; at night over 2.5); New's outputs write display colour (at most 1), so Filament's threshold (over
//            1) blooms nothing, and without it Filament blooms the whole picture (it keeps 1 - strength / levels of the
//            original and adds strength x the blur: every surface lifted, gfx/test/post.html). Classic's look is
//            matched by bloom only once the glowing outputs (sky's sun, lamps, glows) write their highlights over 1
//            (STATUS.md "Medium and above", the plan): the setting is here for that (bloom: { strength, threshold, add }).
/* (Classic's vignette, post.js: c x (1 - 0.3 x 1.6 r^2), r from the screen's centre in uv (0.76 in the corners). Filament's
   (PostProcessManager getVignetteParameters, inline_vignette.fs) with roundness 0.5 and feather 0.2 is c x (1 - M^2 r^2),
   M = 3 (1 - midPoint) (1 - 0.1 feather): midPoint 0.765 makes M^2 = 0.48, Classic's exactly) */
const VIGNETTE = { midPoint: 0.765, roundness: 0.5, feather: 0.2 };
/* (#642 Medium 3: bloom on. Only the glow twins (materials.json "hdrTwin": the sky's sun disc, the lamp points, the glow
   quads, the vehicle lamps, the landing beam, fire and the engines' flames) write over 1, their radiance over Classic's
   threshold times HDR.gain (include/output.glsl sgHdr); Filament's threshold (over 1) keeps only that, ADD lays its blur
   on the picture (colour + strength x bloom: the rest is not lifted). The strength is Classic's (main.js post.look: 0.5
   by day, 0.65 at night) times BLOOM_K, chosen by looking (STATUS.md "Medium 3")) */
const BLOOM = { threshold: true, add: true, levels: 6 };
export const BLOOM_K = 1, HDR_GAIN = 0.25;
export const POST = {
  low: null,
  medium: null, /* (#642 tiers: 18-23 ms on the tablet; edges are the canvas's MSAA, as at Low) */
  high: { bloom: BLOOM, vignette: VIGNETTE },
  ultra: { bloom: BLOOM, vignette: VIGNETTE },
};
/* (#642 Ultra post) the effects drawn on the whole picture (gfx/core/post.inl POST_SCREEN, src/gfx/layers/screen.js), from the
   numbers main.js sets on look.js: ao, ambient occlusion from the depth; shafts, the sun's; shock, a crash's colours pulled
   apart; shimmer, the air behind hot engines. While none is wanted on a frame nothing is drawn for them; while one is, one
   full-screen pass, plus ao's two at half resolution and the shafts' two at a quarter. No tier has ao on; the shock
   and shimmer come and go, so Medium and High have them too. Run-time switches: QUALITY.screen */
export const SCREEN = {
  low: null,
  medium: null,
  high: { shock: true, shimmer: true },
  ultra: { shafts: true, shock: true, shimmer: true }, /* (no ao: 0.9 ms on an M1 Pro of the 16.7, for a difference nobody could point at; the pass stays, off. A fourth shadow cascade went the same way, 0.7 ms) */
};
export const screenCfg = (tier) => (tier && SCREEN[tier]) || null;
/* the glow twins' frame-wide numbers (global slot 27: x gain, y Classic's threshold), set by Layers.applyPost: gain 0 while
   post-processing or bloom is off (the twins then write their base output's colour exactly); on: whether any view above
   Low has set them (frameGlobals.js sends slot 27 only then: Low never) */
export const HDR = { on: false, gain: 0, threshold: 4 };
/* (#642 High looks) the lamp points' size factor while Filament's FXAA runs (post-processing on with Smooth edges, above Low):
   FXAA takes a 1-2 pixel point of light for an edge and smooths it away, so the runway's and taxiways' lights at night were a
   third as many bright pixels at Medium as with post-processing off, or as at Low and in Classic Medium (nyc airport, 22 h).
   1.5 chosen by looking (1.8 drew them a little bigger than Classic Medium's). Set by Layers.applyPost; the lamp points' layers (traffic.js lampParams) draw their size times it. 1 otherwise (Low: always) */
export const PTS = { k: 1, fxaa: 1.5 };
/* (#642 low sun) the facades' light above Low (global slot 29, gfx/materials/include/lean_env.glsl): env, the walls' and roofs'
   sky light from the environment's colours (the hour's horizon, zenith and ground, as Classic's reflection environment lights
   them) instead of Low's lean sky fill (2 x the hemisphere's sky colour on every face: half again as bright on a wall and
   blue at low sun, tools/gfx/lowsun.py); k its strength, sheen the share of the sun a wall gives back off its surface (whatever its colour); glass, the panes' reflection by their reflected ray (the sky by its
   height, the towers round the coated glass, the ground) instead of the lean sky's colour. Run-time switches, each 0 or 1;
   set by Layers above Low (frameGlobals.js sends slot 29 only once a view above Low has: Low never) */
export const LOOKS = { low: null, medium: { env: 1, glass: 1 }, high: { env: 1, glass: 1 }, ultra: { env: 1, glass: 1 } };
export const LOOK = { on: false, env: 0, k: 1.8, glass: 0, sheen: 0.05 };
export const lookCfg = (tier) => (tier && LOOKS[tier]) || null;
/* (#642 ultra ground) the city's lots, plazas and yards, and the sky light's colour, by tier. pave: the ground between the
   pavement and the walls drawn with the paving array (tex/lots_d.webp, kern/stage.h; the terrain_low_rot_pave* outputs), 0 the
   plain lean ladder. sky: how much of its colour the sky light keeps (1: as World gives it, as at Low; 0: grey of the same
   luminance): hemi, the hemisphere's sky and the lean fill made of it; env, the environment's horizon and zenith (the walls'
   fill, the pavement's). The ground photo's white balance follows, so flat sunlit ground keeps its colour (kern/air.h, src/airK.js wbK).
   A tier takes a part by its entry here (and its name in layout.js OUTPUTS `tiers` for pave); run-time values: GROUND_LOOK */
export const GROUNDS = { low: { pave: 0, hemi: 0.4, env: 0.5 }, /* (#874: Low's shaded walls and white fronts came out lilac all day) */ medium: { pave: 1, hemi: 0.4, env: 0.5 }, high: { pave: 1, hemi: 0.4, env: 0.5 }, ultra: { pave: 1, hemi: 0.4, env: 0.5 } };
export const GROUND_LOOK = { pave: 0, hemi: 1, env: 1, film: 0 }; /* (film: the materials grade their own colours, kern/air.h film: the tiers with no pass over the whole picture to do it) */
export const groundCfg = (tier) => (tier && GROUNDS[tier]) || null;
/* the run-time state (a developer or a future quality governor may flip it; the tier's table says what it starts as) */
export const QUALITY = { shadows: true, post: true, screen: { ao: true, shafts: true, shock: true, shimmer: true } };
export const shadowCfg = (tier) => (tier && SHADOWS[tier]) || null;
export const postCfg = (tier) => (tier && POST[tier]) || null;
/* Classic's grade numbers (post.js GradeShader uniforms as main.js post.look sets them), rounded so a slow change of the
   time of day rebuilds the LUT seldom; none: Classic's own defaults */
export const gradeOf = (look) => {
  const u = look?.grade?.uniforms, r = (v, k = 100) => Math.round(v * k) / k;
  return u ? { saturation: r(u.saturation.value), contrast: r(u.contrast.value), warmth: r(u.warmth.value, 50) } : { saturation: 1.12, contrast: 1.06, warmth: 0 };
};
