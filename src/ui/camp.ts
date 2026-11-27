import { HELP } from '../data/help';
import type { Sfx } from '../audio/sfx';
import {
  buyPerk,
  chestOdds,
  directPrice,
  isMaxed,
  openWarChest,
  perkLevel,
  type ChestResult,
  type MetaState,
} from '../core/meta';
import { randomSeed, RandomStream } from '../core/rng';
import { META, META_RARITIES, META_RARITY_ORDER, PERK_ORDER, PERKS } from '../data/meta';
import { markEntering, pop, shake } from './fx';

const CAMP_ANIM = {
  /** Total duration of the chest roulette (ms). */
  duration: 1400,
  /** Delay between two flashes at the start, then slowing down (ms). */
  firstStep: 60,
  slowdown: 1.18,
} as const;

export interface CampCallbacks {
  /** The state changed (save it). */
  onChange: () => void;
  onClose: () => void;
}

/** The Camp: spend Crânes d'or on war chests (chance) or direct purchases (safe). */
export class Camp {
  readonly element: HTMLDivElement;
  private state: MetaState;
  /** Chest results come from a fresh, unseeded stream: they are not part of any run. */
  private readonly rng = new RandomStream(randomSeed());
  private rolling = false;
  private timer: number | undefined;

  constructor(
    parent: HTMLElement,
    state: MetaState,
    private readonly sfx: Sfx,
    private readonly cb: CampCallbacks,
  ) {
    this.state = state;
    this.element = document.createElement('div');
    this.element.className = 'camp';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => this.onClick(e));
    parent.appendChild(this.element);
  }

  show(state: MetaState): void {
    this.state = state;
    this.element.hidden = false;
    markEntering(this.element, 1200);
    this.render(null);
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.rolling = false;
    this.element.hidden = true;
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el || this.rolling) return;
    const action = el.dataset.action;
    if (action === 'close') this.cb.onClose();
    else if (action === 'chest') this.openChest();
    else if (action === 'buy' && el.dataset.perk) {
      const id = el.dataset.perk as (typeof PERK_ORDER)[number];
      if (buyPerk(this.state, id) === null) {
        this.sfx.success();
        this.cb.onChange();
        this.render(
          `Acheté : ${PERKS[id].icon} ${PERKS[id].name} niv. ${perkLevel(this.state, id)}`,
        );
      }
    }
  }

  private openChest(): void {
    const result = openWarChest(this.state, this.rng);
    if (typeof result === 'string') return;
    this.cb.onChange();
    this.rolling = true;
    this.render(null);
    const box = this.element.querySelector<HTMLElement>('.camp__reveal');
    box?.classList.add('is-rolling');
    let step: number = CAMP_ANIM.firstStep;
    let elapsed = 0;
    let i = 0;
    const flash = () => {
      if (elapsed >= CAMP_ANIM.duration) {
        this.rolling = false;
        if (result.rarity === 'legendary') this.sfx.jackpot();
        else if (result.rarity === 'epic') this.sfx.crit();
        else this.sfx.bell();
        this.render(resultText(result), result.rarity);
        const reveal = this.element.querySelector('.camp__reveal');
        if (reveal && result.rarity === 'legendary') shake(reveal, 8, 450);
        else if (reveal) pop(reveal, 1.12, 300);
        return;
      }
      const r = META_RARITY_ORDER[i++ % META_RARITY_ORDER.length]!;
      if (box) {
        box.textContent = ':chest:';
        pop(box, 1.06, 120);
        box.style.borderColor = META_RARITIES[r].color;
        box.style.boxShadow = `0 0 24px ${META_RARITIES[r].color}`;
      }
      elapsed += step;
      step *= CAMP_ANIM.slowdown;
      this.timer = window.setTimeout(flash, step);
    };
    flash();
  }

  private render(message: string | null, rarity?: keyof typeof META_RARITIES): void {
    const s = this.state;
    const odds = chestOdds(s);
    const pityLeft = Math.max(0, META.pityAfter - s.chestPity);
    const canChest = s.skulls >= META.chestCost && !this.rolling;
    const color = rarity ? META_RARITIES[rarity].color : 'rgba(255,255,255,0.2)';
    const perks = PERK_ORDER.map((id, i) => {
      const p = PERKS[id];
      const level = perkLevel(s, id);
      const maxed = isMaxed(s, id);
      const price = directPrice(id);
      const rc = META_RARITIES[p.rarity];
      return `
        <div class="perk ${level > 0 ? 'is-owned' : ''}" style="--rarity:${rc.color};--i:${i}">
          <span class="perk__icon">${p.icon}</span>
          <span class="perk__body">
            <span class="perk__name">${p.name} <small>${rc.name}</small></span>
            <span class="perk__effect">${level > 0 ? p.effect(level) : `Niv. 1 : ${p.effect(1)}`}</span>
            <span class="perk__level">Niveau ${level} / ${p.maxLevel}</span>
          </span>
          <button type="button" class="btn btn--small" data-action="buy" data-perk="${id}"
            ${maxed || s.skulls < price || this.rolling ? 'disabled' : ''}>
            ${maxed ? 'Max' : `${price} :skull:`}
          </button>
        </div>`;
    }).join('');
    this.element.innerHTML = `
      <div class="camp__panel">
        <h2 class="camp__title">:chest: Le Trésor</h2>
        <p class="camp__skulls">:skull: <b>${s.skulls}</b> Crânes d'or</p>
        <div class="camp__chest">
          <div class="camp__reveal ${rarity ? `is-revealed is-${rarity}` : ''}" style="--rarity:${color};border-color:${color};box-shadow:0 0 24px ${rarity ? color : 'transparent'}">:chest:</div>
          <div class="camp__chest-info">
            <h3>Coffre de guerre · ${META.chestCost} :skull: <span class="help-tip" data-tip="${HELP.warChest}">?</span></h3>
            <p class="camp__odds">${META_RARITY_ORDER.map(
              (r) =>
                `<span style="color:${META_RARITIES[r].color}">${META_RARITIES[r].name} ${Math.round(odds[r] * 100)} %</span>`,
            ).join(' · ')}</p>
            <p class="camp__pity">${
              pityLeft === 0
                ? 'Garanti : Épique ou mieux !'
                : `Épique ou mieux garanti dans ${pityLeft} coffre${pityLeft > 1 ? 's' : ''}`
            } · bonus déjà au max = ${Math.floor(META.chestCost * META.duplicateRefund)} :skull: rendus</p>
            <button type="button" class="btn btn--primary" data-action="chest" ${canChest ? '' : 'disabled'}>Ouvrir un coffre</button>
          </div>
        </div>
        <p class="camp__message ${rarity ? 'is-result' : ''}" style="${rarity ? `--rarity:${color}` : ''}">${message ?? 'Ou achetez directement le bonus de votre choix (plus cher, sans hasard).'}</p>
        <div class="camp__perks">${perks}</div>
        <button type="button" class="btn btn--ghost" data-action="close">Retour</button>
      </div>`;
  }
}

function resultText(r: ChestResult): string {
  const rarity = META_RARITIES[r.rarity].name;
  if (!r.perk) return `${rarity} : bonus déjà au maximum · +${r.refund} :skull: rendus`;
  const p = PERKS[r.perk];
  return `${rarity} ! ${p.icon} ${p.name} niv. ${r.newLevel} · ${p.effect(r.newLevel)}`;
}
