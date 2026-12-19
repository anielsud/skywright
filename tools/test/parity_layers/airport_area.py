# The rest of the airport (#642 P8b; src/gfx/layers/airportArea.js, src/gfx/layers/notes/airport-area.md).
# world.airportLOD, world.radar, world.beacon and world.sock are World properties: Classic's tools name them already.
# world.airfield.signs too (airportKit.js's sign mesh). The windsock's pole, the name board, the fence and the landside road have no World
# property of their own (or an unspaced name): the prep names them as the layers do (airportArea.js nameBoard, sockPole).
# The World's clock moves the radar (15 rpm), the beacon (flashing) and the windsock (gusts), and the two launches reach
# a pose at different times: the shot pins them, the same in both modes.
AREA_PREP = """(async () => { const A = await import(new URL('src/gfx/layers/airportArea.js', location.href).href), W = __S.F.world;
  const nb = A.nameBoard(W), pole = A.sockPole(W), sg = W.airfield?.signs, gm = (n) => W.airportGround?.meshes.find((o) => o.name === n || o.name === n.replace(' ', '.'));
  if (nb) nb.name = 'airport.nameBoard'; if (pole) pole.name = 'world.sock';
  const f = gm('perimeter fence'); if (f) f.name = 'airport.fence'; const r = gm('landside road'); if (r) r.name = 'airport.road';
  return [!!nb, !!sg, !!pole, !!f, !!r].join(); })()"""
PIN = """{ const W = __S.F.world, T3 = __S.THREE;
  if (W.radar) { W.radar.rotation.y = 0.7; W.radar.updateMatrixWorld(); }
  if (W.beacon) W.beacon.material.color.setHex(0x40ff80).multiplyScalar(5);
  if (W.sock) { W.sock.lookAt(W.sock.position.clone().add(new T3.Vector3(4, 0, 3))); W.sock.rotateX(-0.2); W.sock.updateMatrixWorld(); } }"""
LAYERS = {
    'world.airportLOD': {},
    'world.radar': {'shot': PIN},
    'world.beacon': {'shot': PIN},
    'world.sock': {'prep': AREA_PREP, 'shot': PIN},
    'world.airfield.signs': {},  # (a World property's: Classic's tools name it already)
    'airport.nameBoard': {'prep': AREA_PREP},
    'airport.fence': {'prep': AREA_PREP},
}
