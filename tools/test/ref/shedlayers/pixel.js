// A wall's relief laid in its colour, as the page did it (kern/pixel.cpp before it was stored so: tools/hangar/relief.py).
export function emboss(d, nd, k) {
  for (let i = 0; i < d.length; i += 4) { const s = Math.max(0.2, 1 + k * ((nd[i + 1] / 255) * 2 - 1) + 0.25 * k * ((nd[i + 2] / 255) * 2 - 1.8)); d[i] = Math.min(255, d[i] * s); d[i + 1] = Math.min(255, d[i + 1] * s); d[i + 2] = Math.min(255, d[i + 2] * s); }
}
