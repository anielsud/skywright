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

- kern/signs.h lays out every sign (what hangs where, which face, its corners) and writes one interleaved mesh per group:
  a relief cell or a 250 m street cell, with a run of triangles for each of its three materials. src/signs.js paints the
  atlas and loads the survey; the layer sends a group's mesh as it is made (street cells within 1 ms a frame) and draws
  each run with `inst_std_low` (map + emissive map + three's standard light: the airport signs' output, already warmed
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

- The glass's reflection: tried as a candidate (facade_lean_sheen), not adopted, retired (#642 low finish).
- The painted awnings at High: Classic hides them within the 3D awnings' reach (uProf.w); New draws both.

## High looks (#642 High looks)

- **Shops you can see into** (`facade_lean_gf_r`, above Low only): the ground-floor pieces' output traces a shop room behind
  each shop window, as Classic's facade program does (`src/buildings.js` BLD_INTERIOR), but one room a three-bay shop group (the
  facade's shops: bays 3k-1 .. 3k+1) rather than one a bay: a back wall with shelves of goods (some shops), side walls, a tiled
  or wooden floor, a ceiling with light panels, a counter in some, 1.4-2.3 bays deep, by the shop's group hash. The ray is
  followed in the piece's own (bay, storey) units; the wall's frame comes from the pixel's derivatives of the world position
  and uv (no variable, no texture read). By day the room's own light (Classic's shop: albedo x ao x uDay x 0.3, falling off
  with depth), at night the unit's lamp with a fall-off from a row of lights (x 1.5, by looking at Classic High at 22 h); the
  sky in a shop's pane at 0.45 of the other windows' (clear glass, not the bluish gloss). Only on a shop window's texels and
  near: the vertex stage marks a shop's window kind in `vWin.g` (-2), the far blend (a bay under about 2 pixels) takes the
  baked room again. Branch-free (selects): 341 -> 604 SPIR-V instructions, still one texture read.
  - Weighed and not done: real box geometry behind the glass (the wall is one opaque quad with the glass painted on it: a box
    behind it is hidden unless the wall is cut open round every pane, a build-side change in realCity / cityBuild); a shop-only
    output (the composed half of a record is one drawable: splitting shops from the other ground floors needs a third range
    per record and its draw; the ground-floor pieces are a few per cent of the screen and only above Low, desktops).
- **Rooms vary by window** (`facade_lean_r`, `_p_r`, `_cut_r`): each window's bay is read mirrored on half of the windows (by a
  hash of the bay and the building; `textureGrad` with the unmirrored uv's gradients, so the bay's edge is no seam) and its room
  tinted warmer, cooler, greener or paler (+-10%): eight rooms a code instead of one, still one read. Near (not in the far
  blend), a room is lit by its own daylight as Classic's rooms are (uDay x 0.5 of its texel, which holds the room's ao and
  fall-off with depth), not by the sun on the wall outside, and the sky in its pane is at 0.6: at street level the rooms show
  through as in Classic's views instead of dark bluish panes. 290 -> 335 instructions. No depth for the upper floors (a
  parallax of the painted room would shift its frame with it). A shop is lit at night as a whole (its group's hash against the
  lit share), as Classic's unit of a shop is its three bays.
- **The ground cover receives the shadow at High and Ultra** (`flora.js` `COVER.recv`, a run-time switch per tier: the trees'
  `veg_low` twin, already warmed): the cause of the faint tree shadows of #722 was LiSPSM's warp. Received, the tufts round the
  camera are the nearest receivers, and with Filament's default near hint (1 m) the warp spent the map on the first metres:
  the palms' shadows on the road beside the grass went faint and soft. High and Ultra now set `shadowNearHint` 20 m
  (quality.js SHADOWS nearHint; 5 m was still faint, 20 and 60 m as crisp as with the cover unshaded; LiSPSM off left them soft
  and banded a roof). Medium keeps the cover unshaded, as Classic's Medium.
- **The engines' flames** (`vehicle_low_add_l0`, every tier: a correction): a three `MeshBasicMaterial` in the additive output
  (liv.w 1: the flames, flame cores, glow discs and shock diamonds) is drawn unlit, its own colour, as three draws it; before
  it was lit as a rough surface (its colour over pi, shaded by the sun), so the flames were faint red ghosts by day and nearly
  invisible at night. Its glow twin takes the radiance twice against Classic's threshold (by day only the core's blue-white
  passes) and glows at 6 x the glow gain; 16 drew the glow discs as hard white blobs at night.
- **The runway at night**: Classic's runway round the aircraft is black at 22 h too (its night grade; 0 / 255 measured in both);
  what made New's read blacker were the afterburners (invisible in New) and, above Low, the runway's and taxiways' lights:
  Filament's FXAA (post-processing with Smooth edges) took their 1-2 pixel points for edges and smoothed them away, a third
  of the bright pixels of the same frame with post-processing off, of Low and of Classic Medium. The lamp points are drawn
  1.5 x their size while FXAA runs (quality.js `PTS`, set by Layers.applyPost; traffic.js lampParams, the airport's, the
  roads' and the sites' lamp points); 1 at Low. Shadows on or off changed nothing at these poses (0.1-0.6 / 255). What still
  differs: Classic's bloom round the flames and the landing lights is far wider and stronger than Filament's; its taxiway
  edge lights' greens and blues read brighter.
