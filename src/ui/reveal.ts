import type { TileMeta } from '../core/map/worldMap';
import { FEATURES, RARITIES, type ExpansionType } from '../data/tiles';
import { TILE_TYPE_INFO } from './expansionPanel';

/** Flip-card animation revealing what a Mystery tile really was. */
export class MysteryReveal {
  private readonly element: HTMLDivElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'reveal';
    this.element.hidden = true;
    this.element.addEventListener('click', () => this.hide());
    parent.appendChild(this.element);
  }

  show(type: ExpansionType, meta: TileMeta): void {
    const rarity = RARITIES[meta.rarity];
    const features = meta.features
      .map((f) => `${FEATURES[f].icon} ${FEATURES[f].name}`)
      .join(' · ');
    this.element.innerHTML = `
      <div class="reveal__card">
        <div class="reveal__face reveal__back">?</div>
        <div class="reveal__face reveal__front ${meta.cursed ? 'is-cursed' : ''}" style="--rarity:${rarity.color}">
          <span class="reveal__label">Tuile Mystère révélée</span>
          <span class="reveal__rarity">${rarity.name}</span>
          <span class="reveal__name">${TILE_TYPE_INFO[type].name}</span>
          ${features ? `<span class="reveal__features">${features}</span>` : ''}
          ${meta.cursed ? '<span class="reveal__curse">:skull: Maudite ! +50 % d’ennemis, or ×2</span>' : ''}
        </div>
      </div>`;
    this.element.hidden = false;
    this.timer = 3.2;
  }

  update(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) this.hide();
  }

  hide(): void {
    this.element.hidden = true;
    this.timer = 0;
  }
}
