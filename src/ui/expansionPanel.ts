import { pressGuard } from './pressGuard';
import type { TileOffer } from '../core/map/tileDeck';
import { parseTemplate } from '../core/map/tile';
import { TEMPLATES_BY_TYPE } from '../core/map/tileTemplates';
import type { Run } from '../core/runState';
import { FEATURES, RARITIES, type ExpansionType } from '../data/tiles';
import { markEntering } from './fx';

export const TILE_TYPE_INFO: Record<ExpansionType, { name: string; hint: string }> = {
  straight: { name: 'Ligne droite', hint: 'Allonge le chemin.' },
  turn: { name: 'Virage', hint: 'Allonge le chemin et change de direction.' },
  serpent: { name: 'Serpent', hint: 'Chemin très sinueux : plus de temps pour tirer.' },
  fork: { name: 'Fourche', hint: '+1 portail : plus dur, mais plus d’espace.' },
  crossroads: { name: 'Carrefour', hint: '+2 portails. Très risqué !' },
};

/** Draws a small top-down picture of the tile type (first template, entry at the bottom). */
function drawMiniature(canvas: HTMLCanvasElement, offer: TileOffer): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  if (offer.mystery) {
    ctx.fillStyle = '#4a2a6a';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e8d8ff';
    ctx.font = `bold ${size * 0.6}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', size / 2, size / 2 + 2);
    return;
  }
  const template = TEMPLATES_BY_TYPE[offer.type][0];
  if (!template) return;
  const layout = parseTemplate(template);
  const cell = size / 7;
  for (const c of layout.cells) {
    ctx.fillStyle = c.kind === 'terrain' ? (offer.cursed ? '#5d6e4a' : '#6dbb4f') : '#e0c88a';
    ctx.fillRect(c.x * cell, c.z * cell, cell - 0.5, cell - 0.5);
  }
  if (offer.cursed) {
    ctx.fillStyle = 'rgba(140, 50, 200, 0.35)';
    ctx.fillRect(0, 0, size, size);
  }
}

/**
 * Bottom panel during an expansion: 3 tile cards, reroll button, and the placement hint
 * once a card is picked.
 */
export class ExpansionPanel {
  readonly element: HTMLDivElement;
  private renderedKey = '';
  private readonly isPressed: () => boolean;
  /** Rerolls count and selection last rendered: a change deals the cards again. */
  private dealtKey = '';

  constructor(
    parent: HTMLElement,
    private readonly cb: { onPick(index: number): void; onReroll(): void; onBack(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'expansion';
    this.isPressed = pressGuard(this.element);
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!el || el.classList.contains('is-disabled')) return;
      if (el.dataset.action === 'pick') this.cb.onPick(Number(el.dataset.index));
      if (el.dataset.action === 'reroll') this.cb.onReroll();
      if (el.dataset.action === 'back') this.cb.onBack();
    });
    parent.appendChild(this.element);
  }

  /** `selected` = offer being placed (or null while choosing). */
  update(run: Run | null, selected: number | null, layoutCount: number): void {
    const choice = run?.tileChoice;
    if (!run || !choice || run.isOver) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    const dealKey = `${choice.rerolls}|${selected}`;
    if (this.element.hidden || dealKey !== this.dealtKey) markEntering(this.element);
    this.dealtKey = dealKey;
    this.element.hidden = false;
    const key = `${choice.rerolls}|${selected}|${run.gold}|${layoutCount}|${choice.offers.length}`;
    if (key === this.renderedKey || this.isPressed()) return;
    this.renderedKey = key;

    const price = run.rerollPrice;
    if (selected !== null) {
      const offer = choice.offers[selected];
      const name = offer?.mystery
        ? 'Tuile Mystère'
        : TILE_TYPE_INFO[offer?.type ?? 'straight'].name;
      this.element.innerHTML = `
        <div class="expansion__hint">
          <span><b>${name}</b> : cliquez sur un emplacement doré pour la poser.<br />
          ${layoutCount > 1 && !offer?.mystery ? '<kbd>R</kbd> : changer d’orientation · ' : ''}
          <kbd>Échap</kbd> / clic droit : revenir aux tuiles</span>
          <button type="button" class="btn btn--small" data-action="back">↩ Retour</button>
        </div>`;
      return;
    }

    const cards = choice.offers
      .map((o, i) => {
        const rarity = RARITIES[o.rarity];
        const title = o.mystery ? 'Tuile Mystère' : TILE_TYPE_INFO[o.type].name;
        const hint = o.mystery
          ? 'Face cachée : révélée une fois posée. Plus de chances d’être Rare… ou Maudite.'
          : TILE_TYPE_INFO[o.type].hint;
        const features = o.mystery
          ? ''
          : o.features
              .map(
                (f) =>
                  `<li title="${FEATURES[f].description}">${FEATURES[f].icon} ${FEATURES[f].name}</li>`,
              )
              .join('');
        const curse =
          o.cursed && !o.mystery
            ? `<div class="tile-card__curse" title="Le portail de cette branche envoie +50 % d’ennemis, mais leur or est doublé.">:skull: Maudite : +50 % d’ennemis, or ×2</div>`
            : '';
        const border = o.mystery ? '#a070e0' : o.cursed ? '#9a3fd0' : rarity.color;
        return `
          <button type="button" class="tile-card ${o.cursed && !o.mystery ? 'is-cursed' : ''} ${o.mystery ? 'is-mystery' : ''}"
            style="--rarity:${border};--i:${i}" data-action="pick" data-index="${i}">
            <canvas class="tile-card__mini" width="70" height="70" data-index="${i}"></canvas>
            <span class="tile-card__rarity">${o.mystery ? '???' : rarity.name}</span>
            <span class="tile-card__name">${title}</span>
            <span class="tile-card__hint">${hint}</span>
            ${features ? `<ul class="tile-card__features">${features}</ul>` : ''}
            ${curse}
          </button>`;
      })
      .join('');

    this.element.innerHTML = `
      <div class="expansion__title">:map: Le territoire s’agrandit : choisissez une tuile</div>
      <div class="expansion__cards">${cards}</div>
      <button type="button" class="btn btn--small expansion__reroll ${run.gold < price ? 'is-disabled' : ''}"
        data-action="reroll" title="Le prix double à chaque relance">:dice: Relancer · :coin: ${price}</button>`;
    this.element.querySelectorAll<HTMLCanvasElement>('canvas[data-index]').forEach((canvas) => {
      const offer = choice.offers[Number(canvas.dataset.index)];
      if (offer) drawMiniature(canvas, offer);
    });
  }
}
