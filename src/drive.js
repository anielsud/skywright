// Driving modes for cars (four wheels or more). The realism choice (REALISM in aircraft.js) is a plane idea; for a car
// the same three slots are the driving modes, with their own names and their own feel. What the modes do: kern/made.h DRIVE,
// and RIDE for a bike's rider, under the same names.
//
//   Easy  (arcade): the steering is sharp, sticky tyres, an invisible hand keeps the wheels down (it can't roll over),
//                   a yaw helper points the car where you steer, and a gentler top speed.
//   Racer (pilot):  grippy race tyres, traction control (the wheels never spin away your steering) and ABS (you can
//                   steer while braking hard), and the handbrake throws it into a drift that the car holds for you.
//                   Like Easy it won't roll over in a turn (a kid's tall, narrow build would), but it helps less.
//   Pro   (sim):    no help at all: road tyres, the steering only stops where the car would tip in a steady turn, a
//                   wheel that spins or locks slides, the handbrake can spin you, and a hard swerve can roll it.
export const DRIVE = {
  arcade: { id: 'arcade', name: 'Easy', desc: 'Sharp steering, sticky tyres. It can’t roll over. Gentle top speed.' },
  pilot: { id: 'pilot', name: 'Racer', desc: 'Race tyres, traction control and ABS. Handbrake + steer to drift!' },
  sim: { id: 'sim', name: 'Pro', desc: 'No help: real tyre grip, wheels spin and lock, and you can roll it.' },
};
