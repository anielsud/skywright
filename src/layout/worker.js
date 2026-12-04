// A baked layout chunk meshed on a thread of its own (layoutJob, layoutWork.js). The game's chunks are meshed in the
// stream pool (pool.js, #404 step 4); this entry stays for tools that want a layout worker alone.
import { layoutJob } from './layoutWork.js';

self.onmessage = (ev) => { const [r, tr] = layoutJob(ev.data); self.postMessage(r, tr); };
