# world.flora.group, canopy (#642 P4, src/gfx/layers/flora.js): the trees, rocks and impostors, the far canopy
# (src/gfx/layers/notes/flora.md)
# (both modes, just before each shot: the wind's time pinned, so the sway is the same in both (FOG.uTime, which the trees'
#  programs read, is the water's uTime; World.update writes World.t into it, so both are set). Stream with --later: the
#  trees' cells are then all made on the page, a fixed number a step, so both sides have the same trees whatever the
#  machine's load; with the worker lanes the streaming's timing differs between the two launches)
# (prep, both modes: the World and flora stepped from the camera under the test stepper until flora has been quiet for 30
#  steps: no cell queued, no impostor rebuild pending or running, no terrain tile it waits for. The stream rounds alone
#  leave the far edge's impostor chunks part-built, by how far the last job got: Classic against Classic at Central Park
#  from 300 m differed by 1.9 of 255 there, New against New from 1,500 m by 0.9)
PIN = '__S.F.world.t = 50; __S.F.world.waterMat.userData.U.uTime.value = 50'
FLUSH = ("(async () => { const W = __S.F.world, f = W.flora, cam = __S.rig.cam, SC = await import(new URL('src/stepClock.js', location.href).href); let n = 0, calm = 0;"
         " SC.stepping(() => { for (; n < 3000 && calm < 30; n++) { SC.stepTick(1 / 60); W.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); f.update(cam.position);"
         " calm = f.queue.length || f.impJob || f.impDirty || f.tilesDirty || f.tileTouched ? 0 : calm + 1; } }); return n; })()")
LAYERS = {
    'world.flora.group': {'shot': PIN, 'prep': FLUSH},
    'canopy': {'shot': PIN, 'prep': FLUSH},
}
