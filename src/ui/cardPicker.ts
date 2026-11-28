import type { Run } from '../core/runState';
import { CARDS } from '../data/cards';
import { reducedMotion } from './fx';

/** Duration of the exit flourish once a card is taken (ms). Input is never blocked. */
export const PICKER_EXIT_MS = 420;

/**
 * Shared behaviour of the card modals: the cards are dealt in (CSS), and once the choice
 * is made the chosen card rises while the others fall away, then the modal hides.
 * The exit is purely visual: the modal stops catching the mouse right away.
 */
export class PickerExit {
  private timer: number | undefined;
  private picked = -1;

  constructor(private readonly element: HTMLElement) {}

  /** Remembers which card was clicked (for the flourish). */
  pick(index: number): void {
    this.picked = index;
  }

  /** The modal should be hidden: play the exit if it was showing a choice. */
  leave(): void {
    if (this.element.hidden || this.element.classList.contains('is-leaving')) return;
    if (this.picked < 0 || reducedMotion()) {
      this.element.hidden = true;
      return;
    }
    this.element.querySelector(`[data-index="${this.picked}"]`)?.classList.add('is-picked');
    this.element.classList.add('is-leaving');
    this.timer = window.setTimeout(() => this.finish(), PICKER_EXIT_MS);
  }

  /** A choice is (again) on screen: cancel any exit in progress. */
  enter(): void {
    if (this.element.classList.contains('is-leaving')) this.finish();
    this.element.hidden = false;
  }

  private finish(): void {
    window.clearTimeout(this.timer);
    this.element.classList.remove('is-leaving');
    this.element.hidden = true;
    this.picked = -1;
  }
}

/** Modal: pick 1 card out of 3 (every 4 waves). */
export class CardPicker {
  readonly element: HTMLDivElement;
  private renderedKey = '';
  private readonly exit: PickerExit;

  constructor(parent: HTMLElement, onTake: (index: number) => void, onReroll: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'card-picker';
    this.element.hidden = true;
    this.exit = new PickerExit(this.element);
    this.element.addEventListener('click', (e) => {
      if (this.element.classList.contains('is-leaving')) return;
      const reroll = (e.target as HTMLElement).closest<HTMLElement>('[data-action="reroll"]');
      if (reroll) {
        if (!reroll.classList.contains('is-disabled')) onReroll();
        return;
      }
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-index]');
      if (!el) return;
      this.exit.pick(Number(el.dataset.index));
      onTake(Number(el.dataset.index));
    });
    parent.appendChild(this.element);
  }

  /** Visible when cards wait and no tile is being chosen (tiles come first). */
  update(run: Run | null): void {
    const cards = run?.cardChoice;
    if (!run || !cards || run.tileChoice || run.isOver) {
      this.exit.leave();
      this.renderedKey = '';
      return;
    }
    const price = run.cardRerollPrice;
    const key = `${cards.join(',')}|${run.cardRerolls}|${price}|${run.gold >= price}`;
    if (key === this.renderedKey && !this.element.classList.contains('is-leaving')) {
      this.element.hidden = false;
      return;
    }
    // A reroll deals new cards: replay the entrance.
    const dealt = this.renderedKey.split('|').slice(0, 2).join('|');
    if (dealt !== `${cards.join(',')}|${run.cardRerolls}`) this.exit.enter();
    this.renderedKey = key;
    const rerollLabel =
      price === 0 ? ':dice: Relancer · gratuit' : `:dice: Relancer · :coin: ${price}`;
    this.element.innerHTML = `
      <div class="card-picker__panel">
        <h2 class="card-picker__title">Choisissez une carte</h2>
        <div class="card-picker__cards">
          ${cards
            .map((id, i) => {
              const c = CARDS[id];
              return `
                <button type="button" class="bonus-card ${c.synergy ? 'is-unlock' : ''}" data-index="${i}" style="--i:${i}">
                  <span class="bonus-card__icon">${c.icon}</span>
                  <span class="bonus-card__tag">${c.synergy ? 'Synergie' : 'Bonus'}</span>
                  <span class="bonus-card__name">${c.name}</span>
                  <span class="bonus-card__desc">${c.description}</span>
                </button>`;
            })
            .join('')}
        </div>
        <button type="button" class="btn btn--small card-picker__reroll ${run.gold < price ? 'is-disabled' : ''}"
          data-action="reroll" title="La première relance est offerte, puis le prix double à chaque fois">${rerollLabel}</button>
      </div>`;
  }
}
