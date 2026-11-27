/**
 * Tiny synthesized sound effects (WebAudio, no files). The audio context starts on the
 * first user gesture, as browsers require.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  volume = 0.35;

  /** Call from a user gesture (click/key) to allow audio. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  /** Metallic hammer hit on the anvil. */
  clank(strength = 1): void {
    this.noise(0.06, 2500, 0.5 * strength);
    this.tone(1180, 0.18, 'triangle', 0.25 * strength, 980);
    this.tone(2350, 0.12, 'sine', 0.12 * strength);
  }

  /** Little bell: the Goblin Treasurer shows up. */
  bell(): void {
    [1568, 2093, 1568, 2093].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.18, f, i * 0.09));
  }

  success(): void {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.25, f, i * 0.08));
  }

  crit(): void {
    [660, 880, 1100, 1320, 1760].forEach((f, i) =>
      this.tone(f, 0.35, 'triangle', 0.25, f * 1.01, i * 0.07),
    );
    for (let i = 0; i < 6; i++)
      this.tone(2600 + i * 180, 0.1, 'sine', 0.06, undefined, 0.35 + i * 0.05);
  }

  fail(): void {
    this.noise(0.25, 900, 0.45);
    this.tone(220, 0.45, 'sawtooth', 0.18, 90);
  }

  protectedSave(): void {
    this.tone(520, 0.25, 'square', 0.12, 520);
    this.tone(780, 0.3, 'triangle', 0.15, 780, 0.1);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    endFreq?: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private noise(duration: number, lowpass: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
  }
}
