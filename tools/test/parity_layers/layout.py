# world.layout.group (#642 P3, src/gfx/layers/layout.js): the baked layout's ground, streets and pavements
# (src/gfx/layers/notes/layout.md)
# (a chunk with cliff detail is drawn by the layer too, but Classic keeps those chunks in another owner, the layout's cliff
# group (world.layout.cliffGroup): named here (parity.py 'objects'), less what other ports draw (its water: water.py) or
# nobody draws yet (walls, rails). Without it Classic drew a hole where New drew the cliff chunks: 76-80 of 255 at the
# Lauterbrunnen falls, found by tools/test/parity_all.py)
CLIFF = "((F) => (F.world.layout?.cliffGroup?.children || []).filter((o) => !/^layout (water|walls|rails|block \\S+ walls|wall warm)/.test(o.name || '')))"
LAYERS = {
    'world.layout.group': {
        'objects': CLIFF,
        # (both modes, after a pose's streaming:
        #  - the fine chunks' fades ended: they run on the page's clock (runtime.js fadeOn, 2 s), which the paused, stepped
        #    flight barely advances, so each side was shot at another point of the fade (the roads' and pavements' shading
        #    "mismatch" first seen on #656);
        #  - then every chunk drawn at its wanted level and every block merged, as the test stepper does it (no fades, all
        #    merges at once), three times past the merges' REMERGE wait;
        #  - in Classic, the owner's objects New does not draw yet (the layout's water, retaining walls, railways: their
        #    own ports) taken off the camera's layers)
        'prep': "(async () => { const F = __S.F, LY = F.world.layout; if (!LY?.mats) return 0;"
                " for (const c of LY.fading) c.gf = c.gfDir > 0 ? 1 : 0; LY.fadeOn(performance.now());"
                " const SC = await import(new URL('src/stepClock.js', location.href).href);"
                " for (let i = 0; i < 3; i++) { SC.stepping(() => { LY.dueDirty = true; LY.update(__S.rig.cam); }); await new Promise((r) => setTimeout(r, 450)); }"
                " let n = 0; if (__S.gfx.renderer === 'classic') LY.group.traverse((x) => { if (/^layout (water|walls|rails|block \\S+ walls|wall warm)/.test(x.name || '')) { x.traverse((y) => y.layers.set(30)); n++; } });"
                " return n; })()",
    },
}
