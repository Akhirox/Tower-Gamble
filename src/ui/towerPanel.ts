import { BIOMES } from '../data/biomes';
import { HELP } from '../data/help';
import { pressGuard } from './pressGuard';
import { damageAfterArmor } from '../core/enemies';
import { statValue } from '../core/forge';
import { ENEMIES, type EnemyId } from '../data/enemies';
import type { ForgeError, ForgePayment, Run, UpgradeError } from '../core/runState';
import {
  isStarred,
  poisonDps,
  sellValue,
  upgradeBlock,
  type PathIndex,
  type Tower,
} from '../core/towers';
import {
  FORGE,
  FORGE_STAT_DEFS,
  FORGE_STATS,
  FORGE_TIERS,
  type ForgeStat,
  type ForgeTier,
} from '../data/forge';
import { MAP } from '../data/map';
import { manaUpkeep } from '../core/mana';
import {
  TARGET_MODE_LABELS,
  TARGET_MODES,
  TOWERS,
  UPGRADE_RULES,
  type TargetMode,
} from '../data/towers';

export interface TowerPanelCallbacks {
  onUpgrade(towerId: number, path: PathIndex): void;
  onRoll(towerId: number, stat: ForgeStat, pay: ForgePayment, useStone: boolean): void;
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
  pending: 'Décidez d’abord : garder ou jeter le roll en cours',
  gold: "Pas assez d'or",
  noToken: 'Aucun Jeton de forge',
  noStone: 'Aucune Pierre de fortune',
};

const pct = (n: number) => {
  const v = n * 100;
  return `${v < 1 && v > 0 ? v.toFixed(1).replace('.', ',') : Math.round(v)} %`;
};

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1).replace('.', ','));

/** "+16 %" for a stat bonus, "10 %" for the crit chance. */
export function statText(stat: ForgeStat, tier: ForgeTier | null): string {
  if (tier === null) return '—';
  const v = Math.round(statValue(stat, tier) * 100);
  return stat === 'crit' ? `${v} % crit.` : `+${v} %`;
}

/** Colored tier badge. */
export function tierBadge(tier: ForgeTier | null): string {
  if (tier === null) return '<span class="tier tier--empty">Vide</span>';
  const t = FORGE_TIERS[tier];
  return `<span class="tier" style="--tier:${t?.color}">${t?.name}</span>`;
}

/** Side panel for the selected tower: stats, upgrade paths, forge, targeting, sell. */
/** The armored enemies of the biome (tank and boss included), lightest armor first. */
function armoredEnemies(run: Run): EnemyId[] {
  const biome = BIOMES[run.biome];
  const ids = [...new Set([...biome.enemies, ...Object.values(biome.bosses)])];
  return ids
    .filter((id) => ENEMIES[id].armor > 0)
    .sort((a, b) => ENEMIES[a].armor - ENEMIES[b].armor);
}

export class TowerPanel {
  readonly element: HTMLDivElement;
  private renderedKey = '';
  private readonly isPressed: () => boolean;
  /** "Use a fortune stone on the next roll" toggle. */
  private useStone = false;

  constructor(
    parent: HTMLElement,
    private readonly cb: TowerPanelCallbacks,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'tower-panel';
    this.isPressed = pressGuard(this.element);
    this.element.hidden = true;
    // One delegated listener: the content is re-rendered often.
    this.element.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn || btn.classList.contains('is-disabled')) return;
      const id = Number(this.element.dataset.towerId);
      const stat = btn.dataset.stat as ForgeStat;
      switch (btn.dataset.action) {
        case 'upgrade':
          this.cb.onUpgrade(id, Number(btn.dataset.path) as PathIndex);
          break;
        case 'roll':
          this.cb.onRoll(id, stat, 'gold', this.useStone);
          this.useStone = false;
          break;
        case 'roll-token':
          this.cb.onRoll(id, stat, 'token', this.useStone);
          this.useStone = false;
          break;
        case 'stone':
          this.useStone = !this.useStone;
          this.renderedKey = '';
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
      this.useStone = false;
      return;
    }
    this.element.hidden = false;
    if (run.fortuneStones === 0) this.useStone = false;
    const key = JSON.stringify([
      tower.id,
      tower.levels,
      tower.targetMode,
      tower.kills,
      run.gold,
      tower.forge,
      tower.forgePity,
      run.forgeTokens,
      run.fortuneStones,
      this.useStone,
      run.relics.length,
      run.phase,
      Math.round(run.manaEfficiency * 100),
      run.manaProduction,
      tower.rally,
      run.soldiersOf(tower.id).map((x) => [Math.ceil(x.hp), x.alive]),
    ]);
    if (key === this.renderedKey || this.isPressed()) return;
    this.renderedKey = key;
    this.element.dataset.towerId = String(tower.id);
    this.element.innerHTML = this.render(run, tower);
  }

  /** The 4 bonus slots, their roll buttons, and the odds of the next roll. */
  private renderForge(run: Run, tower: Tower): string {
    const odds = run.forgeOdds(tower, this.useStone);
    const luck = run.forgeLuck(tower);
    const slots = FORGE_STATS.map((stat) => {
      const def = FORGE_STAT_DEFS[stat];
      const slot = tower.forge[stat];
      const cost = run.forgeRollCost(tower, stat);
      const token =
        run.forgeTokens > 0
          ? `<button type="button" class="chip chip--token" data-action="roll-token" data-stat="${stat}"
              title="Roll gratuit avec un Jeton de forge">:hammer:</button>`
          : '';
      return `
        <div class="forge-slot">
          <span class="forge-slot__name">${def.icon} ${def.name}</span>
          ${tierBadge(slot.tier)}
          <span class="forge-slot__value">${statText(stat, slot.tier)}</span>
          <span class="forge-slot__actions">
            <button type="button" class="btn btn--forge ${run.gold < cost ? 'is-disabled' : ''}"
              data-action="roll" data-stat="${stat}" title="Roll ${def.name} (${slot.rolls} roll${slot.rolls > 1 ? 's' : ''} déjà)">:dice: ${cost}</button>
            ${token}
          </span>
        </div>`;
    }).join('');

    const oddsRow = FORGE_TIERS.map(
      (t, i) =>
        `<span class="forge-odds__cell ${odds[i] === 0 ? 'is-zero' : ''}" style="--tier:${t.color}" title="${t.name}">${pct(odds[i] ?? 0)}</span>`,
    ).join('');

    const info: string[] = [];
    if (luck.total > 0) info.push(`:clover: Chance +${luck.total} (${luck.sources.join(', ')})`);
    info.push(
      tower.forgePity >= FORGE.pityAfter
        ? `<span data-tip="${HELP.forgePity}">:sparkle: Pitié : prochain roll au moins Rare</span>`
        : `<span data-tip="${HELP.forgePity}">Pitié : ${tower.forgePity} / ${FORGE.pityAfter}</span>`,
    );
    const stone =
      run.fortuneStones > 0
        ? `<button type="button" class="chip ${this.useStone ? 'is-active' : ''}" data-action="stone"
            title="Le prochain roll de cette tour sera au moins Rare">:gem: Pierre de fortune (${run.fortuneStones})${this.useStone ? ' : activée' : ''}</button>`
        : '';

    return `
      <div class="tower-panel__section">:dice: Forge · le meilleur palier est gardé <span class="help-tip" data-tip="${HELP.forge}">?</span></div>
      <div class="forge-slots">${slots}</div>
      <div class="forge-odds" data-tip="${HELP.forgeOdds}">${oddsRow}</div>
      <div class="tower-panel__forge"><span>${info.join('</span><span>')}</span>${stone}</div>`;
  }

  /** Mana line of a magic tower: its upkeep and the shared efficiency. */
  private renderMana(run: Run, tower: Tower): string {
    const upkeep = manaUpkeep(tower.type);
    if (upkeep <= 0) return '';
    const eff = run.manaEfficiency;
    const when = run.phase === 'wave' ? '' : ' (prévision en vague)';
    const state = eff < 1 ? ' · manque de mana : cadence réduite d’autant' : '';
    const perSecond = String(upkeep).replace('.', ',');
    return `<div class="tower-panel__mana ${eff < 1 ? 'is-starved' : ''}" data-tip="${HELP.mana}">:mana: Tour magique : ${perSecond} mana/s · efficacité ${pct(eff)}${when}${state}</div>`;
  }

  /** Barracks: its soldiers (health, or fallen for good) and how to move the rally point. */
  private renderSoldiers(run: Run, tower: Tower): string {
    const soldiers = run.soldiersOf(tower.id);
    const alive = soldiers.filter((x) => x.alive).length;
    const list = soldiers
      .map((x) =>
        x.alive
          ? `<span class="soldier-chip" style="--hp:${Math.round((x.hp / x.maxHp) * 100)}%">:pawn: ${Math.ceil(x.hp)}</span>`
          : `<span class="soldier-chip is-dead">:skull: Tombé</span>`,
      )
      .join('');
    return `
      <div class="tower-panel__section">:swords: Soldats : ${alive} / ${soldiers.length} debout</div>
      <div class="soldier-list">${list}</div>
      ${
        alive === 0
          ? '<div class="tower-panel__hint is-warning">Caserne vide : tous ses soldats sont tombés, elle ne sert plus à rien. Vous pouvez la vendre.</div>'
          : '<div class="tower-panel__hint">Les soldats tombés ne reviennent pas ; les blessés guérissent entre les vagues. Cliquez sur une case de chemin dans la portée pour déplacer le drapeau de ralliement.</div>'
      }`;
  }

  private render(run: Run, tower: Tower): string {
    const def = TOWERS[tower.type];
    const s = run.statsOf(tower);
    const aura = s.attack === 'aura';
    const melee = s.attack === 'melee';
    const dmgType = aura ? 'Poison' : s.damageType === 'magic' ? 'Magique' : 'Physique';
    const extras: string[] = [];
    if (s.splashRadius > 0) extras.push(`Zone ${fmt(s.splashRadius)} case`);
    if (s.lobSeconds > 0) extras.push(`Tir en cloche (${fmt(s.lobSeconds)} s de vol)`);
    if (s.fireFieldDps > 0) {
      extras.push(
        `:fire: Cercle de feu ${fmt(s.fireFieldDps)}/s pendant ${fmt(s.fireFieldSeconds)} s`,
      );
    }
    if (s.chainTargets > 1) extras.push(`${s.chainTargets} cibles`);
    if (s.multiShot > 1) extras.push(`${s.multiShot} carreaux`);
    if (s.pierceExtra > 0) extras.push(`Traverse ${s.pierceExtra + 1} ennemis`);
    if (s.ignoreArmor) extras.push('Ignore l’armure');
    else if (s.armorPierce > 0) extras.push(`Perce ${s.armorPierce} d’armure`);
    if (s.burnDps > 0) {
      extras.push(`:fire: Brûlure ${fmt(s.burnDps)}/s pendant ${fmt(s.burnDuration)} s`);
    }
    if (s.slow > 0) {
      extras.push(`:snow: Ralentit de ${pct(s.slow)} pendant ${fmt(s.slowDuration)} s`);
    }
    if (s.freezeChance > 0) {
      extras.push(
        `:snow: ${pct(s.freezeChance)} de chances de geler net (${fmt(UPGRADE_RULES.freezeDuration)} s)`,
      );
    }
    if (s.stunChance > 0) {
      extras.push(
        `:bolt: ${pct(s.stunChance)} de chances d’étourdir (${fmt(UPGRADE_RULES.stunDuration)} s)`,
      );
    }
    if (s.armorShred > 0) {
      extras.push(`:shield: −${s.armorShred} d’armure (${UPGRADE_RULES.armorShredDuration} s)`);
    }
    if (aura) {
      extras.push(`:poison: ${fmt(poisonDps(s))} dégâts/s à tous les ennemis du nuage`);
      if (s.healReduction > 0) extras.push(`Soins reçus −${pct(s.healReduction)}`);
    }
    if (melee) {
      extras.push(
        `:shield: Soldats : ${fmt(s.soldierHp)} PV, armure ${fmt(s.soldierArmor)}, ne reviennent pas une fois tombés`,
      );
      extras.push(
        'Chaque soldat bloque un ennemi · les boss se libèrent, le Bélier ne s’arrête pas',
      );
    }
    if (s.critChance > 0) {
      extras.push(
        aura
          ? `Critique ${Math.round(s.critChance * 100)} % (compté en moyenne)`
          : `Critique ${Math.round(s.critChance * 100)} % (×2)`,
      );
    }
    if (s.freezeChance > 0 || s.stunChance > 0) {
      extras.push(
        `Ni boss ni ennemi déjà étourdi ou gelé il y a moins de ${fmt(UPGRADE_RULES.stunImmunity)} s`,
      );
    }
    const vsArmor = armoredEnemies(run)
      .map((id) => {
        const dmg = damageAfterArmor(
          s.damage,
          s.damageType,
          ENEMIES[id].armor,
          s.armorPierce,
          s.ignoreArmor,
        );
        return `${ENEMIES[id].name.split(' ')[0]} (:shield:${ENEMIES[id].armor}) : <b>${fmt(dmg)}</b>`;
      })
      .join(' · ');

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
          action = `<div class="path__locked">:lock: Verrouillée : l’autre voie a dépassé le niveau 1</div>`;
        } else {
          const next = path.levels[level];
          const cost = run.upgradePrice(tower, p);
          action = `
            <div class="path__next"><b>${next?.name ?? ''}</b><span>${next?.description ?? ''}</span></div>
            <button type="button" class="btn btn--upgrade ${run.gold < cost ? 'is-disabled' : ''}"
              data-action="upgrade" data-path="${p}">Améliorer · :coin: ${cost}</button>`;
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

    const star = isStarred(tower)
      ? ' <span class="star" title="Forgée ★ : un bonus Légendaire">★</span>'
      : '';
    return `
      <div class="tower-panel__head">
        <div>
          <div class="tower-panel__name">${def.name}${star}</div>
          <div class="tower-panel__desc">${def.description}</div>
        </div>
        <button type="button" class="tower-panel__close" data-action="close" title="Fermer (Échap)">✕</button>
      </div>
      <dl class="tower-panel__stats">
        ${
          aura
            ? `<div><dt>Dégâts/s</dt><dd>${fmt(poisonDps(s))} <small>${dmgType}</small></dd></div>
        <div><dt>Soins reçus</dt><dd>−${pct(s.healReduction)}</dd></div>`
            : `<div><dt>Dégâts</dt><dd>${fmt(s.damage)} <small>${dmgType}</small></dd></div>
        <div><dt>${melee ? 'Coups' : 'Cadence'}</dt><dd>${fmt(s.fireRate)} /s</dd></div>`
        }
        <div><dt>${melee ? 'Ralliement' : 'Portée'}</dt><dd>${s.globalRange ? 'Toute la carte' : `${fmt(s.range)} cases`}${tower.h > 0 && !s.globalRange ? ` <small>+${Math.round(tower.h * MAP.rangeBonusPerHeight * 100)} % hauteur</small>` : ''}</dd></div>
        <div><dt>Ennemis tués</dt><dd>${tower.kills}</dd></div>
      </dl>
      ${this.renderMana(run, tower)}
      ${melee ? this.renderSoldiers(run, tower) : ''}
      ${aura ? '' : `<div class="tower-panel__vs" title="Dégâts réels par coup après l’armure (hors critique). La magie ignore l’armure.">Par coup contre ${vsArmor}</div>`}
      ${extras.length ? `<div class="tower-panel__extras">${extras.map((e) => `<span>${e}</span>`).join('')}</div>` : ''}
      ${paths}
      ${this.renderForge(run, tower)}
      ${
        aura || melee
          ? ''
          : `<div class="tower-panel__section">Cible</div>
      <div class="chips">${modes}</div>`
      }
      <button type="button" class="btn btn--sell" data-action="sell">Vendre · +:coin: ${sellValue(tower)}</button>`;
  }
}
