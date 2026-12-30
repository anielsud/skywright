// The engines of what drives and sails (the 'drive' and 'marine' ones), and how many cylinders each has. Their recordings: kern/engines.h ENG_REC; what a boat's water and a gearbox add is made: kern/speaker.cpp motor().
export const MOTOR = { dirtbike: { cyl: 1 }, sportbike: { cyl: 4 }, v8: { cyl: 8 }, outboard: { cyl: 6 }, inboard: { cyl: 8 }, jetski: { cyl: 3 } };
export const MOTORS = Object.keys(MOTOR); // (their numbers there: Motor::KIND)
export const isMotor = (kind) => kind in MOTOR;
