import {
  TOWERS,
  UPGRADE_RULES,
  type AttackKind,
  type TargetMode,
  type TowerId,
} from '../data/towers';
import { FORGE, type ForgeStat } from '../data/forge';
import { MAP } from '../data/map';
import type { DamageType } from '../data/enemies';
import type { TowerBonus } from './cards';
import { emptyForgeSlots, forgeBonuses, type ForgeSlots } from './forge';
import { remainingDistance, type Enemy } from './enemies';

export type PathIndex = 0 | 1;

export interface Tower {
  readonly id: number;
  readonly type: TowerId;
  readonly x: number;
  readonly z: number;
  /** Seconds until the tower can fire again. */
  cooldown: number;
  /** Last point the tower aimed at (grid coordinates), for the render. */
  aimX: number;
  aimZ: number;
  kills: number;
  /** Total gold invested (price + upgrades), for selling. */
  invested: number;
  /** Upgrade level of path A and path B (0..3). */
  levels: [number, number];
  targetMode: TargetMode;
  /** Height level of the cell the tower stands on (range bonus). */
  readonly h: number;
  /** The 4 forge bonus slots (damage, fire rate, crit, range). */
  forge: ForgeSlots;
  /** Forge rolls in a row without Rare or better (pity). */
  forgePity: number;
}

/** Final stats of a tower once its upgrades are applied. */
export interface TowerStats {
  readonly damage: number;
  readonly fireRate: number;
  readonly range: number;
  readonly damageType: DamageType;
  readonly attack: AttackKind;
  readonly projectileSpeed: number;
  readonly splashRadius: number;
  readonly armorPierce: number;
  readonly ignoreArmor: boolean;
  readonly pierceExtra: number;
  readonly multiShot: number;
  readonly burnDps: number;
  readonly chainTargets: number;
  readonly chainFalloff: number;
  readonly chainRange: number;
  readonly stunChance: number;
  readonly globalRange: boolean;
  /** Chance (0..1) that a hit deals FORGE.critMultiplier times the damage. */
  readonly critChance: number;
}

export function createTower(id: number, type: TowerId, x: number, z: number, h = 0): Tower {
  return {
    id,
    type,
    x,
    z,
    cooldown: 0,
    aimX: x,
    aimZ: z - 1,
    kills: 0,
    invested: TOWERS[type].cost,
    levels: [0, 0],
    h,
    forge: emptyForgeSlots(),
    forgePity: 0,
    targetMode: 'first',
  };
}

/** Stats with upgrades applied. `h` = height level of the tower cell (+range per level). */
export function computeStats(
  type: TowerId,
  levels: readonly [number, number],
  h = 0,
  bonus?: TowerBonus,
  forge?: Readonly<Record<ForgeStat, number>>,
): TowerStats {
  const def = TOWERS[type];
  let damage = def.damage;
  let fireRateMult = 1;
  let range = def.range;
  let splashRadius = def.splashRadius ?? 0;
  let armorPierce = 0;
  let ignoreArmor = false;
  let pierceExtra = 0;
  let multiShot = 1;
  let burnDps = 0;
  let chainTargets = def.chainTargets ?? 1;
  let stunChance = 0;
  let globalRange = false;
  def.paths.forEach((path, i) => {
    const level = levels[i] ?? 0;
    if (level <= 0) return;
    const m = path.levels[level - 1]?.mods;
    if (!m) return;
    damage += m.damage ?? 0;
    fireRateMult *= m.fireRateMult ?? 1;
    range += m.range ?? 0;
    splashRadius += m.splashRadius ?? 0;
    armorPierce = Math.max(armorPierce, m.armorPierce ?? 0);
    ignoreArmor ||= m.ignoreArmor ?? false;
    pierceExtra = Math.max(pierceExtra, m.pierceExtra ?? 0);
    multiShot = Math.max(multiShot, m.multiShot ?? 1);
    burnDps = Math.max(burnDps, m.burnDps ?? 0);
    chainTargets = Math.max(chainTargets, m.chainTargets ?? 0);
    stunChance = Math.max(stunChance, m.stunChance ?? 0);
    globalRange ||= m.globalRange ?? false;
  });
  return {
    damage: damage * (bonus?.damageMult ?? 1) * (1 + (forge?.damage ?? 0)),
    fireRate:
      def.fireRate * fireRateMult * (bonus?.fireRateMult ?? 1) * (1 + (forge?.fireRate ?? 0)),
    range:
      range *
      (1 + MAP.rangeBonusPerHeight * h) *
      (bonus?.rangeMult ?? 1) *
      (1 + (forge?.range ?? 0)),
    critChance: forge?.crit ?? 0,

    damageType: def.damageType,
    attack: def.attack,
    projectileSpeed: def.projectileSpeed,
    splashRadius,
    armorPierce,
    ignoreArmor,
    pierceExtra,
    multiShot,
    burnDps,
    chainTargets:
      def.attack === 'lightning' ? chainTargets + (bonus?.extraChain ?? 0) : chainTargets,
    chainFalloff: def.chainFalloff ?? 0,
    chainRange: def.chainRange ?? 0,
    stunChance,
    globalRange,
  };
}

export function towerStats(tower: Tower, bonus?: TowerBonus): TowerStats {
  return computeStats(tower.type, tower.levels, tower.h, bonus, forgeBonuses(tower.forge));
}

/** "Forgée ★": at least one forge slot reached the legendary tier. */
export function isStarred(tower: Tower): boolean {
  return Object.values(tower.forge).some((slot) => slot.tier === FORGE.starTier);
}

/** Price of the next level on a path (level = the level being bought, 1..3). */
export function upgradeCost(type: TowerId, level: number): number {
  const factor = UPGRADE_RULES.costFactors[level - 1];
  if (factor === undefined) return Infinity;
  return Math.round(TOWERS[type].cost * factor);
}

export type UpgradeBlock = 'max' | 'locked';

/**
 * Why a path can't be upgraded, or null if it can.
 * Rule: only one path may go above level 1.
 */
export function upgradeBlock(tower: Tower, path: PathIndex): UpgradeBlock | null {
  const next = tower.levels[path] + 1;
  if (next > UPGRADE_RULES.maxLevel) return 'max';
  const other = tower.levels[path === 0 ? 1 : 0];
  if (next > UPGRADE_RULES.secondaryMaxLevel && other > UPGRADE_RULES.secondaryMaxLevel) {
    return 'locked';
  }
  return null;
}

export function sellValue(tower: Tower): number {
  return Math.floor(tower.invested * UPGRADE_RULES.sellRefund);
}

export function inRange(tower: Tower, enemy: Enemy, stats: TowerStats): boolean {
  if (stats.globalRange) return true;
  const dx = enemy.x - tower.x;
  const dz = enemy.z - tower.z;
  return dx * dx + dz * dz <= stats.range * stats.range;
}

/** Score where SMALLER is better, according to the targeting mode. */
function targetScore(tower: Tower, e: Enemy): number {
  switch (tower.targetMode) {
    case 'first':
      return remainingDistance(e);
    case 'last':
      return -remainingDistance(e);
    case 'strong':
      // Highest HP first; ties go to the one closest to the castle.
      return -e.hp * 1000 + remainingDistance(e);
    case 'close':
      return (e.x - tower.x) ** 2 + (e.z - tower.z) ** 2;
  }
}

/** Up to `count` living enemies in range, best first according to the target mode. */
export function selectTargets(
  tower: Tower,
  stats: TowerStats,
  enemies: readonly Enemy[],
  count = 1,
): Enemy[] {
  const candidates = enemies.filter((e) => e.alive && inRange(tower, e, stats));
  candidates.sort((a, b) => targetScore(tower, a) - targetScore(tower, b) || a.id - b.id);
  return candidates.slice(0, count);
}
