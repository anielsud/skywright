# The vehicle build, all of it in compiled code (working notes: goes before the PR does)

Nothing is wired into the game until the whole list is done; each step is checked against today's JavaScript by a Node suite (`buildk` first).

Decisions
- One tree (tree.h). A step adds nodes, marks them OFF, or gives one another shape. Never writes into a shape it doesn't own.
- A node that hangs on nothing but isn't its part's first (a bike's stand-in wheel) keeps its own place (up = -1, W = its own).
- A paint is a record (paint.h): numbers, flags, picture numbers, look number. The page turns a paint's NAME (shop, name, args) into a record once
  (src/paints.js: today's factories), and pictures into textures. Everything made from a paint (cabin lit, heated, scorched, merged, livery, tinted) is
  a record edited in C++. The layer reads records.
- A step that needs a paint the page hasn't described yet stops and says which (as modelWants does); the page gives them and calls again.
- Part definitions (parts.js PARTS: category, wing, engine, gear...) go in once as numbers (defs.h).
- Live panels: the needles' mesh and the screens' quads are made and moved in C++; the page draws the canvases (liveScreens.js) and the signals.

Order: [x] stored parts [x] live panels [x] paints [x] defs [x] noses, joins, seats, seams (skinBlend.js) [x] fit (fitK.js, carRig.js) [x] nav lights
[x] cut out of cabins (interior.js) [x] crew + riders (crew.js, crewLod.js, bikeParts.js wireRiders) [ ] near/far [ ] livery (liveries.js)
[ ] cabin light (cabinLight.js) [ ] merge [ ] thin [ ] batch (acBatch.js, materialMerge.js) [ ] craft.h on the same nodes
[ ] info/hull (parts.js partInfo) [ ] stations [ ] hangar picking, preview, thumbs [ ] traffic, parked, moored [ ] wind tunnel [ ] dents, scorch, break-off, mend [ ] peers
[x] nine code-built parts stored [ ] missing cockpit looks back [ ] switch over, delete the JavaScript, pictures, full run, one PR
