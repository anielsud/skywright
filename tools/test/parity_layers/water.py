# world.water (#642 P5b, src/gfx/layers/water.js; src/gfx/layers/notes/water-clouds.md): the layer draws the sea plane
# (Classic's owner world.water) and also what Classic holds in other owners: the core's shore (world.shoreWater), the
# layout's water (the chunks' and blocks' 'layout water' meshes in world.layout.group and its cliff group) and a city's
# lakes (world.towns.lakes, inside world.towns.group). 'objects' names them (parity.py): without it Classic drew only the
# plane with world.water alone, and New the plane, shore and layout water (32 of 255 at the NYC harbour). The same set as
# water.js scan() finds.
WATER_OBJECTS = """((F) => { const W = F.world, out = [W.shoreWater];
  for (const grp of [W.layout?.group, W.layout?.cliffGroup]) for (const o of grp?.children || []) { if (o.isMesh) { if (o.name.startsWith('layout water')) out.push(o); } else for (const k of o.children) if (k.name === 'layout water') out.push(k); }
  if (W.towns?.lakes) out.push(W.towns.lakes); return out; })"""
LAYERS = {
    'world.water': {'objects': WATER_OBJECTS},
}
