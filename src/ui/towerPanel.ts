import type { ForgeError, ForgePayment, Run, UpgradeError } from '../core/runState';
import { sellValue, upgradeBlock, upgradeCost, type PathIndex, type Tower } from '../core/towers';
import { MAP } from '../data/map';
import { TARGET_MODE_LABELS, TARGET_MODES, TOWERS, type TargetMode } from '../data/towers';

export interface TowerPanelCallbacks {
  onUpgrade(towerId: number, path: PathIndex): void;
  onForge(towerId: number, path: PathIndex, pay: ForgePayment): void;
  onEquipProtection(towerId: number): void;
  onSell(towerId: number): void;
  onTargetMode(towerId: number, mode: TargetMode): void;
  onClose(): void;
}

export const UPGRADE_ERRORS: Record<UpgradeError, string> = {
  gameOver: 'La partie est terminée',
  noTower: 'Tour introuvable',
  max: 'Niveau maximum atteint',
  locked: 'Une seule voie peut dépasser le niveau 1',
  gold: "Pas assez d'or",
};

export const FORGE_ERRORS: Record<ForgeError, string> = {
  gameOver: 'La partie est terminée',
  noTower: 'Tour introuvable',
  max: 'Niveau maximum atteint',
  locked: 'Une seule voie peut dépasser le niveau 1',
  gold: "Pas assez d'or",
  noToken: 'Aucun Jeton de forge',
};

/** Line break inside a title attribute (tooltip). */
const NL = '&#10;';

const pct = (n: number) => `${Math.round(n * 100)} %`;

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1).replace('.', ','));

/** Side panel for the selected tower: stats, two upgrade paths, targeting, sell. */
export class TowerPanel {
  readonly element: HTMLDivElement;
  private renderedKey = '';

  constructor(
    parent: HTMLElement,
    private readonly cb: TowerPanelCallbacks,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'tower-panel';
    this.element.hidden = true;
    // One delegated listener: the content is re-rendered often.
    this.element.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn || btn.classList.contains('is-disabled')) return;
      const id = Number(this.element.dataset.towerId);
      switch (btn.dataset.action) {
        case 'upgrade':
          this.cb.onUpgrade(id, Number(btn.dataset.path) as PathIndex);
          break;
        case 'forge':
          this.cb.onForge(id, Number(btn.dataset.path) as PathIndex, 'gold');
          break;
        case 'forge-token':
          this.cb.onForge(id, Number(btn.dataset.path) as PathIndex, 'token');
          break;
        case 'protect':
          this.cb.onEquipProtection(id);
          break;
        case 'sell':
          this.cb.onSell(id);
          break;
        case 'target':
          this.cb.onTargetMode(id, btn.dataset.mode as TargetMode);
          break;
        case 'close':
          this.cb.onClose();
          break;
      }
    });
    parent.appendChild(this.element);
  }

  /** Shows the panel for `tower` (or hides it). Cheap to call every frame. */
  update(run: Run | null, tower: Tower | undefined): void {
    if (!tower || !run) {
      this.element.hidden = true;
      this.renderedKey = '';
      return;
    }
    this.element.hidden = false;
    const key = [
      tower.id,
      tower.levels.join(','),
      tower.targetMode,
      tower.kills,
      run.gold,
      tower.pity,
      tower.starred,
      tower.protected,
      run.forgeTokens,
      run.protectionStones,
    ].join('|');
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    this.element.dataset.towerId = String(tower.id);
    this.element.innerHTML = this.render(run, tower);
  }

  /** Pity counter, altar bonus and protection stone. */
  private renderForgeInfo(run: Run, tower: Tower): string {
    const lines: string[] = [];
    if (tower.pity > 0) {
      lines.push(
        `<span title="Chaque échec ajoute +10 % à la prochaine forge de cette tour">🍀 Pitié : +${tower.pity * 10} %</span>`,
      );
    }
    if (run.isNearAltar(tower)) lines.push('<span>🔥 Autel de forge : +10 %</span>');
    let stone = '';
    if (tower.protected) {
      stone =
        '<span title="Le prochain échec de forge ne fera pas perdre de niveau">🛡️ Pierre de protection équipée</span>';
    } else if (run.protectionStones > 0) {
      stone = `<button type="button" class="chip" data-action="protect"
        title="Le prochain échec de forge ne fera pas perdre de niveau (la pierre se brise)">🛡️ Équiper une Pierre (${run.protectionStones})</button>`;
    }
    if (lines.length === 0 && !stone) return '';
    return `<div class="tower-panel__forge">${lines.join('')}${stone}</div>`;
  }

  private render(run: Run, tower: Tower): string {
    const def = TOWERS[tower.type];
    const s = run.statsOf(tower);
    const dmgType = s.damageType === 'magic' ? 'Magique' : 'Physique';
    const extras: string[] = [];
    if (s.splashRadius > 0) extras.push(`Zone ${fmt(s.splashRadius)} case`);
    if (s.chainTargets > 1) extras.push(`${s.chainTargets} cibles`);
    if (s.multiShot > 1) extras.push(`${s.multiShot} carreaux`);
    if (s.pierceExtra > 0) extras.push(`Traverse ${s.pierceExtra + 1} ennemis`);
    if (s.ignoreArmor) extras.push('Ignore l’armure');
    else if (s.armorPierce > 0) extras.push(`Perce ${s.armorPierce} d’armure`);
    if (s.burnDps > 0) extras.push(`Brûlure ${s.burnDps}/s`);
    if (s.stunChance > 0) extras.push(`Étourdit ${Math.round(s.stunChance * 100)} %`);

    const paths = def.paths
      .map((path, i) => {
        const p = i as PathIndex;
        const level = tower.levels[p];
        const pips = [0, 1, 2]
          .map((k) => `<span class="pip ${k < level ? 'pip--on' : ''} pip--${p}"></span>`)
          .join('');
        const block = upgradeBlock(tower, p);
        let action: string;
        if (block === 'max') {
          action = `<div class="path__done">Voie terminée</div>`;
        } else if (block === 'locked') {
          action = `<div class="path__locked">🔒 Verrouillée : l’autre voie a dépassé le niveau 1</div>`;
        } else {
          const next = path.levels[level];
          const cost = upgradeCost(tower.type, level + 1);
          const poor = run.gold < cost;
          const chance = run.forgeChanceFor(tower, p);
          const forgeCost = run.forgeCost(tower, p);
          const breakdown = chance.parts
            .map((part) => `${part.label} : +${pct(part.value)}`)
            .join(NL);
          const tip =
            `Réussite : ${pct(chance.total)} (dont 5 % de critique ★)${NL}${breakdown}${NL}` +
            'Échec : la tour perd 1 niveau dans cette voie.';
          action = `
            <div class="path__next"><b>${next?.name ?? ''}</b><span>${next?.description ?? ''}</span></div>
            <div class="path__buttons">
              <button type="button" class="btn btn--upgrade ${poor ? 'is-disabled' : ''}"
                data-action="upgrade" data-path="${p}" title="Prix plein, réussite garantie">Améliorer · 🪙 ${cost}</button>
              <button type="button" class="btn btn--forge ${run.gold < forgeCost ? 'is-disabled' : ''}"
                data-action="forge" data-path="${p}" title="${tip}">🎲 Forger · 🪙 ${forgeCost}
                <b class="forge-pct">${pct(chance.total)}</b></button>
              ${
                run.forgeTokens > 0
                  ? `<button type="button" class="btn btn--forge btn--token" data-action="forge-token"
                      data-path="${p}" title="Forger avec un Jeton de forge (au lieu de l’or)${NL}${tip}">🔨 Jeton</button>`
                  : ''
              }
            </div>`;
        }
        return `
          <div class="path path--${p}">
            <div class="path__head"><span class="path__name">${path.name}</span><span class="pips">${pips}</span></div>
            ${action}
          </div>`;
      })
      .join('');

    const modes = TARGET_MODES.map(
      (m) =>
        `<button type="button" class="chip ${tower.targetMode === m ? 'is-active' : ''}"
          data-action="target" data-mode="${m}">${TARGET_MODE_LABELS[m]}</button>`,
    ).join('');

    return `
      <div class="tower-panel__head">
        <div>
          <div class="tower-panel__name">${def.name}${tower.starred ? ' <span class="star" title="Forgée ★ : +15 % de dégâts">★</span>' : ''}</div>
          <div class="tower-panel__desc">${def.description}</div>
        </div>
        <button type="button" class="tower-panel__close" data-action="close" title="Fermer (Échap)">✕</button>
      </div>
      <dl class="tower-panel__stats">
        <div><dt>Dégâts</dt><dd>${fmt(s.damage)} <small>${dmgType}</small></dd></div>
        <div><dt>Cadence</dt><dd>${fmt(s.fireRate)} /s</dd></div>
        <div><dt>Portée</dt><dd>${s.globalRange ? 'Toute la carte' : `${fmt(s.range)} cases`}${tower.h > 0 && !s.globalRange ? ` <small>+${Math.round(tower.h * MAP.rangeBonusPerHeight * 100)} % hauteur</small>` : ''}</dd></div>
        <div><dt>Ennemis tués</dt><dd>${tower.kills}</dd></div>
      </dl>
      ${extras.length ? `<div class="tower-panel__extras">${extras.map((e) => `<span>${e}</span>`).join('')}</div>` : ''}
      ${paths}
      ${this.renderForgeInfo(run, tower)}
      <div class="tower-panel__section">Cible</div>
      <div class="chips">${modes}</div>
      <button type="button" class="btn btn--sell" data-action="sell">Vendre · +🪙 ${sellValue(tower)}</button>`;
  }
}
