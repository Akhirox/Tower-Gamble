import type { Run } from '../core/runState';
import { RELICS } from '../data/relics';

/** Héritage perk: pick 1 starting relic out of 3 before the first wave. */
export class RelicPicker {
  readonly element: HTMLDivElement;
  private renderedKey = '';

  constructor(parent: HTMLElement, onTake: (index: number) => void) {
    this.element = document.createElement('div');
    this.element.className = 'card-picker';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (el) onTake(Number(el.dataset.index));
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null): void {
    const relics = run?.relicChoice;
    if (!run || !relics || run.isOver) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const key = relics.join(',');
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    this.element.innerHTML = `
      <div class="card-picker__panel">
        <h2 class="card-picker__title">:urn: Héritage : choisissez une relique</h2>
        <div class="card-picker__cards">
          ${relics
            .map((id, i) => {
              const r = RELICS[id];
              return `
                <button type="button" class="bonus-card is-relic" data-index="${i}">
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
