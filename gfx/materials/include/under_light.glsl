/* under_light.glsl: what lights a face that looks down (a bridge deck's underside, an el's girders), as a factor of its albedo, a corner's: the
   ground under it gives back a part of the sun and sky it gets, and the open sides let the sky's light in. The hemisphere light and the environment's
   ground colour alone leave such a face near black, for they know nothing of a sunlit street below. Needs light_lambert.glsl. In the shadow twins
   such a face keeps all its light (underKeep): the sun never reached it, so a shadow takes nothing from it. */
vec3 underLight(vec3 n) {
    float down = clamp(-n.y, 0.0, 1.0);
    return (down * RECIPROCAL_PI) * (vec3(0.3, 0.282, 0.25) * clamp(G_SUNDIR.y, 0.0, 1.0) * 1.1 * G_SUNCOLOR + 1.0 * G_HEMISKY);
}
