// How src/soilK.js filled kern/scene.h Soil by hand from a World's materials, before kern/placeSoil.h did: what the new one is held against (suite loadk), and how a stand-in World with
// numbers of the test's own is told (landk, onecall: SoilK.prototype.fill = soilFill).
import { TUBES } from '../../../src/shaders.js';
import { WorldK } from '../../../src/worldK.js';
import { air } from '../../../src/airK.js';
import { ROAD_U, REGION } from '../../../src/roadSurface.js';
import { canvasOf, pixelRatio } from '../../../src/gfx/canvasSize.js';

const NUMS = 394, PICS = 9, REGIONS = ['ch', 'us', 'fr'], FOLK = { nyc: 1, lauterbrunnen: 2, alpine: 2, islands: 3 }, GROUND = ['satSun', 'satCliff', 'satWB', 'satHiR', 'rockK', 'rockSun', 'rockRim', 'rockCliff', 'rockOpt', 'rockShd', 'rockLit', 'rockVeg', 'rockFace'];
const four = (F, o, v) => { if (!v) { F.fill(0, o, o + 4); return; } if (v.isColor) { F[o] = v.r; F[o + 1] = v.g; F[o + 2] = v.b; F[o + 3] = 0; return; } F[o] = v.x; F[o + 1] = v.y; F[o + 2] = v.z ?? 0; F[o + 3] = v.w ?? 0; };
export function soilFill(W, pics) {
    const { E, p } = this, U = W.terrainMat.userData.U, L = W.layout, loc = W.loc, T = TUBES, at = WorldK.of(W).E.place;
    const F = new Float64Array(E.memory.buffer, p, NUMS); for (let k = 0; k < 24; k++) { four(F, k * 4, T.tubeA.value[k]); four(F, 96 + k * 4, T.tubeB.value[k]); four(F, 192 + k * 4, U.rockBand?.value?.[k]); } let o = 288;
    for (const k of GROUND) { four(F, o, U[k]?.value); o += 4; } const { tOrig: a, sOrig: s } = U, off = (m) => m.userData.U.shadowOn.value; F.set([U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0], o); o += 4;
    four(F, o, U.satFarR?.value); four(F, o + 4, U.coverR.value); F[o + 7] = 0; F.set([a.value.x, a.value.y, U.tSpan.value, U.shadowOn.value, s.value.x, s.value.y, U.sSpan.value, T.tubeN.value], o + 8); four(F, o + 16, T.tubeBox.value); four(F, o + 20, T.tubeY.value); four(F, o + 24, U.skipRect.value); four(F, o + 28, W.patchMat.userData.U.skipRect.value); o += 32;
    F.set([ROAD_U.rLamp.value, off(W.detailMat), W.group.visible ? 1 : 0, U.satHi ? (U.satHi.value ? 1 : 2) : 0, Math.max(0, REGIONS.indexOf(REGION[loc.id])), loc.city ? 1 : 0, loc.desert ? 1 : 0, L?.mats ? 1 : 0, L ? L.sk.p : 0, air().p, at, W.disposed ? 0 : 1, W.wx?.p || 0, canvasOf()?.height || 2, pixelRatio(), W.destruct?.p || 0, FOLK[loc.id] || 0, W.awnD2 || 0], o); new Uint32Array(E.memory.buffer, p + NUMS * 8, PICS * 2).set(pics);
}
