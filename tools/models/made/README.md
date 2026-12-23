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
