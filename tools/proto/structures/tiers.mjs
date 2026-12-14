/* The in-game checks (checks.mjs) on a Node World built at each quality tier (tier-gated code constructed at every tier):
     node --import ./tools/test/node/setup.mjs tools/proto/structures/tiers.mjs   (env S6_PROBE as checks.mjs; S6_OUT: a
     directory, one <tier>.json in it) */
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const REPO = fileURLToPath(new URL('../../../', import.meta.url)), src = (n) => import(pathToFileURL(REPO + 'src/' + n).href);
const { nodeWorld } = await import(REPO + 'tools/test/node/world.mjs'), checks = (await import('./checks.mjs')).default, OUT = process.env.S6_OUT; mkdirSync(OUT, { recursive: true });
const env0 = process.env.S6_OUT; delete process.env.S6_OUT;
for (const tier of ['low', 'medium', 'high', 'ultra']) {
  const t0 = performance.now(); let r;
  try {
    const { world } = await nodeWorld('nyc', tier), L = world.layout; r = await checks({ w: world, src });
    r.tier = tier; r.qName = world.qName; r.chunks = Object.fromEntries(['-12,-5', '-12,-6', '-11,-5', '-11,-6', '-12,-7', '-11,-7'].map((k) => { const c = L.chunks.get(k), s = c?.m?.fine?.surfStats; return [k, s ? { whole: s.whole, tris: s.tris, s6: s.s6 || null, deckPhys: !!c.deckPhys } : null]; }));
    r.holes = L.holes ? [...L.holes.keys()] : null; r.sec = +((performance.now() - t0) / 1000).toFixed(1); world.dispose?.();
  } catch (e) { r = { tier, error: String(e?.stack || e).slice(0, 800) }; }
  writeFileSync(`${env0}/${tier}.json`, JSON.stringify(r, null, 1)); console.log(tier, JSON.stringify({ G1: r.G1, G3: r.G3, G5: r.G5, err: r.error }).slice(0, 600));
}
process.exit(0);
