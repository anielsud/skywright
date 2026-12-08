// A place's World for the road tools, on the bake in the working tree or on another one (--bake): a git revision
// (its layout chunks, net.bin.gz and setbacks.bin.gz taken out of git into .cache/roads/snap/<rev>/) or a directory
// holding an assets/real/<place>/ tree (layout/, net.bin.gz, setbacks.bin.gz). Everything else (code, the place's other
// data) is the working tree's. Plus the place's measured ground (tools/bake/dem.mjs) and the road measures' context.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { demGround, demPieces } from '../bake/dem.mjs';
import { roadCtx } from './metrics.mjs';

export const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const BAKED = (id) => [`assets/real/${id}/layout`, `assets/real/${id}/net.bin.gz`, `assets/real/${id}/setbacks.bin.gz`, `assets/real/${id}/lanes.bin.gz`];

// a bake as a directory with assets/real/<id>/ in it: '' = the working tree; a directory; else a git revision
export function bakeDir(id, spec) {
  if (!spec) return REPO;
  if (existsSync(spec) && existsSync(resolve(spec, `assets/real/${id}/layout/index.json`))) return resolve(spec) + '/';
  const sha = execFileSync('git', ['rev-parse', spec], { cwd: REPO, encoding: 'utf8' }).trim(), d = `${REPO}.cache/roads/snap/${id}-${sha.slice(0, 12)}/`;
  if (!existsSync(d + `assets/real/${id}/layout/index.json`)) { mkdirSync(d, { recursive: true });
    const tar = execFileSync('git', ['archive', sha, ...BAKED(id).filter((p) => { try { execFileSync('git', ['cat-file', '-e', `${sha}:${p}`], { cwd: REPO, stdio: 'ignore' }); return true; } catch { return false; } })], { cwd: REPO, maxBuffer: 1 << 30 });
    execFileSync('tar', ['-x', '-C', d], { input: tar }); }
  return d;
}
// the chunk index of a bake (index.json)
export const indexOf = (id, dir) => JSON.parse(readFileSync(`${dir}assets/real/${id}/layout/index.json`, 'utf8'));

// { world, dem, ctx, meta } for place id on bake `spec` (see bakeDir)
export async function roadWorld(id, spec) {
  const dir = bakeDir(id, spec), alt = dir !== REPO, pre = `assets/real/${id}/`;
  const swap = (s) => { const p = s.replace(/^\.?\//, '').replace(REPO, ''); return alt && p.startsWith(pre) && /^(layout\/|net\.bin\.gz|setbacks\.bin\.gz|lanes\.bin\.gz)/.test(p.slice(pre.length)) ? dir + p : null; };
  const f0 = globalThis.fetch; if (alt) globalThis.fetch = (u, o) => { const s = String(u?.url ?? u), t = /^https?:/.test(s) ? null : swap(s.startsWith('file:') ? fileURLToPath(s) : s); return f0(t ? 'file://' + t : u, o); };
  const { worldAt } = await import('../test/node/world.mjs');
  let world; try { ({ world } = await worldAt(id)); } finally { globalThis.fetch = f0; }
  if (alt && world.layout) world.layout.dir = relative(REPO, dir + pre + 'layout') + '/'; /* (node/world.mjs lazyLayout reads chunks from REPO + dir) */
  const meta = world.real?.meta || JSON.parse(readFileSync(`${REPO}${pre}meta.json`, 'utf8')), pieces = demPieces(id), dem = pieces.length ? demGround(pieces, meta) : null;
  return { world, dem, meta, dir, ctx: await roadCtx(world, dem) };
}
