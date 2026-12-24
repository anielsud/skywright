// The layers drawn by the render core in New mode (#642; the convention: src/gfx/layers.js, src/gfx/LAYERS.md). Each
// import registers one layer's draw side; a port adds its line here. Loaded by coreLoop.js only (New mode).
// One line per module so parallel ports each add a line and do not collide. Layers are created and updated in this
// order. Two groups:
//   1. the layers others read from in the same frame, in this order: the sky (its table bakes in its update; the decks'
//      copy, clouds.js, draws the sky's bake quad after it), then the frame-wide values (frameGlobals reads World state
//      set before core.frame);
//   2. every other layer, in alphabetical order of file name. A port adds its line here.
import './sky.js'; // (#642 P5a: world.sky, the sky table and the Low dome)
import './frameGlobals.js'; // (#642 P1: frame.globals, the frame-wide fog, sun and sky values: the global slots)

import './airport.js'; // (#642 P8: airport.ground, airport.lights: the airfield's paint and point lights)
import './airportArea.js'; // (#642 P8b: world.airportLOD, world.radar, world.beacon, world.sock, world.airfield.signs, airport.nameBoard, airport.fence: the rest of the airport)
import './airWater.js'; // (#642 P8b: traffic.birds, traffic.boats, traffic.pattern, traffic.heli: air and water traffic)
import './buildings.js'; // (#642 P2: world.towns.city, the city's buildings at Low)
import './clouds.js'; // (#642 P5b: world.clouds.mesh, world.deck)
import './destruct.js'; // (#642 P9: world.destruct.group, a building's debris, glass, rubble, scorch marks and burnt cavities)
import './devGrid.js'; // (dev.grid, the demonstration layer)
import './falls.js'; // (#642 P5b: world.streams.group, world.falls.group)
import './farfield.js'; // (#642 P1: farfield, the far terrain)
import './flare.js'; // (#642 Medium 3: post.flare, the sun's lens flare above Low)
import './flora.js'; // (#642 P4: world.flora.group, the trees and their impostors; canopy, the far canopy)
import './fx.js'; // (#642 P9: fx: every particle effect, moved in the vertex stage, a boat's wake, the rocket mode's speed streaks, the vapour cone, plasma sheath and boom's rings, the other players' too: kern/effects.h)
import './hangar.js'; // (#642 H1: env.root, hangar.props, hangar.designGroup, hangar.stand: the hangar)
import './hud.js'; // (#642 P9: F.hud, the fighter's collimated head-up display: kern/hud.h)
import './landmarkBridges.js'; // (#642 P3: world.towns.bridges, New York's landmark bridges at Low: towers, cables, suspenders)
import './layout.js'; // (#642 P3: world.layout.group, the baked layout's ground, streets and pavements)
import './layoutStructures.js'; // (#642 P3: world.layout.structures, the layout's retaining walls and railways)
import './lights.js'; // (#642 P9: F.nav, the landing-light beams and the landing light's pool on the ground)
import './peers.js'; // (#642 readiness: net.peers, the other players' vehicles in multiplayer)
import './people.js'; // (#642 P7: F.ac.crew, walker, world.crowd.group: the people at Low)
import './pictures.js'; // (#642 H1: pictures, the Vehicles window's and the part palette's pictures, offscreen)
import './precip.js'; // (#642 P5b: world.rain, world.snow)
import './roadStructures.js'; // (#642 P3: world.roadGroup.structures, the road network's bridges, tunnels and street lamps)
import './screen.js'; // (#642 Ultra post: post.screen, ambient occlusion, sun shafts, a crash's shock, heat shimmer: the core's own passes above Low; asked for by kern/screen.h)
import './space.js'; // (#642 world rest: world.space.sheet, the sea of cloud from high up)
import './sites.js'; // (#642 world rest: stuntPark, waterPark, evelJump, world.pad.group, world.marina.group, world.helipads.group, world.towns.landmarks)
import './signs.js'; // (#642 Medium content: world.towns.signs, the city's shop signs, billboards and street signs above Low)
import './roads.js'; // (#642 world rest: world.roadGroup.ribbons, the road tiles' tarmac, shoulders, pavements, kerbs and paths)
import './terrain.js'; // (#642 P1: world.terrain, world.patch, world.detail)
import './towns.js'; // (#642 towns: world.towns.chunks, world.towns.rails, world.towns.river: the towns' buildings outside a city, the railways, the canyon's river)
import './tiles.js'; // (#642 P1: world.tiles.group, the streamed terrain tiles)
import './traffic.js'; // (#642 P8: traffic.cars, traffic.signals: the road traffic, its blobs and lights, the signals)
import './tunnel.js'; // (#642 H1: tunnel-set, tunnel.model: the wind tunnel)
import './vehicleShow.js'; // (F.ac.root, the player's vehicle: kern/build/show.h)
import './water.js'; // (#642 P5b: world.water)
import './furniture.js'; // (#642: world.crowd.furn, the crowd's benches, hydrants and bins)
import './softShadow.js'; // (#642: the vehicle's painted shadow, Low and Medium: kern/softShadow.h)
import './flash.js'; // (#642: fx.flash, an explosion's flash on the ground)
