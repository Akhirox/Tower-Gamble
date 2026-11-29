import { HELP } from '../data/help';
import { pressGuard } from './pressGuard';
import { betProgress, type ActiveBet, type BetOffer } from '../core/bets';
import type { BetError, Run } from '../core/runState';
import { BET_RULES, BETS } from '../data/bets';
import { markEntering, shake } from './fx';

export const BET_ERRORS: Record<BetError, string> = {
  gameOver: 'La partie est terminée',
  notNow: 'Les paris se prennent entre deux vagues',
  noOffer: 'Ce pari n’est plus disponible',
  limit: 'Un seul pari par vague',
  choice: 'Choisissez d’abord votre tuile ou votre carte',
  gold: "Pas assez d'or",
};

const fmtOdds = (o: number) => `×${String(Math.round(o * 100) / 100).replace('.', ',')}`;

/** Condition text, with the Blitz limit filled in. */
export function betCondition(bet: BetOffer): string {
  return BETS[bet.id].condition.replace('{X}', String(bet.blitzSeconds ?? '?'));
}

/**
 * Preparation bets. When bets are offered, a modal in the middle of the screen asks the
 * player to choose: take one bet, or « Ne pas parier » (the safe option). The wave can't be
 * launched before that choice. Once a bet is placed it moves to a small side panel (where it
 * can still be cancelled until the wave starts).
 */
export class BetPanel {
  readonly element: HTMLDivElement;
  private readonly backdrop: HTMLDivElement;
  private renderedKey = '';
  /** Wave whose offers the player declined (« Ne pas parier »). */
  private skippedWave = -1;
  private readonly isPressed: () => boolean;
  /** Bets placed at the last update: placing or cancelling one replays the entrance. */
  private placedCount = 0;

  constructor(
    parent: HTMLElement,
    private readonly cb: {
      onBet(offer: number, fraction: number): void;
      onCancel(i: number): void;
      onSkip(): void;
    },
  ) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'bet-backdrop';
    this.backdrop.hidden = true;
    parent.appendChild(this.backdrop);
    this.element = document.createElement('div');
    this.element.className = 'bet-panel';
    this.isPressed = pressGuard(this.element);
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!el || el.classList.contains('is-disabled')) return;
      if (el.dataset.action === 'bet') {
        this.cb.onBet(Number(el.dataset.offer), Number(el.dataset.fraction));
      }
      if (el.dataset.action === 'cancel') this.cb.onCancel(Number(el.dataset.index));
      if (el.dataset.action === 'toggle' && !this.element.classList.contains('is-modal')) {
        this.element.classList.toggle('is-collapsed');
      }
      if (el.dataset.action === 'skip') {
        this.skippedWave = this.lastWave;
        this.cb.onSkip();
      }
    });
    parent.appendChild(this.element);
  }

  private lastWave = -1;

  /** True while the player still has to take a bet or decline them (blocks the wave). */
  needsDecision(run: Run): boolean {
    return (
      run.phase === 'prep' &&
      !run.choicePending &&
      (run.betOffers?.length ?? 0) > 0 &&
      run.activeBets.length === 0 &&
      this.skippedWave !== run.wave
    );
  }

  /** Draws attention to the bet modal (the player tried to launch the wave). */
  nudge(): void {
    shake(this.element, 6, 260);
  }

  update(run: Run | null): void {
    const modal = !!run && this.needsDecision(run);
    const visible =
      !!run && run.phase === 'prep' && !run.choicePending && (modal || run.activeBets.length > 0);
    this.backdrop.hidden = !modal;
    if (!visible || !run) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.lastWave = run.wave;
    if (
      this.element.hidden ||
      run.activeBets.length !== this.placedCount ||
      modal !== this.element.classList.contains('is-modal')
    ) {
      markEntering(this.element);
    }
    this.element.classList.toggle('is-modal', modal);
    if (modal) this.element.classList.remove('is-collapsed');
    this.placedCount = run.activeBets.length;
    this.element.hidden = false;
    const key = JSON.stringify([
      modal,
      run.betOffers,
      run.activeBets.map((b) => [b.id, b.stake]),
      run.gold,
    ]);
    if (key === this.renderedKey || this.isPressed()) return;
    this.renderedKey = key;

    const header = `
      <button type="button" class="bet-panel__head" data-action="toggle">
        <span>:target: Pari de la vague <small>(facultatif)</small> <span class="help-tip" data-tip="${HELP.bets}">?</span></span>${modal ? '' : '<span class="bet-panel__chev">▾</span>'}
      </button>`;

    if (run.activeBets.length > 0) {
      const placed = run.activeBets
        .map(
          (b, i) => `
          <div class="bet-placed">
            <div class="bet-card__title">${BETS[b.id].icon} ${BETS[b.id].name} <b>${fmtOdds(b.odds)}</b></div>
            <div class="bet-card__cond">${betCondition(b)}</div>
            <div class="bet-placed__stake">Mise :lock: ${b.stake} :coin: → gain possible <b>${Math.round(b.stake * b.odds)} :coin:</b></div>
            <button type="button" class="chip" data-action="cancel" data-index="${i}">Annuler le pari</button>
          </div>`,
        )
        .join('');
      this.element.innerHTML = `${header}<div class="bet-panel__body">${placed}</div>`;
      return;
    }

    const cards = (run.betOffers ?? [])
      .map((o, i) => {
        const stakes = BET_RULES.stakes
          .map((f) => {
            const stake = run.stakeFor(f);
            return `<button type="button" class="chip ${stake < 1 ? 'is-disabled' : ''}" data-action="bet"
              data-offer="${i}" data-fraction="${f}"
              title="Mise ${stake} :coin: → gain ${Math.round(stake * o.odds)} :coin: si gagné">${Math.round(f * 100)} % · ${stake}</button>`;
          })
          .join('');
        return `
          <div class="bet-card ${BETS[o.id].waveModifier ? 'is-challenge' : ''}" style="--i:${i}">
            <div class="bet-card__emblem" aria-hidden="true">${BETS[o.id].icon}</div>
            <div class="bet-card__title">${BETS[o.id].icon} ${BETS[o.id].name} <b>${fmtOdds(o.odds)}</b></div>
            <div class="bet-card__cond">${betCondition(o)}</div>
            <div class="bet-card__stakes">${stakes}</div>
          </div>`;
      })
      .join('');
    this.element.innerHTML = `${header}
      <div class="bet-panel__body">
        <p class="bet-panel__hint">Mise en % de votre or. Elle est bloquée pendant la vague : gagné, vous récupérez mise × cote ; perdu, elle est perdue.</p>
        <div class="bet-panel__cards">${cards}</div>
        <button type="button" class="btn btn--ghost bet-panel__skip" data-action="skip">Ne pas parier</button>
      </div>`;
  }
}

/** In-wave gauge at the top of the screen showing how the bet is going. */
export class BetGauge {
  private readonly element: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'bet-gauge';
    this.element.hidden = true;
    parent.appendChild(this.element);
  }

  update(run: Run | null): void {
    const bets = run && run.phase === 'wave' ? run.activeBets : [];
    if (!run || bets.length === 0) {
      this.element.hidden = true;
      return;
    }
    this.element.hidden = false;
    this.element.innerHTML = bets.map((b) => this.renderBet(run, b)).join('');
  }

  private renderBet(run: Run, b: ActiveBet): string {
    const p = betProgress(b, run.waveTracker, run.waveTime);
    const state = b.status === 'pending' ? '' : b.status === 'won' ? 'is-won' : 'is-lost';
    const label = b.status === 'won' ? 'Gagné !' : b.status === 'lost' ? 'Perdu' : p.text;
    return `
      <div class="bet-gauge__row ${state}">
        <span class="bet-gauge__name">${BETS[b.id].icon} ${BETS[b.id].name} ${fmtOdds(b.odds)} · :lock: ${b.stake}</span>
        <span class="bet-gauge__bar"><span style="width:${Math.round(p.ratio * 100)}%"></span></span>
        <span class="bet-gauge__text">${label}</span>
      </div>`;
  }
}

/** Big rubber stamp "GAGNÉ" / "PERDU" when a bet is resolved, with a rain of coins on a win. */
export class BetStamp {
  private readonly element: HTMLDivElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'bet-stamp';
    this.element.hidden = true;
    parent.appendChild(this.element);
  }

  show(bet: ActiveBet, payout: number): void {
    const won = bet.status === 'won';
    const refunded = bet.status === 'refunded';
    const title = won ? 'GAGNÉ' : refunded ? 'REMBOURSÉ' : 'PERDU';
    const amount = won
      ? `+${payout} :coin:`
      : refunded
        ? `${payout} :coin:`
        : `−${bet.stake} :coin:`;
    const coins = won
      ? Array.from({ length: 34 }, () => {
          const left = Math.random() * 100;
          const delay = Math.random() * 0.6;
          const dur = 1 + Math.random() * 0.8;
          return `<span class="coin" style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s">:coin:</span>`;
        }).join('')
      : '';
    this.element.className = `bet-stamp ${won ? 'is-won' : refunded ? 'is-refunded' : 'is-lost'}`;
    this.element.innerHTML = `
      <div class="bet-stamp__coins">${coins}</div>
      <div class="bet-stamp__seal">
        <div class="bet-stamp__title">${title}</div>
        <div class="bet-stamp__bet">${BETS[bet.id].icon} ${BETS[bet.id].name}</div>
        <div class="bet-stamp__amount">${amount}</div>
      </div>`;
    this.element.hidden = false;
    void this.element.offsetWidth;
    this.element.classList.add('is-playing');
    // The whole screen jolts when the stamp hits the paper.
    window.setTimeout(() => shake(this.element, won ? 6 : 9, 280), 230);
    this.timer = 2.4;
  }

  update(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) this.hide();
  }

  hide(): void {
    this.timer = 0;
    this.element.hidden = true;
  }
}
