import type { Run } from '../core/runState';
import { CASINO } from '../data/casino';

/**
 * Big animated pop-up when the casino opens its doors (preparation of waves 4, 8, 12...):
 * marquee lights, the chips the player owns, « Entrer » or « Plus tard ». Shown once per
 * opening, after the tile / card choices and the wave bet.
 */
export class CasinoInvite {
  private readonly element: HTMLDivElement;
  /** Wave whose opening was already announced. */
  private shownFor = -1;

  constructor(
    parent: HTMLElement,
    private readonly cb: { onEnter(): void; onShow(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'casino-invite';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset
        .action;
      if (action === 'enter') {
        this.element.hidden = true;
        this.cb.onEnter();
      } else if (action === 'later' || e.target === this.element) {
        this.element.hidden = true;
      }
    });
    parent.appendChild(this.element);
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  /** `blocked`: another choice is on screen (the pop-up waits for it). */
  update(run: Run | null, blocked: boolean): void {
    if (!run || !run.casinoOpen) {
      this.element.hidden = true;
      return;
    }
    const wave = run.wave + 1;
    if (this.shownFor === wave || blocked || run.choicePending) return;
    this.shownFor = wave;
    this.show(run.casino.chips);
  }

  hide(): void {
    this.element.hidden = true;
  }

  private show(chips: number): void {
    const bulbs = Array.from({ length: 22 }, (_, i) => `<span style="--i:${i}"></span>`).join('');
    const flying = Array.from(
      { length: 10 },
      (_, i) =>
        `<span class="casino-invite__chip" style="--i:${i};--x:${(i * 37) % 100}%">:chip:</span>`,
    ).join('');
    this.element.innerHTML = `
      <div class="casino-invite__flying" aria-hidden="true">${flying}</div>
      <div class="casino-invite__card" role="dialog" aria-modal="true">
        <div class="casino-invite__bulbs" aria-hidden="true">${bulbs}</div>
        <div class="casino-invite__kicker">Ce soir seulement</div>
        <div class="casino-invite__title">:dice: Le Casino<br />ouvre ses portes !</div>
        <div class="casino-invite__games">:slots: Machine à sous · :wheel: Roulette · :cards: Blackjack</div>
        <p class="casino-invite__chips">${
          chips > 0
            ? `Vous avez <b>:chip: ${chips} jeton${chips > 1 ? 's' : ''}</b> à miser gratuitement (${CASINO.chipValue} :coin: chacun).`
            : 'Relevez des défis pendant les vagues pour gagner des jetons gratuits.'
        }</p>
        <p class="casino-invite__note">Fermé dès le début de la vague. Prochaine ouverture dans ${CASINO.openEvery} vagues.</p>
        <div class="casino-invite__actions">
          <button type="button" class="btn btn--primary" data-action="enter">Entrer au casino</button>
          <button type="button" class="btn btn--ghost" data-action="later">Plus tard</button>
        </div>
      </div>`;
    this.element.hidden = false;
    this.cb.onShow();
  }
}
