// The page's side of the Android app, where the game runs by itself in C++ under a see-through page: all this page does otherwise than in a browser is here.
// The way over (tools/native/app/Main.java Copied.cross): the game runs by itself, on its own thread, and this exchanges the page's block for its newest packet.
// A call takes text only, so a byte is a character.
const JOIN = 8192; // (how many a call of fromCharCode takes at once)
export const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += JOIN) s += String.fromCharCode.apply(null, b.subarray(i, i + JOIN)); return s; };
export const toBytes = (s) => { const n = s.length, b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = s.charCodeAt(i); return b; };
export const linkApp = (bridge = globalThis.copied) => ({ how: 'app', cross: (b) => { const s = b ? bridge.cross(toText(b)) : ''; return s ? toBytes(s) : null; } });

// What holds the game for the page (../gameHere.js has the same names, and what each is for): it draws, loads and keeps its own time, so there is little to hold.
// lacks: what the game doesn't do there yet, not offered: Settings' rows, the wind tunnel, other players
const nothing = () => {}, soon = () => Promise.resolve(null);
export function gameSide({ audio }, bridge = globalThis.copied) {
  const root = document.documentElement, ours = () => { const k = devicePixelRatio; bridge.mine?.([0, 0, Math.ceil(innerWidth * k), Math.ceil(innerHeight * k)]); }; // (every touch is the page's: it says where they were on the picture)
  root.classList.add('over-the-game'); ours(); addEventListener('resize', ours);
  return {
    lacks: ['tunnel', 'online', 'smoothEdges', 'rockRelief', 'cliffDetail', 'farCity', 'threads'], threads: 1, viewer: null, stand: null, before: soon, ready: soon, painted: soon, opened: nothing, started: nothing, readyTier: nothing, show: nothing, idle: nothing, booted: nothing, due: nothing, resize: nothing,
    changed: nothing, restartWanted: () => false, leaving: nothing, perfKept: nothing, picture: soon, partDrawer: null, sound: (what) => audio.play(what), code: () => '', partsOf: () => 0, gpu: () => null,
  };
}
