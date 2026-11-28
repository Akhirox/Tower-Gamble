import { pressGuard } from './pressGuard';
import type { GridCell } from '../core/map/grid';
import type { ClearError, ExtractorError, MineError, Run } from '../core/runState';
import { MINE_MAX_LEVEL, mineIncome, mineUpgradeCost, type Mine } from '../core/mana';
import { DECOR } from '../data/map';
import { EXTRACTOR } from '../data/mana';
import { HELP } from '../data/help';
import { FEATURES, MINE } from '../data/tiles';

export const CLEAR_ERRORS: Record<ClearError, string> = {
  gameOver: 'La partie est terminée',
  noDecor: 'Il n’y a rien à retirer ici',
  notClearable: 'Impossible de retirer cet élément',
  gold: "Pas assez d'or",
};

/** Why a Mine / an Extractor can't go on a cell (same rules as a tower). */
const SITE_ERRORS = {
  noCell: 'Impossible de construire ici',
  path: 'Impossible de construire sur le chemin',
  blocked: 'Cette case est occupée par un obstacle',
  occupied: 'Cette case est déjà occupée',
} as const;

export const MINE_ERRORS: Record<MineError, string> = {
  gameOver: 'La partie est terminée',
  ...SITE_ERRORS,
  built: 'Une mine est déjà construite ici',
  gold: "Pas assez d'or",
  noMine: 'Il n’y a pas de mine ici',
  max: 'La mine est déjà au niveau maximum',
  level: `Le filon instable s’ouvre au niveau ${MINE.unstable.fromLevel}`,
};

export const EXTRACTOR_ERRORS: Record<ExtractorError, string> = {
  gameOver: 'La partie est terminée',
  ...SITE_ERRORS,
  built: 'Un extracteur est déjà construit ici',
  gold: "Pas assez d'or",
};

const pct = (v: number) => `${Math.round(v * 100)} %`;
const num = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/** True if clicking this cell should open the panel (decor, special feature, mine...). */
export function hasCellInfo(cell: GridCell | undefined, run: Run): boolean {
  return (
    !!cell &&
    (cell.decor !== undefined ||
      cell.feature !== undefined ||
      run.hasMine(cell.x, cell.z) ||
      run.hasExtractor(cell.x, cell.z))
  );
}

/** Level pips of a mine (filled up to its level). */
function minePips(level: number): string {
  return Array.from(
    { length: MINE_MAX_LEVEL },
    (_, i) => `<span class="pip ${i < level ? 'pip--on' : ''} pip--0"></span>`,
  ).join('');
}

/** Body of the panel of a built mine: level, income, upgrade and the unstable vein option. */
function mineBody(run: Run, mine: Mine): string {
  const u = MINE.unstable;
  const gold = (level: number, unstable = false) => run.mineGold(mine, level, unstable);
  const income = gold(mine.level, mine.unstable);
  const rows = [
    `<p class="tower-panel__desc">:pickaxe: Mine niveau ${mine.level} <span class="pips">${minePips(mine.level)}</span> : +${income} :coin: à la fin de chaque vague${mine.unstable ? ' (filon instable)' : ''}.</p>`,
  ];
  if (!run.isOnVein(mine.x, mine.z)) {
    rows.push(
      `<p class="tower-panel__hint">Hors d’un filon d’or : rapporte ${pct(MINE.offVeinMult)} de l’or normal.</p>`,
    );
  }
  if (mine.level < MINE_MAX_LEVEL) {
    const cost = mineUpgradeCost(mine.level);
    rows.push(`<button type="button" class="btn btn--upgrade ${run.gold < cost ? 'is-disabled' : ''}"
      data-action="mine-upgrade">Niveau ${mine.level + 1} : +${gold(mine.level + 1)} :coin: par vague · :coin: ${cost}</button>`);
  } else {
    rows.push(`<div class="path__done">Mine au niveau maximum</div>`);
  }
  const risk = `${pct(u.collapseChance)} de chances par vague de s’effondrer (retour au niveau ${u.collapseLevel})`;
  if (mine.level < u.fromLevel) {
    rows.push(
      `<p class="mine-unstable mine-unstable--locked" data-tip="${HELP.unstableVein}">:dice: Filon instable : disponible au niveau ${u.fromLevel} (×${num(u.goldMult)} d’or, ${risk}).</p>`,
    );
  } else {
    rows.push(`<div class="mine-unstable ${mine.unstable ? 'is-on' : ''}" data-tip="${HELP.unstableVein}">
      <div class="mine-unstable__title">:dice: Filon instable <span class="help-tip" data-tip="${HELP.unstableVein}">?</span></div>
      <div class="mine-unstable__odds">×${num(u.goldMult)} d’or (+${gold(mine.level, true)} au lieu de +${gold(mine.level)}) · <b>${risk}</b></div>
      <div class="chips">
        <button type="button" class="chip ${mine.unstable ? '' : 'is-active'}" data-action="mine-safe">Filon stable (sûr)</button>
        <button type="button" class="chip chip--risk ${mine.unstable ? 'is-active' : ''}" data-action="mine-unstable">Filon instable</button>
      </div>
    </div>`);
  }
  return rows.join('');
}

/**
 * Small panel for a clicked cell: cut a tree, build or upgrade a mine on a gold vein, build
 * an extractor on a mana source, or read what a forge altar / ruins / promontory does.
 */
export class DecorPanel {
  readonly element: HTMLDivElement;
  private renderedKey = '';
  private readonly isPressed: () => boolean;

  constructor(
    parent: HTMLElement,
    private readonly cb: {
      onClear(x: number, z: number): void;
      onBuildMine(x: number, z: number): void;
      onUpgradeMine(x: number, z: number): void;
      onMineUnstable(x: number, z: number, unstable: boolean): void;
      onBuildExtractor(x: number, z: number): void;
      onOpenRuins(x: number, z: number): void;
      onClose(): void;
    },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'tower-panel decor-panel';
    this.isPressed = pressGuard(this.element);
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn || btn.classList.contains('is-disabled')) return;
      const x = Number(this.element.dataset.x);
      const z = Number(this.element.dataset.z);
      switch (btn.dataset.action) {
        case 'close':
          this.cb.onClose();
          break;
        case 'clear':
          this.cb.onClear(x, z);
          break;
        case 'mine':
          this.cb.onBuildMine(x, z);
          break;
        case 'mine-upgrade':
          this.cb.onUpgradeMine(x, z);
          break;
        case 'mine-safe':
          this.cb.onMineUnstable(x, z, false);
          break;
        case 'mine-unstable':
          this.cb.onMineUnstable(x, z, true);
          break;
        case 'extractor':
          this.cb.onBuildExtractor(x, z);
          break;
        case 'ruins':
          this.cb.onOpenRuins(x, z);
          break;
      }
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null, cell: GridCell | undefined): void {
    if (!run || !cell || !hasCellInfo(cell, run)) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const mine = run.mineAt(cell.x, cell.z);
    const extractor = run.hasExtractor(cell.x, cell.z);
    const ruinsOpen = cell.feature === 'ruins' && run.canOpenRuins(cell.x, cell.z);
    const mineKey = mine ? `${mine.level}${mine.unstable}` : '-';
    const manaKey =
      cell.feature === 'manaSource' || extractor
        ? `${run.manaProduction}|${run.manaDemand}|${run.manaEfficiency.toFixed(2)}`
        : '';
    const key = `${cell.x},${cell.z}|${run.gold}|${cell.decor}|${cell.feature}|${mineKey}|${extractor}|${ruinsOpen}|${manaKey}`;
    if (key === this.renderedKey || this.isPressed()) return;
    this.renderedKey = key;
    this.element.dataset.x = String(cell.x);
    this.element.dataset.z = String(cell.z);

    let title = '';
    let body = '';
    const state = `<p class="tower-panel__desc" data-tip="${HELP.mana}">:mana: Mana : +${num(run.manaProduction)}/s produits, −${num(run.manaDemand)}/s consommés par les tours magiques · efficacité ${pct(run.manaEfficiency)}</p>`;
    const extractorBody = () =>
      `<p class="tower-panel__desc">:mana: Extracteur en activité : +${num(run.extractorMana(cell.x, cell.z))} mana par seconde de vague.</p>${
        run.isOnManaSource(cell.x, cell.z)
          ? ''
          : `<p class="tower-panel__hint">Hors d’une source de mana : produit ${pct(EXTRACTOR.offSourceMult)} du mana normal.</p>`
      }${state}`;
    if (mine && cell.feature !== 'goldVein') {
      title = ':pickaxe: Mine d’or';
      body = mineBody(run, mine);
    } else if (extractor && cell.feature !== 'manaSource') {
      title = ':mana: Extracteur';
      body = extractorBody();
    } else if (cell.feature) {
      const f = FEATURES[cell.feature];
      title = `${f.icon} ${f.name}`;
      if (cell.feature === 'goldVein' && mine) {
        body = mineBody(run, mine);
      } else if (cell.feature === 'goldVein') {
        body = `<p class="tower-panel__desc">${f.description} (+${MINE.goldPerWave} :coin: par vague, jusqu’à +${mineIncome(MINE_MAX_LEVEL)} au niveau ${MINE_MAX_LEVEL})</p>
          <button type="button" class="btn btn--upgrade ${run.gold < MINE.cost ? 'is-disabled' : ''}"
            data-action="mine">:pickaxe: Construire une Mine · :coin: ${MINE.cost}</button>`;
      } else if (cell.feature === 'manaSource') {
        body = extractor
          ? extractorBody()
          : `<p class="tower-panel__desc">${f.description} (+${num(EXTRACTOR.manaPerSecond)} mana/s)</p>${state}
          <button type="button" class="btn btn--upgrade ${run.gold < EXTRACTOR.cost ? 'is-disabled' : ''}"
            data-action="extractor">:mana: Construire un Extracteur · :coin: ${EXTRACTOR.cost}</button>`;
      } else {
        body = `<p class="tower-panel__desc">${f.description}</p>`;
        if (cell.feature === 'ruins') {
          body = ruinsOpen
            ? `<p class="tower-panel__desc">Un coffre scellé dort dans ces ruines. Il ne s’ouvre qu’une fois.</p>
               <button type="button" class="btn btn--upgrade" data-action="ruins">:key: Ouvrir le coffre</button>`
            : `<p class="tower-panel__desc">Le coffre de ces ruines a déjà été pillé.</p>`;
        }
      }
    } else if (cell.decor) {
      const def = DECOR[cell.decor];
      title = def.name;
      const cost = def.clearCost;
      const info = def.description
        ? def.description
        : def.blocking
          ? 'On ne peut pas retirer cet élément.'
          : 'Simple décor : on peut construire dessus.';
      body =
        cost === undefined
          ? `<p class="tower-panel__desc">${info}</p>`
          : `<p class="tower-panel__desc">Libère la case pour y construire une tour.</p>
             <button type="button" class="btn btn--upgrade ${run.gold < cost ? 'is-disabled' : ''}"
               data-action="clear">:axe: Abattre · :coin: ${cost}</button>`;
    }
    this.element.innerHTML = `
      <div class="tower-panel__head">
        <div class="tower-panel__name">${title}</div>
        <button type="button" class="tower-panel__close" data-action="close" title="Fermer (Échap)">✕</button>
      </div>
      ${body}`;
  }
}
