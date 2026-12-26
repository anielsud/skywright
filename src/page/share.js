// A design as the numbers its share code is made of and read into (kern/share.h encode, decode): the game does the code itself, asked over the link (yard.js) or straight (../design.js).
import { PARTS, LIVERIES } from './lists.js';

const text = (o, t) => { o.push(t.length); for (let i = 0; i < t.length; i++) o.push(t.charCodeAt(i)); };
// (NaN: null)
export function codeIn(d) {
  const o = [], num = (v) => o.push(v ?? NaN), state = (v) => o.push(v === undefined ? 0 : v === null ? 2 : 1, v ?? NaN);
  text(o, String(d.name ?? '')); text(o, d.livery ? String(d.livery) : ''); o.push(d.vertical ? 1 : 0, d.parts.length);
  for (const p of d.parts) { text(o, p.id); o.push(...p.pos, ...p.quat, p.mirror ? 1 : 0); num(p.color); num(p.parent); o.push(p.scale ? 1 : 0, ...(p.scale || [0, 0, 0])); state(p.power); state(p.burn); }
  return o;
}
export function codeOut(D) {
  let k = 0; const word = () => { let t = ''; for (let n = D[k++]; n > 0; n--) t += String.fromCharCode(D[k++]); return t; }, list = () => { const n = D[k++]; return n < 0 ? undefined : Array.from(D.subarray(k, (k += n)), (v) => (v === v ? v : null)); }, some = () => { const v = D[k++]; return v === v ? v : null; };
  const name = word(), livery = word(), vertical = D[k++] === 1, parts = [];
  for (let n = D[k++]; n > 0; n--) {
    const id = word(), q = { id, pos: list(), quat: list(), mirror: D[k++] === 1 }, long = D[k++], color = some(), parent = some(), scale = list(), power = some(), burn = some();
    q.color = long > 4 ? color : undefined; q.parent = long > 5 ? parent : undefined;
    if (scale.length) q.scale = scale; if (power !== null) q.power = power; if (burn !== null) q.burn = burn; if (PARTS[id]) parts.push(q);
  }
  return { name: name || 'Imported', ...(LIVERIES.includes(livery) ? { livery } : {}), ...(vertical ? { vertical: true } : {}), parts };
}
