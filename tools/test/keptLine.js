// The tests' hold of what a World keeps drawn (src/lastingK.js: the city, the houses): told straight what its layer's numbers would be (kern/cityDraw.h, homes.h: frame's `a`), its pictures and
// whether it casts, with no Stage and no World's ground behind it.
const FNS = { city: ['ctFrame', 'ctCast', 'ctPic', 'ctLeave'], homes: ['hmFrame', 'hmCast', 'hmPic', 'hmLeave'] };
export function keptLine(K, kind) {
  const [frame, cast, pic, leave] = FNS[kind], { E } = K, left = K.leave; let t = 0;
  return Object.assign(K, { casts(on) { E[cast](K.p, on ? 1 : 0); }, pic(k, id) { E[pic](K.p, k, id); }, leave(over) { if (K.held) { E[leave](K.p, 0); K.pen.send(); } left.call(K, over); },
    frame(numbers, drawn) { t ||= E.halloc(256) >>> 0; new Float64Array(E.memory.buffer, t, 32).set(numbers); E[frame](K.p, t, drawn ? 1 : 0); K.pen.send(); } });
}
