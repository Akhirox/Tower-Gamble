import type { Run } from '../core/runState';
import { RELICS } from '../data/relics';
import { PickerExit } from './cardPicker';

/** Héritage perk: pick 1 starting relic out of 3 before the first wave. */
export class RelicPicker {
  readonly element: HTMLDivElement;
  private renderedKey = '';
  private readonly exit: PickerExit;

  constructor(parent: HTMLElement, onTake: (index: number) => void) {
    this.element = document.createElement('div');
    this.element.className = 'card-picker';
    this.element.hidden = true;
    this.exit = new PickerExit(this.element);
    this.element.addEventListener('click', (e) => {
      if (this.element.classList.contains('is-leaving')) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!el) return;
      this.exit.pick(Number(el.dataset.index));
      onTake(Number(el.dataset.index));
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null): void {
    const relics = run?.relicChoice;
    // The starting towers are chosen first.
    if (!run || !relics || run.isOver || run.towerChoice !== null) {
      this.exit.leave();
      this.renderedKey = '';
      return;
    }
    const key = relics.join(',');
    if (key === this.renderedKey && !this.element.classList.contains('is-leaving')) {
      this.element.hidden = false;
      return;
    }
    this.exit.enter();
    this.renderedKey = key;
    this.element.innerHTML = `
      <div class="card-picker__panel">
        <h2 class="card-picker__title">:urn: Héritage : choisissez une relique</h2>
        <div class="card-picker__cards">
          ${relics
            .map((id, i) => {
              const r = RELICS[id];
              return `
                <button type="button" class="bonus-card is-relic" data-index="${i}" style="--i:${i}">
                  <span class="bonus-card__icon">${r.icon}</span>
                  <span class="bonus-card__tag">Relique de départ</span>
                  <span class="bonus-card__name">${r.name}</span>
                  <span class="bonus-card__desc">${r.description}</span>
                </button>`;
            })
            .join('')}
        </div>
      </div>`;
  }
}
