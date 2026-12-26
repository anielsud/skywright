// How one of the page's pictures (a three texture) is worn in the renderer: how it is read, which way up its rows are, where it lies on what wears it (kern/build/album.h Lies).
import * as THREE from 'three';
import { SAMPLER } from './gfx.js';

const FLIPV = new THREE.Matrix3().fromArray([1, 0, 0, 0, -1, 0, 0, 1, 1]); // (u, 1 - v)
const wrap = (w) => (w === THREE.RepeatWrapping ? 'repeat' : w === THREE.MirroredRepeatWrapping ? 'mirror' : 'clamp');
const MIN = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest', [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
export const isData = (t) => t.isDataTexture || !!t.image?.data;
export const mipped = (t) => t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter, there = (t) => t?.image?.width > 0, flipped = (t) => t.flipY && !isData(t);
export const howOf = (t) => SAMPLER.make({ min: mipped(t) || isData(t) ? MIN[t.minFilter] || 'linear' : t.minFilter === THREE.NearestFilter ? 'nearest' : 'linear', mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear', wrapS: wrap(t.wrapS), wrapT: wrap(t.wrapT), anisotropy: Math.min(2, t.anisotropy || 1) });
// where it lies on what wears it, its rows as the renderer has them
export const layOf = (t) => { if (t.matrixAutoUpdate) t.updateMatrix(); const m = new THREE.Matrix3().fromArray(t.matrix.elements); return (flipped(t) ? m.premultiply(FLIPV) : m).elements; };
