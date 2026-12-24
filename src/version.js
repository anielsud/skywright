// Build info. VERSION is bumped by hand; COMMIT and BUILT are stamped by the deploy workflow
// (.github/workflows/deploy.yml). Local checkouts show "dev".
export const VERSION = '1.452.0';
export const COMMIT = 'dev';
export const BUILT = '';
// a hash of the crew posture solver (kern/crew.h, src/crewK.js, src/crew.js, src/body.js, src/obstacles.js, assets/people/): solved postures stay valid until it changes
export const SOLVER = 'dev';
