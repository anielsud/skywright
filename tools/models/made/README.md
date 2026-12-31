# Parts made in a 3D tool

A file here stands in for what a part's builder makes. No file, no change.

1. Write a part out: `node --import ./tools/test/node/setup.mjs tools/models/export.mjs ck_heli` makes `ck_heli.2.glb` in this folder. (2 is the part close up. 1 is the part seen from further off, 0 its plain shape, which the physics also uses. Without an id it lists the parts.)
2. Open it in Blender (File > Import > glTF 2.0), change it, and export it to the same name (File > Export > glTF 2.0, format "glTF Binary", "+Y Up" on, compression off).
3. Bake: `node --import ./tools/test/node/setup.mjs tools/models/bake.mjs`, then `node tools/test/node/run.mjs partmodels meshcheck cockpitcheck gearcheck`. Commit the .glb and `assets/models/parts.bin.gz`.

To go back to the builder's part, delete the file and bake.

**Names of pieces.** Keep the number a name starts with ("12 wheel"): it says which piece of the part this is, so a wheel still turns and a hinge still swings. Give a new piece any name without a number in front. A piece can be deleted unless the game moves it; the bake says so if it does. Live instruments are not in the file, and stay where they are.

**Materials.** A material's name decides:

- one of the game's, as the file has them: `M.steel()`, `M.rubber()`, `PM.skin($c)`. `$c` is the colour the player picks. These look best, and pieces that share one are drawn together.
- any other name: a plain paint with the colour, metalness, roughness and see-through of the material in the file.

Pictures, bones, animation and compressed files are not read; the bake says so.

**Size.** Units are metres, +Y is up and -Z is forward (in Blender: Z up, +Y forward). Keep to about as many triangles as the part had.

# Plants made in a 3D tool

Trees, bushes, logs and stones work the same way (`tools/models/plants.mjs`).

1. `node --import ./tools/test/node/setup.mjs tools/models/export.mjs plants` lists them. `... export.mjs nyc_oak_1 near` writes `nyc_oak_1.near.glb` here.
2. Change it in Blender and export it to the same name, with "Attributes" on under Data > Mesh (that keeps the wind).
3. Bake as above, then run `node tools/test/node/run.mjs partmodels`. Commit the .glb and `assets/models/plants.bin.gz`.

- **near** is the tree by the camera at Medium, High and Ultra. **far** is the plain one: all of them at Low, those farther off above that. The picture that stands in for a distant tree is taken of **far**, so make both, or a tree changes as you fly up to it.
- The game's idea of its height and crown (what you crash into) comes from **far**.
- **Leaves and bark** come from one picture, `assets/flora/foliage_2048.webp`: the uv map says which part of it a face shows. To see it in Blender, use that picture on the material; it is not read from the file. Stones use the place's own rock photo.
- **Vertex colour** darkens or tints (the inside of a crown is darker). None: plain. Blender keeps nothing brighter than white, so flowers brighter than that come back a little duller.
- **Wind**: an attribute named `_WIND`, 0 still to 1 swaying most. None: more the higher up.
- Where it stands: metres, +Y up, the foot of the trunk at 0, 0, 0. At most 65,535 corners. There are tens of thousands of trees in view: keep to about as many triangles as it had.

# What stands on New York's sidewalks

`street/alp.glb`: what stands about in a mountain village: signposts, a fountain, benches, flower tubs, stacked logs, a flag, café tables, a letter box and so on. `~/.cache/skywright-real/venv/bin/python tools/models/street/alp.py --look out.png` makes it and its picture, `tex/alpstreet.webp`: Blender (4.4, by script: `village.py`) builds them of scans and photographed materials from Poly Haven (CC0; fetched once to `~/.cache/skywright-real/polyhaven`), and bakes their colour with the sky's soft light into the one picture. About 8 minutes; it prints each one's middle and width, which are its row in `FOOT` (kern/people.h). Then bake `places`.

`street/street.glb`: benches, hydrants, trash bags, newspaper boxes, bicycles and so on, a shape a name (kern/people.h `THING` has the names and says how often each is put out). `python3 tools/models/street/make.py --look out.png` makes it and the one picture they all wear, `tex/street.webp`, and a sheet of them all to look at; then bake `places`. A new thing: a function there, its name in `THING`, and where it goes in `street` (kern/people.h).
