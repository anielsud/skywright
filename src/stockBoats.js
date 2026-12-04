// The stock boats' analysis (design.js analyze: is it a boat, its waterline), kept here by tools/bake/stockboats.mjs:
// a flight's marina reads it instead of analysing each stock boat (~0.1-0.4 s a boat on a tablet, a frame each). A design
// whose text has changed misses it (stockKey) and is analysed as before; tools/test/bakekeys.js checks it's current.
export const stockKey = (d) => { const s = JSON.stringify(d); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0') + ':' + s.length; };
export const STOCK_BOATS = {
  'b453221f:332': {"name":"Speedboat","boat":true,"waterline":-0.030356781937358072},
  '88e103a0:319': {"name":"Jet Ski","boat":true,"waterline":0.1093384754304631},
  '15b62f4a:891': {"name":"Fireboat","boat":true,"waterline":-0.056174496551020275},
  'd025789c:337': {"name":"Pontoon","boat":true,"waterline":-0.1714513862041917},
};
