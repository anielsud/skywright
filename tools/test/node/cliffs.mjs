// A place's cliff detail (src/layout/cliff.js), which the game loads as a flight starts, for the tests that want it: under a name of its own, so that the Worlds this worker builds after
// have none, as ever. cliffsAs(place) -> the name to ask cliffFor by (the place's own where it has no cliffs).
import { CLIFF_PLACES, loadCliff } from '../../../src/layout/cliff.js';
export async function cliffsAs(place) {
  if (!CLIFF_PLACES.has(place)) return place; const id = place + ' cliffs', net = globalThis.fetch; CLIFF_PLACES.add(id);
  try { globalThis.fetch = (u, o) => net(String(u).replace(id, place), o); if (!(await loadCliff(id))) throw new Error(`${place}: no cliffs`); } finally { globalThis.fetch = net; CLIFF_PLACES.delete(id); } return id;
}
