import { HELP } from '../data/help';
import type { Sfx } from '../audio/sfx';
import type { Run, SlotError, SlotSpin } from '../core/runState';
import type { SlotOutcome } from '../core/slots';
import { SLOT_ANIM, SLOT_SYMBOL_DEFS, SLOT_SYMBOLS, SLOTS, type SlotSymbol } from '../data/slots';
import { pop, replayClass, shake } from './fx';

export const SLOT_ERRORS: Record<SlotError, string> = {
  gameOver: 'La partie est terminée',
  notNow: 'La Roue ne tourne qu’entre deux vagues',
  limit: `${SLOTS.maxSpinsPerPrep} tirages maximum par préparation`,
  gold: "Pas assez d'or",
  pending: 'Encaissez d’abord le tirage en cours',
  noSpin: 'Aucun tirage à relancer',
  noEye: 'L’Œil du Chaman a déjà servi',
};

const icon = (s: SlotSymbol) => SLOT_SYMBOL_DEFS[s].icon;

function outcomeText(o: SlotOutcome): string {
  switch (o.kind) {
    case 'tripleCoin':
      return `JACKPOT ! +${o.gold} :coin:`;
    case 'tripleHammer':
      return `+${o.tokens} :hammer: Jetons de forge`;
    case 'tripleBolt':
      return ':bolt: +25 % de cadence pour toutes les tours à la prochaine vague';
    case 'tripleGem':
      return ':gem: Relique ! (mise rendue)';
    case 'tripleSkull':
      return ':skull: Malédiction : +30 % d’ennemis, mais or ×2 à la prochaine vague';
    case 'pairHammer':
      return `+${o.tokens} :hammer: Jeton de forge`;
    case 'pairGold':
      return `Paire : +${o.gold} :coin:`;
    case 'nothing':
      return 'Rien cette fois…';
  }
}

/**
 * "Roue du Chaman": optional slot machine opened from a button during the preparation.
 * Reels stop one by one; the third one takes longer when the first two match.
 */
export class SlotMachine {
  private readonly button: HTMLButtonElement;
  private readonly element: HTMLDivElement;
  private open = false;
  /** Animation: time since the spin started, and when each reel stops. */
  private time = -1;
  private stops: number[] = [];
  private spin: SlotSpin | null = null;
  /** Reel being rerolled by the Shaman's Eye (only that one spins). */
  private onlyReel: number | null = null;
  private resultShown = false;
  private lastKey = '';
  private readonly cabinet: HTMLElement;
  private readonly reels: {
    root: HTMLElement;
    window: HTMLElement;
    sym: HTMLElement;
    reroll: HTMLElement;
  }[];
  private readonly dyn: HTMLElement;
  /** Symbol shown on each reel, and whether it was spinning at the last frame. */
  private readonly shownSyms = ['', '', ''];
  private readonly wasSpinning = [false, false, false];
  /** Spinning symbols change 20 times per second, not every frame. */
  private symFrame = -1;

  constructor(
    parent: HTMLElement,
    private readonly sfx: Sfx,
    private readonly cb: {
      onSpin(): void;
      onReroll(reel: number): void;
      onCollect(): void;
    },
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'btn btn--small slot-open';
    this.button.textContent = ':slots: Roue du Chaman';
    this.button.title = 'Machine à sous facultative';
    this.button.hidden = true;
    this.button.addEventListener('click', () => {
      this.open = !this.open;
      this.lastKey = '';
    });

    this.element = document.createElement('div');
    this.element.className = 'slots';
    this.element.hidden = true;
    // Static frame (the reels keep their DOM so their animations run smoothly);
    // only `.slots__dyn` and the reroll buttons are re-rendered.
    const reel = `<div class="slots__reel">
        <div class="slots__window"><span class="slots__sym"></span></div>
        <div class="slots__reroll"></div>
      </div>`;
    this.element.innerHTML = `
      <div class="slots__head">
        <span>:slots: Roue du Chaman <small>(facultative)</small> <span class="help-tip" data-tip="${HELP.slots}">?</span></span>
        <button type="button" class="tower-panel__close" data-action="close" title="Fermer">✕</button>
      </div>
      <div class="slots__cabinet">
        <div class="slots__lights" aria-hidden="true"></div>
        <div class="slots__reels">${reel}${reel}${reel}</div>
      </div>
      <div class="slots__dyn"></div>`;
    this.cabinet = this.element.querySelector('.slots__cabinet') as HTMLElement;
    this.dyn = this.element.querySelector('.slots__dyn') as HTMLElement;
    this.reels = [...this.element.querySelectorAll<HTMLElement>('.slots__reel')].map((root) => ({
      root,
      window: root.querySelector('.slots__window') as HTMLElement,
      sym: root.querySelector('.slots__sym') as HTMLElement,
      reroll: root.querySelector('.slots__reroll') as HTMLElement,
    }));
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!el || el.classList.contains('is-disabled')) return;
      switch (el.dataset.action) {
        case 'spin':
          this.cb.onSpin();
          break;
        case 'reroll':
          this.cb.onReroll(Number(el.dataset.reel));
          break;
        case 'collect':
          this.cb.onCollect();
          break;
        case 'close':
          this.open = false;
          break;
      }
    });
    parent.append(this.button, this.element);
  }

  get animating(): boolean {
    return this.time >= 0;
  }

  /** Starts the reel animation for a new spin (or a single rerolled reel). */
  play(spin: SlotSpin, onlyReel: number | null = null): void {
    this.spin = spin;
    this.onlyReel = onlyReel;
    this.time = 0;
    this.resultShown = false;
    const [a, b] = spin.reels;
    if (onlyReel !== null) {
      this.stops = [0, 0, 0];
      this.stops[onlyReel] = SLOT_ANIM.firstStop;
    } else {
      const third =
        SLOT_ANIM.firstStop + 2 * SLOT_ANIM.stopEvery + (a === b ? SLOT_ANIM.nearMissExtra : 0);
      this.stops = [SLOT_ANIM.firstStop, SLOT_ANIM.firstStop + SLOT_ANIM.stopEvery, third];
    }
    this.lastKey = '';
  }

  hide(): void {
    this.open = false;
    this.time = -1;
    this.spin = null;
    this.element.hidden = true;
    this.button.hidden = true;
  }

  update(run: Run | null, dt: number): void {
    const prep = !!run && run.phase === 'prep' && !run.isOver;
    this.button.hidden = !prep;
    if (!prep) this.open = false;
    this.element.hidden = !this.open || !run;
    if (!run || !this.open) {
      if (this.time >= 0) this.time += dt;
      return;
    }

    if (this.time >= 0) {
      const before = this.time;
      this.time += dt;
      let spinning = false;
      this.stops.forEach((t) => {
        if (before < t && this.time >= t) this.sfx.reelStop();
        if (this.time < t) spinning = true;
      });
      if (spinning) this.sfx.reelTick();
      if (this.time >= Math.max(...this.stops) + 0.15) {
        this.time = -1;
        if (!this.resultShown && this.spin?.outcome) this.playResult(this.spin.outcome);
        this.resultShown = true;
      }
    }
    this.render(run);
  }

  private playResult(o: SlotOutcome): void {
    if (o.kind === 'tripleCoin') this.sfx.jackpot();
    else if (o.kind === 'tripleGem') this.sfx.crit();
    else if (o.kind === 'tripleSkull' || o.kind === 'nothing') this.sfx.fail();
    else this.sfx.success();
    // The cabinet celebrates (lights racing, golden glow) or turns cursed purple.
    if (o.kind === 'tripleCoin' || o.kind === 'tripleGem') {
      replayClass(this.cabinet, 'is-jackpot');
      shake(this.cabinet, 6, 400);
    } else if (o.kind === 'tripleSkull') {
      replayClass(this.cabinet, 'is-cursed');
    }
  }

  /** True while reel `i` is still turning. */
  private reelSpinning(i: number): boolean {
    return (
      this.time >= 0 &&
      this.time < (this.stops[i] ?? 0) &&
      (this.onlyReel === null || this.onlyReel === i)
    );
  }

  private renderReels(spin: SlotSpin | null): void {
    const frame = this.time >= 0 ? Math.floor(this.time * 20) : -1;
    const newFrame = frame !== this.symFrame;
    this.symFrame = frame;
    const nearMiss =
      this.time >= 0 &&
      this.onlyReel === null &&
      !!spin &&
      spin.reels[0] === spin.reels[1] &&
      this.time >= (this.stops[1] ?? 0);
    this.cabinet.classList.toggle('is-spinning', this.time >= 0);
    this.reels.forEach((r, i) => {
      const spinning = !!spin && this.reelSpinning(i);
      let sym: string;
      if (!spin) sym = ':question:';
      else if (!spinning) sym = icon(spin.reels[i] ?? 'coin');
      else if (newFrame || !this.shownSyms[i]) {
        sym = icon(SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)] ?? 'coin');
      } else sym = this.shownSyms[i] ?? ':question:';
      if (sym !== this.shownSyms[i]) {
        this.shownSyms[i] = sym;
        r.sym.textContent = sym;
      }
      r.root.classList.toggle('is-spinning', spinning);
      r.root.classList.toggle('is-near', nearMiss && spinning && i === 2);
      // The reel lands with a little bump.
      if (this.wasSpinning[i] && !spinning) pop(r.window, 1.1, 240);
      this.wasSpinning[i] = spinning;
    });
  }

  private render(run: Run): void {
    const spinning = this.time >= 0;
    const spin = this.spin && run.slotSpin === this.spin ? this.spin : null;
    this.renderReels(spin);
    const key = JSON.stringify([
      spinning,
      spin?.reels,
      spin?.collected,
      run.gold,
      run.slotSpinsThisPrep,
      run.eyeAvailable,
    ]);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const canReroll = !!spin && !spin.collected && !spinning && run.eyeAvailable;
    this.reels.forEach((r, i) => {
      r.reroll.innerHTML = canReroll
        ? `<button type="button" class="chip" data-action="reroll" data-reel="${i}" title="Œil du Chaman : relancer ce rouleau (1 fois par préparation)">:eye: Relancer</button>`
        : '';
    });

    let result = '';
    if (spin && !spinning) {
      if (!spin.collected) {
        result = `<div class="slots__result">:eye: Œil du Chaman : relancez un rouleau, ou
          <button type="button" class="btn btn--small" data-action="collect">Encaisser</button></div>`;
      } else if (spin.outcome) {
        result = `<div class="slots__result is-${spin.outcome.kind}">${outcomeText(spin.outcome)}</div>`;
      }
    }

    const price = run.spinPrice;
    const left = SLOTS.maxSpinsPerPrep - run.slotSpinsThisPrep;
    const disabled =
      spinning || left <= 0 || run.gold < price || (spin !== null && !spin.collected);
    const table = `
      <table class="slots__table">
        <tr><td>:coin::coin::coin:</td><td>Or ×${SLOTS.tripleCoinMult} la mise</td></tr>
        <tr><td>:hammer::hammer::hammer:</td><td>${SLOTS.tripleHammerTokens} Jetons de forge</td></tr>
        <tr><td>:bolt::bolt::bolt:</td><td>+25 % de cadence à la prochaine vague</td></tr>
        <tr><td>:gem::gem::gem:</td><td>Une relique, mise rendue</td></tr>
        <tr><td>:skull::skull::skull:</td><td>Malédiction : +30 % d’ennemis, or ×2</td></tr>
        <tr><td>2 identiques</td><td>Mise ×${String(SLOTS.pairGoldMult).replace('.', ',')} (:hammer: : 1 Jeton)</td></tr>
      </table>
      <div class="slots__odds">${SLOT_SYMBOLS.map((s) => `${icon(s)} ${SLOT_SYMBOL_DEFS[s].weight} %`).join(' · ')} par rouleau</div>`;

    this.dyn.innerHTML = `
      ${result}
      <button type="button" class="btn btn--primary slots__spin ${disabled ? 'is-disabled' : ''}" data-action="spin">
        Lancer · :coin: ${price} <small>(${left} / ${SLOTS.maxSpinsPerPrep})</small></button>
      ${table}`;
  }
}
