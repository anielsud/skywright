// Writes tools/test/vehicles.json: what each stock vehicle, and some odd ones, are drawn from, still and flying, as wholek.js holds them to.
//   node tools/test/vehicles.mjs      after a change that's meant to be seen (look at it first), then commit the file
import { writeFileSync } from 'node:fs';
if (!process.env.SKY_SET) { const { spawnSync } = await import('node:child_process'); process.exit(spawnSync(process.execPath, ['--import', new URL('./node/setup.mjs', import.meta.url).href, new URL(import.meta.url).pathname], { stdio: 'inherit', env: { ...process.env, SKY_SET: '1' } }).status); }
const { tell, vehicles, TOLD } = await import('./wholek.js'), { makePresets } = await import('../../src/design.js'), all = makePresets(), list = vehicles(Object.values(all).map((p) => p.design || p));
await (await import('../../src/pictures.js')).picturesReady(); /* (a cabin's light reads its panels) */
writeFileSync(TOLD, `{\n${list.map((d) => `${JSON.stringify(d.name)}: ${JSON.stringify(tell(d).said)}`).join(',\n')}\n}\n`); console.log(`${list.length} vehicles told`);
