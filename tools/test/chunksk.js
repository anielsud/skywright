// Node suite: a place's cliff detail file (src/layout/cliff.js) missing, or not one: the load is told, with its name; the next try asks again.
export const nodeSuite = { files: ['src/layout/cliff.js', 'tools/test/chunksk.js'] };
export const cases = () => [{ id: 'the cliffs\' file', cost: 1 }];
export const runCase = (c) => cliffFile(c);

// a place's cliff file missing, or not one: the load is told, with its name; the next try asks again
async function cliffFile(c) {
  const { CLIFF_PLACES, loadCliff } = await import('../../src/layout/cliff.js'), id = 'lauterbrunnen again', at = `assets/real/${id}/cliff.bin.gz`, net = globalThis.fetch, out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) });
  const tried = async (f) => { globalThis.fetch = f; try { return (await loadCliff(id)) ? 'came' : 'none'; } catch (e) { return e.message; } }; CLIFF_PLACES.add(id);
  try {
    const gone = await tried(async () => new Response('', { status: 404 })), bad = await tried(async () => new Response(new Uint8Array(64))), down = await tried(async () => { throw new Error('the network'); }), there = await tried((u) => net(String(u).replace(id, 'lauterbrunnen')));
    ok('missing: an error with its name', gone.startsWith(at), gone); ok('another file: the same', bad.startsWith(at), bad); ok('no network: the same', down.startsWith(at), down); ok('asked for again after', there === 'came', there);
  } finally { globalThis.fetch = net; CLIFF_PLACES.delete(id); }
  return out;
}
