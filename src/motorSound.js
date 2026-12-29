// The engine voices of what drives and sails, made rather than recorded: cars, motorbikes and boats (the 'drive' and 'marine' engines), and how many cylinders each has. The plane engines are recordings; a dirt bike
// through a Cessna's sounded like a Cessna. What each does (its revs, gearbox, mix): kern/heard.h Motor. What it's built of (its firing pulse, exhaust, extras): kern/speaker.cpp
export const MOTOR = { dirtbike: { cyl: 1 }, sportbike: { cyl: 4 }, v8: { cyl: 8 }, outboard: { cyl: 6 }, inboard: { cyl: 8 }, jetski: { cyl: 3 } };
export const MOTORS = Object.keys(MOTOR); // (their numbers there: Motor::KIND)
export const isMotor = (kind) => kind in MOTOR;
