// The website's audio thread: kern/speaker.cpp making the samples (src/audio.js Worklet hands it its code, the recordings and what to play)
registerProcessor('speaker', class extends AudioWorkletProcessor {
  constructor({ processorOptions: { code, seed } }) {
    super(); const E = (this.E = new WebAssembly.Instance(new WebAssembly.Module(code), { env: { clock: () => 0 } }).exports); this.p = E.skNew(sampleRate, seed); this.m = E.halloc(8192); this.o = E.halloc(8192); this.blocks = 0;
    this.port.onmessage = ({ data }) => {
      if (data instanceof Float32Array) { new Float32Array(E.memory.buffer, this.m, data.length).set(data); E.skTold(this.p, this.m, data.length); return; }
      if (data.clip) { const [k, ...same] = data.clip, at = E.skRoom(this.p, k, data.p.length); new Int16Array(E.memory.buffer, at, data.p.length).set(data.p); E.skClip(this.p, k, data.p.length); for (const j of same) E.skSame(this.p, j, k); return; }
      if (data.ask) this.port.postMessage({ blocks: this.blocks, peak: this.peak || 0, loud: E.skAsk(this.p, 0), voices: E.skAsk(this.p, 2) });
    };
  }
  process(_, [out]) {
    const n = out[0].length; this.E.skRender(this.p, this.o, n); const x = new Float32Array(this.E.memory.buffer, this.o, n * 2), [L, R = L] = out; let peak = 0; for (let i = 0; i < n; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; peak = Math.max(peak, Math.abs(L[i])); } this.peak = peak; this.blocks++; return true;
  }
});
