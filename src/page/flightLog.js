// The page's side of the log (kern/border/log.h): each record the game makes of a flight is sent for statistics, under its own name. The sending, the consent, the app's version and the browser's own facts are
// analytics' (analytics.js); the report's note and picture are flightPage.js's.
const EVENTS = { flightEnd: 'flight_end', partLost: 'part_lost', onFoot: 'on_foot', missionDone: 'mission_done', space: 'space', autoQuality: 'auto_quality', flightPerf: 'flight_perf' };

// The app can be closed without a word in the middle of a flight. The game tells flight_end as it would be now every 20 s (log.flightDraft); the last is kept here until the flight's own comes, and what is still
// here at the next start is sent then, with the time it was made. keeps(): are statistics on?
const OPEN = 'skywright.flightOpen', forget = () => { try { localStorage.removeItem(OPEN); } catch { /* no storage: nothing was kept */ } };
export function flightLeft(capture, on) {
  let d = null; try { d = JSON.parse(localStorage.getItem(OPEN)); } catch { /* cut short: dropped */ }
  forget(); if (on && d?.props && d.at > 0) capture('flight_end', { ...d.props, recovered: true }, d.at);
}

// capture(name, props); perf(props): flight_perf's, also kept by the page (the next start's record, the tests)
export function flightLog(link, capture, perf, keeps = () => false) {
  link.on('log.flightDraft', (text) => { if (keeps()) try { localStorage.setItem(OPEN, JSON.stringify({ at: Date.now(), props: JSON.parse(text) })); } catch { /* no room: this one isn't kept */ } });
  link.on('log.flightEnd', forget);
  for (const [event, name] of Object.entries(EVENTS)) link.on(`log.${event}`, (text) => {
    try { const props = JSON.parse(text); capture(name, props); if (event === 'flightPerf') perf?.(props); } catch (err) { console.warn(name, err); } // (statistics never break a flight)
  });
}
// the black box's last two minutes -> { path, events }
export function blackBox(link) { const a = link.ask('log.report'); link.frame(); return a.then(([text]) => (text ? JSON.parse(text) : {})); }
