import type { Sfx } from '../audio/sfx';
import type { ForgeResult } from '../core/runState';
import { ANVIL } from '../data/forge';

const RESULT_TEXT: Record<
  ForgeResult['outcome'],
  { title: string; sub: (r: ForgeResult) => string }
> = {
  success: { title: 'Réussite !', sub: (r) => `Niveau ${r.levelAfter} atteint` },
  crit: {
    title: 'Critique ★ !',
    sub: (r) => `Niveau ${r.levelAfter} · Forgée ★ : +15 % de dégâts`,
  },
  fail: {
    title: 'Échec…',
    sub: (r) =>
      r.levelBefore > 0 ? `La tour retombe au niveau ${r.levelAfter}` : 'L’or est perdu',
  },
  protected: {
    title: 'Échec… mais protégé',
    sub: () => 'La Pierre de protection se brise, le niveau est sauvé',
  },
};

/**
 * Anvil animation (~1.2 s): the success chance in big, three hammer hits with sparks and
 * suspense, then the result: a golden burst (success), a bigger star burst (critical),
 * a cracked anvil (failure) or a shattered shield (protected). Doesn't block the game.
 */
export class AnvilAnimation {
  private readonly element: HTMLDivElement;
  private time = -1;
  private result: ForgeResult | null = null;
  private hitsDone = 0;
  private resolved = false;

  constructor(
    parent: HTMLElement,
    private readonly sfx: Sfx,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'anvil';
    this.element.hidden = true;
    parent.appendChild(this.element);
  }

  get playing(): boolean {
    return this.time >= 0;
  }

  play(result: ForgeResult): void {
    this.result = result;
    this.time = 0;
    this.hitsDone = 0;
    this.resolved = false;
    const text = RESULT_TEXT[result.outcome];
    this.element.className = 'anvil';
    this.element.innerHTML = `
      <div class="anvil__pct">${Math.round(result.chance * 100)} %</div>
      <div class="anvil__stage">
        <div class="anvil__glow"></div>
        <div class="anvil__hammer"><div class="anvil__head"></div><div class="anvil__handle"></div></div>
        <div class="anvil__body">
          <div class="anvil__top"></div><div class="anvil__waist"></div><div class="anvil__foot"></div>
          <div class="anvil__crack"></div>
        </div>
        <div class="anvil__sparks"></div>
      </div>
      <div class="anvil__result">
        <div class="anvil__title">${text.title}</div>
        <div class="anvil__sub">${text.sub(result)}</div>
      </div>`;
    this.element.hidden = false;
    // Restart CSS animations.
    void this.element.offsetWidth;
    this.element.classList.add('is-playing');
  }

  /** Call every frame with real elapsed seconds (runs even while the game is paused). */
  update(dt: number): void {
    if (this.time < 0 || !this.result) return;
    this.time += dt;
    while (this.hitsDone < ANVIL.hits.length && this.time >= (ANVIL.hits[this.hitsDone] ?? 0)) {
      this.hitsDone++;
      this.sfx.clank(0.7 + this.hitsDone * 0.15);
      this.sparks(this.hitsDone);
    }
    if (!this.resolved && this.time >= ANVIL.resultAt) {
      this.resolved = true;
      this.element.classList.add(`is-${this.result.outcome}`, 'is-resolved');
      switch (this.result.outcome) {
        case 'success':
          this.sfx.success();
          break;
        case 'crit':
          this.sfx.crit();
          break;
        case 'fail':
          this.sfx.fail();
          break;
        case 'protected':
          this.sfx.protectedSave();
          break;
      }
    }
    if (this.time >= ANVIL.duration) this.stop();
  }

  stop(): void {
    this.time = -1;
    this.result = null;
    this.element.hidden = true;
    this.element.className = 'anvil';
  }

  private sparks(hit: number): void {
    const box = this.element.querySelector('.anvil__sparks');
    if (!box) return;
    const count = 6 + hit * 3;
    for (let i = 0; i < count; i++) {
      const s = document.createElement('span');
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
      const dist = 30 + Math.random() * (25 + hit * 15);
      s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      s.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      box.appendChild(s);
      setTimeout(() => s.remove(), 450);
    }
  }
}
