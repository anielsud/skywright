// The words for each kind of vehicle (vehicleKind.js: plane | heli | rocket | car | bike | boat). go: the big button; again / restart: the end and pause menus; time: the stats' clock;
// ready: the setup's title; verb / ing: "you'll fly alone", "you're flying alone"; landings: what the stats count.
const FLY = { go: 'FLY', verb: 'fly', ing: 'flying', again: 'Fly again', restart: 'Restart flight', time: 'Flight time', ready: 'Ready for take-off', check: 'Flight check', landings: 'Landings' };
const DRIVE = { go: 'DRIVE', verb: 'drive', ing: 'driving', again: 'Drive again', restart: 'Restart drive', time: 'Drive time', ready: 'Ready to drive', check: 'Drive check', landings: 'Jumps landed' };
const SAIL = { go: 'SAIL', verb: 'sail', ing: 'sailing', again: 'Sail again', restart: 'Restart voyage', time: 'Sailing time', ready: 'Ready to sail', check: 'Sea check', landings: 'Landings' };
export const WORDS = { plane: FLY, heli: FLY, rocket: FLY, car: DRIVE, bike: DRIVE, boat: SAIL };
export const words = (k) => WORDS[k] || FLY;
