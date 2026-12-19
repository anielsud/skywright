/* bind.js: how the test page feeds a snapshot draw (the game's buffers and three uniform values) to an OWNED
   material (gfx/materials, baked to assets/gfx/materials). This is test glue standing in for the core (#642 C1/I1):
   it shows exactly what the core has to provide per family. The attribute and parameter lists here must match the
   headers of the .mat sources.

   attrs: [slot, source]
     source { a: 'name' }            the game attribute as it is (its GL type; constant attributes expanded)
     source { a: 'normal', quat: 1 } the game's normal -> a Filament TANGENTS quaternion (FLOAT4)
   tables: data textures the material reads (built once per material instance)
   params(U, ctx): material parameters from the draw's three uniforms U */

/* three's view-space direction -> world (the snapshot's viewMatrix; the page's camera path only translates) */
export function viewToWorld(U, d) {
  const e = U.viewMatrix, o = [0, 0, 0];
  for (let c = 0; c < 3; c++) o[c] = e[c * 4] * d[0] + e[c * 4 + 1] * d[1] + e[c * 4 + 2] * d[2];
  const l = Math.hypot(...o) || 1; return o.map((x) => x / l);
}

/* the shared parameter blocks: params/fog.params and params/light.params */
export function fogParams(U) {
  const LF = U.fogLF || [0, 0], SH = U.fogLSunH || [0, 1];
  return {
    fogLin: [...U.fogColor, U.fogNear], fogMode: [U.fogFar, U.fogLite ?? 0, U.fogLE0 ?? 1, 0], fogSun: [...(U.fogSunDir || [0, 1, 0]), 0],
    fogLA: U.fogLA, fogLB: U.fogLB, fogLC: U.fogLC, fogLP: U.fogLP, fogLZ: U.fogLZ, fogLExt: U.fogLExt, fogLGlow: U.fogLGlow,
    fogLSF: [SH[0], SH[1], LF[0], LF[1]], fogLH: U.fogLH,
  };
}
export function lightParams(U) {
  return {
    sunDir: viewToWorld(U, U['directionalLights[0].direction']), sunColor: U['directionalLights[0].color'],
    hemiDir: viewToWorld(U, U['hemisphereLights[0].direction']), hemiSky: U['hemisphereLights[0].skyColor'], hemiGround: U['hemisphereLights[0].groundColor'],
    ambient: U.ambientLightColor, exposure: U.toneMappingExposure,
  };
}

const BUILDING_PARAMS = (U) => ({
  diffuse: U.diffuse, emissive: U.emissive, bld: [U.uDay, U.uDark, U.alphaTest ?? 0, U.opacity], uLit: U.uLit, uProf: U.uProf,
  leanK: U.uLeanK, leanSky: U.uLeanSky, mapTransform: U.mapTransform, ...fogParams(U), ...lightParams(U),
});
/* uRect[64] and uCP[64] -> the `codes` table: row 0 uRect, row 1 uCP (64 x 2, RGBA32F) */
const CODES = { name: 'codes', w: 64, h: 2, fill: (U, buf) => { ['uRect', 'uCP'].forEach((n, row) => (U[n + '[0]'] || []).forEach((v, i) => buf.set(v.slice(0, 4), (row * 64 + i) * 4))); } };
/* per-instance records, 7 texels: instanceMatrix columns, fi, (fcA, fl), (fcB, dmg) */
const FACADE_INST = { name: 'inst', instances: 7, fields: [['instanceMatrix#0'], ['instanceMatrix#1'], ['instanceMatrix#2'], ['instanceMatrix#3'], ['fi'], ['fcA', 'fl'], ['fcB', 'dmg']] };

const BUILDING_PLAIN = { attrs: [['POSITION', { a: 'position' }], ['TANGENTS', { a: 'normal', quat: 1 }], ['UV0', { a: 'uv' }], ['CUSTOM0', { a: 'color' }], ['CUSTOM1', { a: 'atl' }], ['CUSTOM2', { a: 'dmg' }]],
  samplers: ['map', 'tAvg', 'tFacU', 'tData', 'tDmg'], tables: [CODES], params: BUILDING_PARAMS };
const BUILDING_FACADE = { attrs: [['POSITION', { a: 'position' }], ['TANGENTS', { a: 'normal', quat: 1 }], ['UV0', { a: 'uv' }], ['CUSTOM0', { a: 'fv' }], ['CUSTOM1', { a: 'fe' }]],
  samplers: ['map', 'tAvg', 'tFacU', 'tData', 'tDmg'], tables: [CODES], instanceTable: FACADE_INST, params: BUILDING_PARAMS };

const Z4 = [0, 0, 0, 0];
export const groundParams = (U) => ({
  satSun: U.satSun, sat: [U.satGain, U.satDeshade, U.satDetail ?? 0, 0], satCliff: U.satCliff, satWB: U.satWB, satHiR: U.satHiR,
  rockK: U.rockK, rockSun: U.rockSun, rockRim: U.rockRim, rockCliff: U.rockCliff, rockOpt: U.rockOpt, rockShd: U.rockShd, rockLit: U.rockLit, rockVeg: U.rockVeg, rockFace: U.rockFace,
});
/* the game's uniform arrays tubeA[24], tubeB[24], rockBand[10] -> gTables rows 0, 1, 2 (24 x 3, RGBA32F) */
const rows = (names, w) => (U, buf) => names.forEach((n, row) => ((n && U[n + '[0]']) || []).forEach((v, i) => buf.set([].concat(v).slice(0, 4), (row * w + i) * 4)));
export const GTABLES = { name: 'gTables', w: 24, h: 3, fill: rows(['tubeA', 'tubeB', 'rockBand'], 24) };
/* layBits[16] (uint) -> 4 x 1 RGBA32UI */
export const LAYBITS = { name: 'layBits', w: 4, h: 1, uint: true, fill: (U, buf) => (U['layBits[0]'] || []).forEach((v, i) => (buf[i] = v)) };
const TERRAIN = {
  samplers: ['albedoTex', 'normTex', 'shadowTex', 'satFar', 'coverTex', 'satHi'], tables: [GTABLES, LAYBITS],
  params: (U) => ({
    emissive: U.emissive, tTile: [...U.tOrig, U.tSpan, U.shadowOn], sTile: [...U.sOrig, U.sSpan, U.tubeN], skipRect: U.skipRect ?? Z4, tubeBox: U.tubeBox, tubeY: U.tubeY,
    satFarR: U.satFarR, coverR: U.coverR, layWin: U.layWin ?? Z4, leanSky: U.uLeanSky, leanK: U.uLeanK, ...groundParams(U), ...fogParams(U), ...lightParams(U),
  }),
};

/* tarmac and sidewalks: street_low (standard lighting + envLite) */
const standardParams = (U) => ({ envLite: [...U.envLiteHz, U.envLiteK], envZen: U.envLiteZen, envGnd: U.envLiteGnd, rough: [U.roughness, U.metalness] });
const STREET = (grain) => ({
  attrs: [['POSITION', { a: 'position' }], ['CUSTOM0', { a: 'normal' }], ['UV0', { a: 'uv' }], ['CUSTOM1', { a: 'rinfo' }], ['CUSTOM2', { a: 'rjunc' }]],
  samplers: [['surfTex', grain], 'satHi'], tables: [GTABLES, LAYBITS],
  params: (U) => ({
    emissive: U.emissive, rA: [U.rRegion ?? 0, U.rWear ?? 0, U.rLay ?? 0, U.rLW ?? 0], rB: [U.rYellow ?? 0, U.rLit ?? 0, U.rCity ?? 0, U.rLamp ?? 0],
    rDash: U.rDash ?? Z4, rTint: U.rTint ?? [1, 1, 1], uGF: U.uGF ?? 1, layWin: U.layWin ?? Z4,
    ...standardParams(U), ...groundParams({ satGain: 1, satDeshade: 0, satSun: [0, 1, 0], satCliff: Z4, satWB: [1, 1, 1, 1], satHiR: Z4, rockK: Z4, rockSun: Z4, rockRim: Z4, rockCliff: [1, 0, 0, 0], rockOpt: Z4, rockShd: Z4, rockLit: Z4, rockVeg: Z4, rockFace: Z4, ...U }),
    ...fogParams(U), ...lightParams(U),
  }),
});

/* streets of the baked layout: road_low (#642 roads). The markings (layoutRoad|true) do not take the game's aM0..aM9:
   the page feeds the converted geometry instead (tools/road_records.py: position, normal, record id per vertex, the
   record table `roadRec`), as a road layer's build side will. The form picks the output (road_low.mat MARKS_FORM). */
export const ROAD_FORMS = { a: 'road_low_marks_cand_a', b: 'road_low_marks_cand_b', c: 'road_low_marks_cand_c', d: 'road_low_marks', n: 'road_low_fade' };
export const ROAD_RECORDS = { a: 'full', b: 'full', c: 'reduced', d: 'reduced', n: 'reduced' }; /* (n: no markings at all, the bench's floor) */
const ROAD = (output, marks) => ({
  output, roads: !!marks, attrs: [['POSITION', { a: 'position' }], ['CUSTOM0', { a: 'normal' }], ['CUSTOM1', { a: 'rid' }]],
  samplers: ['tDet', 'satHi', 'roadRec'], tables: [GTABLES],
  params: (U) => ({
    diffuse: U.diffuse, emissive: U.emissive, uYellow: U.uYellow ?? 0, uGF: U.uGF ?? 1,
    ...standardParams(U), ...groundParams({ satGain: 1, satDeshade: 0, satSun: [0, 1, 0], satCliff: Z4, satWB: [1, 1, 1, 1], satHiR: Z4, rockK: Z4, rockSun: Z4, rockRim: Z4, rockCliff: [1, 0, 0, 0], rockOpt: Z4, rockShd: Z4, rockLit: Z4, rockVeg: Z4, rockFace: Z4, ...U }),
    ...fogParams(U), ...lightParams(U),
  }),
});

/* snapshot program family -> owned output + binding */
export const OWNED = {
  bldg6qls2: { output: 'building_low', ...BUILDING_PLAIN },
  bldg6qls2f: { output: 'building_low_f', ...BUILDING_FACADE },
  bldg6ql2f: { output: 'building_low_fdd', ...BUILDING_FACADE },
  'terrain3-detail-real-lean': { output: 'terrain_low', ...TERRAIN, attrs: [['POSITION', { a: 'position' }], ['CUSTOM0', { a: 'normal' }]] },
  'terrain3-real-lean|layout3': { output: 'terrain_low_layout', ...TERRAIN, attrs: [['POSITION', { a: 'position' }]] },
  'tarmac4-us-lean|layout3': { output: 'street_low_tarmac', ...STREET('rD') },
  'sidewalk3-lean|layout3': { output: 'street_low_walk', ...STREET('sD') },
  'sidewalk3-lean|groundFade': { output: 'street_low_walkfade', ...STREET('sD') },
  'layoutRoad|false': ROAD('road_low'),
  'layoutRoad|false|groundFade': ROAD('road_low_fade'),
  'layoutRoad|true|groundFade': ROAD('road_low_marks', true),
  layoutGround: { output: 'terrain_low_rot', ...TERRAIN, attrs: [['POSITION', { a: 'position' }], ['CUSTOM0', { a: 'normal' }], ['CUSTOM1', { a: 'aAng' }]] },
};
