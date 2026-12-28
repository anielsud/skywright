// A file's or an answer's bytes put in the module's memory, there to stay: whoever they are given to keeps them, or lets them go (kern/door.h: the squares)
export const landed = (E, A) => { const u = A instanceof Uint8Array ? A : new Uint8Array(A), p = E.halloc(u.length) >>> 0; new Uint8Array(E.memory.buffer, p, u.length).set(u); return p; };
