import type { Sfx } from '../audio/sfx';
import type { ForgeRoll } from '../core/runState';
import { FORGE_ROLL_ANIM, FORGE_STAT_DEFS, FORGE_TIERS, type ForgeTier } from '../data/forge';
import { shake, tick } from './fx';
import { statText, tierBadge } from './towerPanel';

/**
 * Forge roll popup: a reel spins through the tiers (weighted by the real odds), slows down
 * and stops on the result with a colored flash and a sound. The better tier is kept
 * automatically; the popup then closes by itself (or on click).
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
    private readonly cb: { onResolve(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'roller';
    this.element.hidden = true;
    this.element.addEventListener('click', () => {
      if (this.revealed) this.hide();
    });
    parent.appendChild(this.element);
  }

  get active(): boolean {
    return this.roll !== null;
  }

  /** Still spinning (the result is not applied yet). */
  get spinning(): boolean {
    return this.roll !== null && !this.revealed;
  }

  show(roll: ForgeRoll, towerName: string): void {
    this.roll = roll;
    this.time = 0;
    this.nextTick = 0;
    this.revealed = false;
    const stat = FORGE_STAT_DEFS[roll.stat];
    this.element.className = 'roller';
    this.element.innerHTML = `
      <div class="roller__title">:dice: Forge · ${stat.icon} ${stat.name} <small>${towerName}</small></div>
      <div class="roller__reel">
        <div class="roller__rays"></div>
        <span class="roller__tier">…</span>
        <div class="roller__flash"></div>
      </div>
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
    if (!roll) return;
    this.time += dt;
    if (this.revealed) {
      if (this.time >= FORGE_ROLL_ANIM.revealAt + FORGE_ROLL_ANIM.hold) this.hide();
      return;
    }
    if (this.time < FORGE_ROLL_ANIM.spin) {
      // Ticks get slower and slower (suspense).
      if (this.time >= this.nextTick) {
        const t = this.time / FORGE_ROLL_ANIM.spin;
        this.nextTick = this.time + 0.05 + 0.25 * t * t;
        this.showReelTier(this.randomTier(roll.odds));
        const el = this.element.querySelector('.roller__tier');
        if (el) tick(el);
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
    this.cb.onResolve();
    this.showReelTier(roll.tier);
    const def = FORGE_TIERS[roll.tier];
    this.element.style.setProperty('--tier', def?.color ?? '#fff');
    this.element.classList.add('is-revealed', `is-tier-${roll.tier}`);
    if (roll.tier >= 4) {
      this.sfx.crit();
      const reel = this.element.querySelector('.roller__reel');
      if (reel) shake(reel, 7, 420);
    } else if (roll.tier >= 2) this.sfx.success();
    else this.sfx.protectedSave();
    const better = roll.previous === null || roll.tier > roll.previous;
    const same = roll.previous === roll.tier;
    const box = this.element.querySelector('.roller__compare');
    if (!box) return;
    box.innerHTML = `
      <div class="roller__row"><span>Actuel</span>${tierBadge(roll.previous)}<b>${statText(roll.stat, roll.previous)}</b></div>
      <div class="roller__row is-new"><span>Nouveau</span>${tierBadge(roll.tier)}<b>${statText(roll.stat, roll.tier)}</b></div>
      <div class="roller__verdict ${better ? 'is-better' : ''}">${
        better
          ? '✔ Meilleur : bonus amélioré !'
          : same
            ? '= Identique : rien ne change'
            : '✖ Moins bon : le bonus actuel est conservé'
      }</div>`;
  }
}
