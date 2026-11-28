/** Main menu overlay (HTML on top of the canvas). */
export class MainMenu {
  readonly element: HTMLDivElement;
  private readonly seedInput: HTMLInputElement;
  private readonly campBtn: HTMLButtonElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly resumeHint: HTMLElement;
  private readonly newGameBtn: HTMLButtonElement;

  /** `onNewGame(seed)`: seed is the text typed by the player, or null for a random one. */
  constructor(parent: HTMLElement, onNewGame: (seed: string | null) => void, onCamp: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'menu';
    // Title letters animate one by one (drop-in, then a slow golden wave).
    const title = [...'Tower Gambler']
      .map((ch, i) => (ch === ' ' ? ' ' : `<span style="--i:${i}" aria-hidden="true">${ch}</span>`))
      .join('');
    // Embers rising from the bottom of the screen (pure CSS, decorative).
    const embers = Array.from({ length: 16 }, (_, i) => {
      const left = (i * 37 + 11) % 100;
      const delay = ((i * 0.83) % 7).toFixed(2);
      const dx = ((i % 5) - 2) * 25;
      return `<span style="left:${left}%;animation-delay:-${delay}s;--dx:${dx}px"></span>`;
    }).join('');
    this.element.innerHTML = `
      <div class="menu__embers" aria-hidden="true">${embers}</div>
      <div class="menu__panel">
        <div class="menu__emblem" aria-hidden="true">:castle:</div>
        <h1 class="menu__title" aria-label="Tower Gambler">${title}</h1>
        <p class="menu__subtitle">Défendez le château. Pariez. Forgez. Risquez.</p>
        <button type="button" class="btn btn--primary menu__resume" data-action="resume" hidden></button>
        <p class="menu__resume-hint" hidden>Lancer une nouvelle partie remplace la sauvegarde.</p>
        <button type="button" class="btn btn--primary" data-action="new-game">Nouvelle partie</button>
        <div class="menu__row">
          <button type="button" class="btn btn--ghost menu__camp" data-action="camp">:chest: Trésor</button>
          <button type="button" class="btn btn--ghost menu__grimoire" data-action="grimoire">:book: Grimoire</button>
        </div>
        <label class="menu__seed">
          <span>Seed (facultatif)</span>
          <input type="text" maxlength="24" placeholder="aléatoire" spellcheck="false" />
        </label>
        <p class="menu__hint">Version 1.1 · playtest</p>
      </div>`;
    this.seedInput = this.element.querySelector('input') as HTMLInputElement;
    this.campBtn = this.element.querySelector('[data-action="camp"]') as HTMLButtonElement;
    this.campBtn.addEventListener('click', onCamp);
    this.resumeBtn = this.element.querySelector('[data-action="resume"]') as HTMLButtonElement;
    this.resumeHint = this.element.querySelector('.menu__resume-hint') as HTMLElement;
    this.newGameBtn = this.element.querySelector('[data-action="new-game"]') as HTMLButtonElement;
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
    this.campBtn.textContent = `:chest: Trésor · ${skulls} :skull:`;
  }

  /**
   * Shows « Reprendre la partie (…) » when a run is saved (label), or hides it (null). The
   * new game button then becomes secondary.
   */
  setResume(label: string | null): void {
    this.resumeBtn.hidden = label === null;
    this.resumeHint.hidden = label === null;
    if (label !== null) this.resumeBtn.textContent = `:play: ${label}`;
    this.newGameBtn.classList.toggle('btn--primary', label === null);
    this.newGameBtn.classList.toggle('btn--ghost', label !== null);
  }

  /** What the resume button does. */
  onResume(handler: () => void): void {
    this.resumeBtn.addEventListener('click', handler);
  }

  /** What the Grimoire button does. */
  onGrimoire(handler: () => void): void {
    this.element.querySelector('[data-action="grimoire"]')?.addEventListener('click', handler);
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
