# The game in C++

Owner's direction (2026-12-22): bring the whole game over, then tune. The end state (#642): one C++ game, WebAssembly in
browsers and native on Android and iOS. Menus stay web pages. This says how the pieces fit, what is refactored on the
way, and which approach each subsystem takes.

## What is wrong with today's shape

1. **Three copies of the world.** JavaScript objects hold the state, a three.js scene graph describes it, a layer
   (`src/gfx/layers/`) reads that graph each frame and writes packets for the render core. 140 files import three.
2. **Fifteen little compiled modules**, each with its own memory. Every call copies its arrays in and out, and the
   JavaScript between them decides what runs.
3. **The C++ is browser-only.** Vector instructions, memory and 32-bit addresses are WebAssembly's: none of
   `kern/*.cpp` compiles for a phone.
4. **"What is the ground here?" asks about eight systems in turn** (terrain, road decks, squares, water, pad, ramps, helipads,
   marina), making objects as it goes, for every wheel, hull point and debris piece.
5. **Fixed shapes are built by code at load.** A part's shape depends only on its colour and detail level, yet over a
   megabyte of JavaScript (parts, cockpits, crew, hangar, stunt kits) makes them again on each device.

## Target

    menus, HUD text, sound output, online play      JavaScript, thin
        |  input, settings, commands   ^  state block, events
    game/  sim      vehicles, boats, bikes, debris, walker, traffic, people, birds
           world    ground, roads, buildings, trees, water: one query structure
           stream   what is wanted near the camera, jobs out, results in
           scene    what is drawn this frame, written straight as core records
           build    today's kern/: ground pieces, city, roads, trees
           base     maths, memory, vectors, random numbers, jobs
    gfx/core        the renderer (Filament)

- **On the page, one memory**: `game` lives in `gfx/core`'s. A mesh or a frame's records made there reach the renderer
  without a copy in JavaScript. Done: `src/lentK.js` starts `kern/game.cpp` as a guest there. It stays a file of its own, built to run at
  any address (`kern/build.sh`), because two of them live at once: the session's and a World's. On a phone they are linked together.
- **In workers, one module**: `build` alone. Done: `kern/build.cpp` (the ground and roads, the baked pieces, the city), handed out by
  `src/buildK.js`: one instance and one heap a worker, a job's memory given back as soon as its answer is copied out.
- **Jobs are bytes in, bytes out**, with no pointers inside. In browsers they are messages to workers, on a phone the
  same functions on threads. Shared memory is not required: it is missing in some browsers.
- **The state block** is one struct at a fixed address, its JavaScript offsets generated from the C++ header. HUD, sound
  and online play read it once a frame. Things that happen (a hit, a splash, a message) go through an event queue.
- **Nothing in `game/` knows what runs it.** `kern/simd.h` and `kern/mem.h` hold every platform difference.

## Refactors, in order

1. Foundation: the existing C++ compiles for arm64 and gives the same answers there. Checked by running it natively
   on the Mac.
2. One module on the page and one in workers, instead of fifteen. (The workers' is done: New York's four hold about 380 MB at Low,
   490 at Medium; as three modules each, 630 and 730. The page's: the game and the renderer share a memory. The small kernels it runs
   itself stay apart: those that work in bursts are let go once they have grown (`kernMod.js` `burst`), and the terrain's grids and the road
   network (`field`, `net`) are read by JavaScript as views of their memory, which a memory that grows for others would keep dropping: they
   move in when what reads them has.)
3. One ground and collision structure, asked in batches.
4. The scene graph goes, a layer at a time, as each subsystem's draw side moves to `scene`.
5. A subsystem's JavaScript is its test reference while it is ported, and is deleted once it ships. Its answers for the test cases
   are kept as recorded results. No permanent twins.

## Approach for each piece

| Piece | Today | Keep or change |
|---|---|---|
| Vehicle physics | rigid body, substeps, per-part forces, contact impulses | Keep the model: it is what flying feels like. Flat arrays, no allocation, all contact points asked at once |
| Ground queries | about eight systems asked in turn | Change: a grid of cells, each listing only what is in it. Most cells: terrain alone |
| Buildings, trees, walls | several grids of objects | Change: the same cells, boxes and discs as arrays |
| Traffic | cars as objects on lanes | Keep the rules. Arrays by lane, sorted, so each car looks only at the one ahead |
| People, birds | per-object, skinned | Keep the look. Arrays; far ones stepped less often |
| Vehicle parts, cockpits, crew, hangar, stunt kits | code runs at load | **Change: store them as models.** The builders become a tool that runs before release. Colour stays a material setting. Done: 85 of the 94 vehicle parts (`tools/models/`, `src/partModels.js`). A live instrument panel is stored as data too (`src/liveDisplays.js`). A part can be swapped for one made in Blender (`tools/models/made/README.md`). The hangar building too (`tools/models/hangar.mjs`), and the stunt parks, the canyon jump and the water parks (`tools/models/parks/`): their shapes, the triangles you can drive on and what steers you round them; a stunt park's ground pad is coloured from the real ground, so the game makes it. The airport's buildings and ground equipment, and the launch complex's masts, tanks and blockhouse (`tools/models/airport.mjs`); what follows the ground there (fence, landside road, pipes, spillway) is still made by the game. The marinas' docks (`tools/models/marina.mjs`): one harbour, one river landing; the ramps down from the land are the game's. The nine legs and floats whose struts are routed round the design are made with the joints (`kern/gear.h`) |
| Joining parts (skin blend, fillets, wells) | depends on the player's design | Done: the whole build, from a design's list of parts to what's drawn, in one memory (`kern/build`, `src/shop.js`): the stored parts, their paint, the skins joined, the fittings, seats, suspension, cabins and their light, the thinning, what moves it, and what a crash does to it. The page gets lists to draw from and three.js objects only for its people, the head-up display and what draws by itself (`src/built.js`). Held to what it was by `tools/test/wholek.js` |
| Streaming (tiles, squares, trees, city) | several streamers, each with its own queue | Change: one queue, nearest first, one budget |
| Draw layers | read the scene graph | Change: write records from the arrays |
| Sky, clouds, weather, effects | particles as objects | Port with arrays, one particle system (done for the effects: `kern/fx.h`; what an explosion or a splash is made of is there too) |
| Destruction | objects and proxies | Done (`kern/wreck.h`). All debris is stepped in one pass on the ground in its own memory, what lies still costs nothing, and records are written only when something moved. The page is asked a few things a blow (which building is here, what stands near), never once a frame |
| Sound | synthesised with Web Audio | Done: one mixer in C++, `kern/speaker.cpp`, on a thread of its own: the page's audio thread on the website (`src/speakerWorklet.js`), Android's in the app (`tools/native/app/speakerHost.cpp`). What is too far, or hidden by something louder, isn't made |
| Online | WebRTC | Stays JavaScript, reads and writes the state block |
| Menus, HUD | web page | Stays |

## Streaming and drawing, in detail

Today six streamers (squares, outer tiles, far field, city, trees, real-world data) each keep a camera track, a
distance sort, a queue, a "what is due" pass and a share of the frame's milliseconds. All of it moves to one structure in
the `game` module; JavaScript keeps only what it alone can do: fetch a file, post to a worker.

- **Items.** A piece of a place (a square of ground, an outer tile, a city tile, a tree cell) is a row: kind, square, level
  drawn, level wanted, what it waits for. Rows sit in a dense grid per kind, so "what is near" walks cells, not maps
  keyed by text.
- **One track, one scan.** The camera's smoothed track is worked out once a frame. Every kind's reach, level distances
  and drop distance are numbers in a table.
- **One queue.** Priority is a function of distance to the track, kind and level. What to fetch, what to send to a worker
  and what to show come out as a short list of commands, nearest first, whatever the kind.
- **One budget.** Showing and merging spend the same frame share. Something waiting too long goes regardless.
- **Results stay put.** A worker's reply is copied into the module once. Physics, merging and drawing read it there, and
  sending it to the renderer hands over the address, not another copy.
- **What a change implies is worked out where it happens**: the mask of ground already covered, skirts, fades and holding
  the old piece until the new one can be drawn are state on the row, not callbacks between streamer and layer.

Order, each one shipped by itself:

1. The scheduler, with the squares on it (the largest, and the one the others wait for).
2. Outer tiles and far field: heights and colours a whole grid at a time in C++ (`kern/field.cpp`). A tile then takes about
   a millisecond, so it stays on the page and needs no worker.
3. City and roads. (Done: every building's boxes, `kern/solids.h`: what a shot, a crash, a blast or a sound asks of them
   is asked there, and a box becomes a JavaScript object only when something happens to it.)
4. Trees and grass. (Done: `kern/woods.h` makes them, on the page or in a worker; `kern/grove.h` keeps them once each, by cell,
   and writes what is drawn as the renderer's own records and blocks. The layer asks each frame for what has changed and sends
   it on as it is: the shape the other layers' drawing should take.)
5. The small layers' draw side, then the scene graph goes. (Done: boats, the helicopter, the circuit plane and signals, `kern/movers.h`. Its
   `Rig`, a thing drawn in pieces, some of them spinning, with a near and a far form, is there for the others. The light, haze
   and sky of a frame, `kern/air.h`: the World's numbers go in as one run, what is made of them is one run of floats, and every
   reader (the frame-wide slots, the dome, the sea, clouds, rain, falls) is a list of which of them its material takes, sent what
   differs. Those readers are drawn whole by `kern/skies.h` (the sky's table and dome, the clouds, the decks, rain and snow, the flare) and `kern/waters.h` (the sea, shores, lakes, streams and falls).
   The airfield's moving things, `kern/airfield.h`. The hangar's room and the wind tunnel's, `kern/shed.h` (its smoke: `kern/flow.h`), the railways
   and the river, `kern/tracks.h`, an explosion's flash, `kern/flash.h`, the flight's effects, `kern/effects.h` (its particles; a boat's wake and a rocket's streaks: `kern/trails.h`; the vapour cone, plasma, booms and heat shimmer: `kern/sonic.h`), a fighter's head-up display, `kern/hud.h`, the effects on the whole picture above Low, `kern/screen.h`, a vehicle's painted shadow at Low and Medium, `kern/softShadow.h`. They write the renderer's finished records (`kern/record.h`), which the
   page appends to its packet as they are. A flight has no three.js scene: `src/place.js` lists what stands in it,
   and only what moves is looked at in a frame. What stands and goes about in the world (the airport, the signs, the bridges, the street's furniture, a wrecked building's debris, the parks and landmarks) is
   drawn by `kern/things.h`: a layer file hands each mesh over once and says what it is; which of a vehicle's running lights are lit, and its landing lights' drawing, are `kern/nightlamps.h`. What a flight sounds, scores and shows of itself is worked out in C++ and only painted by the page or played by the mixer (`kern/speaker.cpp`): the living world's sounds, the engine voices and the callouts, `kern/heard.h`; the ring race, the landing challenge and the launch pad, `kern/missions.h`; the cockpit's signals and what heavy g does to sight, `kern/cockpit.h`. The landmark bridges are stored models (`src/bridges.js`, baked by `tools/bake/bridges.mjs`: again after a new network bake).
   The building walls' pictures are stored (`assets/walls/`, painted by `tools/bake/walls.py` when the painter or its photographs change); the game only loads them.
   The runways and their lights stay in JavaScript: a frame of
   them is a few compares (`layers/shown.js`). The city's signs are laid out whole by `kern/signs.h` (shops, street blades, Times
   Square's screens), and sent from there (`kern/things.h signs`); the page only loads their picture (`src/signs.js`). The ground is drawn whole by C++: `kern/land.h` has every piece of streets, outer land, terrain and road
   ribbon in sets, picks which program each needs where it is, and shows, holds and swaps them in one pass; `kern/streets.h` makes
   the streets' meshes, `kern/farland.h` draws the far field. What the materials' numbers are read from is copied into its memory
   once a frame (`src/landK.js feed`) and compared, so nothing is worked out again until one of them changes: about one frame in 700 over New York. The far city: `kern/horizon.h` chooses what draws what and makes its
   meshes whole, in the renderer's own layout. The near city: its meshes come from the worker ready to hand on, and
   `kern/town.h` chooses what each group, cell and roof draws, which low tiles are wanted, and which buildings get their
   relief and in what order. Every drawable of the city is a row there: what it shows and what the renderer was last told, so
   a frame sends what changed. `kern/cityDraw.h` makes and draws all of it, near and far, and `kern/homes.h` the towns' houses, by
   the pen. The queues of worker jobs stay JavaScript until the building is one worker module; then they
   move whole.)
   Left in the render core until it is next built: its own copy of the city's levels (`gfx/core/citylod.inl`, `LOD_*`,
   `gfx.js lod*`, `gfx/test/order.html` part 7), which nothing in the game calls now.
   A vehicle in flight, yours and the other players': `kern/craft.h` holds its tree of pieces and what moves each (hinges,
   propellers, wheels, legs, doors, a bike's fork and arm, a car's links and axles), reads the vehicle's own block of numbers
   and writes the renderer's table of parts, all in one call a frame. The page still places what draws itself (crew, lamps,
   flames, discs, clipped legs) and says what is seen. The hangar's control
   check moves its vehicle with the same tree, over a stand-in for the numbers. The design itself is `kern/bench.h`: the
   parts list, its mirrored copies, every edit and its undo, the analysis and the control check. A vehicle's numbers are
   made of its design by `kern/made.h` (mass, strips, wheels, engines, hull; whether it is a plane, car, bike, boat or rocket; how real it is)
   and moved on by `kern/flight.h`; `src/flightK.js` shows the page one block of them, `src/aircraft.js` plays out what happened. A flight's frame is one call, `kern/play.h` (`src/playK.js`): the clock and slow motion,
   the engines' switch, the parts a long frame is cut into, the clamp on the launch pad, trees, buildings, birds and cars met, the stunt and water parks (`kern/parks.h`, `src/parksK.js`),
   broken-off pieces, the smoke and sparks, what there is to hear, heights passed and the flight's end. The page is told what to play, show and log. What stands at a point is still asked of
   the page (`World.treeHit`). The measuring tools and tests steer a flight through `F.steer`, called after each step; nothing breaks while it is set. The cameras are `kern/cameras.h` (`src/cameras.js`). The wind tunnel still turns its few hinges and
   propellers as three.js objects, its vehicle unbatched.
   The vehicle build, whole (branch `native/vehicle-whole`; nothing of it is wired into the game until all of it is there, then the
   JavaScript goes in the same change; no copies kept in step in between). `kern/build/`:
   - `model.h` the stored parts as one table (`tools/models/table.mjs`): nodes, shapes, paints, and what each part says of itself (its
     controls, seats, feet, wheels: numbers and node numbers, a fixed layout a tag). A shape is unpacked once and never written to: whatever
     changes one makes another, so every vehicle shares what it hasn't changed
   - `tree.h` a vehicle: its nodes in order, a node's place, tags, shape and paint, all plain numbers in lists
   - then what is there already, on that tree and not on lists handed over: join, fit, cut out of the cabins, crew, panels, livery, cabin
     light, merge, thin, batch, paint, and `craft.h` flies the same nodes
   - a paint is a record: what kind, its numbers, its pictures by number. The page draws the pictures and nothing else
   The page's side is one call, a design (numbers) in and a vehicle's number out, and questions asked of that number: what's under
   this ray, a part's box, show, dent, scorch, break off, mend, a seat's view. The hangar, a flight, parked and moored ones, the
   menu's pictures and other players' all ask the same.
   A vehicle being built has one module and one memory (`kern/works.cpp`, `src/worksK.js`): its parts' shapes are unpacked into
   it, and joining, fitting, cutting, thinning and painting read each shape where the step before left it. JavaScript holds a
   shape as a three.js attribute whose array is looked up each time, since a view of the memory is dead once that has grown
   (the Node tests end every view after every call, so holding on to one fails every time).

## Joining the game to the renderer (branch `native/join-core`)

Where it stands: `kern/` works out what is drawn, and for trees, the ground, the city, the air and the airfield it also writes the
frame's finished records (`kern/record.h`). But it can only write records about things that exist. Making and dropping a mesh, a
material instance, a drawable or a set of instances is still done in `src/gfx/layers/*.js`, so each layer asks its C++ for a list, keeps
its own table of ids, and calls `gfx.js` for each entry. That bookkeeping is most of the 0.8 MB of layers, and of the `*K.js` bridges.

What changes: one pen, `kern/pen.h`, that can write every record `gfx.js` can, on the game's side.

- **Ids.** One space a type, shared with the page while it still has layers: the pen takes them from `gfx.js` in blocks (`reserveIds`) and
  reuses its own. When the last JavaScript layer has gone, the pen has them all.
- **Materials by number.** The page fetches the material files and tells the pen, once, each material's id and its parameters' ids. A
  parameter is named in C++ by an enum made from the materials' own files, so a wrong name fails to compile.
- **Meshes stay where they were made.** A mesh record carries the address (`SG_FAR`), as trees do now.
- **Pictures** are the page's: it uploads a stored picture and tells the pen its texture id under the picture's number.
- **A layer is a struct in C++** with `make`, `frame` and `drop`. What it made is on its own list, so dropping it, or making it again after
  a lost graphics context, is the same for every layer and written once.
- **The page's part of a frame** is one call: the camera in, one run of records out, appended to the packet.
- **On a phone** the same run goes to `sg_frame` directly, with no page at all.

Two `game` modules live at once (the session's and a World's). Each has its own pen; what one made only that one drops.

Order: the pen and one layer all the way through (trees: its C++ is nearest done); then the layers whose C++ already decides (ground, city,
far city, airfield, air, water); then the vehicle and people; then the small ones (signs, lights, bridges, parks); the hangar and wind
tunnel last. A layer moves whole, its JavaScript deleted in the same change, checked by pictures before and after and by the records it
writes. The page's loading and worker queues stay as they are: place setup is the last job of all, once New York's baked map has a format.

## Order

Foundation, then ground, then vehicles, then traffic and people, then streaming and drawing, then what a vehicle's build works out on the device (its crew, the light in its cabin, its parts joined), then stored parts, then the rest.
Stored parts come late because they save code, not time: over the 22 stock vehicles the parts' own builders are about 3.5% of a build.
Done: the foundation, the ground and built structures (`kern/world.h`), the vehicles and their debris (`kern/flight.h`), a flight's frame (`kern/play.h`), the cameras (`kern/cameras.h`), the parks (`kern/parks.h`), buildings knocked about and every particle effect (`kern/wreck.h`, `kern/fx.h`), people (`kern/people.h`: the crowd, whoever is on foot, anyone knocked over; how the figures are posed
is `kern/folk/rig.h`: seats, controls, riders and the gait; the figures themselves, clothes and helmets and all, and their drawing, the rest of `kern/folk/`; the crowd's drawing `kern/throng.h`), street traffic and birds (`kern/traffic.h`), boats, helicopter, circuit plane and signals (`kern/movers.h`), the ground's drawing (`kern/land.h`, `kern/sheets.h`, `kern/farland.h`), the far city (`kern/horizon.h`), the near city's drawing (`kern/town.h`), a frame's light, haze and sky (`kern/air.h`), the sky, clouds, rain and snow (`kern/skies.h`), the water (`kern/waters.h`), the airfield's moving things (`kern/airfield.h`), which chunks of the layout are wanted, made and drawn (`kern/stream.h`), the city's boxes (`kern/solids.h`), the villages' houses (`kern/village.h`), trees and grass (`kern/woods.h`, `kern/grove.h`), the outer land's
grids (`kern/field.cpp`), what of it is streamed and when (`kern/geo.h`), the minimap (`kern/minimap.h`; the road graph stays JavaScript
and hands over a lane when a car first drives it, until the network moves with streaming).
Ground is first because everything else stands on it. Each step ships on its own with the game playable.

## Memory

One heap a module (`kern/mem.h`). What stays between calls is in it, with its free blocks listed by size, so that finding
room doesn't get slower as a place fills up (a city is some 40,000 boxes and thousands of pieces); one job's working arrays
are in an arena, given back all at once.

## Numbers are names

Things kept once and shared (paints, pictures, shapes, looks, facades) are found by number in a table. The number is a name: it may be
compared for "the same one", and nothing else. It says when the session first met the thing, so the same design or tile gets
other numbers on another day. Where an order is needed (what is drawn first, which run comes before which), it comes from the
thing being built: its nodes, parts or rows, in the order they stand there.
Two bugs came from reading an order into a number: facades, and a vehicle's paints (#794). The Node tests hand out the paints' numbers in a
scrambled order (`kern/build/paint.h paintNew`, `works.shaken`), so code that does it fails there every time. A new shared table gets the same.

## Checks

A port gives the reference's answers: exactly where it is the same arithmetic, or within a stated tolerance where the
approach changed. Speed is looked at when a piece feels wrong or is suspicious, not measured for each change.
