import type { GameEventBus } from '../core/events';
import { JUICE } from '../data/render';

/** Screen position of a grid point, or null when it is off screen. */
export type Projector = (gx: number, gz: number) => { x: number; y: number } | null;

interface FloatingNumber {
  el: HTMLSpanElement;
  gx: number;
  gz: number;
  age: number;
  /** Random sideways drift (px) so numbers on the same enemy don't stack. */
  drift: number;
}

/** Damage numbers rising above enemies (crits bigger and golden). Pooled DOM elements. */
export class FloatingNumbers {
  private readonly layer: HTMLDivElement;
  private readonly active: FloatingNumber[] = [];
  private readonly free: HTMLSpanElement[] = [];
  private off: (() => void) | null = null;
  private project: Projector | null = null;

  constructor(parent: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'float-layer';
    parent.appendChild(this.layer);
  }

  attach(events: GameEventBus, project: Projector): void {
    this.detach();
    this.project = project;
    this.off = events.on('enemyDamaged', ({ x, z, amount, crit }) => {
      if (!crit && this.active.length >= JUICE.maxNumbers) return;
      this.spawn(x, z, crit ? `${Math.round(amount)}!` : `${Math.round(amount)}`, crit);
    });
  }

  detach(): void {
    this.off?.();
    this.off = null;
    for (const n of this.active) this.release(n);
    this.active.length = 0;
  }

  private spawn(gx: number, gz: number, text: string, crit: boolean): void {
    const el = this.free.pop() ?? document.createElement('span');
    el.className = crit ? 'float-num is-crit' : 'float-num';
    el.textContent = text;
    el.style.display = '';
    if (!el.parentElement) this.layer.appendChild(el);
    this.active.push({ el, gx, gz, age: 0, drift: (Math.random() - 0.5) * 30 });
  }

  private release(n: FloatingNumber): void {
    n.el.style.display = 'none';
    this.free.push(n.el);
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const n = this.active[i]!;
      n.age += dt;
      const t = n.age / JUICE.numberLife;
      const p = t < 1 ? this.project?.(n.gx, n.gz) : null;
      if (!p) {
        this.release(n);
        this.active.splice(i, 1);
        continue;
      }
      const rise = JUICE.numberRise * (1 - (1 - t) * (1 - t));
      n.el.style.transform = `translate(${p.x + n.drift * t}px, ${p.y - 30 - rise}px) translate(-50%, -50%)`;
      n.el.style.opacity = String(t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4);
    }
  }
}
