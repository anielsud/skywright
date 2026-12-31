// The flight setup: place, who to fly with, time, moon, weather, how it flies, mode and start; FLY.
import { LOCATIONS, WEATHER, REALISM, MODES } from './lists.js';
import { kindOf, isLand, words, modeChoice, BOAT_STARTS, LAND_STARTS, AFLOAT_STARTS, bestHour } from './words.js';
import { $, esc, ui } from './ui.js';

// Moon phase choices for the flight: [id, label, moon age in days (null = today's real phase)]
export const MOONS = [['real', 'Tonight’s real moon', null], ['full', 'Full', 14.77], ['half', 'Half', 7.38], ['crescent', 'Crescent', 3.5], ['new', 'No moon', 0]];

// flightCfg: the choices, changed here and read by the flight
// online: whether others can be flown with here
export function flightSetup({ hangar, LS, flightCfg, audio, hud, net, startFlight, online = true }) {
  function timeLabel(t) { const h = Math.floor(t), mm = Math.round((t - h) * 60); const lab = t < 5 || t > 20.5 ? 'Night' : t < 7.5 ? 'Dawn' : t < 11 ? 'Morning' : t < 15 ? 'Midday' : t < 17 ? 'Afternoon' : t < 17.75 ? 'Golden hour' : 'Sunset'; return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${lab}`; }
  if (LOCATIONS[flightCfg.location]?.hidden || !LOCATIONS[flightCfg.location]) flightCfg.location = 'islands'; // hidden/removed places move to Bora Bora
  // the ground start's name in the flight setup: where this vehicle will really start (see buildFlight)
  function groundStartLabel(s, loc) { return s.vertical ? 'On the launch pad' : s.heli && LOCATIONS[loc]?.rooftop ? 'On the rooftop helipad' : 'On the runway'; }
  function boatChips() {
    const cur = BOAT_STARTS.includes(flightCfg.boatStart) ? flightCfg.boatStart : 'marina';
    const chip = (id, label, extra = '') => `<button data-bs="${id}" class="${cur === id ? 'on' : ''}"${extra}>${label}</button>`;
    return chip('marina', 'At the marina') + chip('waterpark', 'At the water park', ` data-wpark${LOCATIONS[flightCfg.location]?.waterPark ? '' : ' hidden'}`) + chip('water', 'Out on the water') + chip('runway', 'On the runway');
  }
  // cars' and bikes' start choices (data-ls: flightCfg.landStart): the stunt park (the default), a street, the runway, and
  // the canyon jump where there is one (shown for the picked location)
  function landChips(amphib = false) {
    const cur = LAND_STARTS.includes(flightCfg.landStart) || flightCfg.landStart === 'runway' || (amphib && AFLOAT_STARTS.includes(flightCfg.landStart)) ? flightCfg.landStart : 'park';
    const chip = (id, label, extra = '') => `<button data-ls="${id}" class="${cur === id ? 'on' : ''}"${extra}>${label}</button>`;
    return chip('park', 'At the stunt park') + chip('road', 'On the road') + chip('runway', 'On the runway') + chip('track', 'At the race track', ` data-track${LOCATIONS[flightCfg.location]?.track ? '' : ' hidden'}`) + chip('evel', 'Daredevil canyon jump', ` data-evel${LOCATIONS[flightCfg.location]?.evel ? '' : ' hidden'}`)
      + (amphib ? chip('marina', 'At the marina') + chip('water', 'Out on the water') : '');
  }
  // a place with two airports: which one (flightCfg.rwy: its first runway); shown for a start at a runway or in the air
  const airportsOf = () => LOCATIONS[flightCfg.location]?.airports || [], airportChips = () => { const L = airportsOf(), cur = L.some(([, r]) => r === flightCfg.rwy) ? flightCfg.rwy : 0; flightCfg.rwy = cur; return L.map(([n, r]) => `<button data-rwy="${r}" class="${cur === r ? 'on' : ''}">${esc(n)}</button>`).join(''); };
  // a street start: which of the place's streets with something to see (flightCfg.sight: its name; none: another one each time)
  const sightsOf = () => LOCATIONS[flightCfg.location]?.sights || [], sightChips = () => { const L = sightsOf(), cur = L.includes(flightCfg.sight) ? flightCfg.sight : ''; return ['', ...L].map((n) => `<button data-sight="${esc(n)}" class="${cur === n ? 'on' : ''}">${esc(n || 'Surprise me')}</button>`).join(''); };
  // the race circuit: which of its laps (flightCfg.lap: kern/laps.h FULL, SHORT, RALLY); the ways the others take are closed
  const LAPS = ['Grand Prix lap', 'Short lap', 'Rallycross lap'], lapNo = () => (LAPS[flightCfg.lap] ? flightCfg.lap : 0), atTrack = () => flightCfg.landStart === 'track' && !!LOCATIONS[flightCfg.location]?.track;
  const lapChips = () => LAPS.map((n, k) => `<button data-lap="${k}" class="${lapNo() === k ? 'on' : ''}">${n}</button>`).join('');
  // its number, for the flight; those who fly together start at the same one
  function sightNo(session = null) {
    if (atTrack()) return lapNo();
    const L = sightsOf(), k = L.indexOf(flightCfg.sight); if (k >= 0 || !L.length) return k; if (session != null) return session % L.length;
    const last = LS.get('lastSight', {}), was = last[flightCfg.location] ?? -1, n = was < 0 || L.length < 2 ? Math.floor(Math.random() * L.length) : (was + 1 + Math.floor(Math.random() * (L.length - 1))) % L.length; LS.set('lastSight', { ...last, [flightCfg.location]: n }); return n;
  }
  function flightModal() {
    bestHour(flightCfg);
    const s = hangar.stats, kind = kindOf(s), W = words(kind);
    const m = ui.modal(`
    <h2>${W.ready}: ${hangar.design.name}</h2>
    <label class="lbl">Location</label>
    <div class="choice-row">${Object.values(LOCATIONS).filter((l) => !l.hidden).map((l) => `<button class="loc-card ${l.id}${flightCfg.location === l.id ? ' on' : ''}" data-loc="${l.id}"><span class="loc-online" data-online="${l.id}"></span><b>${l.name}</b><small>${l.desc}</small></button>`).join('')}</div>
    <div class="mp-online"${online ? '' : ' hidden'}>
      <div class="mp-head"><b>${W.verb[0].toUpperCase() + W.verb.slice(1)} together</b><div class="chips"><button data-on="1" class="${flightCfg.online !== false ? 'on' : ''}">With others</button><button data-on="0" class="${flightCfg.online === false ? 'on' : ''}">Alone</button></div>
        <label class="mp-name">Your name <input id="mp-name" maxlength="16" autocomplete="off" spellcheck="false" value="${esc(net.name)}"></label></div>
      <div id="mp-list"></div>
    </div>
    <label class="lbl">Time of day <span id="tlab">${timeLabel(flightCfg.time)}</span></label>
    <input type="range" min="0" max="24" step="0.25" value="${flightCfg.time}" id="time" class="time-slider">
    <label class="lbl">Moon</label>
    <div class="chips">${MOONS.map(([k, n]) => `<button data-moon="${k}" class="${(flightCfg.moon || 'real') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label class="lbl">Weather</label>
    <div class="chips">${Object.entries(WEATHER).map(([k, w]) => `<button data-w="${k}" class="${flightCfg.weather === k ? 'on' : ''}">${w.name}</button>`).join('')}</div>
    <label class="lbl">${modeChoice(kind, REALISM.pilot).label}</label>
    <div class="choice-row" id="mode-row">${Object.values(REALISM).map((r) => { const c = modeChoice(kind, r); return `<button class="opt-card${flightCfg.realism === r.id ? ' on' : ''}" data-r="${r.id}"><b>${c.name}</b><small>${c.desc}</small></button>`; }).join('')}</div>
    <label class="lbl">Mode</label>
    <div class="choice-row">${Object.entries(MODES).map(([k, mo]) => `<button class="opt-card${flightCfg.mode === k ? ' on' : ''}" data-m="${k}"><b>${k === 'free' && isLand(kind) ? 'Free Drive' : mo.name}</b><small>${mo.desc}</small></button>`).join('')}</div>
    <label class="lbl">Start</label>
    <div class="start-row"><div class="chips">${s.car && !s.heli ? landChips(!!s.boat) : s.boat ? boatChips() : `<button data-s="runway" class="${flightCfg.start === 'runway' ? 'on' : ''}">${groundStartLabel(s, flightCfg.location)}</button><button data-s="air" class="${flightCfg.start === 'air' ? 'on' : ''}">In the air</button>${s.floats ? `<button data-s="water" class="${flightCfg.start === 'water' ? 'on' : ''}">On the water</button>` : ''}`}</div>
    <div class="start-go"><button data-close>Back</button><button class="primary big" id="go">${W.go} ▶</button></div></div>`, 'wide');
    const el = m.el, sights = document.createElement('div'); sights.className = 'chips sights'; sights.style.margin = '8px 0'; if (s.car && !s.heli) el.querySelector('.start-row').before(sights);
    const showSights = () => { sights.hidden = !atTrack() && (flightCfg.landStart !== 'road' || !sightsOf().length); sights.innerHTML = atTrack() ? lapChips() : sightChips(); };
    sights.addEventListener('click', (e) => { const b = e.target.closest('[data-sight], [data-lap]'); if (!b) return; if (b.dataset.lap) flightCfg.lap = +b.dataset.lap; else flightCfg.sight = b.dataset.sight; showSights(); audio.play('click'); });
    const pick = (attr, key) => el.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => { flightCfg[key] = b.dataset[attr]; el.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b)); audio.play('click'); }));
    el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { for (const k of ['evel', 'track']) { const e = el.querySelector(`[data-${k}]`); if (e) e.hidden = !LOCATIONS[b.dataset.loc]?.[k]; } const p = el.querySelector('[data-wpark]'); if (p) p.hidden = !LOCATIONS[b.dataset.loc]?.waterPark; })); // the canyon jump, the race track and the water park: only where there is one
    const fields = document.createElement('div'), byAir = () => { const k = s.car && !s.heli ? flightCfg.landStart : s.boat ? flightCfg.boatStart : flightCfg.start; return flightCfg.mode === 'landing' || (k === 'runway' && !s.vertical && !(s.heli && LOCATIONS[flightCfg.location]?.rooftop)) || k === 'air'; };
    fields.className = 'chips airports'; fields.style.margin = '8px 0'; el.querySelector('.start-row').before(fields); const showFields = () => { fields.innerHTML = airportChips(); fields.hidden = !airportsOf().length || !byAir(); };
    fields.addEventListener('click', (e) => { const b = e.target.closest('[data-rwy]'); if (!b) return; flightCfg.rwy = +b.dataset.rwy; showFields(); audio.play('click'); });
    pick('loc', 'location'); pick('w', 'weather'); pick('r', 'realism'); pick('m', 'mode'); pick('s', 'start'); pick('ls', 'landStart'); pick('bs', 'boatStart'); pick('moon', 'moon');
    showFields(); el.querySelectorAll('[data-s], [data-ls], [data-bs], [data-loc], [data-m]').forEach((b) => b.addEventListener('click', showFields));
    showSights(); el.querySelectorAll('[data-ls], [data-loc]').forEach((b) => b.addEventListener('click', showSights)); // (after pick's own: what was chosen is known)
    el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { const r = el.querySelector('[data-s="runway"]'); if (r) r.textContent = groundStartLabel(s, flightCfg.location); })); // (a helicopter in New York: the rooftop helipad)
    el.querySelector('#time').addEventListener('input', (e) => { flightCfg.time = +e.target.value; flightCfg.hourSet = true; el.querySelector('#tlab').textContent = timeLabel(flightCfg.time); });
    el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { el.querySelector('#time').value = bestHour(flightCfg); el.querySelector('#tlab').textContent = timeLabel(flightCfg.time); })); // (each place at its best, till an hour is chosen)
    // ----- online sessions: everyone at a location flies together unless they pick "Alone" -----
    const list = el.querySelector('#mp-list');
    const renderOnline = () => {
      if (!list.isConnected) return;
      const on = online && flightCfg.online !== false, loc = flightCfg.location;
      el.querySelector('.mp-online').classList.toggle('off', !on);
      for (const b of el.querySelectorAll('[data-online]')) {
        const n = net.sessionsAt(b.dataset.online).reduce((a, r) => a + Math.max(0, r.count), 0);
        b.textContent = on && n ? `👥 ${n} flying` : ''; b.hidden = !(on && n);
      }
      if (!on) { list.innerHTML = `<p class="mp-note">You’ll ${W.verb} on your own. Nobody else will see your vehicle.</p>`; return; }
      const rows = net.sessionsAt(loc).filter((r) => r.count > 0);
      const target = rows.find((r) => r.count < r.max);
      const sess = rows.map((r) => `<div class="mp-row${r === target ? ' target' : ''}"><div><b>Session ${r.n}</b> · ${r.count} pilot${r.count === 1 ? '' : 's'}: ${r.names.slice(0, 4).map(esc).join(', ')}${r.names.length > 4 ? '…' : ''}
        <small>${esc(WEATHER[r.cfg.weather]?.name || '')}${Number.isFinite(r.cfg.time) ? ` · ${timeLabel(r.cfg.time)}` : ''}</small></div>
        <button data-join="${r.n}" ${r.count >= r.max ? 'disabled' : ''}>${r.count >= r.max ? 'Full' : 'Join'}</button></div>`).join('');
      const status = net.scanning && !rows.length ? 'Looking for other pilots…'
        : net.scanError ? `Couldn’t check who’s online. ${W.go} will try again, or ${W.verb} alone if there’s no internet.`
        : target ? `${W.go} joins <b>Session ${target.n}</b> (it keeps its own time of day and weather).`
        : `Nobody’s here at ${esc(LOCATIONS[loc].name)} yet. ${W.go} starts a session, and anyone who comes here joins you.`;
      list.innerHTML = `${sess}<p class="mp-note">${status}</p>${rows.length ? `<button class="mp-new" data-newsess>+ Start a new session with my time and weather</button>` : ''}`;
      list.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => fly({ join: +b.dataset.join })));
      list.querySelector('[data-newsess]')?.addEventListener('click', () => fly({ host: true }));
    };
    const scan = () => { if (online && flightCfg.online !== false && !net.scanning) net.scan(Object.keys(LOCATIONS), renderOnline); renderOnline(); };
    el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', renderOnline));
    el.querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { flightCfg.online = b.dataset.on === '1'; el.querySelectorAll('[data-on]').forEach((x) => x.classList.toggle('on', x === b)); audio.play('click'); scan(); }));
    el.querySelector('#mp-name').addEventListener('input', (e) => net.setName(e.target.value));
    const rescan = setInterval(() => { if (!list.isConnected) { clearInterval(rescan); return; } scan(); }, 15000);
    scan();
    const fly = async (choice) => {
      LS.set('flight', flightCfg); m.close(); clearInterval(rescan);
      if (!choice) { startFlight({ sight: sightNo() }); return; }
      const load = $('#loading'), txt = load.querySelector('p'); load.classList.add('show'); txt.textContent = 'Finding other pilots…';
      let o = null, err = null;
      try { o = await net.connect(flightCfg, choice); } catch (e) { console.warn(e); err = e; net.leave(); }
      txt.textContent = 'Generating world…';
      startFlight({ ...o, sight: sightNo(o ? net.room?.n ?? null : null) });
      if (err) setTimeout(() => hud.toast(choice.auto ? `Couldn’t go online, so you’re ${W.ing} alone.` : `${err.message} ${W.ing[0].toUpperCase() + W.ing.slice(1)} alone.`, 'bad'), 1500);
    };
    el.querySelector('#go').addEventListener('click', () => fly(online && flightCfg.online !== false ? { auto: true } : null));
  }
  return { flightModal };
}
