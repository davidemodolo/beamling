// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from the tinyasr web demo (https://github.com/dkaraush/tinyasr).
// Microphone audio at the device's rate to 16 kHz mono, in pieces of 40 ms.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.at = 0;
    this.lastRaw = 0;
    this.lastSmooth = 0;
    this.out = [];
  }

  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;
    const n = input.length;
    const smooth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const before = i ? input[i - 1] : this.lastRaw;
      const after = i + 1 < n ? input[i + 1] : input[i];
      smooth[i] = this.ratio >= 2 ? (before + input[i] + after) / 3 : input[i];
    }
    let at = this.at;
    for (; at < n - 1; at += this.ratio) {
      const i = Math.floor(at);
      const from = i < 0 ? this.lastSmooth : smooth[i];
      this.out.push(from + (smooth[i + 1] - from) * (at - i));
    }
    this.at = at - n;
    this.lastRaw = input[n - 1];
    this.lastSmooth = smooth[n - 1];
    if (this.out.length >= 640) {
      const piece = Float32Array.from(this.out);
      this.out = [];
      this.port.postMessage(piece, [piece.buffer]);
    }
    return true;
  }
}
registerProcessor("mic", Mic);
