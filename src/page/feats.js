// The achievements (#895): what there is to do, what's done of it, and the screen that shows both, from the hangar and the pause menu. The game says that a thing was done (kern/feats.h, `run.feat`), once a flight; whether it is
// new, what it is called and how far along it is are here, kept on the device ('feats': { id: { d: when it was done, v: in what, m: how it flew, got: [..] or sum or top: how far } }). An id is for good: a changed one is lost.
import { PRESETS, LOCATIONS } from './lists.js';
import { modeChoice, KINDS } from './words.js';
import { designKey } from './pictures.js';
import { ui, esc } from './ui.js';

const PLACES = Object.values(LOCATIONS).filter((l) => !l.hidden), AIR = ['plane', 'heli'], LAND = ['car', 'bike'], fly = { start: 'air', mode: 'free' };
const BRIDGES = ['Brooklyn', 'Manhattan', 'Williamsburg', 'Queensboro', 'Triborough', 'Whitestone', 'Throgs Neck', 'George Washington', 'Verrazzano']; // (kern/feats.h BRIDGES)
// id; pic; name; what: what to do and where. on: the game's word for it, n: only with this number (else any), at: only at this place.
//   set: how many different numbers make it (of: what each is called; by: what is counted, the number unless said); sum: so much of them all together; stars: the best of five
//   go: what a tap sets up: kinds: what will do, take: what is brought in from the classics if the hangar has none of them; cfg: the flight's settings
const own = (kind, pic, name, take) => ({ id: `own_${kind}`, pic, name, what: `Build or change ${kind === 'plane' ? 'a plane' : `a ${name.toLowerCase()}`}, then take it out for a kilometre.`, on: 'flown', n: KINDS.indexOf(kind), own: true, take });
export const SECTIONS = [
  ['Flying', [
    { id: 'mach1', pic: '💥', name: 'Sound barrier', what: 'Fly faster than sound. The Viper can: full throttle, high up.', on: 'mach', n: 1, go: { kinds: ['plane', 'rocket'], take: 'Viper', cfg: fly } },
    { id: 'mach2', pic: '⚡', name: 'Twice as fast as sound', what: 'Reach Mach 2. Climb first: the air is thinner up there.', on: 'mach', n: 2, go: { kinds: ['plane', 'rocket'], take: 'SR-71 Blackbird', cfg: fly } },
    { id: 'mach3', pic: '🏎️', name: 'Mach 3', what: 'Three times the speed of sound, like the SR-71 Blackbird.', on: 'mach', n: 3, go: { kinds: ['plane', 'rocket'], take: 'SR-71 Blackbird', cfg: fly } },
    { id: 'strato', pic: '🌤️', name: 'Above the weather', what: 'Climb into the stratosphere. A jet or a rocket gets there.', on: 'high', n: 0, go: { kinds: ['plane', 'rocket'], take: 'Viper', cfg: fly } },
    { id: 'wings', pic: '🧑‍🚀', name: 'Astronaut wings', what: 'Fly 80 km up. Take the Rocket or the Stardust.', on: 'high', n: 1, go: { kinds: ['rocket'], take: 'Rocket', cfg: { start: 'runway', mode: 'free' } } },
    { id: 'space', pic: '🌠', name: 'Space!', what: 'Fly 100 km up, where space begins.', on: 'high', n: 2, go: { kinds: ['rocket'], take: 'Rocket', cfg: { start: 'runway', mode: 'free' } } },
    { id: 'home', pic: '🌍', name: 'Home from space', what: 'Go to space, come back and land safely. The Stardust is made for it.', on: 'home', go: { kinds: ['plane'], take: 'Stardust', cfg: fly } },
  ]],
  ['Landing', [
    { id: 'stars', pic: '⭐', name: 'Landing challenge', what: 'Land in the Landing Challenge. Softer and closer to the blocks gives more stars.', on: 'stars', stars: true, go: { kinds: AIR, take: 'Kestrel', cfg: { start: 'approach', mode: 'landing' } } },
    { id: 'butter', pic: '🧈', name: 'Butter', what: 'Touch down as soft as a feather: slower than 1 m/s.', on: 'butter', go: { kinds: ['plane'], take: 'Kestrel', cfg: fly } },
    { id: 'glider', pic: '🪁', name: 'No engine needed', what: 'Land safely in a glider, like the Kite.', on: 'glider', go: { kinds: ['plane'], take: 'Kite', must: true, cfg: fly } },
    { id: 'hurt', pic: '🩹', name: 'Still in one piece. Nearly.', what: 'Land safely with parts missing.', on: 'hurt', go: { kinds: AIR, take: 'Kestrel', cfg: fly } },
    { id: 'roof', pic: '🏙️', name: 'Rooftop landing', what: 'Land on a rooftop helipad in New York. Helicopters start on one: fly off and come back.', on: 'roof', go: { kinds: ['heli'], take: 'Dragonfly', cfg: { location: 'nyc', start: 'runway', mode: 'free' } } },
    { id: 'bridge', pic: '🌉', name: 'Bridge landing', what: 'Land on top of a bridge over the water. A helicopter makes it easier.', on: 'bridge', go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
  ]],
  ['Racing', [
    { id: 'rings', pic: '⭕', name: 'Ring race', what: 'Fly through all 12 rings in the Ring Race.', on: 'rings', go: { kinds: AIR, take: 'Hornet', cfg: { start: 'air', mode: 'rings' } } },
    { id: 'best', pic: '⏱️', name: 'Faster than before', what: 'Beat your own best time in the Ring Race.', on: 'best', go: { kinds: AIR, take: 'Hornet', cfg: { start: 'air', mode: 'rings' } } },
  ]],
  ['Stunts', [
    { id: 'loop', pic: '🔄', name: 'Loop the loop', what: 'Drive round the loop at the stunt park.', on: 'loop', go: { kinds: LAND, take: 'Dune Buggy', cfg: { landStart: 'park', mode: 'free' } } },
    { id: 'air', pic: '🦘', name: 'Big air', what: 'Jump the mesa at the stunt park: more than a second in the air.', on: 'air', go: { kinds: LAND, take: 'Dune Buggy', cfg: { landStart: 'park', mode: 'free' } } },
    { id: 'bowl', pic: '🥣', name: 'Round the bowl', what: 'Ride up the wall of the bowl at the stunt park, all the way round.', on: 'bowl', go: { kinds: LAND, take: 'Dune Buggy', cfg: { landStart: 'park', mode: 'free' } } },
    { id: 'evel', pic: '🏍️', name: 'Daredevil', what: 'Jump the canyon at the Grand Canyon.', on: 'evel', go: { kinds: LAND, take: 'Dirt Bike', cfg: { location: 'canyon', landStart: 'evel', mode: 'free' } } },
    { id: 'stop', pic: '🛑', name: 'Stopped in time', what: 'Jump the canyon and stop before the end of the road.', on: 'stop', go: { kinds: LAND, take: 'Dirt Bike', cfg: { location: 'canyon', landStart: 'evel', mode: 'free' } } },
    { id: 'mega', pic: '🚤', name: 'Mega jump', what: 'Take a boat over the biggest ramp at the water park.', on: 'mega', go: { kinds: ['boat'], take: 'Speedboat', cfg: { location: 'islands', boatStart: 'waterpark', mode: 'free' } } },
    { id: 'hoop', pic: '🏀', name: 'Through the hoop', what: 'Jump or drive through the hoop at the water park.', on: 'hoop', go: { kinds: ['boat'], take: 'Speedboat', cfg: { location: 'islands', boatStart: 'waterpark', mode: 'free' } } },
    { id: 'slalom', pic: '〰️', name: 'Perfect slalom', what: 'Go through every gate of the slalom at the water park.', on: 'slalom', go: { kinds: ['boat'], take: 'Jet Ski', cfg: { location: 'islands', boatStart: 'waterpark', mode: 'free' } } },
  ]],
  ['Exploring', [
    { id: 'maps', pic: '🗺️', name: 'World traveller', what: 'Go for a trip in every place.', on: 'flown', by: 'place', set: PLACES.map((l) => l.id), of: PLACES.map((l) => l.name) },
    { id: 'night', pic: '🌙', name: 'Night flight', what: 'Fly at night.', on: 'night', go: { kinds: AIR, take: 'Kestrel', cfg: { ...fly, time: 23, weather: 'clear' } } },
    { id: 'storm', pic: '⛈️', name: 'Storm flyer', what: 'Fly through a thunderstorm.', on: 'storm', go: { kinds: AIR, take: 'Kestrel', cfg: { ...fly, weather: 'storm' } } },
    { id: 'brooklyn', pic: '🌁', name: 'Under the Brooklyn Bridge', what: 'Fly under the Brooklyn Bridge in New York.', on: 'under', n: 0, at: 'nyc', go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
    { id: 'bridges', pic: '🚁', name: 'Under every big bridge', what: 'Fly under all nine big bridges of New York.', on: 'under', at: 'nyc', set: BRIDGES.map((_, k) => k), of: BRIDGES, go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
    { id: 'coney', pic: '🎡', name: 'All the fun of the fair', what: 'New York has a giant wheel and a wooden roller coaster right by the beach. Find them.', on: 'sight', n: 0, at: 'nyc', go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
    { id: 'globe', pic: '🌐', name: 'The whole world', what: 'A steel globe as tall as a twelve-storey building stands in a park near LaGuardia. Fly right up to it.', on: 'sight', n: 1, at: 'nyc', go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
    { id: 'spiral', pic: '🌀', name: 'Round and round', what: 'Find the white museum shaped like a spiral. It looks out over Central Park.', on: 'sight', n: 2, at: 'nyc', go: { kinds: AIR, take: 'Dragonfly', cfg: { location: 'nyc', ...fly } } },
    { id: 'tunnel', pic: '🚇', name: 'Light at the end', what: 'Drive through a long tunnel, in one side and out of the other.', on: 'tunnel', go: { kinds: LAND, take: 'Sport Bike', cfg: { location: 'lauterbrunnen', landStart: 'road', sight: 'The long tunnel', mode: 'free' } } },
  ]],
  ['On foot', [
    { id: 'walk', pic: '🚶', name: 'Good legs', what: 'Climb out and walk or run 1 km. It all counts, on any day.', on: 'walk', sum: 1000 },
    { id: 'mend', pic: '🔧', name: 'Handy with a spanner', what: 'Break something, climb out and repair it.', on: 'mend' },
    { id: 'jump', pic: '🪂', name: 'Geronimo!', what: 'Jump out of a plane and land by parachute.', on: 'jump', go: { kinds: AIR, take: 'Kestrel', cfg: fly } },
  ]],
  ['Builder', [own('plane', '✈️', 'My own plane', 'Kestrel'), own('heli', '🚁', 'Helicopter', 'Dragonfly'), own('rocket', '🚀', 'Rocket', 'Rocket'), own('car', '🚗', 'Car', 'Dune Buggy'), own('bike', '🏍️', 'Motorbike', 'Dirt Bike'), own('boat', '⛵', 'Boat', 'Speedboat')]],
  ['Secret', [
    { id: 'glow', pic: '☄️', name: 'Too hot to touch', what: 'Come back into the air so fast that it glows.', on: 'glow', secret: true },
    { id: 'splash', pic: '🏊', name: 'Wet landing', what: 'Land in the water by parachute.', on: 'splash', secret: true },
    { id: 'bird', pic: '🐦', name: 'Sorry, bird!', what: 'Bump into a bird.', on: 'bird', secret: true },
  ]],
];
export const FEATS = SECTIONS.flatMap(([, L]) => L);
const CLASSICS = new Set(PRESETS.map(designKey)); // (a classic as it comes is nobody's own; a new coat of paint makes it one)
export const isOwn = (design) => design.parts.length > 0 && !CLASSICS.has(designKey(design));

// the hangar's vehicle before another is brought in: put away in My vehicles if it's the player's own and isn't there as it is -> what it's called there, or null
export function putAway(LS, design) {
  if (!isOwn(design)) return null; const mine = LS.get('designs', []), key = designKey(design); if (mine.some((d) => designKey(d) === key)) return null;
  const base = (design.name || '').trim() || 'My Vehicle'; let name = base; for (let i = 2; mine.some((d) => d.name === name); i++) name = `${base.slice(0, 25)} ${i}`; LS.set('designs', [...mine, { ...JSON.parse(JSON.stringify(design)), name }]); return name;
}

// how far along one is -> [so many, of so many], or null for one that's simply done or not
export const along = (f, r) => (f.set ? [r?.got?.length ?? 0, f.set.length] : f.sum ? [Math.min(f.sum, r?.sum ?? 0), f.sum] : null);
// something the game said was done -> the kept ones with it in, and what's new: [{ f, done, now }] (done: with this, else only further on)
export function count(kept, what, n, { place, vehicle, mode, own: mine, date }) {
  const all = { ...kept }, news = [];
  for (const f of FEATS) {
    if (f.on !== what || (f.n != null && f.n !== n) || (f.at && f.at !== place) || (f.own && !mine)) continue; const r = { ...all[f.id] }, was = !!r.d; let done = true, on = false;
    if (f.set) { const k = f.by === 'place' ? place : n; if (!f.set.includes(k) || r.got?.includes(k)) continue; r.got = [...(r.got ?? []), k]; done = r.got.length >= f.set.length; on = true; }
    else if (f.sum) { if (was) continue; r.sum = (r.sum ?? 0) + n; done = r.sum >= f.sum; }
    else if (f.stars) { if (!(n > (r.top ?? 0))) continue; r.top = n; on = true; }
    else if (was) continue;
    if (done && !was) Object.assign(r, { d: date, v: vehicle, m: mode }); all[f.id] = r; if ((done && !was) || on) news.push({ f, done: done && !was, now: along(f, r) ?? (f.stars ? [r.top, 5] : null) });
  }
  return { all, news };
}
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
export const newsText = ({ f, done, now }) => (f.stars ? `${f.name}: ${stars(now[0])}` : done ? `${f.name}!` : `${f.name}: ${now[0]} of ${now[1]}`);

// the day it is where the player is, as '2026-01-31'
export const dayOf = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
// LS: what's kept on the device; hud, audio: to tell of a new one; flight(): what flies now, { place, vehicle, mode (its realism), kind, own } or null; capture: for the statistics; begin(go): a flight set up for one, from the hangar
export function featsPage({ link, LS, hud, audio, flight, capture = () => {}, begin, today = dayOf }) {
  const kept = () => LS.get('feats', {}), seen = () => LS.get('featsSeen', 0), done = () => { const K = kept(); return FEATS.filter((f) => K[f.id]?.d).length; };
  // how many are new since the screen was last looked at, on the hangar's button
  const badge = () => { const b = document.querySelector('#btn-feats i'); if (!b) return; const n = done() - seen(); b.hidden = !(n > 0); b.textContent = n > 0 ? n : ''; };
  link.on('run.feat', (n, b, c, what) => {
    const F = flight(); if (!F) return; const { all, news } = count(kept(), what, n, { ...F, date: today() }); if (JSON.stringify(all) === JSON.stringify(kept())) return; LS.set('feats', all);
    for (const x of news) { hud.toast(`🏆 ${newsText(x)}`, 'feat'); if (x.done) capture('achievement', { id: x.f.id, location: F.place, mode: F.mode, kind: F.kind }); } if (news.length) audio.play(news.some((x) => x.done) ? 'feat' : 'step'); badge();
  });
  const day = (d) => { const t = new Date(`${d}T12:00`); return Number.isNaN(+t) ? d : t.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
  function card(f, r, here) {
    const got = !!r?.d, hide = f.secret && !got, now = along(f, r), missing = f.of && !got && now[0] ? f.of.filter((_, k) => !r.got.includes(f.set[k])) : null;
    const under = got ? `${f.stars ? `${stars(r.top)} · ` : ''}${day(r.d)}${r.v ? ` · ${esc(r.v)}` : ''}${r.m ? ` · ${esc(r.m)}` : ''}` : '';
    return `<div class="feat${got ? ' got' : ''}"><span class="feat-pic">${hide ? '❔' : f.pic}</span><div class="feat-say"><b>${hide ? '???' : esc(f.name)}</b><small>${hide ? 'A secret. You will know it when it happens.' : esc(f.what)}</small>${got ? `<small class="feat-got">✓ ${under}</small>` : ''}${now && !got ? `<div class="feat-bar"><i style="width:${Math.round((100 * now[0]) / now[1])}%"></i></div><small>${now[0]} of ${now[1]}${f.sum ? ' m' : ''}${missing ? `. Still to go: ${missing.map(esc).join(', ')}` : ''}</small>` : ''}</div>${here && (f.go || f.own) && !hide ? `<button data-go="${f.id}">${f.own ? 'Build' : 'Try it'} ▶</button>` : ''}</div>`;
  }
  // back: what follows once it's closed (from the pause menu)
  function open(back = null) {
    const K = kept(), here = !back; LS.set('featsSeen', done()); badge(); let went = false;
    const m = ui.modal(`<h2>🏆 Achievements <small class="feat-n">${done()} of ${FEATS.length}</small></h2>
    ${SECTIONS.map(([name, L]) => `<h3 class="feat-h">${name} <small>${L.filter((f) => K[f.id]?.d).length} of ${L.length}</small></h3><div class="feats">${L.map((f) => card(f, K[f.id], here)).join('')}</div>`).join('')}
    <div class="modal-foot feat-foot"><button data-close class="primary">${here ? 'Close' : 'Back to the game'}</button></div>`, 'wide', () => { if (!went) back?.(); });
    m.el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { const f = FEATS.find((x) => x.id === b.dataset.go); went = true; m.close(); audio.play('click'); begin(f.own ? { build: f.take, kind: KINDS[f.n] } : f.go); }));
  }
  badge(); return { open, badge };
}
// how it's flown, as its kind's own choices are called (Pilot, Kid ...)
export const modeName = (kind, R) => (R ? modeChoice(kind, R).name : '');
