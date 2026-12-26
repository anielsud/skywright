// Where things are in the wind tunnel (drawn by C++: kern/rooms.h, which has the same numbers): air blows along +Z, from the contraction to the fan; the model's centre of mass sits at
// (0, Y0, 0).
export const Y0 = 5; // height of the model's centre (the test section is 10 high)
export const FAN = { y: 6.6, z: 26 }; // the fan's axle: its height, and the wall it stands in
export const SECTION = { x0: -8, x1: 8, y0: 0, y1: 10, z0: -14, z1: 14 };
