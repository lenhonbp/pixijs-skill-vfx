// SPDX-License-Identifier: MIT
// A persistent PCM player. No objects/views/callbacks are created in process().
const CAPACITY = 128, STRIDE = 3;
class QaStemProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{name:'command', defaultValue:0, automationRate:'a-rate'}];
  }
  constructor(options) {
    super();
    this.ring = new Int32Array(options.processorOptions.ring);
    this.pcm = [null, null];
    this.marker = new Int32Array(2).fill(-1);
    this.command = 0; this.id = -1; this.index = 0; this.cycle = 0;
    this.serial = 0; this.loop = false;
    this.port.onmessage = ({data}) => {
      this.pcm[data.id] = data.pcm;
      this.marker[data.id] = data.marker;
      this.port.postMessage(data.id); // setup acknowledgment, never sent during playback
    };
  }
  process(_inputs, outputs, parameters) {
    const out = outputs[0][0], commands = parameters.command, constant = commands.length === 1;
    if (constant && commands[0] === this.command && this.id < 0) return true;
    for (let i = 0; i < out.length; ++i) {
      const code = commands[constant ? 0 : i];
      if (code !== this.command) {
        this.command = code;
        this.id = code === 0 ? -1 : (code & 3) - 1;
        this.loop = !!(code & 4);
        this.index = this.cycle = 0;
      }
      if (this.id < 0) { out[i] = 0; continue; }
      const pcm = this.pcm[this.id], k = this.index;
      if (!pcm) { this.id = -1; out[i] = 0; continue; }
      out[i] = pcm[k];
      if (k === this.marker[this.id]) {
        const slot = 1 + (this.serial & (CAPACITY - 1)) * STRIDE;
        Atomics.store(this.ring, slot, this.command);
        Atomics.store(this.ring, slot + 1, currentFrame + i);
        Atomics.store(this.ring, slot + 2, this.cycle);
        // Publish only *after* writing the actual sample position and cast identity.
        Atomics.store(this.ring, 0, ++this.serial);
      }
      if (++this.index === pcm.length) {
        if (this.loop) { this.index = 0; ++this.cycle; }
        else this.id = -1;
      }
    }
    return true;
  }
}
registerProcessor('lenhon-qa-master-stem', QaStemProcessor);
