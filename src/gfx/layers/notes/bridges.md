# Landmark bridges port notes (#642 P3)

From [`src/gfx/LAYERS.md`](../../LAYERS.md) (the general guide). Drawn by C++ ([`kern/stood.h`](../../../../kern/stood.h) bridges, [`kern/things.h`](../../../../kern/things.h) `built`, `span`; the page's side
[`src/thingsK.js`](../../../thingsK.js)); the lines and the plain parts with [`gfx/materials/struct_low.mat`](../../../../gfx/materials/struct_low.mat). Checked by the suite `structk`. Parity needs:
[`tools/test/parity_layers/bridges.py`](../../../../tools/test/parity_layers/bridges.py).

| Layer | Classic objects | Output |
|---|---|---|
| [`world.towns.bridges`](../landmarkBridges.js) | the landmark bridges and the Statue of Liberty's pedestal, stored models (src/bridges.js; baked by tools/bake/bridges.mjs, which stands them on the decks of the network there was then): a mesh a bridge with its detail levels as draw ranges, Low's suspenders as lines, the others' cables | `building_low_ddn`, `struct_low_line`, `struct_low_cable` |
| [`world.towns.bridgeLights`](../landmarkBridges.js) | Ultra: the bridges' night lights, from the same file, with the runway lights' material once the World has it | `lamp_pts_low` (`things.h points`) |

- **The landmark bridges**: one file for Medium, High and Ultra (Medium's mesh is the start of High's, High's of Ultra's; a tier
  opens and sends only its part), one for Low, each array sent as it lies in the file. Their texture coordinates are half floats: sent
  as such (read as whole numbers, the stone was one flat colour).
- `landmarkBridges.js` uploads once at the flight's start, and C++ picks each bridge's level by the camera's distance from its line (`Things::levels`).

(The road network's own bridges, tunnels and lamps and the old city layout's walls and railways were layers too, until 1.509.0: a place's squares have them all, `squares.js`.)
