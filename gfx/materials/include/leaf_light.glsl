/* leaf_light.glsl: the light on leaves and on the pictures of trees (veg_low.mat, octimp_low.mat; fragment), after globals.glsl
   and light_lambert.glsl.

   light_standard.glsl's sum for what a leaf is: no metal, rough (0.78 and up), shine 0.04. A tablet's picture of New York or a
   forest is mostly leaves, and their light was most of what they cost (#940). What such a surface cannot show is left out: the
   mirrored sky is the sky it faces, and the sun's shine is one short curve. The three numbers (0.1064, 0.47, 0.0162) are fitted
   to the full sum over 200,000 random directions: 1.1 of 255 off on average, 3.3 at the 95th of 100, no lighter or darker.

   sunC: the sun's light where the leaf is (shadows in it). shade: the part of the result that a shadow leaves.

   Colours and directions here are written mediump (half precision, which an Adreno works out at twice the rate): 11 bits are
   more than a screen's 8. Nothing from a place or a hash is. */
const mediump float LEAF_ROUND = 0.3;
mediump vec3 leafLight(mediump vec3 albedo, mediump vec3 N, mediump vec3 V, mediump vec3 sunC, mediump float transl, out mediump vec3 shade) {
    mediump vec3 L = G_SUNDIR, gnd = G_ENVGND, eSky = (G_ENVLITE.rgb + G_ENVZEN) * 0.5, amb = G_AMBIENT, hg = G_HEMIGROUND, hs = G_HEMISKY, hd = G_HEMIDIR;
    mediump float K = G_ENVLITE.a, nl = dot(N, L), nv = clamp(dot(N, V), 0.0, 1.0), lv = dot(L, V), lit = clamp(nl, 0.0, 1.0);
    mediump vec3 sky = K * mix(gnd, eSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)), hemi = amb + mix(hg, hs, 0.5 * dot(N, hd) + 0.5);
    shade = hemi * (0.31831 * albedo) + sky * (albedo * 0.9838 + 0.0162);
    mediump float nh = lit + nv, vh = sqrt(clamp(0.5 + 0.5 * lv, 0.0, 1.0)), d = 1.0 - 0.47 * min(nh * nh / max(2.002 + 2.0 * lv, 0.002), 1.0);
    mediump float shine = 0.1064 * (0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh)) * lit / (d * d * max(nh, 0.02)) * clamp(1.4 + 1.4 * lv, 0.0, 1.0); /* (none against the sun: what is seen there is the leaf's far side, and it came out white) */
    /* light through thin leaves, strongest looking towards the sun */
    mediump float back = clamp(-lv, 0.0, 1.0), thru = transl * (back * back * back * 1.2 + clamp(-nl, 0.0, 1.0) * 0.3);
    return shade + sunC * (albedo * (lit * 0.31831 + thru * vec3(0.9, 1.0, 0.45)) + shine);
}
/* in a wood's shade (#1033; the shadow twins, High and Ultra): the sun's light come to a leaf or a trunk by way of the leaves round it, from every side alike. Without it
   what faces sideways or down had next to nothing once the shadow took the sun, on top of the shade painted into the tree, and the grade's contrast made it black (43% of a
   forest's picture under 8 of 255). Less where the sun falls on it already, and added in the light and in the shadow alike: so a shadow is never the lighter of the two.
   sunC: as leafLight's: none of it behind a hill */
mediump vec3 leafRound(mediump vec3 albedo, mediump vec3 N, mediump vec3 sunC) {
    mediump vec3 L = G_SUNDIR; return albedo * sunC * vec3(0.92, 1.0, 0.74) * (LEAF_ROUND * clamp(L.y * 2.0, 0.0, 1.0) * (1.0 - clamp(dot(N, L), 0.0, 1.0)));
}
/* with the sun low or behind a hill (#1063): the sky's light, passed on from leaf to leaf, from every side alike. How much: kern/weather.h leafSky, 0 by day;
   taken: what the hills take of the sun (leaf_sun.glsl): all of it there, less than half where the sun still comes, or trees outshine the lawn they stand on.
   Near trees, their pictures and the farthest (tree_far.mat) alike; not the grass, which is lit as its ground is */
mediump vec3 leafSky(mediump vec3 albedo, mediump float taken) { return albedo * G_HEMISKY * (G_LEAFSKY * (0.13 + 0.18831 * taken)); }
/* output.glsl's acesFilmic, srgbEncode and filmGrade, the same numbers, in half precision */
mediump vec3 leafShown(mediump vec3 c) {
    const mediump mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    const mediump mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    mediump float ex = G_EXPOSURE / 0.6; mediump vec3 g = G_FILM, v = IN * (c * ex);
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
    v = clamp(OUT * v, 0.0, 1.0);
    v = mix(pow(v, vec3(0.41666)) * 1.055 - 0.055, v * 12.92, vec3(lessThanEqual(v, vec3(0.0031308))));
    v += (v - dot(v, vec3(0.2126, 0.7152, 0.0722))) * g.y;
    return v + (v - 0.4) * (g.x + g.z * vec3(1.0, 0.25, -1.0)) + g.z * vec3(0.04, 0.01, -0.04);
}
