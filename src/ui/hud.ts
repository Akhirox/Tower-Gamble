import { BIOMES } from '../data/biomes';
import { THREAT_LEVELS } from '../data/threat';
import { HELP } from '../data/help';
import { JUICE } from '../data/render';
import type { SkullLine } from '../core/meta';
import type { GameOverResult } from '../core/events';
import type { BetRecord } from '../core/runState';
import { BETS } from '../data/bets';
import type { Enemy } from '../core/enemies';
import { RELICS, type RelicId } from '../data/relics';
import type { GridCell } from '../core/map/grid';
import type { Run } from '../core/runState';
import { waveComposition } from '../core/waves';
import { ENEMIES } from '../data/enemies';
import { ALL_TOWERS, TOWERS, type TowerId } from '../data/towers';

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
  onSelectTower(type: TowerId): void;
  onRestart(): void;
  onReplaySeed(): void;
  onMenu(): void;
}

export interface HudState {
  run: Run;
  paused: boolean;
  speed: number;
  building: TowerId | null;
  cell: GridCell | undefined;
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
    <p class="end__skulls-total">+${k.total} :skull: Crânes d'or <small>(total : ${k.balance} · à dépenser au Camp)</small></p>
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
  private readonly pauseBtn = el('button', 'btn btn--small');
  private readonly speedBtn = el('button', 'btn btn--small');
  private readonly towerBtns = new Map<TowerId, HTMLButtonElement>();
  private readonly pauseOverlay = el('div', 'hud__paused', 'PAUSE');
  private readonly toastBox = el('div', 'hud__toast');
  private readonly bannerBox = el('div', 'hud__banner');
  private readonly debug = el('div', 'hud__debug');
  private readonly help = el('div', 'hud__help');
  private readonly forgeItemsValue = el('span', 'stat__value');
  private forgeItems: HTMLDivElement | null = null;
  private readonly relicBar = el('div', 'stat relic-bar');
  private readonly enemyCard = el('div', 'enemy-card');
  private readonly modsBox = el('div', 'hud__mods');
  private relicKey = '-';
  /** Biome and Threat level of the run. */
  private readonly biomeBadge = el('div', 'stat biome-badge');
  private biomeKey = '';
  private readonly controls: HTMLElement;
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
    const stat = (icon: string, label: string, value: HTMLElement) => {
      const s = el('div', 'stat', `<span class="stat__icon">${icon}</span>`);
      s.title = label;
      s.appendChild(value);
      return s;
    };
    top.append(stat(':heart:', 'Points de vie du château', this.hp));
    top.append(stat(':coin:', HELP.gold, this.gold));
    top.append(stat(':swords:', 'Vague', this.wave));
    top.append(this.biomeBadge);
    this.forgeItems = stat(':hammer:', HELP.forgeItems, this.forgeItemsValue);
    top.append(this.forgeItems);
    top.append(this.relicBar);

    const controls = el('div', 'hud__controls');
    this.pauseBtn.title = 'Pause (Espace)';
    this.speedBtn.title = 'Vitesse ×1 / ×2 / ×4 (F pendant une vague)';
    this.pauseBtn.addEventListener('click', () => cb.onTogglePause());
    this.speedBtn.addEventListener('click', () => cb.onCycleSpeed());
    controls.append(this.pauseBtn, this.speedBtn);
    this.controls = controls;

    const waveBox = el('div', 'hud__wave');
    this.startBtn.addEventListener('click', () => cb.onStartWave());
    this.startBtn.title = 'Lancer la vague (F ou Entrée)';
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
      btn.title = `${def.name} : ${def.damage} dégâts, ${def.fireRate} tirs/s, portée ${def.range} cases`;
      btn.addEventListener('click', () => cb.onSelectTower(id));
      this.towerBtns.set(id, btn);
      build.append(btn);
    });

    const help = this.help;
    help.innerHTML = `<kbd>ZQSD</kbd> ou glisser : déplacer · <kbd>Molette</kbd> : zoom ·
       <kbd>A</kbd>/<kbd>E</kbd> : rotation · <kbd>C</kbd> : recentrer ·
       Clic sur une tour : l’améliorer · Clic sur un arbre : l’abattre · <kbd>F</kbd> : lancer la vague / vitesse · <kbd>Clic droit</kbd>/<kbd>Échap</kbd> : annuler ·
       <kbd>H</kbd> : cacher l’aide · <kbd>F1</kbd> : debug`;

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
    this.hide();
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
    const kills = ALL_TOWERS.filter((t) => s.killsByTower[t] > 0 || s.towersBuilt.includes(t))
      .map((t) => `<li><span>Kills · ${TOWERS[t].name}</span><b>${s.killsByTower[t]}</b></li>`)
      .join('');
    this.end.className = `end ${win ? 'end--win' : 'end--lose'}`;
    this.end.innerHTML = `
      <div class="end__panel">
        <h2 class="end__title">${win ? 'Victoire !' : 'Défaite…'}</h2>
        <p class="end__subtitle">${
          win
            ? 'Le château tient bon. Les orcs rentrent bredouilles.'
            : 'Les gobelins ont envahi le château.'
        }</p>
        <ul class="end__stats">
          <li><span>Vague atteinte</span><b>${s.wave} / ${s.totalWaves}</b></li>
          <li><span>PV du château</span><b>${s.castleHp}</b></li>
          ${kills}
          <li><span>Or gagné</span><b>${s.goldEarned} :coin:</b></li>
          <li><span>Tuiles posées</span><b>${s.tilesPlaced}</b></li>
          <li><span>Cartes choisies</span><b>${s.cards}</b></li>
          <li><span>Trésoriers tués · coffres ouverts</span><b>${s.treasurers.killed} / ${s.treasurers.spawned} · ${s.chestsOpened}</b></li>
          <li><span>Reliques</span><b>${s.relics.length ? s.relics.map((id) => RELICS[id].icon).join(' ') : '—'}</b></li>
          <li><span>Forge : rolls · gardés</span><b>${s.forges.rolls} · ${s.forges.kept}${s.forges.legendaries ? ` · ${s.forges.legendaries} ★` : ''}</b></li>
          <li><span>Paris gagnés</span><b>${s.bets.filter((b) => b.status === 'won').length} / ${s.bets.length}${s.bets.length ? ` · bilan ${betBalance(s.bets)}` : ''}</b></li>
          <li><span>Roue du Chaman : tirages · bilan or</span><b>${s.slots.spins} · ${s.slots.goldWon - s.slots.goldSpent >= 0 ? '+' : '−'}${Math.abs(s.slots.goldWon - s.slots.goldSpent)} :coin:</b></li>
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
    this.end.hidden = false;
  }

  /** Small card describing the enemy under the mouse (or hides it). */
  showEnemy(e: Enemy | undefined): void {
    if (!e) {
      this.enemyCard.hidden = true;
      return;
    }
    const def = ENEMIES[e.type];
    const traits: string[] = [];
    traits.push(def.armor > 0 ? `:shield: Armure ${def.armor}` : ':shield: Sans armure');
    if (def.regenPerSecond)
      traits.push(`:regen: Régénère ${Math.round(def.regenPerSecond * 100)} % PV/s`);
    if (def.heal) traits.push(`:cross: Soigne ses voisins (${def.heal.perSecond} PV/s)`);
    if (def.enrage) traits.push(':rage: Enrage à 50 % PV');
    if (def.stunImmune) traits.push('Insensible à l’étourdissement');
    if (def.treasurer) traits.push(':sack: Lâche un coffre');
    if (def.jump)
      traits.push(`:frog: Saute ${def.jump.cells} cases toutes les ${def.jump.every} s`);
    if (def.regenBlockedByBurn) traits.push(':fire: La brûlure bloque sa régénération');
    if (def.magicShield) {
      traits.push(
        `:orb: Protège ses voisins : −${Math.round(def.magicShield.magicResist * 100)} % de dégâts magiques`,
      );
    }
    if (def.splitInto) traits.push(`:burst: Se divise en ${def.splitInto.count} à sa mort`);
    if (def.speedAura) {
      traits.push(`:drum: Accélère ses voisins (+${Math.round((def.speedAura.mult - 1) * 100)} %)`);
    }
    if (def.reinforcements) traits.push(':horn: Appelle des renforts à mi-vie');
    if (e.speedBuff > 1) traits.push(':drum: Accéléré par un Tambour');
    if (e.magicShield > 0) traits.push(':orb: Protégé de la magie par une Sorcière');
    if (e.burnLeft > 0) traits.push(`:fire: Brûle (${e.burnDps}/s)`);
    if (e.stunLeft > 0) traits.push(':bolt: Étourdi');
    this.setText(
      this.enemyCard,
      `${def.name} — ${Math.ceil(e.hp)} / ${e.maxHp} PV\n${traits.join(' · ')}`,
    );
    this.enemyCard.hidden = false;
  }

  /** Call every frame with real elapsed seconds. */
  update(dt: number, s: HudState): void {
    const { run } = s;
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
    this.setText(this.wave, `${run.displayWave} / ${run.totalWaves}`);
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

    const prep = run.phase === 'prep';
    this.startBtn.hidden = !prep;
    this.startBtn.disabled = run.choicePending;
    this.startBtn.classList.toggle('is-disabled', run.choicePending);
    this.setText(
      this.startBtn,
      run.relicChoice
        ? 'Choisissez une relique'
        : run.tileChoice
          ? 'Choisissez une tuile'
          : run.cardChoice
            ? 'Choisissez une carte'
            : `Lancer la vague ${run.wave + 1} :play:`,
    );
    const alive = run.enemies.length;
    this.setText(
      this.waveInfo,
      run.phase === 'wave'
        ? `Vague ${run.wave} en cours · ${alive} ennemi${alive > 1 ? 's' : ''} sur le terrain`
        : prep && run.nextWave
          ? `Prochaine vague : ${waveComposition(run.nextWave)
              .map(
                (c) =>
                  `${ENEMIES[c.enemy].boss ? ':crown: ' : ''}${ENEMIES[c.enemy].name} ×${c.count}`,
              )
              .join(' · ')}`
          : '',
    );

    const mods: string[] = [];
    const m = run.phase === 'wave' ? run.waveModifiers : run.nextWaveModifiers;
    if (m.curse) mods.push(':skull: Malédiction : +30 % d’ennemis, or ×2');
    if (m.fireRateBuff) mods.push(':bolt: +25 % de cadence');
    this.modsBox.hidden = mods.length === 0;
    this.setText(this.modsBox, mods.join(' · '));

    for (const [id, btn] of this.towerBtns) {
      const locked = !run.unlockedTowers.has(id);
      btn.hidden = locked;
      btn.classList.toggle('is-selected', s.building === id);
      const price = run.towerPrice(id);
      btn.classList.toggle('is-disabled', run.gold < price);
      const costEl = btn.querySelector('.tower-card__cost');
      if (costEl) this.setText(costEl as HTMLElement, `:coin: ${price}`);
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
[Y] Trésorier   [L] forcer le loot   [R] +1 relique   [M] forcer la Roue`,
    );
  }

  private setText(e: HTMLElement, text: string): void {
    if (this.lastText.get(e) === text) return;
    this.lastText.set(e, text);
    e.textContent = text;
  }
}
