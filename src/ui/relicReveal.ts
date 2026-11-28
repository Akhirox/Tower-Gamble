import { RELICS, type RelicId } from '../data/relics';
import { JUICE } from '../data/render';

/**
 * Big card in the middle of the screen when a relic is won: its icon, name and effect stay
 * a few seconds so the player doesn't have to look it up in the top bar. Click to dismiss.
 * Several relics in a row are shown one after the other.
 */
export class RelicReveal {
  private readonly element: HTMLDivElement;
  private readonly queue: RelicId[] = [];
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'relic-reveal';
    this.element.hidden = true;
    this.element.addEventListener('click', () => this.next());
    parent.appendChild(this.element);
  }

  show(id: RelicId): void {
    this.queue.push(id);
    if (this.element.hidden) this.next();
  }

  /** Real seconds (not game time: the card must stay readable while the game is paused). */
  update(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) this.next();
  }

  hide(): void {
    this.queue.length = 0;
    this.timer = 0;
    this.element.hidden = true;
  }

  private next(): void {
    const id = this.queue.shift();
    if (!id) {
      this.hide();
      return;
    }
    const relic = RELICS[id];
    this.element.innerHTML = `
      <div class="relic-reveal__card">
        <div class="relic-reveal__rays" aria-hidden="true"></div>
        <div class="relic-reveal__kicker">Nouvelle relique</div>
        <div class="relic-reveal__icon">${relic.icon}</div>
        <div class="relic-reveal__name">${relic.name}</div>
        <p class="relic-reveal__desc">${relic.description}</p>
        <div class="relic-reveal__hint">Cliquez pour fermer</div>
      </div>`;
    this.element.hidden = false;
    this.element.classList.remove('is-playing');
    void this.element.offsetWidth;
    this.element.classList.add('is-playing');
    this.timer = JUICE.relicRevealSeconds;
  }
}
