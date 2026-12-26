// Arrays the page has a copy of that a compiled module made and still holds: where its own lies, so that it is not put in again (groundK.js). For as long as the place that holds it is (E: worldK.js ownPlace)
const LIES = new WeakMap();
export const lies = (A, E, p) => { LIES.set(A, { E, p }); };
export const liesAt = (E, A) => { const l = LIES.get(A); return l && l.E.memory === E.memory ? l.p : 0; };
