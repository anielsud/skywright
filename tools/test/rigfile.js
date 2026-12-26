// Node suite: the stored circuit plane and helicopter (assets/traffic/rigs.bin.gz) are what tools/traffic/rigs.mjs makes of the parts, paints and lamps there are now
export const nodeSuite = { files: ['assets/traffic/rigs.bin.gz', 'tools/traffic/rigs.mjs', 'src/parts.js', 'src/partDetail.js', 'src/materials.js', 'src/paints.js', 'src/design.js', 'src/navLights.js', 'src/farLod.js', 'src/scenery.js', 'src/matLook.js', 'kern/build/*', 'tools/test/rigfile.js'] };
export const cases = () => [{ id: 'the stored rigs', cost: 3 }];
export async function runCase() {
  const { placesReady } = await import('../../src/placeModels.js'); await placesReady(); const { rigs, stored } = await import('../traffic/rigs.mjs'), a = rigs(), b = stored(); let at = a.length === b.length ? -1 : Math.min(a.length, b.length); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) { at = i; break; }
  return [{ name: 'the stored circuit plane and helicopter are up to date', ok: at < 0, why: at < 0 ? `${a.length} bytes` : `differ from byte ${at} (${a.length} now, ${b.length} stored): run node --import ./tools/test/node/setup.mjs tools/traffic/rigs.mjs` }];
}
