import { JUICE } from '../data/render';

interface Coin {
  el: HTMLSpanElement;
  x0: number;
  y0: number;
  /** Peak of the arc above the straight line (px). */
  lift: number;
  delay: number;
  age: number;
}

/** Coins bursting from the middle of the screen and flying into the gold counter. */
export class CoinRain {
  private readonly layer: HTMLDivElement;
  private readonly coins: Coin[] = [];
  private readonly free: HTMLSpanElement[] = [];

  constructor(
    parent: HTMLElement,
    /** Where the coins land (the gold counter). */
    private readonly target: () => DOMRect,
    /** Called each time a coin lands. */
    private readonly onLand: () => void,
  ) {
    this.layer = document.createElement('div');
    this.layer.className = 'coin-layer';
    parent.appendChild(this.layer);
  }

  /** A shower sized to the amount of gold won. */
  burst(gold: number): void {
    const n = Math.round(
      Math.min(JUICE.maxCoins, Math.max(JUICE.minCoins, gold * JUICE.coinsPerGold)),
    );
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.45;
    for (let i = 0; i < n; i++) {
      const el = this.free.pop() ?? document.createElement('span');
      el.className = 'coin-fly';
      el.textContent = ':coin:';
      el.style.display = '';
      if (!el.parentElement) this.layer.appendChild(el);
      const a = Math.random() * Math.PI * 2;
      const r = 20 + Math.random() * 70;
      this.coins.push({
        el,
        x0: cx + Math.cos(a) * r,
        y0: cy + Math.sin(a) * r * 0.6,
        lift: 60 + Math.random() * 90,
        delay: i * 0.035,
        age: 0,
      });
    }
  }

  clear(): void {
    for (const c of this.coins) this.release(c);
    this.coins.length = 0;
  }

  update(dt: number): void {
    if (this.coins.length === 0) return;
    const rect = this.target();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i]!;
      c.age += dt;
      const t = (c.age - c.delay) / JUICE.coinFlight;
      if (t >= 1) {
        this.release(c);
        this.coins.splice(i, 1);
        this.onLand();
        continue;
      }
      const k = Math.max(0, t);
      // Pop out first, then accelerate towards the counter.
      const e = k * k;
      const x = c.x0 + (tx - c.x0) * e;
      const y = c.y0 + (ty - c.y0) * e - Math.sin(Math.PI * k) * c.lift;
      const scale = t < 0 ? 0 : Math.min(1, k * 6) * (1 - 0.4 * e);
      c.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    }
  }

  private release(c: Coin): void {
    c.el.style.display = 'none';
    this.free.push(c.el);
  }
}
