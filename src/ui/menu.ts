/** Main menu overlay (HTML on top of the canvas). */
export class MainMenu {
  readonly element: HTMLDivElement;
  private readonly seedInput: HTMLInputElement;
  private readonly campBtn: HTMLButtonElement;

  /** `onNewGame(seed)`: seed is the text typed by the player, or null for a random one. */
  constructor(parent: HTMLElement, onNewGame: (seed: string | null) => void, onCamp: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'menu';
    this.element.innerHTML = `
      <div class="menu__panel">
        <h1 class="menu__title">Tour de Chance</h1>
        <p class="menu__subtitle">Défendez le château. Pariez. Forgez. Risquez.</p>
        <button type="button" class="btn btn--primary" data-action="new-game">Nouvelle partie</button>
        <button type="button" class="btn btn--ghost menu__camp" data-action="camp">:tent: Camp</button>
        <label class="menu__seed">
          <span>Seed (facultatif)</span>
          <input type="text" maxlength="24" placeholder="aléatoire" spellcheck="false" />
        </label>
        <p class="menu__hint">Prototype · Phase 8d</p>
      </div>`;
    this.seedInput = this.element.querySelector('input') as HTMLInputElement;
    this.campBtn = this.element.querySelector('[data-action="camp"]') as HTMLButtonElement;
    this.campBtn.addEventListener('click', onCamp);
    const start = () => {
      const seed = this.seedInput.value.trim();
      onNewGame(seed === '' ? null : seed);
    };
    this.element.querySelector('[data-action="new-game"]')?.addEventListener('click', start);
    this.seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') start();
    });
    parent.appendChild(this.element);
  }

  /** Shows the Crânes d'or balance on the Camp button. */
  setSkulls(skulls: number): void {
    this.campBtn.textContent = `:tent: Camp · ${skulls} :skull:`;
  }

  /** Adds a widget at the bottom of the menu panel (e.g. the volume). */
  addFooter(widget: HTMLElement): void {
    this.element.querySelector('.menu__panel')?.append(widget);
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
