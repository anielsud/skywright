# Medium content port notes (#642 Medium content)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). What New draws above Low that Classic adds at those tiers
as content, not shaders: the buildings' relief at street level, the signs, the ground cover, the rooms behind the
windows. Where each stands against Classic, tier by tier, and what it costs: [`STATUS.md`](../../STATUS.md) "Medium and
above" (the inventory) and "Medium content". Low makes none of it: no record, no drawable, no program, no warm entry.

## The relief (`world.towns.city`)

- **Two parts.** Classic's Medium street shows framed windows, sills and lintels, ledges and mouldings mostly through its
  full facade program (the normal atlas: `src/buildings.js` paintAtlas paints them with a height and Sobels it) and its
  bigger atlas cells (192 / 256 / 384 texels above Low); and, as geometry, relief.js's cornices and parapets (Medium up),
  storefronts, sign boards, awnings, belt courses and lobby canopies (High up), brackets, sills and bulkheads (Ultra).
- **The atlas part** ([`leanAtlas.js`](../leanAtlas.js)): a tier's layers are its cells' content texels (`leanSize`: Low
  112, Medium 168, High 224, Ultra 336 held at 224), so a frame or a mullion keeps Classic's texels; the normal atlas is
  baked into the texels as a fixed light from above and a little left (`LEAN_RELIEF`: a flat texel x 1 exactly); each
  window's texels hold a room seen straight on (`LEAN_ROOM`, Classic's interior mapping painted once per window of the
  code's layer: back wall, floor, ceiling, side walls, a sofa, a picture, curtains or a blind), and above Low the facade
  outputs are the `_r` ones (facade_lean.mat `LEAN_ROOMS`: a lit room shows its picture, the lamp alone far off). Low's bake
  is byte-identical to main's. The bake runs on the page at load (and again when the facade photos arrive): Low 0.18 s,
  Medium 0.5 s, High and Ultra 0.7 s on the M1 Pro (synthetic atlas, Node).
- **The geometry part** (`src/realCity.js` relPutCore): relief.js's cells were already made in the city worker in New mode
  and dropped (the core paths kept no relief descriptors). Now the tall groups' cells and the low tiles' cells keep them
  (`relByCell`), relStream makes each cell's levels by its sub-cells' distance exactly as Classic, and each made cell is a
  core record in the city's vertex layout (kind `low`, so its facade halves draw with the same outputs, the core's frustum
  test, near-first priority and occlusion on its own columns' bounds); its fire escapes and tank stands are a roof
  furniture record. Damage reaches its vertices through the writer's geo as Classic's. Switch: buildings.js `RELIEF.on`.

## The signs (`world.towns.signs`, [`signs.js`](../signs.js))

- signs.js (the build side, both modes) keeps making three meshes per relief cell and per 250 m street cell; the layer
  draws each with `inst_std_low` (map + emissive map + three's standard light: the airport signs' output, already warmed
  for the airport, and its `_sh` twin above Low), one instance each. Made and dropped on signs.js's `ver`; the night glow
  sent only when a material's emissive intensity moved.
- **Lessons.** A layer that destroys material instances it made through the kit (`groundKit.js`) must `kit.forget(mi)`: the
  ids are handed out again and the kit's record of what it sent made the next instance under the same id get no values
  (every sign drew black). The 2048 x 3072 atlas canvas is uploaded as bytes in bands of 256 rows (a packet record each),
  the kit binding it through the texture's `coreId`.

## The ground cover (`world.flora.cover`, drawn by [`flora.js`](../flora.js))

- Flora's GroundCover (Medium up) keeps writing its three InstancedMeshes (grass tufts, flowers or desert scrub, ferns) for
  the 16 m cells within its radius; the flora layer draws each with `veg_low` as the trees' "hi" models: the instance
  record's yaw and scale (x, y, x), split over drawables of at most MAX_INSTANCES, each in blocks of 256 records with boxes
  (the core draws the blocks in view). Classic's shrink to nothing over 0.72 R .. R is veg_low's dithered hand-off over the
  same band. The tufts' own geometry gets white vertex colours and a wind weight by height (veg_low's flutter). Switch:
  flora.js `COVER.on` (and the sub-layer's shown state).

## Not done here

- The glass's reflection: a candidate only (facade_lean_sheen, buildings.js `SHEEN`, a diagnostic), not adopted.
- The painted awnings at High: Classic hides them within the 3D awnings' reach (uProf.w); New draws both.
