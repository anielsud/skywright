// The page's side of the log (kern/border/log.h): each record the game makes of a flight is sent for statistics, under its own name. The sending, the consent, the app's version and the browser's own facts are
// analytics' (analytics.js); the report's note and picture are flightPage.js's.
const EVENTS = { flightEnd: 'flight_end', partLost: 'part_lost', onFoot: 'on_foot', missionDone: 'mission_done', space: 'space', autoQuality: 'auto_quality', flightPerf: 'flight_perf' };

// capture(name, props); perf(props): flight_perf's, also kept by the page (the next start's record, the tests)
export function flightLog(link, capture, perf) {
  for (const [event, name] of Object.entries(EVENTS)) link.on(`log.${event}`, (text) => {
    try { const props = JSON.parse(text); capture(name, props); if (event === 'flightPerf') perf?.(props); } catch (err) { console.warn(name, err); } // (statistics never break a flight)
  });
}
// the black box's last two minutes -> { path, events }
export function blackBox(link) { const a = link.ask('log.report'); link.frame(); return a.then(([text]) => (text ? JSON.parse(text) : {})); }
