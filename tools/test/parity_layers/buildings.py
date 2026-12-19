# world.towns.city (#642 P2, src/gfx/layers/buildings.js): the city's wall meshes, a part of the Classic owner
# world.towns.group (src/gfx/layers/notes/buildings.md)
LAYERS = {
    'world.towns.city': {
        'owner': 'world.towns.group',
        # (the city's wall meshes: its material or its twins; not its roof furniture (instanced), skyline blocks or far city)
        'keep': "((o, F) => { const C = F.world.towns?.city, m = C?.mat; if (!m || o.isInstancedMesh || (o.material !== m && o.material !== m.solidTwin && o.material !== m.cutTwin)) return false;"
                " for (const B of C.sky?.values() || []) if (B.mesh === o) return false; return true; })",
        # (far cells drawn near, FAR.d; the far skyline off, SKY.on: each far group its own mesh)
        'before': "(async () => { (await import(new URL('src/realCity.js', location.href).href)).FAR.d = Infinity; (await import(new URL('src/skyline.js', location.href).href)).SKY.on = false; return 1; })()",
        # (both modes, after a pose's streaming: the tall groups still queued built now (realCity.js tallFlush, as the tests
        # do), then, in New, the frames until the layer has every record in the core: its uploads are a few MB a frame.
        # In Classic, the solid / cut twins given now (buildings.js useSolid, which the game runs only every 30 updates:
        # meshes just built keep the cut twin until then, and the twins filter the window edges differently)
        'prep': "(async () => { const T = __S.F.world.towns, C = T?.city; C?.tallFlush?.();"
                " if (__S.gfx.renderer === 'classic' && T?.group && T.w?.qName === 'low') (await import(new URL('src/buildings.js', location.href).href)).useSolid(T.group, { ver: -1, n: 0 });"
                " for (let n = 0; n < 900 && C?.core?.made.length; n++) await new Promise((r) => requestAnimationFrame(r)); return C?.core?.made.length ?? 0; })()",
    },
}
