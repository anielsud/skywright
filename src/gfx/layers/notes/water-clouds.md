# Water, clouds and weather port notes (#642 P5b)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide).

Layers: [`water.js`](../water.js) (`world.water`: the sea plane, the core's shore, the layout's water, the lakes),
[`clouds.js`](../clouds.js) (`world.clouds.mesh`: the puffs; `world.deck`: both overcast decks),
[`precip.js`](../precip.js) (`world.rain`, `world.snow`), [`falls.js`](../falls.js) (`world.streams.group`,
`world.falls.group`). Frame-wide fog values go per material instance for now ([`liteFog.js`](../liteFog.js), from
`shaders.js` `FOG` and the scene's fog, as Classic's programs read them). The global slots have landed
(`frameGlobals.js`, `SG_GLOBALS`): moving these materials to them, and dropping `liteFog.js`'s per-frame feed, is a follow-up.

- **Blended draws and the blend order.** All blended layers here are in `ORDER.transparent` with a global blend order of
  `renderOrder x 2 (+ 1)`: three sorts blended objects by renderOrder, then by the projected depth of the object's
  origin, then by creation order. With a global blend order Filament ignores distance, so ties three would break are
  broken by hand: the two decks (one renderOrder) by their projected depth each frame, the puffs after the waterfall
  ribbons (both renderOrder 2; the falls are made first), the rain before the snow. A blended port with a renderOrder of
  its own should take a value in this scheme.
- **One object, many game materials.** The game's water shares one uniform set (`waterMat.userData.U`) between several
  ShaderMaterials (plane, shore, layout water, a city's ponds with their own colours): the layer makes one material
  instance per (program, uniform set) and picks the owned output from the material's `defines`.
- **Meshes that stream.** The layout's water meshes come and go with its chunks; `water.js` scans the layout's group
  every 10 frames for them (by name, `layout water*`) and makes or drops their core meshes. A hook in `layout/runtime.js`
  (`show`, `blockWater`) would be cleaner; that file is the layout port's.
- **onBeforeRender work** moved into `update`: the clouds' camera axes and back-to-front sort (`CloudField.updateCamera`).
  The instance table is rewritten only when the sort rewrote the arrays (their `version`).
- **A second copy of the sky table without sharing a texture.** The decks' fog reads the sky-view table (`FOG.skyLUT`).
  Binding the sky layer's texture would make the sky layer's release fail (its texture still bound here). Instead
  `world.deck` has its own target and a view whose layer mask is the sky's bake bit (`BITS.offscreen`, or `offscreenHigh`
  up high), rendered once whenever the sky bakes: the sky's own bake quad draws into both.
- **Rain is 1 px lines** in Classic too (three's `LineSegments` are GL lines, 1 px in WebGL): the core's lines match. Snow
  is points with three's size attenuation (size x drawing-buffer height / 2 / depth).
- **Testing animated layers** with `parity.py`: pin game time with `--js` (`FOG.uTime` is the water's
  `__sky.F.world.waterMat.userData.U.uTime`), reset the decks' noise offset (`world.deck.material.uniforms.off`), reseed
  the rain's drops (`world.rainDrops`, then `world.updatePrecip(0, cam, zero)`). To move the camera after the pose (into a
  cloud, above the deck) call `world.update(0, cam, zero, [])` afterwards, so renderOrder and the fog follow it with no
  time passing.
- **Not ported:** from high up (`FOG.fogSpace > 0`, about 6 km and up) Classic's puffs and decks take the full height fog
  with the from-space sums; here they keep the near-ground forms. The planet below the horizon (space.js) is still not
  drawn. `include/sg_instances.glsl`'s usage comment names an `#include`, which `gfx/build/materials.py`'s include scanner
  then tried to resolve; the scanner now skips `#include`s inside comments, so `sg_instances.glsl` can be included (the
  materials here still read their record with their own two-line `texelFetch`).
