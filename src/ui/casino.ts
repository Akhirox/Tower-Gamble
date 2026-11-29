import type { Sfx } from '../audio/sfx';
import {
  handValue,
  nextCasinoWave,
  rouletteColor,
  type BlackjackHand,
  type Card,
  type RouletteBet,
  type RouletteSpin,
} from '../core/casino';
import type { CasinoError, Run } from '../core/runState';
import {
  BLACKJACK,
  CASINO,
  CASINO_ANIM,
  CASINO_GAME_DEFS,
  CASINO_GAMES,
  ROULETTE,
  ROULETTE_BET_NAMES,
  type CasinoGame,
  type RouletteBetKind,
} from '../data/casino';
import { HELP } from '../data/help';
import { pop, replayClass, shake } from './fx';
import { SLOT_ERRORS, SlotMachine } from './slotMachine';

export const CASINO_ERRORS: Record<CasinoError, string> = {
  gameOver: 'La partie est terminée',
  notNow: 'Le casino est fermé pendant les vagues',
  closed: `Le casino n’ouvre qu’avant les vagues ${CASINO.openEvery}, ${CASINO.openEvery * 2}, ${CASINO.openEvery * 3}…`,
  gold: "Pas assez d'or",
  stake: 'Mise invalide',
  limit: `Limite de la table : ${CASINO.rouletteTableLimit} :coin: par tirage`,
  noBet: 'Placez d’abord une mise sur le tapis',
  freeChip: 'Vous n’avez plus de jeton de casino',
  handInProgress: 'Terminez d’abord la main en cours',
  noHand: 'Aucune main en cours',
  cannotDouble: 'On ne double que sur les deux premières cartes',
};

const fr = (x: number) => String(x).replace('.', ',');
const pct = (p: number) => `${fr(Math.round(p * 1000) / 10)} %`;

/** A roulette bet key: "red", "dozen:2", "straight:17". */
type BetKey = string;

function betKey(kind: RouletteBetKind, value?: number): BetKey {
  return value === undefined ? kind : `${kind}:${value}`;
}

function parseKey(key: BetKey): { kind: RouletteBetKind; value?: number } {
  const [kind, value] = key.split(':');
  return value === undefined
    ? { kind: kind as RouletteBetKind }
    : { kind: kind as RouletteBetKind, value: Number(value) };
}

function betLabel(key: BetKey): string {
  const { kind, value } = parseKey(key);
  if (kind === 'straight') return `Plein ${value}`;
  if (kind === 'dozen') return `${value}${value === 1 ? 're' : 'e'} douzaine`;
  return ROULETTE_BET_NAMES[kind];
}

const RANK_NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
const SUITS = [':spade:', ':heart:', ':diamond:', ':club:'];

function cardHtml(card: Card, extra: string, delay: number): string {
  const red = card.suit === 1 || card.suit === 2;
  const rank = RANK_NAMES[card.rank] ?? '?';
  return `<div class="pcard ${red ? 'is-red' : ''} ${extra}" style="animation-delay:${delay}s">
    <span class="pcard__rank">${rank}</span><span class="pcard__suit">${SUITS[card.suit] ?? ''}</span><span class="pcard__rank pcard__rank--bottom">${rank}</span></div>`;
}

const STATUS_TEXT: Record<Exclude<BlackjackHand['status'], 'playing'>, string> = {
  blackjack: 'BLACKJACK !',
  won: 'Gagné !',
  push: 'Égalité : mise rendue',
  lost: 'Perdu…',
};

/**
 * The Casino: a big animated button during every preparation opens a full overlay with the
 * slot machine, a European roulette and a blackjack table. Odds and payouts are always on
 * screen; closing it is always possible. Unavailable (and closed) during the waves.
 */
export class Casino {
  /** The casino sign (placed in the HUD's wave column by main.ts). */
  readonly button: HTMLButtonElement;
  private readonly overlay: HTMLDivElement;
  private readonly tabsEl: HTMLElement;
  private readonly rackEl: HTMLElement;
  private readonly goldEl: HTMLElement;
  private readonly msgEl: HTMLElement;
  private readonly panes: Record<CasinoGame, HTMLElement>;
  private readonly slotMachine: SlotMachine;
  private open = false;
  private tab: CasinoGame = 'roulette';
  /** Chip picked in the rack: a gold value, or the free chip. */
  private chip: number | 'free' = CASINO.chips[0] ?? 10;
  private run: Run | null = null;
  private lastKey = '';
  private msgTimer = 0;

  // Roulette
  private readonly bets = new Map<BetKey, number>();
  /** Where the free chip lies on the table (null = not placed). */
  private freeBet: BetKey | null = null;
  private readonly wheelEl: HTMLElement;
  private readonly ballEl: HTMLElement;
  private readonly rouletteDyn: HTMLElement;
  private readonly boardEl: HTMLElement;
  private wheelAngle = 0;
  private ballAngle = 0;
  /** Spin being animated (time < 0 = none). */
  private spinTime = -1;
  private spin: RouletteSpin | null = null;
  private spinFrom = { wheel: 0, ball: 0 };
  private spinTo = { wheel: 0, ball: 0 };
  private nextTick = 0;
  private lastRouletteKey = '';

  // Blackjack
  private readonly tableEl: HTMLElement;
  private shownHand: BlackjackHand | null = null;
  private shownCards = { player: 0, dealer: 0, revealed: false };
  private lastTableKey = '';
  /** Settled hand whose result was already announced. */
  private settledShown: BlackjackHand | null = null;

  constructor(
    parent: HTMLElement,
    private readonly sfx: Sfx,
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'casino-open';
    this.button.hidden = true;
    this.button.title = 'Machine à sous, roulette et blackjack';
    this.button.addEventListener('click', () => {
      if (this.run?.casinoOpen) this.setOpen(!this.open);
    });

    this.overlay = document.createElement('div');
    this.overlay.className = 'casino';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <div class="casino__panel">
        <div class="casino__marquee" aria-hidden="true"></div>
        <div class="casino__head">
          <div class="casino__title">:dice: Casino <span class="help-tip" data-tip="${HELP.casino}">?</span></div>
          <div class="casino__gold"></div>
          <button type="button" class="tower-panel__close" data-action="close" title="Fermer le casino">✕</button>
        </div>
        <div class="casino__tabs"></div>
        <div class="casino__rack"></div>
        <div class="casino__msg" aria-live="polite"></div>
        <div class="casino__pane" data-pane="slots"></div>
        <div class="casino__pane" data-pane="roulette">
          <div class="roulette">
            <div class="roulette__left">
              <div class="roulette__wheel-wrap">
                <div class="roulette__wheel"></div>
                <div class="roulette__ball-track"><div class="roulette__ball"></div></div>
                <div class="roulette__hub"></div>
              </div>
              <div class="roulette__dyn"></div>
            </div>
            <div class="roulette__right">
              <div class="roulette__board"></div>
              <div class="roulette__odds">
                <span>Rouge · Noir · Pair · Impair · Manque · Passe : <b>×2</b> (${pct(18 / 37)})</span>
                <span>Douzaine : <b>×3</b> (${pct(12 / 37)})</span>
                <span>Plein : <b>×36</b> (${pct(1 / 37)})</span>
                <span>Gains mise comprise. Le 0 fait perdre toutes les mises sauf le Plein 0.</span>
              </div>
            </div>
          </div>
        </div>
        <div class="casino__pane" data-pane="blackjack">
          <div class="blackjack"></div>
        </div>
        <div class="casino__foot">Jeu 100 % en or du jeu. Les probabilités sont affichées ; en moyenne, la banque gagne un peu. Vous pouvez fermer le casino à tout moment.</div>
      </div>`;
    const q = <T extends HTMLElement>(sel: string) => this.overlay.querySelector(sel) as T;
    this.tabsEl = q('.casino__tabs');
    this.rackEl = q('.casino__rack');
    this.goldEl = q('.casino__gold');
    this.msgEl = q('.casino__msg');
    this.panes = {
      slots: q('[data-pane="slots"]'),
      roulette: q('[data-pane="roulette"]'),
      blackjack: q('[data-pane="blackjack"]'),
    };
    this.wheelEl = q('.roulette__wheel');
    this.ballEl = q('.roulette__ball-track');
    this.rouletteDyn = q('.roulette__dyn');
    this.boardEl = q('.roulette__board');
    this.tableEl = q('.blackjack');
    this.buildWheel();
    this.buildBoard();

    this.slotMachine = new SlotMachine(this.panes.slots, sfx, {
      onSpin: () => {
        const spin = this.run?.spinSlots();
        if (!spin) return;
        if (typeof spin === 'string') this.say(SLOT_ERRORS[spin]);
        else this.slotMachine.play(spin);
      },
      onReroll: (reel) => {
        const run = this.run;
        if (!run) return;
        const error = run.rerollReel(reel);
        if (error) this.say(SLOT_ERRORS[error]);
        else if (run.slotSpin) this.slotMachine.play(run.slotSpin, reel);
      },
      onCollect: () => this.run?.collectSpin(),
    });

    this.overlay.addEventListener('click', (e) => this.onClick(e));
    this.overlay.addEventListener('contextmenu', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-bet]');
      if (!cell) return;
      e.preventDefault();
      this.removeBet(cell.dataset.bet as BetKey);
    });
    parent.append(this.button, this.overlay);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Opens the casino (from the « Le Casino ouvre ses portes » pop-up). */
  openCasino(): void {
    if (this.run?.casinoOpen && !this.open) this.setOpen(true);
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.lastKey = '';
    this.lastRouletteKey = '';
    this.lastTableKey = '';
    if (open) this.sfx.bell();
  }

  hide(): void {
    this.open = false;
    this.run = null;
    this.spinTime = -1;
    this.spin = null;
    this.bets.clear();
    this.freeBet = null;
    this.shownHand = null;
    this.button.hidden = true;
    this.overlay.hidden = true;
    this.slotMachine.hide();
  }

  /** Shows a short message in the casino (errors, results). */
  private say(text: string): void {
    this.msgEl.innerHTML = text;
    this.msgTimer = 3;
    replayClass(this.msgEl, 'is-new');
  }

  update(run: Run | null, dt: number): void {
    if (run !== this.run) {
      this.bets.clear();
      this.freeBet = null;
      this.shownHand = null;
      this.spinTime = -1;
      this.spin = null;
    }
    this.run = run;
    const prep = !!run && run.phase === 'prep' && !run.isOver;
    const available = prep && !!run && !run.choicePending;
    this.button.hidden = !available;
    if (!run?.casinoOpen && this.open) this.open = false;
    this.overlay.hidden = !this.open || !run;
    // A casino chip can only lie on the table while the player still has one.
    if (run && run.casino.chips <= 0) {
      this.freeBet = null;
      if (this.chip === 'free') this.chip = CASINO.chips[0] ?? 10;
    }
    if (run) this.renderButton(run);
    this.slotMachine.update(run, dt, this.open && this.tab === 'slots');
    this.updateRouletteAnim(dt);
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.msgEl.innerHTML = '';
    }
    if (!run || !this.open) return;
    this.render(run);
  }

  private renderButton(run: Run): void {
    const open = run.casinoOpen;
    const chips = run.casino.chips;
    const pending = run.blackjackInProgress;
    const next = nextCasinoWave(run.wave + 1);
    const key = `${open}|${chips}|${pending}|${next}`;
    if (this.button.dataset.key === key) return;
    this.button.dataset.key = key;
    this.button.classList.toggle('has-chip', open && chips > 0);
    this.button.classList.toggle('is-closed', !open);
    this.button.title = open
      ? 'Le casino est ouvert : machine à sous, roulette et blackjack'
      : `Le casino ouvrira avant la vague ${next}`;
    const chipBadge =
      chips > 0
        ? `<span class="casino-open__badge">:chip: ${chips} jeton${chips > 1 ? 's' : ''}</span>`
        : '';
    this.button.innerHTML = `<span class="casino-open__lights" aria-hidden="true"></span>
      <span class="casino-open__label">:dice: Casino${open ? '' : ` <small>· vague ${next}</small>`}</span>
      ${chipBadge}
      ${pending ? `<span class="casino-open__badge casino-open__badge--hand">:cards: Main en cours</span>` : ''}`;
  }

  // --- shell -------------------------------------------------------------------------

  private render(run: Run): void {
    for (const g of CASINO_GAMES) this.panes[g].hidden = g !== this.tab;
    const affordable = CASINO.chips.filter((c) => c <= run.gold);
    if (typeof this.chip === 'number' && !affordable.includes(this.chip) && affordable.length) {
      this.chip = affordable[affordable.length - 1] ?? this.chip;
    }
    const key = JSON.stringify([this.tab, run.gold, run.casino.chips, this.chip]);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.goldEl.innerHTML = `:coin: ${Math.floor(run.gold)}`;
      this.tabsEl.innerHTML = CASINO_GAMES.map((g) => {
        const def = CASINO_GAME_DEFS[g];
        return `<button type="button" class="casino__tab ${g === this.tab ? 'is-active' : ''}" data-tab="${g}">${def.icon} ${def.name}</button>`;
      }).join('');
      this.rackEl.hidden = this.tab === 'slots';
      const chips = CASINO.chips.map((c) => {
        const off = c > run.gold;
        return `<button type="button" class="cchip cchip--${c} ${this.chip === c ? 'is-selected' : ''} ${off ? 'is-disabled' : ''}" data-chip="${c}" title="Jeton de ${c} or">${c}</button>`;
      });
      if (run.casino.chips > 0) {
        chips.push(
          `<button type="button" class="cchip cchip--free ${this.chip === 'free' ? 'is-selected' : ''}" data-chip="free" title="Jeton de casino : une mise gratuite de ${CASINO.chipValue} or (gagné par les défis). Il vous en reste ${run.casino.chips}.">${CASINO.chipValue}<small>×${run.casino.chips}</small></button>`,
        );
      }
      this.rackEl.innerHTML = `<span class="casino__rack-label">Jeton :</span>${chips.join('')}`;
    }
    if (this.tab === 'roulette') this.renderRoulette(run);
    if (this.tab === 'blackjack') this.renderBlackjack(run);
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target === this.overlay) {
      this.setOpen(false);
      return;
    }
    const el = target.closest<HTMLElement>('[data-action], [data-tab], [data-chip], [data-bet]');
    if (!el || el.classList.contains('is-disabled')) return;
    const run = this.run;
    if (el.dataset.tab) {
      this.tab = el.dataset.tab as CasinoGame;
      this.lastKey = '';
      this.lastRouletteKey = '';
      this.lastTableKey = '';
      this.sfx.pop();
      return;
    }
    if (el.dataset.chip) {
      this.chip = el.dataset.chip === 'free' ? 'free' : Number(el.dataset.chip);
      this.lastKey = '';
      this.lastTableKey = '';
      this.sfx.coin();
      return;
    }
    if (el.dataset.bet) {
      this.addBet(el.dataset.bet as BetKey);
      return;
    }
    if (!run) return;
    switch (el.dataset.action) {
      case 'close':
        this.setOpen(false);
        break;
      case 'spin':
        this.spinRoulette(run);
        break;
      case 'clear':
        this.bets.clear();
        this.freeBet = null;
        this.lastRouletteKey = '';
        break;
      case 'deal':
        this.result(run.blackjackDeal(this.chip === 'free' ? 0 : this.chip, this.chip === 'free'));
        break;
      case 'hit':
        this.result(run.blackjackHit());
        break;
      case 'stand':
        this.result(run.blackjackStand());
        break;
      case 'double':
        this.result(run.blackjackDouble());
        break;
    }
  }

  private result(r: BlackjackHand | CasinoError): void {
    if (typeof r === 'string') this.say(CASINO_ERRORS[r]);
    else this.sfx.reelStop();
    this.lastTableKey = '';
  }

  // --- roulette ----------------------------------------------------------------------

  private buildWheel(): void {
    const order = ROULETTE.wheelOrder;
    const step = 360 / order.length;
    const color = (n: number) =>
      ({ red: '#b3261e', black: '#1c1620', green: '#2e7d32' })[rouletteColor(n)];
    const stops = order.map((n, i) => `${color(n)} ${i * step}deg ${(i + 1) * step}deg`).join(', ');
    this.wheelEl.style.background = `conic-gradient(${stops})`;
    this.wheelEl.innerHTML = order
      .map(
        (n, i) =>
          `<span class="roulette__num" style="transform: rotate(${(i + 0.5) * step}deg)">${n}</span>`,
      )
      .join('');
  }

  private buildBoard(): void {
    const cells: string[] = [
      `<button type="button" class="rcell rcell--zero is-green" data-bet="straight:0" style="grid-row: 1 / span 3; grid-column: 1">0</button>`,
    ];
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 3; row++) {
        const n = col * 3 + (3 - row);
        cells.push(
          `<button type="button" class="rcell is-${rouletteColor(n)}" data-bet="straight:${n}" style="grid-row: ${row + 1}; grid-column: ${col + 2}">${n}</button>`,
        );
      }
    }
    for (let d = 1; d <= 3; d++) {
      cells.push(
        `<button type="button" class="rcell rcell--out" data-bet="dozen:${d}" style="grid-row: 4; grid-column: ${(d - 1) * 4 + 2} / span 4">${d}${d === 1 ? 're' : 'e'} 12</button>`,
      );
    }
    const outside: [RouletteBetKind, string][] = [
      ['low', '1-18'],
      ['even', 'Pair'],
      ['red', ''],
      ['black', ''],
      ['odd', 'Impair'],
      ['high', '19-36'],
    ];
    outside.forEach(([kind, label], i) => {
      const swatch = kind === 'red' || kind === 'black' ? ` rcell--${kind}` : '';
      cells.push(
        `<button type="button" class="rcell rcell--out${swatch}" data-bet="${kind}" title="${ROULETTE_BET_NAMES[kind]}" style="grid-row: 5; grid-column: ${i * 2 + 2} / span 2">${label || ROULETTE_BET_NAMES[kind]}</button>`,
      );
    });
    this.boardEl.innerHTML = cells.join('');
  }

  private get pendingTotal(): number {
    let total = 0;
    for (const v of this.bets.values()) total += v;
    return total;
  }

  private addBet(key: BetKey): void {
    const run = this.run;
    if (!run || this.spinTime >= 0) return;
    if (this.chip === 'free') {
      if (run.casinoChipValue <= 0) return;
      this.freeBet = key;
    } else {
      const total = this.pendingTotal + this.chip + (this.freeBet ? run.casinoChipValue : 0);
      if (total > CASINO.rouletteTableLimit) {
        this.say(CASINO_ERRORS.limit);
        return;
      }
      if (this.pendingTotal + this.chip > run.gold) {
        this.say(CASINO_ERRORS.gold);
        return;
      }
      this.bets.set(key, (this.bets.get(key) ?? 0) + this.chip);
    }
    this.sfx.coin();
    this.lastRouletteKey = '';
  }

  private removeBet(key: BetKey): void {
    if (this.spinTime >= 0) return;
    this.bets.delete(key);
    if (this.freeBet === key) this.freeBet = null;
    this.lastRouletteKey = '';
  }

  private spinRoulette(run: Run): void {
    if (this.spinTime >= 0) return;
    const bets: RouletteBet[] = [...this.bets].map(([key, stake]) => ({ ...parseKey(key), stake }));
    if (this.freeBet)
      bets.push({ ...parseKey(this.freeBet), stake: run.casinoChipValue, free: true });
    const spin = run.casinoRoulette(bets);
    if (typeof spin === 'string') {
      this.say(CASINO_ERRORS[spin]);
      return;
    }
    this.freeBet = null;
    this.spin = spin;
    this.spinTime = 0;
    this.nextTick = 0;
    this.msgEl.innerHTML = '';
    const step = 360 / ROULETTE.wheelOrder.length;
    const index = ROULETTE.wheelOrder.indexOf(spin.number);
    const wheel = this.wheelAngle % 360;
    this.spinFrom = { wheel, ball: this.ballAngle % 360 };
    const wheelTo = wheel + 360 * 2 + 37 * step * 0.25;
    this.spinTo = { wheel: wheelTo, ball: wheelTo + (index + 0.5) * step };
    this.lastRouletteKey = '';
  }

  private updateRouletteAnim(dt: number): void {
    if (this.spinTime < 0) return;
    this.spinTime += dt;
    const t = Math.min(1, this.spinTime / CASINO_ANIM.rouletteSpin);
    const ease = 1 - (1 - t) ** 3;
    this.wheelAngle = this.spinFrom.wheel + (this.spinTo.wheel - this.spinFrom.wheel) * ease;
    // The ball runs the other way (5 turns) and lands on the pocket.
    this.ballAngle = this.spinTo.ball + 360 * 5 * (1 - ease);
    this.wheelEl.style.transform = `rotate(${this.wheelAngle}deg)`;
    this.ballEl.style.transform = `rotate(${this.ballAngle}deg)`;
    if (this.open && this.tab === 'roulette' && this.spinTime >= this.nextTick) {
      this.sfx.reelTick();
      this.nextTick = this.spinTime + 0.06 + 0.3 * t * t;
    }
    if (t >= 1) {
      this.spinTime = -1;
      this.lastRouletteKey = '';
      const spin = this.spin;
      if (!spin) return;
      this.sfx.reelStop();
      const net = spin.payout - spin.wagered;
      if (spin.payout >= spin.wagered * 3 && spin.payout > 0) this.sfx.jackpot();
      else if (spin.payout > 0) this.sfx.success();
      else this.sfx.fail();
      const wrap = this.wheelEl.parentElement as HTMLElement;
      if (spin.payout > 0) {
        replayClass(wrap, 'is-win');
        if (net > 0) shake(wrap, 4, 300);
      }
    }
  }

  private renderRoulette(run: Run): void {
    const spinning = this.spinTime >= 0;
    const key = JSON.stringify([
      spinning,
      [...this.bets],
      this.freeBet,
      run.casino.chips,
      run.casino.rouletteHistory,
      run.gold,
    ]);
    if (key === this.lastRouletteKey) return;
    this.lastRouletteKey = key;

    // Stakes on the board.
    for (const cell of this.boardEl.querySelectorAll<HTMLElement>('[data-bet]')) {
      const k = cell.dataset.bet as BetKey;
      const stake = this.bets.get(k) ?? 0;
      const free = this.freeBet === k;
      const won = !spinning && this.spin?.bets.some((b) => b.won && betKey(b.kind, b.value) === k);
      cell.classList.toggle('has-bet', stake > 0 || free);
      cell.classList.toggle(
        'is-hit',
        !spinning && !!this.spin && k === `straight:${this.spin.number}`,
      );
      cell.classList.toggle('is-won', !!won);
      cell.querySelector('.rcell__stake')?.remove();
      if (stake > 0 || free) {
        const badge = document.createElement('span');
        badge.className = `rcell__stake ${free ? 'is-free' : ''}`;
        badge.textContent = String(stake + (free ? run.casinoChipValue : 0));
        cell.appendChild(badge);
      }
    }

    const history = run.casino.rouletteHistory.slice(spinning ? 1 : 0);
    const historyHtml = history
      .map(
        (n, i) =>
          `<span class="rball is-${rouletteColor(n)} ${i === 0 && !spinning ? 'is-last' : ''}">${n}</span>`,
      )
      .join('');
    let result = '';
    const spin = this.spin;
    if (spin && !spinning) {
      const net = spin.payout - spin.wagered;
      const color = { red: 'rouge', black: 'noir', green: 'vert' }[rouletteColor(spin.number)];
      const lines = spin.bets
        .filter((b) => b.won)
        .map((b) => `${betLabel(betKey(b.kind, b.value))} +${b.payout}`)
        .join(' · ');
      result = `<div class="roulette__result ${net > 0 ? 'is-win' : spin.payout > 0 ? 'is-even' : 'is-loss'}">
        <span class="rball rball--big is-${rouletteColor(spin.number)}">${spin.number}</span>
        <span>Le <b>${spin.number}</b> ${spin.number === 0 ? '(vert)' : color} sort !<br>
        ${spin.payout > 0 ? `Gain : <b>+${spin.payout}</b> :coin: ${lines ? `<small>(${lines})</small>` : ''}` : 'Toutes les mises sont perdues.'}</span>
      </div>`;
    } else if (spinning) {
      result = `<div class="roulette__result is-spinning">Rien ne va plus…</div>`;
    }
    const total = this.pendingTotal + (this.freeBet ? run.casinoChipValue : 0);
    const real = this.pendingTotal;
    const bets = [...this.bets].map(([k, v]) => `${betLabel(k)} ${v}`);
    if (this.freeBet) bets.push(`${betLabel(this.freeBet)} ${run.casinoChipValue} (jeton)`);
    const disabled = spinning || total === 0 || real > run.gold;
    this.rouletteDyn.innerHTML = `
      ${result}
      <div class="roulette__history"><span class="roulette__history-label">Derniers :</span>${historyHtml || '<em>aucun tirage</em>'}</div>
      <div class="roulette__bets">${bets.length ? bets.join(' · ') : 'Choisissez un jeton puis cliquez sur le tapis (clic droit : retirer).'}</div>
      <div class="roulette__actions">
        <button type="button" class="btn btn--primary roulette__spin ${disabled ? 'is-disabled' : ''}" data-action="spin">Lancer la bille · :coin: ${real}${this.freeBet ? ' + :chip:' : ''}</button>
        <button type="button" class="btn btn--small ${spinning || total === 0 ? 'is-disabled' : ''}" data-action="clear">Effacer</button>
      </div>
      <div class="roulette__limit">Limite de la table : ${CASINO.rouletteTableLimit} :coin: par tirage</div>`;
  }

  // --- blackjack ---------------------------------------------------------------------

  private renderBlackjack(run: Run): void {
    const hand = run.casino.hand;
    const key = JSON.stringify([hand, run.gold, run.casino.chips, this.chip]);
    if (key === this.lastTableKey) return;
    this.lastTableKey = key;

    if (hand !== this.shownHand) {
      this.shownHand = hand;
      this.shownCards = { player: 0, dealer: 0, revealed: false };
    }
    const d = CASINO_ANIM.cardDelay;
    const fresh = this.shownCards.player === 0 && this.shownCards.dealer === 0;
    const playing = hand?.status === 'playing';
    let delay = 0;
    let playerHtml = '';
    let dealerHtml = '';
    if (hand) {
      playerHtml = hand.player
        .map((c, i) => {
          if (i < this.shownCards.player) return cardHtml(c, '', 0);
          const at = fresh ? i * 2 * d : delay;
          if (!fresh) delay += d;
          return cardHtml(c, 'is-new', at);
        })
        .join('');
      if (fresh) delay = hand.player.length * 2 * d - d;
      dealerHtml = hand.dealer
        .map((c, i) => {
          if (i === 1 && playing) {
            const at = fresh ? 3 * d : 0;
            return `<div class="pcard pcard--back ${fresh ? 'is-new' : ''}" style="animation-delay:${at}s"></div>`;
          }
          const old = i < this.shownCards.dealer && !(i === 1 && !this.shownCards.revealed);
          if (old) return cardHtml(c, '', 0);
          const at = fresh && i < 2 ? (i * 2 + 1) * d : delay;
          if (!(fresh && i < 2)) delay += d;
          return cardHtml(c, i === 1 && !fresh ? 'is-flip' : 'is-new', at);
        })
        .join('');
      if (fresh) delay = Math.max(delay, 4 * d);
      this.shownCards = {
        player: hand.player.length,
        dealer: hand.dealer.length,
        revealed: !playing,
      };
    }

    const player = hand ? handValue(hand.player) : null;
    const dealerShown = hand ? (playing ? hand.dealer.slice(0, 1) : hand.dealer) : [];
    const dealerValue = hand ? handValue(dealerShown) : null;
    const total = (v: { total: number; soft: boolean } | null) =>
      v ? `${v.soft && v.total < 21 ? `${v.total - 10} / ${v.total}` : v.total}` : '';

    let banner = '';
    if (hand && !playing) {
      const status = hand.status as Exclude<BlackjackHand['status'], 'playing'>;
      const gain = hand.payout > 0 ? ` · <b>+${hand.payout}</b> :coin:` : '';
      // The banner (and its sound) comes once the last card has landed, the first time only.
      const first = this.settledShown !== hand;
      this.settledShown = hand;
      const at = first ? delay + d : 0;
      banner = `<div class="blackjack__banner is-${status} ${first ? 'is-new' : ''}" style="animation-delay:${at}s">${STATUS_TEXT[status]}${gain}</div>`;
      if (first) window.setTimeout(() => this.playHandSound(hand), at * 1000);
    }

    const free = run.casinoChipValue > 0 && this.chip === 'free';
    const stake = free ? run.casinoChipValue : (this.chip as number);
    const dealDisabled = !free && (stake > run.gold || stake > CASINO.blackjackMaxStake);
    const doublePrice = run.blackjackDoublePrice;
    const controls = playing
      ? `<button type="button" class="btn btn--primary" data-action="hit">Tirer</button>
         <button type="button" class="btn btn--ghost" data-action="stand">Rester</button>
         <button type="button" class="btn btn--ghost ${doublePrice === null || doublePrice > run.gold ? 'is-disabled' : ''}" data-action="double" title="Double la mise, une seule carte de plus">Doubler${doublePrice !== null ? ` · :coin: ${doublePrice}` : ''}</button>`
      : `<button type="button" class="btn btn--primary blackjack__deal ${dealDisabled ? 'is-disabled' : ''}" data-action="deal">Distribuer · ${free ? `:chip: ${stake} offert` : `:coin: ${stake}`}</button>`;

    this.tableEl.innerHTML = `
      <div class="blackjack__felt">
        <div class="blackjack__row">
          <div class="blackjack__who">Croupier ${dealerValue ? `<b>${playing ? total(dealerValue) + ' + ?' : total(dealerValue)}</b>` : ''}</div>
          <div class="blackjack__cards">${dealerHtml || '<div class="pcard pcard--slot"></div><div class="pcard pcard--slot"></div>'}</div>
        </div>
        <div class="blackjack__rule">Le croupier tire jusqu’à 16 et reste à 17</div>
        <div class="blackjack__row">
          <div class="blackjack__who">Vous ${player ? `<b>${total(player)}</b>` : ''}${hand ? ` <small>mise ${hand.stake}${hand.freeStake ? ' (dont jeton offert)' : ''}</small>` : ''}</div>
          <div class="blackjack__cards">${playerHtml || '<div class="pcard pcard--slot"></div><div class="pcard pcard--slot"></div>'}</div>
        </div>
        ${banner}
      </div>
      <div class="blackjack__controls">${controls}</div>
      <table class="slots__table blackjack__table">
        <tr><td>Blackjack (As + figure ou 10 d’entrée)</td><td>×${fr(BLACKJACK.blackjackPayout)} la mise</td></tr>
        <tr><td>Victoire</td><td>×${BLACKJACK.winPayout} la mise</td></tr>
        <tr><td>Égalité</td><td>Mise rendue</td></tr>
        <tr><td>Doubler</td><td>Mise ×2, une seule carte</td></tr>
      </table>
      <div class="slots__odds">Sabot infini : chaque rang a 1 chance sur 13 (${pct(1 / 13)}), une carte qui vaut 10 : ${pct(4 / 13)}. Mise max ${CASINO.blackjackMaxStake} :coin:. Pas de partage ni d’assurance.</div>`;
    if (hand && fresh)
      pop(this.tableEl.querySelector('.blackjack__felt') as HTMLElement, 1.02, 200);
  }

  private playHandSound(hand: BlackjackHand): void {
    if (this.run?.casino.hand !== hand || !this.open) return;
    if (hand.status === 'blackjack') this.sfx.jackpot();
    else if (hand.status === 'won') this.sfx.success();
    else if (hand.status === 'push') this.sfx.bell();
    else this.sfx.fail();
  }
}
