import type { Sfx } from '../audio/sfx';
import type { ForgeRoll } from '../core/runState';
import { FORGE_ROLL_ANIM, FORGE_STAT_DEFS, FORGE_TIERS, type ForgeTier } from '../data/forge';
import { statText, tierBadge } from './towerPanel';

/**
 * Forge roll popup: a reel spins through the tiers (weighted by the real odds), slows down
 * and stops on the result with a colored flash and a sound; then the player compares the
 * new tier with the current one and keeps or discards it.
 */
export class ForgeRoller {
  private readonly element: HTMLDivElement;
  private roll: ForgeRoll | null = null;
  private time = 0;
  private nextTick = 0;
  private revealed = false;

  constructor(
    parent: HTMLElement,
    private readonly sfx: Sfx,
    private readonly cb: { onKeep(): void; onDiscard(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'roller';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!el || !this.revealed) return;
      if (el.dataset.action === 'keep') this.cb.onKeep();
      if (el.dataset.action === 'discard') this.cb.onDiscard();
    });
    parent.appendChild(this.element);
  }

  get active(): boolean {
    return this.roll !== null;
  }

  show(roll: ForgeRoll, towerName: string): void {
    this.roll = roll;
    this.time = 0;
    this.nextTick = 0;
    this.revealed = false;
    const stat = FORGE_STAT_DEFS[roll.stat];
    this.element.className = 'roller';
    this.element.innerHTML = `
      <div class="roller__title">🎲 Forge · ${stat.icon} ${stat.name} <small>${towerName}</small></div>
      <div class="roller__reel"><span class="roller__tier">…</span></div>
      <div class="roller__compare"></div>`;
    this.element.hidden = false;
  }

  hide(): void {
    this.roll = null;
    this.element.hidden = true;
  }

  /** Call every frame with real elapsed seconds (runs even while the game is paused). */
  update(dt: number): void {
    const roll = this.roll;
    if (!roll || this.revealed) return;
    this.time += dt;
    if (this.time < FORGE_ROLL_ANIM.spin) {
      // Ticks get slower and slower (suspense).
      if (this.time >= this.nextTick) {
        const t = this.time / FORGE_ROLL_ANIM.spin;
        this.nextTick = this.time + 0.05 + 0.25 * t * t;
        this.showReelTier(this.randomTier(roll.odds));
        this.sfx.clank(0.25);
      }
      return;
    }
    if (this.time >= FORGE_ROLL_ANIM.revealAt) this.reveal(roll);
  }

  private randomTier(odds: readonly number[]): ForgeTier {
    let r = Math.random();
    for (let i = 0; i < odds.length; i++) {
      r -= odds[i] ?? 0;
      if (r < 0) return i as ForgeTier;
    }
    return 0;
  }

  private showReelTier(tier: ForgeTier): void {
    const el = this.element.querySelector<HTMLElement>('.roller__tier');
    const def = FORGE_TIERS[tier];
    if (!el || !def) return;
    el.textContent = def.name;
    el.style.setProperty('--tier', def.color);
  }

  private reveal(roll: ForgeRoll): void {
    this.revealed = true;
    this.showReelTier(roll.tier);
    const def = FORGE_TIERS[roll.tier];
    this.element.style.setProperty('--tier', def?.color ?? '#fff');
    this.element.classList.add('is-revealed', `is-tier-${roll.tier}`);
    if (roll.tier >= 4) this.sfx.crit();
    else if (roll.tier >= 2) this.sfx.success();
    else this.sfx.protectedSave();
    const better = roll.previous === null || roll.tier > roll.previous;
    const same = roll.previous === roll.tier;
    const box = this.element.querySelector('.roller__compare');
    if (!box) return;
    box.innerHTML = `
      <div class="roller__row"><span>Actuel</span>${tierBadge(roll.previous)}<b>${statText(roll.stat, roll.previous)}</b></div>
      <div class="roller__row is-new"><span>Nouveau</span>${tierBadge(roll.tier)}<b>${statText(roll.stat, roll.tier)}</b></div>
      <div class="roller__buttons">
        <button type="button" class="btn ${better ? 'btn--primary' : 'btn--ghost'}" data-action="keep">✔ Garder</button>
        <button type="button" class="btn ${better || same ? 'btn--ghost' : 'btn--primary'}" data-action="discard">✖ Jeter</button>
      </div>`;
  }
}
