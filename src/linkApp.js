// The way over in the Android app (tools/native/app/Main.java Copied.cross): the game runs by itself, on its own thread, and this exchanges the page's block for its newest packet.
// A call takes text only, so a byte is a character.
const JOIN = 8192; // (how many a call of fromCharCode takes at once)
export const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += JOIN) s += String.fromCharCode.apply(null, b.subarray(i, i + JOIN)); return s; };
export const toBytes = (s) => { const n = s.length, b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = s.charCodeAt(i); return b; };
export const linkApp = (bridge = globalThis.copied) => ({ how: 'app', cross: (b) => { const s = b ? bridge.cross(toText(b)) : ''; return s ? toBytes(s) : null; } });
