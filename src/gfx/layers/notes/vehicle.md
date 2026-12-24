# A vehicle's drawing: what to know

**It is drawn by the works themselves.** [`kern/build/show.h`](../../../../kern/build/show.h) (`struct Show`, one per vehicle on show) makes its
materials, lists, table and drawables with the pen ([`kern/pen.h`](../../../../kern/pen.h)) from the vehicle it built, and says each frame what
changed. The page's side, [`vehicleShow.js`](../vehicleShow.js), loads the materials, gives the pictures (`Pictures`: three's textures, one copy a
layer) and the frame's numbers (`seen`: where it is, the eye, the sun in the cabin, the heat, its moving pieces, the lamps). `Shown` is the vehicle
a layer has now: `is(what, how)` makes it again when it is another one, `frame` draws it. The same `Show` is used in flight, for the other players
(`peers.js`), in the hangar, for its stand, in the tunnel and in the pictures; what differs is the room (`FLIGHT`: levels, heat; `BUILDER`; `PICTURE`).

- **A frame**: `showFrame` answers done, MORE (another tape: its records are full) or ASKS (pictures it needs the numbers of: `showAsks`).
- **The page's own meshes** (a stand, a shock diamond hung on a part) are given to it as `loose` ones: `showLoose`, by the paint record paints.js makes of any material.
- **Another scheme's pictures, or something hung on it**, make it `stale`: made again the next frame.
- **Checked** by the suite `showk` (tools/test/showk.js): every vehicle's tape, against the lists, paints and rules it was built from, in flight, hurt, and in the hangar.
- `vehicle.js` still draws from three's materials, by the same rules, for the layers not yet moved (airportArea.js, airWater.js, sites.js). It goes with them.

The rest are the reasons for those rules, measured as they were chosen (names of functions are those of the JavaScript of the time; Classic: three's own drawing, gone).

- **It draws what the works made.** `src/built.js` has a vehicle as batches (its pieces of one paint in one list, each with its place in a table) and a few
  meshes that draw by themselves (`solos`: a disc, a flame, a live panel, a folding leg, the head-up display). All made in `kern/build`.
- **Batching: one mesh per batch, a part table.** Every part's copy of its geometry carries its row (CUSTOM0.w); the
  vertex stage reads that row's matrix (4 texels, RGBA32F, one table for the whole vehicle) and the drawable's transform
  is the vehicle root's. Measured on this Mac (M1 Pro, Chrome, Kestrel: 100 parts in 18 batches, load average 40-60
  from other agents, so indicative): option b 22 draws, core frame CPU 0.37 ms, 6.4 KB of part table a frame; option a
  (one drawable per part, `VEH.mode = 'a'`) 101 draws, 0.39-0.40 ms, 100 transforms (6.8 KB). The Mac hides GL draw cost;
  on the tablet each draw is the expensive part (#474: ~7-20 µs a draw, ~60 µs a program switch at 4x throttle), so b's
  80 fewer draws are worth ~1-2 ms there against one 6.4 KB texture upload. Chosen: b.
- **Materials from the three material, once.** `harvest()` runs the material's `onBeforeCompile` chain on three's own
  physical (or basic) shader text: the uniform objects it attaches are the live ones (FOG, the heat uniforms, CABIN, the
  livery's tables), and the patched text says which patches are present. One program per blend mode; the combination is
  feature flags in parameters. A hook with uniforms the layer doesn't know, or a relief it doesn't know, is reported once
  (console.warn). Patches recognised by their text: liveDisplays.js `tint` (a live panel's emissive times its vertex
  colour: `ch2.w`), boatParts.js's relief (deck, vinyl, carpet: one kind per material, no uniform; relief kinds 4-6).
  three's sheen (the boats' vinyl seats) is in the material (P6b: it was the speedboat's seat colour difference).
- **The livery's program size follows the livery** (#642 fault 2). `vehicle_low.mat` writes the livery's layer loop out
  by hand (the loops note in `CONVENTIONS.md`), so every program held all 24 layers (liveries.js `MAXL`): 17,095 SPIR-V
  fragment instructions and 176 texture reads of program (shader_size.py, static). What executes was never that: a part
  with no livery skips it on a coherent uniform branch (`fB.w`), and a liveried one tests `i < livN` and its mask bit
  before each layer's 6 `texelFetch`es (plus one `textureGrad` where a decal covers the pixel), as Classic's loop does.
  But Adreno pays for untaken code (registers, instruction cache), so `VEH_LIVN` now compiles 0, 8 or 24 layers in and
  the layer picks the bucket per vehicle from its livery's layer count (`liveryMax`): no livery -> `vehicle_low_l0`
  (2,970 instructions, 8 reads), 1-8 layers (every stock livery: 4-8) -> `vehicle_low_l8` (7,703, 64), more -> the
  24-layer `vehicle_low`, kept. Blended and clipped parts go by their own material: no livery -> `_blend_l0` / `_clip_l0`
  (3,098 / 2,983), else the 24-layer outputs (no stock part). **Per vehicle, not per batch:** with one program per batch
  the Dragonfly's body (two coplanar surfaces in two batches, a plain dark one and the liveried red one) showed the red
  one: Filament breaks the tie by material, three by material id (`painterSortStable`), and with one program for all of
  a vehicle's opaque batches the order is the one it was (the comparison set's Dragonfly views failed 3 of 4 per batch,
  pass as before per vehicle). A 4-layer bucket measured 5,355 / 36 (two stock liveries): not kept. Programs a vehicle
  uses: 2 (an opaque bucket and `_blend_l0`), as before; 4 new outputs in all to pre-warm (D1). The parked aircraft and
  the boats (airportArea.js, airWater.js: `makeInstance` with no `livMax`) keep the 24-layer opaque program and get the
  `_l0` blended one. **Since #642 vehicle lean, an opaque batch with no livery draws with `vehicle_low_l0` whatever the
  vehicle's bucket** (and the parked aircraft's and boats' unliveried 'b' batches too): the same pixels, 2,739 instructions and 8
  reads against `_l8`'s 6,308 and 64 (the livery's 3,569 / 56 it never took: a coherent `fB.w` branch, but the Adreno pays for
  untaken code). The per-vehicle rule above was for the Dragonfly's tie, which the lining's polygon offset (below) decides now;
  the all-vehicles sweep (22 designs, 4 views, New before / after) moved no view's difference to Classic by more than +0.8 / 255
  mean (animation noise: control surfaces, rotors, crew). Liveried batches keep the vehicle's bucket. Baking the livery into a texture
  once per paint was rejected: the layers are evaluated in vehicle space from `livPos` (no unique surface UVs to bake
  into) and their edges are anti-aliased by the pixel's footprint (`px` from `dFdx(livPos)`, decals' `textureGrad`),
  which changes with the view, so a bake would not match Classic at every distance. Classic's own vehicle programs at Low (three's GLSL read back
  from the page with a Tempest and a Speedboat flown, measured the same way): one per combination, 356-2,495
  instructions and 0-29 reads without a livery, 1,240-2,820 and 13-36 with one (its loop's body once, ~7 reads). So
  `_l0` is about one of Classic's larger plain programs (it holds every combination), and `_l8` is still ~3x Classic's
  liveried ones: the price of the written-out loop, which a measured loop on the tablet could remove.
- **Frame-wide values are the core's global slots** (P6b): both materials are `SG_GLOBALS 1`, and the layer sends a
  material instance's own values (colour, grime, heat, cabin sun, nav clock, clip plane, the lamps' clock) only when they
  change. The vehicle layer's packet bytes a frame (`P.at` around its update, 12 s from the runway, New, vehicle and
  sky only): Kestrel 25.9 KB before, 9.3 KB after; Centipede 65.0 KB before, 21.6 KB after. What is left is mostly the
  part table (64 bytes a part, uploaded whenever any part moved: a spinning propeller moves every frame); sending only
  the moved rows (a sub-rectangle per run of rows) is the next saving if it matters.
- **Draw-time hooks.** three ran `material.onBeforeRender` (planeMaterials.js `tickFx`: the lights' clock and night)
  and the lamps' `onBeforeRender` (navLights.js `tick`) while drawing; the layer calls them in its update, with a stub
  renderer (canvas size, pixel ratio).
- **Built's solos are drawn one by one** (their own matrixWorld): clipped gear struts, rotor and propeller
  discs, live cockpit panels once they move, and every mesh a damage or swap evicts. Crew are out (their own port), as
  are three ShaderMaterials (the landing-light beams and the fighter's HUD glass: below) and debris (`Debris` takes
  broken parts out of the root: another owner).
- **Clipped gear struts** (aircraft.js `animateRetract`: one world-space plane per retracting leg) draw with
  `vehicle_low_clip`: the plane as a parameter (`clipP`, sent when it changes; 1e6 when the gear is down) and a discard,
  in a variant only those struts use, so every other part keeps early depth rejection. Against Classic mid-retraction
  (Centipede, gear at 0.45 and 0.2, four views): within the noise of the unclipped pair. On the Centipede the clipped
  part sits inside the skin, so unclipped and clipped differ by a few hundred pixels at most; designs whose gear folds
  into a thin wing show more (not shot).
- **Live cockpit panels** (liveDisplays.js): needles, cards and lamps rewrite the panel mesh's positions every frame in
  the cockpit view; it's one of Built's solos, and the layer re-sends its positions (buffer 0
  only) when their version moves. The screens' canvas textures are uploaded again when their version moves, through
  `gfx.uploadImage` of the rectangle each redrawn screen covers: the layer wraps the panel's `drawScreen` (an instance
  property, New mode only) to record them, copies each rectangle into a scratch canvas as liveDisplays.js' `uploadRegion`
  does, and rebuilds the mip chain once. Measured (cockpit view, 10 s, engine running, load 12-17): Kestrel, 1 screen:
  29 uploads, 213 KB and 0.37 ms each; positions 6.3 KB a frame, 0.007 ms. Viper, 6 screens: 65 updates of 139
  rectangles (2.1 a time, 127 KB each), 2.9 ms per update (about 0.3 ms a frame averaged); its scratch-canvas copy and
  the mip rebuild are most of that. Classic sends the same rectangles.
- **The fighter's HUD (liveHud.js): drawn since #642 P9 by its own layer, `F.hud` (layers/hud.js, notes/effects.md).** What the port
  took from this note: At Low there is no post-processing, so the overlay reduces
  to one more draw of the combiner quad straight after the scene (`post.js`: `renderer.render(scene)` then
  `renderHudOverlay`): depth test off, blending One / OneMinusSrcAlpha, the green written as is (no tone mapping, sRGB
  encoding or fog), from the cockpit only; elsewhere the quad is drawn in the scene like glass. A port is one owned
  material in the HUD channel (order 56..63, blending transparent, depth culling off, unlit, no `acesFilmic`), the
  ladder and tape R8 textures, the canvas texture (`uDyn`, the same sub-rectangle path as the screens) and the ~15
  uniforms the mesh's `onBeforeRender` computes (called from `update`, as the lamps' hook is).
- **Pinning a vehicle for a comparison** (vehicle.py): the lamps' clock is `performance.now()` read inside the draw-time
  hooks, so the pin wraps each hook and gives it a fixed time (`window.__vehT`, default strobes off); never freeze the
  page's clock (the game's time-budgeted loops would stall). A fast rotor hides blades with `Math.random()`, so the
  pin's `updateVisuals` runs with `Math.random` fixed; rotor angles, wheel spin and suspension compression (the paused
  car's settle differs launch to launch, Classic against Classic too) and the bulbs' strobe (`ac.time`) are set.
- **The lamps were never larger or whiter in New**: the first port's "larger and whiter in daylight" was the clock
  (Classic shot mid-strobe, New between flashes, and the beacon the other way round). Pinned, the Kestrel chase view
  matches at a flash-off moment (0.0016 / 255) and mid-flash (0.006 / 255).
- **A livery is laid over the vehicle at rest.** A batch's shapes don't say where they are on it (`livPos`), so the layer works it out from each piece's
  place as the batch is made.
- **Cabin linings and the skin's turned-in copy (fixed in New).** The works (`kern/build/cabins.h`) give a skin cut open by a cabin its triangles
  again turned in, coincident with the cabin's BackSide lining (vehicleParts.js heliIn, cabIn2, capsuleIn). Either can win
  the depth tie: three draws the lower material id first, and ids depend on what was loaded before, so Classic's Dragonfly
  body is red in one session and grey in another (its studio picture often grey). New drew the lining last: grey in the
  hangar, the tunnel, the pictures and flight. A BackSide opaque instance now gets a polygon offset (1, 4) and always loses:
  red with its RESCUE titles. Batches are also made in three's order (material id).
- **The Dragonfly cockpit residual (#703's +14 / 255 on the canopy frame inside):** after the lining fix, at #703's pose
  (islands, 10 h, the seat looking left 1.9 rad and down 0.55) it is the other way and small: the frame is ~10 / 255 darker
  red in New on 1.4% of the frame (mad 0.77). Judged a tone difference; not chased further.
- **The hangar's crew after a vehicle change (fixed, people.js).** The hangar crew layer's root is the design group, the same
  object whatever is loaded; a vehicle with as many crew meshes as the last kept the last one's figures (their meshes still
  have parents: their old parts). The Viper showed no pilot, the Tempest and Hornet after it a pilot standing on the wing.
  `stale` now also asks that each figure is still under the root, and one figure is checked every frame.
- **Residual, not found:** in the Dragonfly's cockpit view the cabin-lit interior (seats, floor, the canopy frame inside)
  is 4-7 / 255 brighter in New (2.5% of pixels over 8 / 255). Hiding every blended part on both sides leaves it as it
  is, so it is not the glass; the panel's emissive screens match, so it is the lighting of cabin-lit parts (cabin light
  `ca` / `cg`, the cabin sun, or the AO order). The other vehicles' cockpit views pass.
  #642 H1 (second part), probed again (islands runway, 10 h, the pilot's seat looking left 1.9 rad and down 0.55, then left
  1.2 and up 0.9): the walls, seat and crew match within 1-3 / 255. What is brighter is the canopy frame's red skin seen from
  inside (+14 / 255 red, about 1% of the frame): a livery skin with clearcoat 0.85 and cabin light (1, 0, 1, 0), so neither
  `ca` nor the glow does anything there. Probes on both sides: glass hidden, sun off, clearcoat near 0, bump 0: each leaves
  the difference; envLite off: 17 against 22 (from 63 against 77). Both what envLite gives and what the rest gives are
  about 1.2-1.3x in New, and envLite's inputs are the same (frameGlobals.js copies FOG's), so it reads as that face's albedo
  (its livery layer, grime or per-vertex roughness / metalness on the frame's inner face), not its light: the next thing to read
  is the livery's colour there on each side. Not fixed. (A probe trap: setting `clearcoat = 0` on a batched material in Classic recompiles it
  and a paused frame then draws nothing there; set it near 0 instead.)
- **Residual, not found:** the Centipede's three-quarter view: a 1-2 px band along the wing's lower trailing surfaces
  sits at a different place in New (0.65% of pixels over 8 / 255; Classic against Classic: 0.005%). It is an edge
  between near-coplanar faces, not shading; depth resolution of those faces (Filament's reversed depth) is the likely
  cause, not confirmed.
- **Cabin finishes and night lamps:** `vehicle_low_fin` (VEH_FIN), the player's own vehicle in flight on High and Ultra: `isFine` lots, the kind per vertex as a relief's (`materialMerge.js FINISH`), a deck's lamps front and back packed in CUSTOM1.w. Medium, Low and the hangar draw them as plain paint. Left out on purpose: the per-cab box occlusion (the baked cabin light has it).
- **Not ported:** transmission /
  iridescence / normal maps (none on vehicle parts at Low), Medium and above (shadows, the reflection environment:
  Filament's own, #642 decision 1).
- **The chase view's level** (#642 vertex cost, `vehicle.js VEH_LOD`). From the chase camera (~20 m, pose A) the Kestrel's
  60.5k triangles were 26k of its 32k on screen under a pixel's area (`tools/gfx/vertcount.py`): each shades whole 2 x 2
  quads of a 3,000-7,700-instruction fragment program, and hiding the vehicle saved 6-8 ms on the tablet in both renderers
  (Classic draws the same meshes). Each batch's mesh now carries a second index after its own (`lodIndicesOf`: every
  part's triangles simplified to within 6 mm with meshoptimizer, across attribute seams with the normal and uv weighed in;
  the vertices kept), 33.8k triangles in all, 60 ms at build; the drawable draws it while 6 mm is under half a pixel from
  the camera (drawing-buffer height and fov, 10% hysteresis), never in the hangar, option a, or for an evicted or
  broken-off part. On screen at A: 31.8k -> 17.3k triangles, 25.9k -> 11.4k of them under a pixel; 49.6k -> 24.8k
  vertices. Chosen by pictures (New against New, zoomed): 1 cm with a low normal weight (9.6k triangles) smudged the tail
  stripe and lost the wing's panel lines; 6 mm with 0.05 shows nothing past the strobes' noise. The diagnostics' 'A / B
  vehicle full detail' rows time it on the tablet.
- **The lean family in the game** (#642 vehicle lean adopt; `vehicle.js` leanKind / leanBuild / leanStep, the bake
  `kern/vehicle.cpp` paint, explained in [`vehicleLean.js`](../vehicleLean.js), programs `gfx/materials/vehicle_lean.mat`, CONVENTIONS.md "A cheap vehicle
  program"). Per batch (and per mesh drawn by itself in the hangar's way), `leanKind` picks:
  - `vehicle_lean_grime` for a panelled skin (its one panel map as AO, roughness and bump; `_skin` if its grime is 0),
    `vehicle_lean_cc` / `_px` for a plain part with / without clearcoat, `vehicle_lean_glass` for a canopy;
  - (#642 vehicles rest) `_grime_w` / `_skin_w` / `_e1_w`-`_e3_w` for an airliner's skin with its window map (one read
    more, its own uv: the bake's second uv set); `_skin` for a tyre (its roughness and bump map, no skin hook: skinK 0);
    `_skin_r` for a bump map and a roughness map of its own (world.js M.paint: the boats, the helicopter, struts);
    `_rmap` for brushed metal (a roughness map alone); `_decal` for a decal mesh (soot, walkway, wear: blended, its map
    or alpha map); a palette material (map, roughness and metalness maps of a few texels, read nearest: the parked
    planes' kit strip) as `_px` / `_cc` with its texels baked per vertex. neutral 1x1 maps count as none,
    and a sheen whose colour is black (the bikes' satin car paint: three adds nothing for it) as no sheen;
  - a liveried skin's triangles split by the bake: plain ones (one paint colour, baked per vertex) on the skin's program,
    edge ones (a band's edge, a checker line, a flame or a decal crosses them) on `_e1` / `_e2` / `_e3` by how many of the
    part's layers vary over them, after two levels of subdivision of their edges longer than 6 cm (position-keyed, both
    sides of a seam split alike: no T-junction);
  - an edge triangle more than 3 layers cross (the bikes' merged skins, 4-6 layers) is split further, up to `LEAN.many`
    (2) more levels of its own edges, until at most 3 cross each child; a child still crossed by more takes `_e3` with its
    first 3 (vehicleStats lean.trimTris: none on the stock vehicles);
  - **fallback triangles** stay on today's program: a vertex colour that is not grey under an edge, inside the cabin (a
    non-default cabin light or sun: the cockpit's walls and floor), or more than 3 layers on a triangle never split;
    since #642 vehicles rest from a mesh of only their own vertices (compactTo);
  - **today's programs** for the rest: relief (cockpit tubs, seats, boats' decks and vinyl), sheen with a colour (the
    boats' vinyl, upholstery), the instrument panels' atlas (map + emissive + roughness maps), unlit materials (dials,
    nav-light lenses: MeshBasicMaterial), nav lights, additive flames, clipped struts; in flight any evicted, swapped or
    scorched part (laid out by itself).
  - (#642 vehicles rest) In flight today's whole mesh is no longer kept: the heat glow past Mach 1 is the lean family's
    own pass (`vehicle_lean_heat`: blended over the batch's lean triangles, the paint dimmed by the glow's share and the
    glow added, shown only while `uHeatC > 150`), and a break-up piece draws its part's runs in the lean lists
    (`leanPiece`: the bake's runs per range), its fallback triangles from their mesh. `LEAN.on = false` (the diagnostics'
    'A / B vehicle today's programs') still rebuilds the vehicle on today's programs alone (a rebuild: cheap to keep).
  - **Other layers' vehicles** (#642 vehicles rest, `leanOther`): the parked planes (airportArea.js parkedBuild: each
    plane a cull piece, drawn full (`PARKED_LV` err 0: simplified, a wheel cover's dark lining came through its paint, even at 1 cm); past 800 m the stand-ins as before; no subdivision of their edge triangles (a merged skin grew ten-fold under
    it), their many-layer triangles fallback), the windsock's pole and the
    sites' vehicle meshes (the marina's moored boats, the rocket: vehItem), the traffic's boats (one level chosen per
    frame by the nearest boat), the pattern plane, the helicopter and the balloons (each mesh its level by its distance:
    `TRAFFIC_LV`). Their paint is baked once at build; they never repaint.
  - The chase view's level (#707) is classified on its own: each simplified triangle is plain or edge by its own corners,
    so a stripe crossing a merged triangle goes per pixel there too.
  - The hangar's batches bake after the build, a batch a frame (`leanStep`): an edit shows at once on today's programs and
    the lean drawing takes over in the next frames. A held part only moves rows of the part table: nothing is baked again.
  - A colour, finish or grime the bake took (`snapOf`) that changes is a rebuild (none of the stock materials animate one).
