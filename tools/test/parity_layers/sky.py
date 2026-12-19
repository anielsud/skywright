# world.sky (#642 P5a, src/gfx/layers/sky.js): the dome. The stars twinkle by game time (uTime, which New mode's dome
# copies from the Classic sky material each frame): pinned on both sides so night shots compare
# (src/gfx/layers/notes/sky.md)
LAYERS = {
    'world.sky': {
        'shot': "{ const u = __S.F.world.sky?.material?.uniforms?.uTime; if (u) u.value = 0; }",
    },
}
