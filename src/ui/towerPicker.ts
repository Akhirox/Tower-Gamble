import type { Run } from '../core/runState';
import { lacksDirectDamage, startingGoldBonus } from '../core/towers';
import { ALL_TOWERS, TOWERS, TOWER_UNLOCK, type TowerId } from '../data/towers';
import { towerPortrait } from '../render/portraits';
import { PickerExit } from './cardPicker';

/**
 * Starting choice (Phase 10): before the first wave the player picks his towers among all
 * of them. The others can be bought during the run from the build bar.
 */
export class TowerPicker {
  readonly element: HTMLDivElement;
  private readonly exit: PickerExit;
  private readonly selected: TowerId[] = [];
  private count = 0;
  private visibleRun: Run | null = null;

  constructor(parent: HTMLElement, onConfirm: (types: TowerId[]) => void) {
    this.element = document.createElement('div');
    this.element.className = 'card-picker tower-choice';
    this.element.hidden = true;
    this.exit = new PickerExit(this.element);
    this.element.addEventListener('click', (e) => {
      if (this.element.classList.contains('is-leaving')) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-action="confirm"]')) {
        if (this.selected.length !== this.count) return;
        onConfirm([...this.selected]);
        return;
      }
      const card = target.closest<HTMLElement>('[data-tower]');
      if (!card) return;
      this.toggle(card.dataset.tower as TowerId);
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null): void {
    const count = run?.towerChoice ?? null;
    if (!run || count === null || run.isOver) {
      this.exit.leave();
      this.visibleRun = null;
      return;
    }
    if (this.visibleRun === run && !this.element.classList.contains('is-leaving')) return;
    this.visibleRun = run;
    this.count = count;
    this.selected.length = 0;
    this.exit.enter();
    this.element.classList.remove('is-dealt');
    this.render();
    // Cards are dealt once; re-renders on a click must not replay the animation.
    window.setTimeout(() => this.element.classList.add('is-dealt'), 50);
  }

  private toggle(type: TowerId): void {
    const i = this.selected.indexOf(type);
    if (i >= 0) this.selected.splice(i, 1);
    else if (this.selected.length < this.count) this.selected.push(type);
    else {
      // Full: the oldest pick makes room for the new one.
      this.selected.shift();
      this.selected.push(type);
    }
    this.render();
  }

  private render(): void {
    const full = this.selected.length === this.count;
    const warn = full && lacksDirectDamage(this.selected);
    const bonus = full ? startingGoldBonus(this.selected) : 0;
    const cards = ALL_TOWERS.map((id, i) => {
      const t = TOWERS[id];
      const on = this.selected.includes(id);
      return `
        <button type="button" class="bonus-card tower-choice__card ${on ? 'is-selected' : ''}" data-tower="${id}" style="--i:${i}">
          <img class="tower-choice__portrait" src="${towerPortrait(id)}" alt="" />
          <span class="bonus-card__tag">${t.role}</span>
          <span class="bonus-card__name">${t.name}</span>
          <span class="bonus-card__desc">${t.description}</span>
          <span class="tower-choice__cost">:coin: ${t.cost}</span>
          ${on ? '<span class="tower-choice__check">✔</span>' : ''}
        </button>`;
    }).join('');
    this.element.innerHTML = `
      <div class="card-picker__panel">
        <h2 class="card-picker__title">Choisissez ${this.count} tours de départ</h2>
        <p class="tower-choice__hint">Les autres tours pourront être débloquées pendant la partie (:unlock: ${this.visibleRun?.unlockPrice() ?? TOWER_UNLOCK.basePrice} or, puis +${TOWER_UNLOCK.priceStep} à chaque déblocage).</p>
        <div class="card-picker__cards tower-choice__cards">${cards}</div>
        <p class="tower-choice__bonus" ${bonus > 0 ? '' : 'hidden'}>:coin: Prime de départ : +${bonus} or (de quoi construire 2 exemplaires de votre tour de dégâts la moins chère).</p>
        <p class="tower-choice__warn" ${warn ? '' : 'hidden'}>Attention : aucune de ces tours n’inflige de gros dégâts directs : la partie risque d’être difficile.</p>
        <button type="button" class="btn btn--primary tower-choice__go" data-action="confirm" ${full ? '' : 'disabled'}>
          ${full ? 'Commencer :play:' : `Encore ${this.count - this.selected.length} à choisir`}
        </button>
      </div>`;
  }
}
