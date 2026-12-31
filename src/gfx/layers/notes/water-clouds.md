# Water, clouds and weather port notes (#642 P5b)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide).

Drawn by C++ through the pen, each layer a struct: `kern/waters.h` `Sea` ([`water.js`](../water.js), `world.water`: the sea plane, the core's shore, the layout's water, the lakes), `Ribbons` and
`Falls` ([`falls.js`](../falls.js), `world.streams.group`, `world.falls.group`); `kern/skies.h` `Cumulus` and `Decks` ([`clouds.js`](../clouds.js), `world.clouds.mesh`: the puffs; `world.deck`: both
overcast decks), `CloudSea` ([`space.js`](../space.js)), `Drops` ([`precip.js`](../precip.js), `world.rain`, `world.snow`), `Flare` ([`flare.js`](../flare.js)). All of them are set up in one call when the place
is ready (`kern/setup.h`), out of what C++ has already: `WaterBed` (the depths, the shore: `kern/waterBed.h`), `Spilt` (the streams' and the falls' ribbons: `kern/spill.h`), `FarWater` (the outer tiles' depths and dry squares: `kern/farWater.h`). The page says which of it is to be seen. The haze is read from `kern/air.h` where it lies. The suite is `tools/test/airdraw.js`.

- **Blended draws and the blend order.** All blended layers here are in `ORDER.transparent` with a global blend order of
  `renderOrder x 2 (+ 1)`: three sorts blended objects by renderOrder, then by the projected depth of the object's
  origin, then by creation order. With a global blend order Filament ignores distance, so ties three would break are
  broken by hand: the two decks (one renderOrder) by their projected depth each frame, the puffs after the waterfall
  ribbons (both renderOrder 2; the falls are made first), the rain before the snow. A blended port with a renderOrder of
  its own should take a value in this scheme.
- **One set of numbers, several programs.** The water's numbers are one set (`Sea::numbers`, from `WaterBed` and `FarWater` as they are that frame), read by an instance for each program (the plane, the shore, water whose corners know their depth), and by one more with a
  city's ponds' own colours. An instance is made for the first piece that needs it.
- **The waves** (#979) are a wind sea worked out by a Fourier transform (`kern/swell.h` `Swell`): 48 moments of a 48 m square that repeats, made 3 a frame after a place opens and kept in memory with their smaller sizes. Each frame the two
  moments either side of now are run into each other for three sizes (48, 271 and 7.3 m) and sent as three pictures. What of the slopes is too fine for a pixel makes the water rougher there, so nothing glitters far off.
- **What stands over the water is mirrored in it** (`Sea::reflect`): the ground, city and bridges drawn once more from under the water, smaller and with blurred sizes. `water_low.mat` reads it along the mirrored ray, and lets no sun
  glitter where something in it stands before the sun. Not at Low, nor from high up. Such a view leaves draws out by its own near and far (`core_views.inc`): its projection has no useful far plane.
- **The point in a pixel** is worked out from the ray, not read from the corners: each corner is moved towards the eye by its own share, and two pieces of water did not meet otherwise.
- **Water that streams** is its squares' (`kern/squares.h`, drawn with the squares' water): the sea is left out where a square is.
- **The puffs** are laid out, lit, wrapped round the camera and sorted in C++ (`CloudField`, kern/skies.h; the World holds a handle of it), and sent only when the sort is made again (25 m of the camera's way, or new light). The World reads back
  only the clouds' middles, for its thermals.
- **The drops** are kept and moved in C++. The World says how far they have moved since the last frame drawn, so a step costs it a few sums and the drops move once a frame.
- **The sky's table** is shared by the layers that read it ([sky.md](sky.md)).
- **Rain is 1 px lines** in Classic too (three's `LineSegments` are GL lines, 1 px in WebGL): the core's lines match. Snow
  is points with three's size attenuation (size x drawing-buffer height / 2 / depth).
- **Testing animated layers** with `parity.py`: pin game time with `--js` (`world.t`, then a `world.update(0, ...)`), reset the decks' noise offset (`world.deck.u.off`) (the drops start at random places: two
  runs differ in them). To move the camera after the pose (into a
  cloud, above the deck) call `world.update(0, cam, zero, [])` afterwards, so renderOrder and the fog follow it with no
  time passing.
- **Not ported:** from high up (`FOG.fogSpace > 0`, about 6 km and up) Classic's puffs and decks take the full height fog
  with the from-space sums; here they keep the near-ground forms. `include/sg_instances.glsl`'s usage comment names an `#include`, which `gfx/build/materials.py`'s include scanner
  then tried to resolve; the scanner now skips `#include`s inside comments, so `sg_instances.glsl` can be included (the
  materials here still read their record with their own two-line `texelFetch`).
