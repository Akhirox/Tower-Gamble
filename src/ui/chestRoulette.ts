import type { Sfx } from '../audio/sfx';
import type { LootReward } from '../core/loot';
import { CHEST_ANIM, LOOT_ORDER, LOOT_TABLE, type LootKind } from '../data/loot';
import { RELICS } from '../data/relics';
import { pop, shake } from './fx';

/** Text of a reward, e.g. "+260 :coin:" or ":magnet: Fer à cheval". */
export function rewardText(r: LootReward): string {
  const parts: string[] = [];
  if (r.gold > 0) parts.push(`+${r.gold} :coin:`);
  if (r.tokens > 0) parts.push(`+${r.tokens} :hammer: Jetons de forge`);
  if (r.stones > 0) parts.push(`+${r.stones} :gem: Pierre de fortune`);
  if (r.relic) parts.push(`${RELICS[r.relic].icon} ${RELICS[r.relic].name}`);
  return parts.join(' · ');
}

/**
 * Chest opening: a roulette strip scrolls through the possible rewards (with their
 * odds), slows down and stops on the result; a jackpot gets its own fanfare.
 */
export class ChestRoulette {
  private readonly element: HTMLDivElement;
  private reward: LootReward | null = null;
  private time = -1;
  private nextTick = 0;
  private revealed = false;

  constructor(
    parent: HTMLElement,
    private readonly sfx: Sfx,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'roller chest-roulette';
    this.element.hidden = true;
    this.element.addEventListener('click', () => {
      if (this.revealed) this.hide();
    });
    parent.appendChild(this.element);
  }

  get active(): boolean {
    return this.time >= 0;
  }

  show(reward: LootReward, source: 'treasurer' | 'ruins'): void {
    this.reward = reward;
    this.time = 0;
    this.nextTick = 0;
    this.revealed = false;
    const odds = LOOT_ORDER.map(
      (k) =>
        `<span title="${LOOT_TABLE[k].name}">${LOOT_TABLE[k].icon} ${LOOT_TABLE[k].weight} %</span>`,
    ).join('');
    this.element.className = 'roller chest-roulette';
    this.element.innerHTML = `
      <div class="roller__title">${source === 'ruins' ? ':ruins: Coffre des Ruines' : ':sack: Coffre du Trésorier'}</div>
      <div class="roller__reel">
        <div class="roller__rays"></div>
        <span class="roller__tier chest-roulette__icon">:chest:</span>
        <div class="roller__flash"></div>
      </div>
      <div class="chest-roulette__odds">${odds}</div>
      <div class="chest-roulette__result"></div>`;
    this.element.hidden = false;
  }

  hide(): void {
    this.time = -1;
    this.reward = null;
    this.element.hidden = true;
  }

  update(dt: number): void {
    const reward = this.reward;
    if (this.time < 0 || !reward) return;
    this.time += dt;
    if (!this.revealed && this.time < CHEST_ANIM.spin) {
      if (this.time >= this.nextTick) {
        const t = this.time / CHEST_ANIM.spin;
        this.nextTick = this.time + 0.05 + 0.22 * t * t;
        this.showKind(LOOT_ORDER[Math.floor(Math.random() * LOOT_ORDER.length)] ?? 'gold');
        this.sfx.clank(0.2);
      }
    } else if (!this.revealed && this.time >= CHEST_ANIM.revealAt) {
      this.reveal(reward);
    }
    if (this.time >= CHEST_ANIM.duration) this.hide();
  }

  private showKind(kind: LootKind): void {
    const el = this.element.querySelector('.chest-roulette__icon');
    if (el) el.textContent = `${LOOT_TABLE[kind].icon} ${LOOT_TABLE[kind].name}`;
  }

  private reveal(reward: LootReward): void {
    this.revealed = true;
    this.showKind(reward.kind);
    const jackpot = reward.kind === 'jackpot';
    this.element.classList.add('is-revealed', jackpot ? 'is-tier-4' : 'is-tier-2');
    this.element.style.setProperty('--tier', jackpot ? '#ffb020' : '#e2b53c');
    const reel = this.element.querySelector('.roller__reel');
    if (reel && jackpot) shake(reel, 8, 450);
    else if (reel) pop(reel, 1.08, 300);
    if (jackpot) this.sfx.jackpot();
    else this.sfx.success();
    const box = this.element.querySelector('.chest-roulette__result');
    if (box) box.innerHTML = `<b>${rewardText(reward)}</b><small>(cliquez pour fermer)</small>`;
  }
}
