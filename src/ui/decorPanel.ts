import { pressGuard } from './pressGuard';
import type { GridCell } from '../core/map/grid';
import type { ClearError, MineError, Run } from '../core/runState';
import { DECOR } from '../data/map';
import { FEATURES, MINE } from '../data/tiles';

export const CLEAR_ERRORS: Record<ClearError, string> = {
  gameOver: 'La partie est terminée',
  noDecor: 'Il n’y a rien à retirer ici',
  notClearable: 'Impossible de retirer cet élément',
  gold: "Pas assez d'or",
};

export const MINE_ERRORS: Record<MineError, string> = {
  gameOver: 'La partie est terminée',
  noVein: 'Il faut un filon d’or',
  built: 'Une mine est déjà construite ici',
  gold: "Pas assez d'or",
};

/** True if clicking this cell should open the panel (decor or special feature). */
export function hasCellInfo(cell: GridCell | undefined): boolean {
  return !!cell && (cell.decor !== undefined || cell.feature !== undefined);
}

/**
 * Small panel for a clicked cell: cut a tree, build a mine on a gold vein, or read what
 * a forge altar / ruins / promontory does.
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
      if (btn.dataset.action === 'close') this.cb.onClose();
      if (btn.dataset.action === 'clear') this.cb.onClear(x, z);
      if (btn.dataset.action === 'mine') this.cb.onBuildMine(x, z);
      if (btn.dataset.action === 'ruins') this.cb.onOpenRuins(x, z);
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null, cell: GridCell | undefined): void {
    if (!run || !hasCellInfo(cell) || !cell) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const mine = run.hasMine(cell.x, cell.z);
    const ruinsOpen = cell.feature === 'ruins' && run.canOpenRuins(cell.x, cell.z);
    const key = `${cell.x},${cell.z}|${run.gold}|${cell.decor}|${cell.feature}|${mine}|${ruinsOpen}`;
    if (key === this.renderedKey || this.isPressed()) return;
    this.renderedKey = key;
    this.element.dataset.x = String(cell.x);
    this.element.dataset.z = String(cell.z);

    let title = '';
    let body = '';
    if (cell.feature) {
      const f = FEATURES[cell.feature];
      title = `${f.icon} ${f.name}`;
      if (cell.feature === 'goldVein' && mine) {
        body = `<p class="tower-panel__desc">:pickaxe: Mine en activité : +${MINE.goldPerWave} :coin: à la fin de chaque vague.</p>`;
      } else if (cell.feature === 'goldVein') {
        body = `<p class="tower-panel__desc">${f.description} (+${MINE.goldPerWave} :coin: par vague)</p>
          <button type="button" class="btn btn--upgrade ${run.gold < MINE.cost ? 'is-disabled' : ''}"
            data-action="mine">:pickaxe: Construire une Mine · :coin: ${MINE.cost}</button>`;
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
