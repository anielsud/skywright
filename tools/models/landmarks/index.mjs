// New York's landmarks as models of their own, kept in assets/models/places.bin.gz (bake.mjs), a piece each, by the names kern/places.h has them by. kern/landmarks.h stands them, kern/sited.h draws them.
import wheel from './wheel.mjs'; import cyclone from './cyclone.mjs'; import globe from './globe.mjs'; import museum from './museum.mjs';
export const LANDMARKS = { 'Wonder Wheel': wheel, Cyclone: cyclone, Unisphere: globe, 'Guggenheim Museum': museum };
