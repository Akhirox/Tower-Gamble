import type { Run } from '../core/runState';
import { CARDS } from '../data/cards';

/** Modal: pick 1 card out of 3 (every 4 waves). */
export class CardPicker {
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

  /** Visible when cards wait and no tile is being chosen (tiles come first). */
  update(run: Run | null): void {
    const cards = run?.cardChoice;
    if (!run || !cards || run.tileChoice || run.isOver) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const key = cards.join(',');
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    this.element.innerHTML = `
      <div class="card-picker__panel">
        <h2 class="card-picker__title">Choisissez une carte</h2>
        <div class="card-picker__cards">
          ${cards
            .map((id, i) => {
              const c = CARDS[id];
              return `
                <button type="button" class="bonus-card ${c.unlocks ? 'is-unlock' : ''}" data-index="${i}">
                  <span class="bonus-card__icon">${c.icon}</span>
                  <span class="bonus-card__tag">${c.unlocks ? 'Nouvelle tour' : 'Bonus'}</span>
                  <span class="bonus-card__name">${c.name}</span>
                  <span class="bonus-card__desc">${c.description}</span>
                </button>`;
            })
            .join('')}
        </div>
      </div>`;
  }
}
