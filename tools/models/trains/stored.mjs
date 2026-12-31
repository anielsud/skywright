// The trains' cars as the game's file of models has them (bake.mjs places; read by kern/trainsDraw.h stored): each tools/models/made/trains/<car>.glb (make.py writes them, or a 3D tool), its forms by name.
import { readdirSync, readFileSync } from 'node:fs';
import { readGlb } from '../glb.mjs';

const FORMS = ['near', 'mid', 'far', 'head', 'tail'];
// of: the race circuit's buildings (tools/models/raceway) are kept the same way
export function trains(of = 'trains') {
  const out = {}, DIR = new URL(`../made/${of}/`, import.meta.url);
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.glb')).sort()) {
    const forms = {}; for (const { name, mesh } of readGlb(readFileSync(new URL(f, DIR)), { pictures: true }).nodes) {
      const form = name.split('.')[0]; if (!mesh) continue; if (!FORMS.includes(form)) throw new Error(`${f}: a shape called ${name}; they are ${FORMS.join(', ')}`); const { position: P, normal: N, uv: U, color: C } = mesh.geometry.attributes, I = mesh.geometry.index, n = P.count;
      if (!I || !U || n > 65535) throw new Error(`${f}, ${name}: ${n} corners, ${I ? '' : 'no '}triangles, ${U ? '' : 'no '}picture`);
      forms[form] = { pos: Float32Array.from(P.array, (v) => Math.round(v * 1000) / 1000), nor: Int8Array.from(N.array, (v) => Math.round(v * 127)), uv: Float32Array.from(U.array, (v, i) => Math.round((i % 2 ? 1 - v : v) * 16384) / 16384), /* (glb.mjs turned its rows over) */
        lit: C ? Uint8Array.from({ length: n }, (_, i) => Math.round(Math.min(1, C.getX(i)) * 255)) : new Uint8Array(n).fill(255), place: C ? Uint8Array.from({ length: n }, (_, i) => Math.round(C.getY(i) * 255)) : new Uint8Array(n), idx: Uint16Array.from(I.array) };
    }
    for (const k of FORMS.slice(0, 3)) if (!forms[k]) throw new Error(`${f}: no shape called ${k}`); out[f.slice(0, -4)] = forms;
  }
  return out;
}
