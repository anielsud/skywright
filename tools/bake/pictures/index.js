// Every painter's pictures: ALL() paints them, { name: canvas }; FROM, what they were painted from besides their own code (the layouts the game shares with them).
//   A painter file exports paint ({ name: () => canvas }, or () => { name: canvas } where several are painted together) and from.
export const FILES = ['cab', 'jet', 'bubble', 'deck', 'capsule', 'skin', 'plane', 'signs', 'hangar', 'hud', 'stunts', 'airfield', 'signs-text', 'traffic'];
const mods = await Promise.all(FILES.map((f) => import(`./${f}.js`)));
export const FROM = mods.map((m) => m.from);
export const ALL = () => Object.assign({}, ...mods.map((m) => (typeof m.paint === 'function' ? m.paint() : Object.fromEntries(Object.entries(m.paint).map(([k, f]) => [k, f()])))));
