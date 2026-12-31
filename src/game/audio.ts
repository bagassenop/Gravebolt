/** Every sound is synthesised here, so there are no audio files to ship. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<string, number>();
  muted = false;

  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    this.out = this.ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.32;
    const squash = this.ctx.createDynamicsCompressor();
    this.out.connect(squash).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.out.gain.value = m ? 0 : 0.32;
  }

  private tone(type: OscillatorType, from: number, to: number, len: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + len);
  }
  private hiss(kind: BiquadFilterType, from: number, to: number, len: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = kind;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5); s.stop(t + len);
  }

  play(name: "shoot" | "hit" | "crit" | "bones" | "hurt" | "dash" | "boom" | "burst" | "pick" | "wave" | "cast" | "swing" | "zap" | "drink" | "roar" | "win" | "lose" | "slash" | "fire" | "hex" | "freeze" | "block") {
    if (!this.ctx || this.muted) return;
    // A chain reaction can ask for the same sound twenty times in a frame.
    const now = this.ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < 0.035) return;
    this.last.set(name, now);
    const v = 0.94 + Math.random() * 0.12;
    switch (name) {
      case "shoot": this.tone("triangle", 330 * v, 90, 0.09, 0.45); this.hiss("bandpass", 2600, 900, 0.07, 0.35); break;
      case "slash": this.hiss("bandpass", 900 * v, 3200, 0.14, 0.6); this.tone("triangle", 240 * v, 110, 0.1, 0.25); break;
      case "fire": this.hiss("lowpass", 1700, 350, 0.24, 0.5); this.tone("sine", 210 * v, 80, 0.18, 0.4); break;
      case "hex": this.tone("sine", 780 * v, 390, 0.08, 0.2); break;
      case "freeze": this.hiss("highpass", 5200, 2400, 0.5, 0.35); this.tone("sine", 1400, 500, 0.4, 0.2); break;
      case "block": this.tone("square", 900 * v, 700, 0.05, 0.12); this.tone("triangle", 1500 * v, 1200, 0.08, 0.2); break;
      case "hit": this.tone("square", 210 * v, 120, 0.05, 0.16); this.hiss("highpass", 1800, 3000, 0.04, 0.22); break;
      case "crit": this.tone("square", 520 * v, 240, 0.09, 0.22); this.hiss("highpass", 2400, 4000, 0.07, 0.35); break;
      case "bones": for (let i = 0; i < 5; i++) this.tone("triangle", (620 + Math.random() * 700) * v, 260, 0.05, 0.22, i * 0.034); break;
      case "hurt": this.tone("sawtooth", 190, 55, 0.3, 0.6); this.hiss("lowpass", 900, 200, 0.25, 0.6); break;
      case "dash": this.hiss("bandpass", 500, 2400, 0.17, 0.5); break;
      case "boom": this.tone("sine", 120, 32, 0.45, 1); this.hiss("lowpass", 1500, 90, 0.5, 0.9); break;
      case "burst": this.tone("sine", 90, 420, 0.3, 0.6); this.hiss("bandpass", 300, 1800, 0.4, 0.5); break;
      case "pick": [392, 523, 659].forEach((f, i) => this.tone("triangle", f, f, 0.22, 0.32, i * 0.07)); break;
      case "wave": [147, 147, 220].forEach((f, i) => this.tone("sawtooth", f, f * 0.98, 0.34, 0.2, i * 0.17)); break;
      case "cast": this.tone("sine", 300 * v, 640, 0.22, 0.24); break;
      case "swing": this.hiss("bandpass", 1400, 350, 0.16, 0.4); break;
      case "zap": this.tone("sawtooth", 1500 * v, 160, 0.12, 0.2); this.hiss("highpass", 3500, 1500, 0.12, 0.3); break;
      case "drink": this.tone("sine", 440, 880, 0.2, 0.35); this.tone("sine", 660, 1320, 0.2, 0.2, 0.08); break;
      case "roar": this.tone("sawtooth", 95, 42, 1.1, 0.7); this.hiss("lowpass", 700, 120, 1.1, 0.6); break;
      case "win": [262, 330, 392, 523, 659].forEach((f, i) => this.tone("triangle", f, f, 0.5, 0.34, i * 0.13)); break;
      case "lose": [294, 247, 196, 131].forEach((f, i) => this.tone("triangle", f, f * 0.97, 0.55, 0.38, i * 0.2)); break;
    }
  }
}
