// The airfield's furniture (#227 phase 1; kern/airport.h makes it: the light fixtures, the approach lights, the PAPI's housings, the signs, the instrument landing's masts): where it stands, for what
// keeps clear of it or lights it, and the signs' faces, painted into one picture, lit at night like the terminal's name board (same material features, so no new shader).
import * as THREE from 'three';
import { PLAN } from './placeK.js';

// where the airport's landside road leaves its no-go box (roads.js routes the rest of the way to the road network;
// the ground along the road is held at runway height out to here). Bora Bora's field is on a reef islet: no road.
export function airportGate(loc) {
  if (!loc || loc.id === 'islands') return null;
  return { x: PLAN.GATE_X, z: PLAN.GATE_Z, h: loc.rwyH, heading: Math.PI / 2 }; // (on the fence's east side)
}

// the taxiway connectors (World.buildRunway paves them): z of each, and its letter
export const CONNECTORS = [{ z: 880, name: 'B' }, { z: 0, name: 'C' }, { z: -880, name: 'D' }];
export const TAXI = { x0: PLAN.TAXI_X0, x1: 98 };
// how far the approach lights and the localizers reach (other sites keep clear: launchpad.js): rows at the runway's end + start + k * step
export const ALS = { start: PLAN.ALS_START, rows: PLAN.ALS_ROWS, step: PLAN.ALS_STEP, half: PLAN.ALS_HALF, wide: PLAN.ALS_WIDE }, LOC_Z = PLAN.LOC_Z; // (LOC_Z: the localizer's array this far past the far end)

// ---- the signs: a face is panels side by side, each a kind (kern/airport.h's order) and its words
const PX = 96, FONT = `bold ${Math.round(PX * 0.62)}px Arial, Helvetica, sans-serif`; // (pixels a metre)
export const KINDS = ['hold', 'loc', 'dir', 'dist', 'info'];
const STYLE = [{ bg: '#c51f2a', fg: '#ffffff', border: '#ffffff' }, { bg: '#141414', fg: '#f2c318', border: '#f2c318' }, { bg: '#f2c318', fg: '#141414' }, { bg: '#141414', fg: '#ffffff' }, { bg: '#1f4f9a', fg: '#ffffff' }]; // (info: the terminal's wayfinding, departures and gates)
export class SignPicture {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 2048; this.g = this.c.getContext('2d'); if (this.g) this.g.font = FONT; }
  // how wide words are, px
  wide(t) { return this.g?.measureText?.(t)?.width || t.length * PX * 0.38; }
  // the panels ({ kind, text, x, y, w }) painted, the picture h high: the signs' material
  paint(panels, h) {
    const { c, g } = this; c.height = h;
    if (g?.fillRect) {
      g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const { kind, text, x, y, w } of panels) {
        const s = STYLE[kind]; g.fillStyle = s.bg; g.fillRect(x, y, w, PX);
        if (s.border) { g.strokeStyle = s.border; g.lineWidth = PX * 0.05; g.strokeRect(x + PX * 0.09, y + PX * 0.09, w - PX * 0.18, PX * 0.82); }
        g.fillStyle = s.fg; g.fillText(text, x + w / 2, y + PX * 0.53);
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0x3a3a3a, emissiveMap: tex, emissiveIntensity: 0 });
  }
}
