// The water's values as shaders.js had them (World.waterU)
import * as THREE from 'three';
export function waterValues(o) {
  return {
    // ground heights for the shore, shallows and foam: the fine baked grid (World.heightTex), relative to the water level
    fineTex: { value: o.fine.tex }, fineGrid: { value: o.fine.grid },
    outerTex: { value: null }, outerOrigin: { value: new THREE.Vector2(0, 0) }, outerSize: { value: 1 }, nrm: { value: o.normal },
    deepCol: { value: new THREE.Color(o.deep) }, shallowCol: { value: new THREE.Color(o.shallow) },
    sandCol: { value: new THREE.Color(o.sand) }, foamAmt: { value: o.foam ?? 1 }, reef: { value: o.reef ?? 0 },
    // tile-grid cells known to be dry land all over (farfield.js): no water drawn there at all
    farMask: { value: null }, farMaskOrigin: { value: new THREE.Vector2() }, farMaskSize: { value: 0 }, farCell: { value: 1 },
  };
}
