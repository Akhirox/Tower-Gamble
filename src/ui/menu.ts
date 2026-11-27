/** Main menu overlay (HTML on top of the canvas). */
export class MainMenu {
  readonly element: HTMLDivElement;

  constructor(parent: HTMLElement, onNewGame: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'menu';
    this.element.innerHTML = `
      <div class="menu__panel">
        <h1 class="menu__title">Tour de Chance</h1>
        <p class="menu__subtitle">Défendez le château. Pariez. Forgez. Risquez.</p>
        <button type="button" class="btn btn--primary" data-action="new-game">Nouvelle partie</button>
        <p class="menu__hint">Prototype · Phase 0</p>
      </div>`;
    const button = this.element.querySelector<HTMLButtonElement>('[data-action="new-game"]');
    button?.addEventListener('click', () => onNewGame());
    parent.appendChild(this.element);
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
