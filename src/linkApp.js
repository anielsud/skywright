// The page's side of the Android app, where the game runs by itself in C++ under a see-through page: all this page does otherwise than in a browser is here.
// The way over (tools/native/app/Main.java Copied.cross): the game runs by itself, on its own thread, and this exchanges the page's block for its newest packet.
// A call takes text only, so a byte is a character.
import { partOver } from './benchWords.js';
import { SAVED_SIZE } from './page/pictures.js';
import { encode, onBackdrop, shadowOf } from './page/studio.js';
const JOIN = 8192; // (how many a call of fromCharCode takes at once)
export const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += JOIN) s += String.fromCharCode.apply(null, b.subarray(i, i + JOIN)); return s; };
export const toBytes = (s) => { const n = s.length, b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = s.charCodeAt(i); return b; };
export const linkApp = (bridge = globalThis.copied) => ({ how: 'app', cross: (b) => { const s = b ? bridge.cross(toText(b)) : ''; return s ? toBytes(s) : null; } });

// What holds the game for the page (../gameHere.js has the same names, and what each is for): it draws, loads and keeps its own time, so there is little to hold.
// lacks: what the game doesn't do there yet, not offered: Settings' rows; restarts: whether a setting needs the game started again
const nothing = () => {}, soon = () => Promise.resolve(null);
export function gameSide({ audio, hud, net, link, yard, settings }, bridge = globalThis.copied) {
  const root = document.documentElement, ours = () => { const k = devicePixelRatio; bridge.mine?.([0, 0, Math.ceil(innerWidth * k), Math.ceil(innerHeight * k)]); }; // (every touch is the page's: it says where they were on the picture)
  root.classList.add('over-the-game'); ours(); addEventListener('resize', ours);
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, (e) => { if (link.P?.run?.state === 0) link.do('hangar.poke', JSON.stringify({ trigger: e.type, quality: settings.quality, res_setting: String(settings.resolution), dpr: +devicePixelRatio.toFixed(2), touch: matchMedia('(pointer: coarse)').matches, cpu_cores: navigator.hardwareConcurrency || null })); }, { capture: true, passive: true }); // (hangar_perf: kern/perfAlone.h)
  /* (our own share code, asked of the game before it is said to anyone) */ let mine = ''; net.game = new Others({ hud, net, link, yard }); const connect = net.connect.bind(net); net.connect = async (...a) => { mine = await yard().code(yard().design); return connect(...a); };
  return {
    restarts: false, lacks: ['rockRelief', 'threads'], threads: 1, viewer: null, stand: null, before: soon, ready: soon, counts: !!bridge.shaders, painted: (made) => hallUp(bridge, made), opened: nothing, started: nothing, readyTier: nothing, show: nothing, idle: nothing, booted: nothing, due: nothing, resize: nothing,
    changed: nothing, restartWanted: () => false, leaving: nothing, perfKept: nothing, picture: pictures(link, bridge), shot: () => bridge.shot?.(960, 72) || '', reported: (r) => !!bridge.report?.(JSON.stringify(r)), partDrawer: null, sound: (what) => audio.play(what), code: () => mine, partsOf: manyIn, gpu: () => null,
  };
}

// The splash stays till the hangar has been drawn once with all its shaders and pictures, or it can't be waited for any longer (the first start after an install makes every shader)
const COVERED = 120000;
// made: told how many drawing programs there are
async function hallUp(bridge, made = () => {}) { for (const t = performance.now(); bridge.whole && !bridge.whole() && performance.now() - t < COVERED;) { if (bridge.shaders) made(bridge.shaders()); await new Promise((r) => setTimeout(r, 50)); } }

// A vehicle's picture for the Vehicles menu, as ../thumbs.js renderThumb: asked of the game, one at a time, and taken once it has drawn it (tools/native/app/pictures.cpp: it does so while the hangar is seen).
const EVERY = 60, PATIENCE = 20000, TONES = ['#82abc8', '#d5d9dc', '#c6cbcf']; // (ms; the backdrop: thumbs.js's three, toned as it does)
function pictures(link, bridge) {
  let turn = Promise.resolve(), asked = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const one = async (d, { size = SAVED_SIZE, quality = 0.8, alive = null } = {}) => {
    if (alive && !alive()) return null; const id = ++asked, L = d.parts.map(partOver); for (let i = 0; i < L.length || !i; i += PARTS_AT_ONCE) link.do('hangar.picture', id, i + PARTS_AT_ONCE < L.length ? 1 : 0, d.vertical ? 1 : 0, ...size, ...L.slice(i, i + PARTS_AT_ONCE).flat(), d.livery || '');
    for (const t = performance.now(); performance.now() - t < PATIENCE;) {
      await wait(EVERY); const s = bridge.drawn?.(id); if (!s) continue; if (s === 'none') return null;
      const at = s.indexOf(';'), [W, H, w, h] = s.slice(0, at).split(',').map(Number), b = toBytes(s.slice(at + 1)), n = W * H * 4; return encode(onBackdrop(b.subarray(0, n), W, H, shadowOf(b.subarray(n, n + w * h), w, h), TONES), ...size, quality);
    }
    return null;
  };
  return (d, how) => (turn = turn.then(() => one(d, how)).catch((e) => (console.warn('a vehicle’s picture', e), null)));
}

// how many parts the design in a code has (it throws: it isn't one). Only counted: what is in it, the game judges
const manyIn = (code) => { const { p } = JSON.parse(atob(String(code).trim())); if (!Array.isArray(p)) throw new Error('not a design’s code'); return p.length; };

// The others of a session, for net.js (its `game`; in a browser ../peersK.js): what each flies is told to the game, which builds, moves and draws them (kern/others.h); their name tags, and what is said of them, are here.
const PARTS_AT_ONCE = 400, SAID = { 1: (n) => [`${n} broke the sound barrier!`, 'good'], 2: (n, part) => [`${n}: ${part} broke off!`], 3: (n, part) => [`${n}: ${part} snapped off!`], 4: (n) => [`${n} crashed!`, 'bad'] }; // (kern/border/online.h SAW_*)
class Others {
  constructor({ hud, net, link, yard }) {
    Object.assign(this, { net, link, yard }); this.told = new WeakSet(); this.labels = null; this.tags = new Map();
    link.on('online.saw', (id, what, part) => { const p = net.players.get(id); if (p && this.labels) hud.toast(...SAID[what](p.name, part)); });
    link.on('run.began', () => { net.detach(); net.attach({}); }); link.on('run.over', (again) => { net.detach(); if (!again) net.leave(); });
  }
  realism() { return null; }
  // each one's vehicle, once; a tag for each in a flight, none for who has gone
  roster() {
    for (const p of this.net.players.values()) if (!this.told.has(p)) { this.told.add(p); this.yard().read(String(p.riding || p.designCode)).then((d) => { if (this.net.players.get(p.id) === p) this.tell(p.id, d, p.name); }, () => {}); }
    for (const [p, e] of this.tags) if (!this.labels || this.net.players.get(p.id) !== p) { e.remove(); this.tags.delete(p); }
    if (this.labels) for (const p of this.net.players.values()) if (!this.tags.has(p)) {
      const e = document.createElement('div'); e.className = 'mp-label'; e.innerHTML = `<b style="color:${p.color}">●</b> <span></span><small></small>`; e.querySelector('span').textContent = p.name; e.dataset.id = p.id; this.labels.append(e); this.tags.set(p, e);
    }
  }
  // one is in another vehicle now: told again
  afresh(p) { this.told.delete(p); this.roster(); }
  tell(id, d, name = '') { const L = d.parts.map(partOver), up = d.vertical ? 1 : 0; for (let i = 0; i < L.length || !i; i += PARTS_AT_ONCE) { const more = i + PARTS_AT_ONCE < L.length; this.link.do('online.design', id, more ? 1 : 0, up, ...L.slice(i, i + PARTS_AT_ONCE).flat(), more ? '' : `${d.livery || ''}\n${name}`); } }
  attach() { this.labels = document.createElement('div'); this.labels.id = 'mp-labels'; document.getElementById('flight-ui').append(this.labels); this.roster(); }
  detach() { this.labels?.remove(); this.labels = null; this.tags.clear(); }
  take() { this.roster(); }
}
