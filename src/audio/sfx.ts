import { AUDIO } from '../data/audio';

/**
 * Tiny synthesized sound effects (WebAudio, no files). The audio context starts on the
 * first user gesture, as browsers require. Frequent sounds (shots, hits, coins) are
 * throttled so a busy wave at ×4 stays pleasant.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<string, number>();
  private _volume: number = AUDIO.defaultVolume;

  constructor() {
    try {
      const saved = localStorage.getItem(AUDIO.volumeKey);
      if (saved !== null && Number.isFinite(Number(saved))) {
        this._volume = Math.min(1, Math.max(0, Number(saved)));
      }
    } catch {
      // No storage: default volume.
    }
  }

  /** 0..1 (0 = muted). Saved for the next sessions. */
  get volume(): number {
    return this._volume;
  }

  setVolume(v: number): void {
    this._volume = Math.min(1, Math.max(0, v));
    if (this.master) this.master.gain.value = this._volume;
    try {
      localStorage.setItem(AUDIO.volumeKey, String(this._volume));
    } catch {
      // Ignored.
    }
  }

  /** Call from a user gesture (click/key) to allow audio. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this._volume;
      this.master.connect(this.ctx.destination);
      const length = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  // --- combat ----------------------------------------------------------------------

  /** Crossbow: a short dry "thwip". */
  shotCrossbow(): void {
    if (!this.allow('crossbow')) return;
    this.tone(900, 0.07, 'triangle', 0.08, 380);
    this.noise(0.04, 3500, 0.06);
  }

  /** Cannon: a deep thump. */
  shotCannon(): void {
    if (!this.allow('cannon')) return;
    this.tone(140, 0.18, 'sine', 0.3, 50);
    this.noise(0.08, 500, 0.18);
  }

  /** Wizard: an electric zap. */
  zap(): void {
    if (!this.allow('zap')) return;
    this.tone(1500, 0.12, 'sawtooth', 0.05, 280);
    this.noise(0.1, 6000, 0.05);
  }

  /** Ice tower: a short glassy ping. */
  shotIce(): void {
    if (!this.allow('ice')) return;
    this.tone(1760, 0.09, 'sine', 0.05, 2400);
    this.tone(2640, 0.06, 'triangle', 0.03, 3000, 0.02);
  }

  /** Fire tower: a soft whoosh. */
  shotFire(): void {
    if (!this.allow('fire')) return;
    this.noise(0.18, 1100, 0.12);
    this.tone(220, 0.15, 'sawtooth', 0.04, 140);
  }

  /** An enemy frozen solid: an icy crack. */
  freeze(): void {
    if (!this.allow('freeze')) return;
    this.noise(0.06, 7000, 0.1);
    this.tone(2200, 0.18, 'square', 0.03, 900);
  }

  /** An enemy stunned by a cannonball: a dull ring. */
  stun(): void {
    if (!this.allow('stun')) return;
    this.tone(660, 0.2, 'triangle', 0.05, 620);
  }

  /** Barracks: a sword striking (metallic clang, slightly random pitch). */
  clang(): void {
    if (!this.allow('clang')) return;
    const f = 1900 + Math.random() * 500;
    this.tone(f, 0.12, 'square', 0.035, f * 0.92);
    this.tone(f * 1.48, 0.09, 'triangle', 0.03, f * 1.4);
    this.noise(0.03, 6000, 0.05);
  }

  /** Barracks: a soldier falls (dull thud and a short low groan). */
  soldierDown(): void {
    if (!this.allow('soldierDown')) return;
    this.noise(0.12, 600, 0.12);
    this.tone(210, 0.22, 'sawtooth', 0.04, 120);
  }

  /** Barracks: a soldier comes back (two short bright notes). */
  soldierUp(): void {
    if (!this.allow('soldierUp')) return;
    this.tone(660, 0.08, 'triangle', 0.04, 660);
    this.tone(990, 0.1, 'triangle', 0.04, 990, 0.07);
  }

  /** A boss tears free from a soldier: a heavy shove. */
  breakFree(): void {
    if (!this.allow('breakFree')) return;
    this.noise(0.2, 400, 0.2);
    this.tone(110, 0.25, 'sine', 0.2, 60);
  }

  /** A cannonball landing. */
  boom(): void {
    if (!this.allow('boom')) return;
    this.noise(0.35, 700, 0.35);
    this.tone(90, 0.35, 'sine', 0.3, 35);
  }

  /** A bolt hitting an enemy. */
  hit(crit = false): void {
    if (!this.allow(crit ? 'crit-hit' : 'hit')) return;
    if (crit) {
      this.tone(1320, 0.1, 'square', 0.06, 1760);
      this.noise(0.05, 2500, 0.12);
    } else {
      this.noise(0.035, 1400, 0.07);
    }
  }

  /** An enemy dies: a small pop. */
  pop(): void {
    if (!this.allow('pop')) return;
    this.tone(520, 0.08, 'sine', 0.08, 180);
  }

  /** The castle takes a hit. */
  castleHit(): void {
    if (!this.allow('castle')) return;
    this.noise(0.2, 400, 0.35);
    this.tone(110, 0.3, 'square', 0.1, 60);
  }

  /** The boss arrives or dies. */
  roar(): void {
    this.tone(95, 0.8, 'sawtooth', 0.2, 55);
    this.tone(142, 0.7, 'sawtooth', 0.12, 70, 0.05);
    this.noise(0.6, 350, 0.2);
  }

  /** A mine collapses: a long rumble and falling rocks. */
  collapse(): void {
    this.noise(1.1, 260, 0.4);
    this.tone(70, 1, 'sawtooth', 0.18, 30);
    this.tone(140, 0.5, 'square', 0.06, 50, 0.3);
  }

  /** The magic towers run short of mana: a falling, fading chime. */
  manaLow(): void {
    if (!this.allow('mana')) return;
    this.tone(880, 0.35, 'triangle', 0.06, 440);
    this.tone(660, 0.4, 'triangle', 0.05, 330, 0.12);
  }

  // --- gold and gambling -------------------------------------------------------------

  /** One coin. */
  coin(): void {
    if (!this.allow('coin')) return;
    this.tone(1900, 0.07, 'square', 0.04, 1900);
    this.tone(2530, 0.16, 'square', 0.04, 2530, 0.06);
  }

  /** Lots of coins (big gains, jackpots). */
  coinShower(count = 8): void {
    for (let i = 0; i < count; i++) {
      const f = 1800 + Math.random() * 900;
      const d = i * 0.055 + Math.random() * 0.03;
      this.tone(f, 0.08, 'square', 0.03, f, d);
      this.tone(f * 1.33, 0.12, 'square', 0.03, f * 1.33, d + 0.05);
    }
  }

  /** Big win: fanfare then coins. */
  jackpot(): void {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      this.tone(f, 0.28, 'triangle', 0.22, f, i * 0.09),
    );
    this.coinShower(14);
  }

  /** One click of a spinning reel. */
  reelTick(): void {
    if (!this.allow('reel')) return;
    this.tone(1250, 0.03, 'square', 0.05, 900);
  }

  /** A reel stops. */
  reelStop(): void {
    this.noise(0.05, 1800, 0.2);
    this.tone(330, 0.12, 'triangle', 0.16, 220);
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

  /** Throttle: false if a sound of this kind played less than its minimum gap ago. */
  private allow(kind: keyof typeof AUDIO.minGapMs): boolean {
    if (!this.ctx || this._volume === 0) return false;
    const now = performance.now();
    if (now - (this.lastPlayed.get(kind) ?? -Infinity) < AUDIO.minGapMs[kind]) return false;
    this.lastPlayed.set(kind, now);
    return true;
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
    if (!ctx || !this.master || this._volume === 0) return;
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
    if (!ctx || !this.master || !this.noiseBuffer || this._volume === 0) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(g).connect(this.master);
    // Random start inside the buffer so repeated noises don't sound identical.
    src.start(t, Math.random() * 0.5, duration + 0.02);
  }
}
