// Who on the page answers what the C++ asks through its one door (kern/door.h): opened(f): f(what, a, b, c, d) does, under the number returned; closed(number): no more; asked: the call itself (worldK.js)
const OPEN = new Map(); let last = 0;
export const opened = (f) => { OPEN.set(++last, f); return last; }, closed = (who) => { OPEN.delete(who); };
export const asked = (who, what, a, b, c, d) => +(OPEN.get(who)?.(what, a, b, c, d) ?? 0);
