// The hangar's photographed pictures (assets/hangar/), as the browser decodes them: bottom row first, as the renderer keeps them, off the main thread. Kept once in: the hangar is
// drawn afresh each time a flight ends (src/hangarEnv.js asks for them ahead, src/gfx/stageK.js puts them in).
const got = new Map();
export function roomPicture(file) {
  let p = got.get(file); if (p) return p;
  p = fetch(file).then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }));
  got.set(file, p); p.catch(() => got.delete(file)); return p;
}
