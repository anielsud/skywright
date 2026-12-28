// Cliff detail's settings, as the page has them (the squares' finer ground: kern/points.h).
export const CLIFF = { level: 'auto' }; // (main.js: settings.cliffDetail)
// the level a World of this tier gets: 0 off, 1 low, 2 full
export const cliffLevel = (tier, set = CLIFF.level) => (set === 'auto' || set == null ? (tier === 'low' ? 1 : 2) : Math.max(0, Math.min(2, +set || 0)));
