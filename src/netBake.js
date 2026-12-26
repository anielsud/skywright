// Which roads a World has: the place's stored network (assets/real/<id>/net.bin.gz, opened by netCols.js), and no other in the game. The bakes work it out (tools/bake/network.mjs) and lend
// a World built in Node the means, for their own Worlds, which ask not to load it, and for the tests'.
export const netBakeWanted = () => globalThis.SKY_NETBAKE ?? !((typeof process !== 'undefined' && process.env?.SKY_NETBAKE === '0') || (typeof location !== 'undefined' && /[?&]netbake=0\b/.test(location.search || '')));
// make(w): { bytes, packed (as the file is), areas }, the network the layout's roads are, worked out; today(w): the roads without the layout, as World.net
export const NET = { make: null, today: null };
export const lent = (f, w) => { if (!NET[f]) throw new Error(`${w.loc.id}: its roads were asked for without their stored file, which only the tools can do (tools/bake/network.mjs)`); return NET[f](w); };
