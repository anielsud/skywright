// A worker's handler run in place (#402). Under the test stepper (stepClock.js) the city and road streamers send their
// jobs to the very code their workers run (cityWork.js, roadWork.js), on this thread, so the tests drive the play path,
// and the same way on any machine: postMessage hands the handler a structured clone of the message, its transfer
// list transferred, as a worker gets it; the reply waits in an inbox until the streamer drains it (drain(): at a fixed
// point of its update, every reply and every reply to what those replies sent), then goes to onmessage, cloned again.
// handle(message) -> [reply, transfer list] or null (cityWork.js cityWorker(), roadWork.js roadWorker()).
export class InlineWorker {
  constructor(handle) { this.handle = handle; this.inbox = []; this.onmessage = null; this.onerror = null; this.inline = true; }
  postMessage(m, tr = []) {
    const r = this.handle(structuredClone(m, { transfer: tr }));
    if (r) this.inbox.push(structuredClone(r[0], { transfer: r[1] || [] }));
  }
  drain() { while (this.inbox.length) { const data = this.inbox.shift(); this.onmessage?.({ data }); } }
  terminate() { this.inbox.length = 0; this.handle = () => null; }
}
