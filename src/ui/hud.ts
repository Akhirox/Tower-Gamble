import { enemyAbilities, resistTag } from './enemyTraits';
import { BIOMES } from '../data/biomes';
import { THREAT_LEVELS } from '../data/threat';
import { HELP } from '../data/help';
import { JUICE } from '../data/render';
import { META } from '../data/meta';
import { ENDLESS } from '../data/waves';
import type { SkullLine } from '../core/meta';
import type { GameOverResult } from '../core/events';
import type { BetRecord } from '../core/runState';
import { BETS } from '../data/bets';
import { CASINO_GAME_DEFS, CASINO_GAMES } from '../data/casino';
import { casinoNet, type CasinoStats } from '../core/casino';
import type { Enemy } from '../core/enemies';
import { RELICS, type RelicId } from '../data/relics';
import type { GridCell } from '../core/map/grid';
import type { Run } from '../core/runState';
import { waveComposition } from '../core/waves';
import { ENEMIES } from '../data/enemies';
import { ALL_TOWERS, TOWERS, type TowerId } from '../data/towers';
import { TowerPreview } from '../render/towerPreview';
import { WavePreview } from '../render/wavePreview';
import { EXTRACTOR } from '../data/mana';
import { MINE, STRUCTURES, type BuildChoice, type Structure } from '../data/tiles';
import { isMagicTower, manaUpkeep } from '../core/mana';
import { countUp, pop, replayClass, shake } from './fx';

const KIND_LABELS: Record<GridCell['kind'], string> = {
  grass: 'Herbe',
  rock: 'Roche',
  path: 'Chemin',
  castle: 'Château',
};

export interface HudCallbacks {
  onStartWave(): void;
  onTogglePause(): void;
  onCycleSpeed(): void;
  onSelectTower(type: BuildChoice): void;
  /** Click on a locked tower of the build bar: buy it. */
  onUnlockTower(type: TowerId): void;
  onRestart(): void;
  onReplaySeed(): void;
  onMenu(): void;
  onGrimoire(): void;
  /** In-game « Menu » button: leave the run (after a confirmation). */
  onQuit(): void;
  /** « Vue » button: top-down view on / off. */
  onToggleView(): void;
  /** Victory screen: go on with the endless waves (Phase 13). */
  onContinueEndless(): void;
}

export interface HudState {
  run: Run;
  paused: boolean;
  speed: number;
  building: BuildChoice | null;
  cell: GridCell | undefined;
  /** The top-down view is on (the « Vue » button lights up). */
  topDown: boolean;
  zoom: number;
}

export interface EndStats {
  seed: number;
  wave: number;
  totalWaves: number;
  castleHp: number;
  killsByTower: Record<TowerId, number>;
  towersBuilt: TowerId[];
  goldEarned: number;
  tilesPlaced: number;
  cards: number;
  forges: { rolls: number; kept: number; legendaries: number };
  bets: readonly BetRecord[];
  treasurers: { spawned: number; killed: number };
  chestsOpened: number;
  relics: readonly RelicId[];
  slots: { spins: number; goldSpent: number; goldWon: number; triples: number };
  /** Casino statistics (games, gold wagered and won per game). */
  casino: CasinoStats;
  /** The run was in endless mode (it ended on a defeat past the last wave). */
  endless: boolean;
  /** Victory screen: the « Continuer (mode sans fin) » button is offered. */
  canContinue: boolean;
}

/** End-screen line of the Casino: games played and net gold, with the detail per game. */
function casinoLine(c: CasinoStats): string {
  const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))} :coin:`;
  const games = CASINO_GAMES.reduce((n, g) => n + c.games[g].games, 0);
  const detail = CASINO_GAMES.filter((g) => c.games[g].games > 0)
    .map((g) => `${CASINO_GAME_DEFS[g].name} ${c.games[g].games} (${signed(casinoNet(c, g))})`)
    .join(' · ');
  const title = detail ? ` title="${detail}"` : '';
  return `<li${title}><span>Casino : parties · bilan or</span><b>${games}${games ? ` · ${signed(casinoNet(c))}` : ''}</b></li>`;
}

/** Net gold won or lost on bets, e.g. "+120 :coin:". */
function betBalance(bets: readonly BetRecord[]): string {
  const net = bets.reduce((sum, b) => sum + b.payout - b.stake, 0);
  return `${net >= 0 ? '+' : '−'}${Math.abs(net)} :coin:`;
}

/** Collapsible list of every bet of the run. */
function betHistory(bets: readonly BetRecord[]): string {
  if (bets.length === 0) return '';
  const rows = bets
    .map((b) => {
      const net = b.payout - b.stake;
      const value = b.status === 'refunded' ? '0' : `${net >= 0 ? '+' : '−'}${Math.abs(net)}`;
      return `<li><span>V${b.wave} · ${BETS[b.id].icon} ${BETS[b.id].name} (mise ${b.stake})</span><b class="is-${b.status}">${value}</b></li>`;
    })
    .join('');
  return `<details class="end__history"><summary>Historique des paris</summary><ul>${rows}</ul></details>`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  html = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

/** In-game interface: resources, wave controls, build bar, messages, end screen, debug. */
/** Crânes d'or earned by the run (meta-progression). */
function skullBlock(k: {
  total: number;
  lines: readonly SkullLine[];
  balance: number;
  unlocks?: readonly string[];
}): string {
  const rows = k.lines.map((l) => `<li><span>${l.label}</span><b>+${l.amount}</b></li>`).join('');
  const unlocks = (k.unlocks ?? []).map((u) => `<p class="end__unlock">${u}</p>`).join('');
  return `${unlocks}<div class="end__skulls">
    <p class="end__skulls-total">+${k.total} :skull: Crânes d'or <small>(total : ${k.balance} · à dépenser au Trésor)</small></p>
    ${rows ? `<ul>${rows}</ul>` : ''}
  </div>`;
}

export class Hud {
  private readonly root = el('div', 'hud');
  private readonly hp = el('span', 'stat__value');
  private readonly gold = el('span', 'stat__value');
  private readonly wave = el('span', 'stat__value');
  private readonly startBtn = el('button', 'btn btn--primary hud__start');
  private readonly waveInfo = el('div', 'hud__wave-info');
  private waveBox!: HTMLElement;
  private readonly waveTitle = el('div', 'wave-preview__title');
  private readonly waveScene = el('div', 'wave-preview');
  private readonly waveLabels = el('div', 'wave-preview__labels');
  private readonly wavePreview = new WavePreview();
  private readonly pauseBtn = el('button', 'btn btn--small');
  private readonly speedBtn = el('button', 'btn btn--small');
  private readonly towerBtns = new Map<TowerId, HTMLButtonElement>();
  private readonly viewBtn = el(
    'button',
    'btn btn--small hud__view-btn',
    ':eye: <span class="btn-label">Vue</span>',
  );
  private readonly preview: TowerPreview;
  private readonly ecoBtns = new Map<Structure, { btn: HTMLElement; cost: number }>();
  private readonly pauseOverlay = el('div', 'hud__paused', 'PAUSE');
  private readonly toastBox = el('div', 'hud__toast');
  private readonly bannerBox = el('div', 'hud__banner');
  private readonly debug = el('div', 'hud__debug');
  private readonly help = el('div', 'hud__help');
  private readonly forgeItemsValue = el('span', 'stat__value');
  /** Mana gauge: production / consumption and the efficiency of the magic towers. */
  private readonly manaValue = el('span', 'stat__value');
  private readonly manaStat: HTMLElement;
  private forgeItems: HTMLDivElement | null = null;
  private readonly relicBar = el('div', 'stat relic-bar');
  private readonly enemyCard = el('div', 'enemy-card');
  private readonly modsBox = el('div', 'hud__mods');
  private relicKey = '-';
  /** Biome and Threat level of the run. */
  private readonly biomeBadge = el('div', 'stat biome-badge');
  private biomeKey = '';
  private readonly controls: HTMLElement;
  private readonly hpStat: HTMLElement;
  private readonly waveStat: HTMLElement;
  /** Last real values seen, to animate gains / losses. */
  private lastHp = -1;
  private lastGold = -1;
  private lastWave = -1;
  private lastPopAt = 0;
  /** Gold shown by the counter: rolls up towards the real value instead of jumping. */
  private shownGold = 0;
  private shownRun: unknown = null;
  private readonly end = el('div', 'end');
  private debugVisible = false;
  private toastTimer = 0;
  private bannerTimer = 0;
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;
  private lastText = new Map<HTMLElement, string>();

  constructor(
    parent: HTMLElement,
    private readonly cb: HudCallbacks,
  ) {
    const top = el('div', 'hud__top');
    const stat = (icon: string, label: string, value: HTMLElement, mod = '') => {
      const s = el('div', `stat ${mod}`, `<span class="stat__icon">${icon}</span>`);
      s.title = label;
      s.appendChild(value);
      return s;
    };
    this.hpStat = stat(':heart:', 'Points de vie du château', this.hp, 'stat--hp');
    this.waveStat = stat(':swords:', 'Vague', this.wave, 'stat--wave');
    top.append(this.hpStat);
    top.append(stat(':coin:', HELP.gold, this.gold, 'stat--gold'));
    top.append(this.waveStat);
    top.append(this.biomeBadge);
    this.manaStat = stat(':mana:', HELP.mana, this.manaValue, 'stat--mana');
    top.append(this.manaStat);
    this.forgeItems = stat(':hammer:', HELP.forgeItems, this.forgeItemsValue);
    top.append(this.forgeItems);
    top.append(this.relicBar);

    const controls = el('div', 'hud__controls');
    this.pauseBtn.title = 'Pause (Espace)';
    this.speedBtn.title = 'Vitesse ×1 / ×2 / ×4 (F pendant une vague)';
    this.pauseBtn.addEventListener('click', () => cb.onTogglePause());
    this.speedBtn.addEventListener('click', () => cb.onCycleSpeed());
    const helpBtn = el(
      'button',
      'btn btn--small hud__help-btn',
      ':question: <span class="btn-label">Commandes</span>',
    );
    helpBtn.title = 'Afficher / cacher les commandes (H)';
    helpBtn.addEventListener('click', () => this.toggleHelp());
    const grimoireBtn = el(
      'button',
      'btn btn--small hud__grimoire-btn',
      ':book: <span class="btn-label">Grimoire</span>',
    );
    grimoireBtn.title = 'Grimoire : toutes les tours, ennemis et bonus (I)';
    grimoireBtn.addEventListener('click', () => cb.onGrimoire());
    const quitBtn = el(
      'button',
      'btn btn--small hud__quit-btn',
      ':castle: <span class="btn-label">Menu</span>',
    );
    quitBtn.title = 'Retour au menu principal (la partie est sauvegardée)';
    quitBtn.addEventListener('click', () => cb.onQuit());
    this.viewBtn.title = 'Vue du dessus : voir la portée de toutes les tours (X)';
    this.viewBtn.addEventListener('click', () => cb.onToggleView());
    controls.append(quitBtn, grimoireBtn, helpBtn, this.viewBtn, this.pauseBtn, this.speedBtn);
    this.controls = controls;

    const waveBox = el('div', 'hud__wave');
    this.waveBox = waveBox;
    this.startBtn.addEventListener('click', () => cb.onStartWave());
    this.startBtn.title = 'Lancer la vague (F ou Entrée)';
    this.waveScene.append(this.wavePreview.canvas, this.waveLabels);
    this.waveInfo.append(this.waveTitle, this.waveScene);
    waveBox.append(this.modsBox, this.waveInfo, this.startBtn);

    const build = el('div', 'hud__build');
    ALL_TOWERS.forEach((id, i) => {
      const def = TOWERS[id];
      const btn = el(
        'button',
        'tower-card',
        `<span class="tower-card__key">${i + 1}</span>
         <span class="tower-card__name">${def.name}</span>
         <span class="tower-card__cost">:coin: ${def.cost}</span>`,
      );
      const upkeep = manaUpkeep(id);
      btn.dataset.tip = `${def.name} (${def.role}) : ${def.description}${upkeep > 0 ? ` Tour magique : consomme ${String(upkeep).replace('.', ',')} mana/s pendant les vagues.` : ''}`;
      if (upkeep > 0) {
        btn.insertAdjacentHTML(
          'beforeend',
          `<span class="tower-card__mana">:mana:<span>${String(upkeep).replace('.', ',')}</span></span>`,
        );
      }
      btn.addEventListener('click', () =>
        btn.classList.contains('is-locked') ? cb.onUnlockTower(id) : cb.onSelectTower(id),
      );
      // A small 3D model of the tower turns above the card while the mouse is on it.
      btn.addEventListener('pointerenter', () => this.preview.show(id, def.name, btn));
      btn.addEventListener('pointerleave', () => this.preview.hide());
      this.towerBtns.set(id, btn);
      build.append(btn);
    });
    // Economy buildings: the gold mine and the mana extractor, placed like towers.
    const eco: Record<Structure, { name: string; icon: string; cost: number; tip: string }> = {
      mine: {
        name: 'Mine d’or',
        icon: ':pickaxe:',
        cost: MINE.cost,
        tip: `Mine d’or : +${MINE.goldPerWave} or à la fin de chaque vague (améliorable). Sur une case libre ; sur un filon d’or elle rapporte tout, ailleurs ${Math.round(MINE.offVeinMult * 100)} %.`,
      },
      extractor: {
        name: 'Extracteur',
        icon: ':mana:',
        cost: EXTRACTOR.cost,
        tip: `Extracteur de mana : +${String(EXTRACTOR.manaPerSecond).replace('.', ',')} mana/s pendant les vagues pour les tours magiques. Sur une case libre ; sur une source de mana il produit tout, ailleurs ${Math.round(EXTRACTOR.offSourceMult * 100)} %.`,
      },
    };
    STRUCTURES.forEach((id, i) => {
      const def = eco[id];
      const btn = el(
        'button',
        'tower-card tower-card--eco',
        `<span class="tower-card__key">${ALL_TOWERS.length + i + 1}</span>
         <span class="tower-card__name">${def.icon} ${def.name}</span>
         <span class="tower-card__cost">:coin: ${def.cost}</span>`,
      );
      btn.dataset.tip = def.tip;
      btn.addEventListener('click', () => cb.onSelectTower(id));
      btn.addEventListener('pointerenter', () => this.preview.show(id, def.name, btn));
      btn.addEventListener('pointerleave', () => this.preview.hide());
      this.ecoBtns.set(id, { btn, cost: def.cost });
      build.append(btn);
    });

    const help = this.help;
    help.innerHTML = `<kbd>Clic gauche</kbd> glissé ou <kbd>ZQSD</kbd> : déplacer · <kbd>Clic droit</kbd> glissé : tourner la caméra ·
       <kbd>Molette</kbd> : zoom · <kbd>A</kbd>/<kbd>E</kbd> : quart de tour · <kbd>C</kbd> : recentrer ·
       <kbd>X</kbd> : vue du dessus (portées) ·
       Clic sur une tour : l’améliorer · Clic sur un arbre : l’abattre · <kbd>F</kbd> : lancer la vague / vitesse ·
       <kbd>Clic droit</kbd>/<kbd>Échap</kbd> : annuler · <kbd>H</kbd> : afficher / cacher les commandes · <kbd>F1</kbd> : debug`;
    help.hidden = true;

    this.debug.hidden = true;
    this.end.hidden = true;
    this.root.append(
      top,
      controls,
      waveBox,
      build,
      help,
      this.pauseOverlay,
      this.toastBox,
      this.bannerBox,
      this.debug,
      this.enemyCard,
    );
    parent.append(this.root, this.end);
    this.preview = new TowerPreview(parent);
    this.hide();
  }

  /** Puts a widget at the top of the wave column, above the next-wave box (casino sign). */
  addToWaveColumn(widget: HTMLElement): void {
    this.waveBox.prepend(widget);
  }

  /** Adds a widget next to the pause / speed buttons (e.g. the volume). */
  addControl(control: HTMLElement): void {
    this.controls.append(control);
  }

  show(): void {
    this.root.hidden = false;
    this.end.hidden = true;
  }

  hide(): void {
    this.root.hidden = true;
    this.end.hidden = true;
    this.preview.hide();
    this.wavePreview.stop();
  }

  get isDebugVisible(): boolean {
    return this.debugVisible;
  }

  setHelpVisible(visible: boolean): void {
    this.help.hidden = !visible;
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debug.hidden = !this.debugVisible;
  }

  toast(message: string): void {
    this.toastBox.textContent = message;
    this.toastBox.classList.add('is-visible');
    shake(this.toastBox, 5, 280);
    this.toastTimer = 1.8;
  }

  banner(message: string): void {
    this.bannerBox.textContent = message;
    this.bannerBox.classList.remove('is-visible');
    void this.bannerBox.offsetWidth; // restart the CSS animation
    this.bannerBox.classList.add('is-visible');
    this.bannerTimer = 2.2;
  }

  /** Screen rectangle of the gold counter (coins fly there). */
  goldRect(): DOMRect {
    return this.gold.getBoundingClientRect();
  }

  showEnd(
    result: GameOverResult,
    s: EndStats,
    skulls?: {
      total: number;
      lines: readonly SkullLine[];
      balance: number;
      unlocks?: readonly string[];
    },
  ): void {
    const win = result === 'victory';
    const subtitle = win
      ? 'Le château tient bon. Les orcs rentrent bredouilles.'
      : s.endless
        ? `Le château est tombé à la vague ${s.wave} du mode sans fin.`
        : 'Les gobelins ont envahi le château.';
    const waveReached = s.endless
      ? `${s.wave} · :infinity: sans fin`
      : `${s.wave} / ${s.totalWaves}`;
    const cap = META.endlessSkullCap;
    const continueBlock = s.canContinue
      ? `<div class="end__endless">
          <button type="button" class="btn btn--primary" data-action="endless">:infinity: Continuer (mode sans fin)</button>
          <p>Vagues ${s.totalWaves + 1}, ${s.totalWaves + 2}… de plus en plus dures, un boss toutes les ${ENDLESS.bossEvery} vagues. +${META.endlessSkullsPerWave} :skull: par vague (max ${cap} par partie).</p>
        </div>`
      : '';
    const kills = ALL_TOWERS.filter((t) => s.killsByTower[t] > 0 || s.towersBuilt.includes(t))
      .map((t) => `<li><span>Kills · ${TOWERS[t].name}</span><b>${s.killsByTower[t]}</b></li>`)
      .join('');
    this.end.className = `end ${win ? 'end--win' : 'end--lose'}`;
    this.end.innerHTML = `
      <div class="end__panel">
        <span class="end__crest" aria-hidden="true">${win ? ':victory:' : ':skull:'}</span>
        <h2 class="end__title">${win ? 'Victoire !' : 'Défaite…'}</h2>
        <p class="end__subtitle">${subtitle}</p>
        ${continueBlock}
        <ul class="end__stats">
          <li><span>Vague atteinte</span><b>${waveReached}</b></li>
          <li><span>PV du château</span><b>${s.castleHp}</b></li>
          ${kills}
          <li><span>Or gagné</span><b>${s.goldEarned} :coin:</b></li>
          <li><span>Tuiles posées</span><b>${s.tilesPlaced}</b></li>
          <li><span>Cartes choisies</span><b>${s.cards}</b></li>
          <li><span>Trésoriers tués · coffres ouverts</span><b>${s.treasurers.killed} / ${s.treasurers.spawned} · ${s.chestsOpened}</b></li>
          <li><span>Reliques</span><b>${s.relics.length ? s.relics.map((id) => RELICS[id].icon).join(' ') : '—'}</b></li>
          <li><span>Forge : rolls · gardés</span><b>${s.forges.rolls} · ${s.forges.kept}${s.forges.legendaries ? ` · ${s.forges.legendaries} ★` : ''}</b></li>
          <li><span>Paris gagnés</span><b>${s.bets.filter((b) => b.status === 'won').length} / ${s.bets.length}${s.bets.length ? ` · bilan ${betBalance(s.bets)}` : ''}</b></li>
          ${casinoLine(s.casino)}
        </ul>
        ${betHistory(s.bets)}
        ${skulls ? skullBlock(skulls) : ''}
        <p class="end__seed">Seed : <b>${s.seed}</b></p>
        <div class="end__actions">
          <button type="button" class="btn btn--primary" data-action="restart">Nouvelle partie</button>
          <button type="button" class="btn btn--ghost" data-action="replay" title="Même carte de départ et mêmes tirages si vous faites les mêmes choix">Rejouer ce seed</button>
          <button type="button" class="btn btn--ghost" data-action="menu">Menu</button>
        </div>
      </div>`;
    this.end
      .querySelector('[data-action="restart"]')
      ?.addEventListener('click', () => this.cb.onRestart());
    this.end
      .querySelector('[data-action="replay"]')
      ?.addEventListener('click', () => this.cb.onReplaySeed());
    this.end
      .querySelector('[data-action="menu"]')
      ?.addEventListener('click', () => this.cb.onMenu());
    this.end
      .querySelector('[data-action="endless"]')
      ?.addEventListener('click', () => this.cb.onContinueEndless());
    // Stat rows slide in one after the other, and their numbers count up.
    this.end.querySelectorAll<HTMLElement>('.end__stats > li').forEach((li, i) => {
      li.style.setProperty('--i', String(i));
    });
    this.end.hidden = false;
    const stats = this.end.querySelector('.end__stats');
    if (stats) countUp(stats, 800, 450);
    const total = this.end.querySelector('.end__skulls-total');
    if (total) countUp(total, 700, 950);
  }

  /** Closes the end screen (the run goes on in endless mode). */
  hideEnd(): void {
    this.end.hidden = true;
  }

  /** Small card describing the enemy under the mouse (or hides it). */
  showEnemy(e: Enemy | undefined): void {
    if (!e) {
      this.enemyCard.hidden = true;
      return;
    }
    const def = ENEMIES[e.type];
    const traits = enemyAbilities(def);
    if (e.speedBuff > 1) traits.push(':drum: Accéléré par un Tambour');
    if (e.magicShield > 0) traits.push(':orb: Protégé de la magie par une Sorcière');
    if (e.burnLeft > 0) traits.push(`:fire: Brûle (${Math.round(e.burnDps)}/s)`);
    if (e.poisonLeft > 0) {
      const heal = Math.round(e.healReduction * 100);
      traits.push(
        `:poison: Empoisonné (${Math.round(e.poisonDps)}/s${heal > 0 ? `, soins −${heal} %` : ''})`,
      );
    }
    if (e.freezeLeft > 0) traits.push(':snow: Gelé');
    else if (e.slowLeft > 0) traits.push(`:snow: Ralenti (−${Math.round(e.slow * 100)} %)`);
    if (e.stunLeft > 0) traits.push(':bolt: Étourdi');
    if (e.armorShredLeft > 0) traits.push(`:shield: Armure −${e.armorShred}`);
    if (e.blockedBy !== 0) traits.unshift(':swords: Bloqué par un soldat');
    this.setText(
      this.enemyCard,
      `${def.name} — ${Math.ceil(e.hp)} / ${e.maxHp} PV\n${traits.join(' · ')}`,
    );
    this.enemyCard.hidden = false;
  }

  /** Call every frame with real elapsed seconds. */
  update(dt: number, s: HudState): void {
    const { run } = s;
    this.animateStats(run);
    this.setText(this.hp, `${run.castleHp}`);
    if (this.shownRun !== run || run.gold < this.shownGold) {
      // New run, or gold spent: no rolling (spending must feel instant).
      this.shownRun = run;
      this.shownGold = run.gold;
    } else if (this.shownGold < run.gold) {
      const step = Math.max(1, (run.gold - this.shownGold) * Math.min(1, dt * JUICE.goldRollRate));
      this.shownGold = Math.min(run.gold, this.shownGold + step);
    }
    const shown = Math.floor(this.shownGold);
    this.gold.classList.toggle('is-rolling', shown < Math.floor(run.gold));
    this.setText(
      this.gold,
      run.lockedGold > 0 ? `${shown} · :lock: ${run.lockedGold}` : `${shown}`,
    );
    this.setText(
      this.wave,
      run.endless ? `${run.displayWave} · Sans fin` : `${run.displayWave} / ${run.totalWaves}`,
    );
    const biomeKey = `${run.biome}|${run.threat.level}`;
    if (biomeKey !== this.biomeKey) {
      this.biomeKey = biomeKey;
      const b = BIOMES[run.biome];
      const level = run.threat.level;
      // Short: the full biome name and the Threat maluses are in the tooltip.
      this.biomeBadge.textContent = `${b.icon} M${level}`;
      this.biomeBadge.dataset.tip =
        level > 0
          ? `${b.name} · Menace ${level} : ${THREAT_LEVELS.slice(1, level + 1)
              .map((t) => t.label)
              .join(' · ')}`
          : `${b.name} · difficulté normale`;
    }
    this.updateMana(run);
    this.setText(this.forgeItemsValue, `${run.forgeTokens} · :gem: ${run.fortuneStones}`);
    if (this.forgeItems) this.forgeItems.hidden = run.forgeTokens + run.fortuneStones === 0;
    const relicKey = run.relics.join(',');
    if (relicKey !== this.relicKey) {
      this.relicKey = relicKey;
      this.relicBar.hidden = run.relics.length === 0;
      this.relicBar.innerHTML = run.relics
        .map(
          (id) =>
            `<span class="relic" title="${RELICS[id].name} : ${RELICS[id].description}">${RELICS[id].icon}</span>`,
        )
        .join('');
    }
    this.setText(this.pauseBtn, s.paused ? ':play: Reprendre' : ':pause: Pause');
    this.setText(this.speedBtn, `:fast: ×${s.speed}`);
    this.speedBtn.classList.toggle('is-active', s.speed > 1);
    this.viewBtn.classList.toggle('is-active', s.topDown);

    const prep = run.phase === 'prep';
    this.startBtn.hidden = !prep;
    this.startBtn.disabled = run.choicePending;
    this.startBtn.classList.toggle('is-disabled', run.choicePending);
    this.startBtn.classList.toggle('is-ready', prep && !run.choicePending);
    this.setText(
      this.startBtn,
      run.towerChoice !== null
        ? 'Choisissez vos tours'
        : run.relicChoice
          ? 'Choisissez une relique'
          : run.tileChoice
            ? 'Choisissez une tuile'
            : run.cardChoice
              ? 'Choisissez une carte'
              : `Lancer la vague ${run.wave + 1} :play:`,
    );
    const alive = run.enemies.length;
    const preview = prep && run.nextWave ? waveComposition(run.nextWave) : null;
    this.setText(
      this.waveTitle,
      run.phase === 'wave'
        ? `Vague ${run.wave} en cours · ${alive} ennemi${alive > 1 ? 's' : ''} sur le terrain`
        : preview
          ? `Prochaine vague · ${preview.reduce((n, c) => n + c.count, 0)} ennemis`
          : '',
    );
    // Next wave: the enemies walking in 3D, their number and resistances underneath.
    this.waveScene.hidden = !preview;
    if (preview) {
      this.wavePreview.show(preview.map((c) => c.enemy));
      this.waveLabels.style.width = this.wavePreview.canvas.style.width;
      const labels = preview
        .map(
          (c) =>
            `<span class="wave-preview__label" data-tip="${ENEMIES[c.enemy].name}">${ENEMIES[c.enemy].boss ? ':crown: ' : ''}<b>×${c.count}</b><small>${ENEMIES[c.enemy].name}${resistTag(ENEMIES[c.enemy])}</small></span>`,
        )
        .join('');
      if (this.waveLabels.dataset.key !== labels) {
        this.waveLabels.dataset.key = labels;
        this.waveLabels.innerHTML = labels;
      }
    } else {
      this.wavePreview.stop();
    }

    const mods: string[] = [];
    const m = run.phase === 'wave' ? run.waveModifiers : run.nextWaveModifiers;
    if (m.curse) mods.push(':skull: Malédiction : +30 % d’ennemis, or ×2');
    if (m.fireRateBuff) mods.push(':bolt: +25 % de cadence');
    this.modsBox.hidden = mods.length === 0;
    this.setText(this.modsBox, mods.join(' · '));

    for (const [id, { btn, cost }] of this.ecoBtns) {
      btn.hidden = run.towerChoice !== null;
      btn.classList.toggle('is-selected', s.building === id);
      btn.classList.toggle('is-disabled', run.gold < cost);
    }
    const unlockPrice = run.unlockPrice();
    for (const [id, btn] of this.towerBtns) {
      const locked = !run.unlockedTowers.has(id);
      // Hidden during the starting choice; afterwards locked towers can be bought.
      btn.hidden = run.towerChoice !== null;
      btn.classList.toggle('is-locked', locked);
      btn.classList.toggle('is-selected', s.building === id);
      const price = locked ? unlockPrice : run.towerPrice(id);
      btn.classList.toggle('is-disabled', run.gold < price);
      const costEl = btn.querySelector('.tower-card__cost');
      if (costEl) {
        this.setText(
          costEl as HTMLElement,
          locked ? `:lock: Débloquer · ${price}` : `:coin: ${price}`,
        );
      }
    }
    this.pauseOverlay.hidden = !s.paused || run.isOver;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastBox.classList.remove('is-visible');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerBox.classList.remove('is-visible');
    }

    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
    }
    if (!this.debugVisible) return;
    const c = s.cell;
    const cell = c ? `(${c.x}, ${c.z}) h=${c.h} · ${KIND_LABELS[c.kind]}` : '—';
    this.setText(
      this.debug,
      `Seed : ${run.seed}\nFPS : ${this.fps}\nCase : ${cell}\nZoom : ${s.zoom.toFixed(1)}\n` +
        `Ennemis : ${run.enemies.length} · Projectiles : ${run.projectiles.length}\n\n` +
        `[G] +500 or   [K] tuer les ennemis   [U] débloquer les tours
[T] ajouter une tuile   [P] flèches du chemin
[J] +3 jetons et pierres   [O] forcer la forge   [B] forcer les paris
[Y] Trésorier   [L] forcer le loot   [R] +1 relique   [M] forcer la machine à sous
[N] mana normal / à sec / illimité (${run.debugMana})
[V] sauter à la vague de boss suivante (20, puis 30, 40… en sans fin)`,
    );
  }

  /** Mana gauge: shown once a magic tower is unlocked (or an extractor stands). */
  private updateMana(run: Run): void {
    const magic = [...run.unlockedTowers].some(isMagicTower) || run.extractors.length > 0;
    this.manaStat.hidden = !magic;
    if (!magic) return;
    const eff = run.manaEfficiency;
    const f = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
    this.setText(
      this.manaValue,
      `+${f(run.manaProduction)} / −${f(run.manaDemand)} · ${Math.round(eff * 100)} %`,
    );
    this.manaStat.classList.toggle('is-starved', eff < 1);
  }

  /** Pops the gold counter on gains, shakes the castle HP on damage, bumps the wave. */
  private animateStats(run: Run): void {
    const sameRun = this.shownRun === run;
    if (sameRun && this.lastHp >= 0 && run.castleHp < this.lastHp) {
      shake(this.hpStat, 5, 300);
      replayClass(this.hpStat, 'is-hurt');
    }
    if (sameRun && this.lastGold >= 0 && run.gold > this.lastGold) {
      const now = performance.now();
      if (now - this.lastPopAt > 140) {
        this.lastPopAt = now;
        pop(this.gold, run.gold - this.lastGold >= 50 ? 1.35 : 1.18);
      }
    }
    if (sameRun && this.lastWave >= 0 && run.displayWave !== this.lastWave)
      pop(this.wave, 1.4, 360);
    this.lastHp = run.castleHp;
    this.lastGold = run.gold;
    this.lastWave = run.displayWave;
  }

  private setText(e: HTMLElement, text: string): void {
    if (this.lastText.get(e) === text) return;
    this.lastText.set(e, text);
    e.textContent = text;
  }
}
