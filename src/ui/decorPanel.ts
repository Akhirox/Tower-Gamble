import type { GridCell } from '../core/map/grid';
import type { ClearError, Run } from '../core/runState';
import { DECOR } from '../data/map';

export const CLEAR_ERRORS: Record<ClearError, string> = {
  gameOver: 'La partie est terminée',
  noDecor: 'Il n’y a rien à retirer ici',
  notClearable: 'Impossible de retirer cet élément',
  gold: "Pas assez d'or",
};

/** Small panel shown when the player clicks a decor element (a tree) to remove it. */
export class DecorPanel {
  readonly element: HTMLDivElement;
  private renderedKey = '';

  constructor(
    parent: HTMLElement,
    private readonly cb: { onClear(x: number, z: number): void; onClose(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'tower-panel decor-panel';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn || btn.classList.contains('is-disabled')) return;
      if (btn.dataset.action === 'close') this.cb.onClose();
      if (btn.dataset.action === 'clear') {
        this.cb.onClear(Number(this.element.dataset.x), Number(this.element.dataset.z));
      }
    });
    parent.appendChild(this.element);
  }

  update(run: Run | null, cell: GridCell | undefined): void {
    if (!run || !cell?.decor) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const def = DECOR[cell.decor];
    const key = `${cell.x},${cell.z}|${run.gold}`;
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    this.element.dataset.x = String(cell.x);
    this.element.dataset.z = String(cell.z);
    const cost = def.clearCost;
    const action =
      cost === undefined
        ? `<p class="tower-panel__desc">On ne peut pas retirer cet élément.</p>`
        : `<p class="tower-panel__desc">Libère la case pour y construire une tour.</p>
           <button type="button" class="btn btn--upgrade ${run.gold < cost ? 'is-disabled' : ''}"
             data-action="clear">🪓 Abattre · 🪙 ${cost}</button>`;
    this.element.innerHTML = `
      <div class="tower-panel__head">
        <div class="tower-panel__name">${def.name}</div>
        <button type="button" class="tower-panel__close" data-action="close" title="Fermer (Échap)">✕</button>
      </div>
      ${action}`;
  }
}
