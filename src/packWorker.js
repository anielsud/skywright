// The thread that fetches what the launch didn't wait for (packs.js Later): the page has nothing to do with it but to say where the player is
import { Later } from './packs.js';
const L = new Later((m, tr = []) => self.postMessage(m, tr));
self.onmessage = (e) => L.on(e.data);
