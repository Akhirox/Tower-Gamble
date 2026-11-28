/**
 * Soldiers of the Barracks (Phase 14): rules in data/soldiers.ts. Pure logic.
 *
 * A barracks keeps its soldiers on its rally point (a path cell within its range). A soldier
 * picks an enemy inside its zone (on a route through the rally point, at most SOLDIERS.leash
 * cells before it along the path, or just past it), walks to it and fights it in melee. In
 * contact it BLOCKS the enemy (Enemy.blockedBy): the enemy stops and hits back. One soldier
 * blocks one enemy; when every enemy in the zone is taken, a free soldier helps a comrade
 * (hits without blocking). The Run owns the arrays and calls {@link updateSoldiers} each tick.
 */
import { ENEMIES, ENEMY_RULES } from '../data/enemies';
import { SOLDIERS } from '../data/soldiers';
import { canBeBlocked, type Enemy } from './enemies';
import { cellKey, type GridCell, type GridPoint } from './map/grid';
import type { Tower, TowerStats } from './towers';

export interface Soldier {
  /** Stable id: derived from the barracks id and the soldier's slot ({@link soldierId}). */
  readonly id: number;
  readonly towerId: number;
  /** Index of its standing spot around the rally point (SOLDIERS.posts). */
  readonly slot: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  /** Position in grid coordinates (floats). prev* = position at the previous tick. */
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  /** Seconds before a dead soldier comes back at the barracks. */
  respawnLeft: number;
  /** Enemy it walks to or fights (0 = none). */
  targetId: number;
  /** Seconds until its next sword hit. */
  cooldown: number;
  /** Seconds left of the current sword swing (render). */
  swingLeft: number;
  /** Point it looks at (render). */
  aimX: number;
  aimZ: number;
}

/** What the soldiers need from the run (the Run implements it). */
export interface SoldierWorld {
  readonly towers: readonly Tower[];
  readonly enemies: readonly Enemy[];
  /** Current wave number (enemy melee grows with it). */
  readonly wave: number;
  /** False between two waves: the dead come back at once, everyone is healed. */
  readonly inWave: boolean;
  statsOf(tower: Tower): TowerStats;
  /** A soldier's sword hit (the Run applies armor, crit, kill credit to the barracks). */
  strike(soldier: Soldier, enemy: Enemy, tower: Tower, stats: TowerStats): void;
  soldierSpawned(soldier: Soldier): void;
  soldierDied(soldier: Soldier): void;
  /** A boss held too long broke free from a soldier. */
  enemyBrokeFree(enemy: Enemy): void;
}

/** Room for each barracks' soldier ids (more than SOLDIERS.posts can ever hold). */
const ID_STRIDE = 16;

export function soldierId(towerId: number, slot: number): number {
  return towerId * ID_STRIDE + slot + 1;
}

/** Most soldiers one barracks can have (one per standing spot). */
export function maxSoldiers(): number {
  return SOLDIERS.posts.length;
}

/** Standing spot of a soldier around its rally point. */
export function postOf(rally: GridPoint, slot: number): GridPoint {
  const p = SOLDIERS.posts[slot % SOLDIERS.posts.length] ?? { dx: 0, dz: 0 };
  return { x: rally.x + p.dx, z: rally.z + p.dz };
}

/**
 * Rally point of a barracks at (x, z): the nearest path cell (castle excluded) within
 * `range`; ties go to the smallest z, then x. Null when no path cell is in range.
 */
export function findRallyPoint(
  cells: Iterable<GridCell>,
  x: number,
  z: number,
  range: number,
): GridPoint | null {
  let best: GridPoint | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    if (c.kind !== 'path') continue;
    const d = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d > range * range) continue;
    if (d < bestD || (d === bestD && best && (c.z < best.z || (c.z === best.z && c.x < best.x)))) {
      bestD = d;
      best = { x: c.x, z: c.z };
    }
  }
  return best;
}

/** True when (px, pz) is a valid rally point for a barracks at (x, z) with this range. */
export function isValidRally(
  cell: GridCell | undefined,
  x: number,
  z: number,
  range: number,
): boolean {
  if (!cell || cell.kind !== 'path') return false;
  return (cell.x - x) ** 2 + (cell.z - z) ** 2 <= range * range;
}

/** Index of each cell of a route (cached: routes never change once an enemy has one). */
const routeIndexCache = new WeakMap<readonly GridPoint[], Map<string, number>>();

function routeIndex(route: readonly GridPoint[], p: GridPoint): number {
  let index = routeIndexCache.get(route);
  if (!index) {
    index = new Map();
    route.forEach((c, i) => index?.set(cellKey(c.x, c.z), i));
    routeIndexCache.set(route, index);
  }
  return index.get(cellKey(p.x, p.z)) ?? -1;
}

/**
 * Cells along the path from the enemy to the rally point: > 0 = the enemy is still coming,
 * < 0 = it went past. Null when its route does not go through the rally point.
 */
export function pathDistanceToRally(enemy: Enemy, rally: GridPoint): number | null {
  const i = routeIndex(enemy.route, rally);
  return i < 0 ? null : i - enemy.progress;
}

/** The enemy is in the zone a barracks' soldiers guard. */
export function inGuardZone(enemy: Enemy, rally: GridPoint): boolean {
  const d = pathDistanceToRally(enemy, rally);
  return d !== null && d <= SOLDIERS.leash && d >= -SOLDIERS.chaseBehind;
}

function newSoldier(tower: Tower, slot: number, hp: number, at: GridPoint): Soldier {
  return {
    id: soldierId(tower.id, slot),
    towerId: tower.id,
    slot,
    alive: true,
    hp,
    maxHp: hp,
    x: at.x,
    z: at.z,
    prevX: at.x,
    prevZ: at.z,
    respawnLeft: 0,
    targetId: 0,
    cooldown: 0,
    swingLeft: 0,
    aimX: at.x,
    aimZ: at.z - 1,
  };
}

/**
 * Brings a barracks' soldiers in line with its stats: missing soldiers appear at the
 * barracks (or at their post when `atPost`), max HP follows the upgrades. Returns the new ones.
 */
export function syncSoldiers(
  soldiers: Soldier[],
  tower: Tower,
  stats: TowerStats,
  atPost = false,
): Soldier[] {
  const added: Soldier[] = [];
  if (!tower.rally) return added;
  const count = Math.min(stats.soldierCount, maxSoldiers());
  for (let slot = 0; slot < count; slot++) {
    const existing = soldiers.find((s) => s.towerId === tower.id && s.slot === slot);
    if (existing) {
      if (existing.maxHp !== stats.soldierHp) {
        if (existing.alive)
          existing.hp = Math.max(1, existing.hp + stats.soldierHp - existing.maxHp);
        existing.maxHp = stats.soldierHp;
      }
      continue;
    }
    const at = atPost ? postOf(tower.rally, slot) : { x: tower.x, z: tower.z };
    const s = newSoldier(tower, slot, stats.soldierHp, at);
    soldiers.push(s);
    added.push(s);
  }
  soldiers.sort((a, b) => a.id - b.id);
  return added;
}

/** Every soldier alive, healed and standing at its post (start of a wave, resume). */
export function resetSoldiers(soldiers: readonly Soldier[], towers: readonly Tower[]): void {
  for (const s of soldiers) {
    const tower = towers.find((t) => t.id === s.towerId);
    if (!tower?.rally) continue;
    const post = postOf(tower.rally, s.slot);
    s.alive = true;
    s.hp = s.maxHp;
    s.x = s.prevX = post.x;
    s.z = s.prevZ = post.z;
    s.respawnLeft = 0;
    s.targetId = 0;
    s.cooldown = 0;
    s.swingLeft = 0;
  }
}

/**
 * End of a wave: the fallen come back at their barracks, everyone is healed. Returns the
 * soldiers that came back.
 */
export function reviveSoldiers(soldiers: readonly Soldier[], towers: readonly Tower[]): Soldier[] {
  const revived: Soldier[] = [];
  for (const s of soldiers) {
    s.targetId = 0;
    s.hp = s.maxHp;
    if (s.alive) continue;
    const tower = towers.find((t) => t.id === s.towerId);
    if (!tower) continue;
    s.alive = true;
    s.respawnLeft = 0;
    s.x = s.prevX = tower.x;
    s.z = s.prevZ = tower.z;
    revived.push(s);
  }
  return revived;
}

/** Frees the enemy a soldier blocks (if any). */
function release(enemy: Enemy | undefined, soldier: Soldier): void {
  if (enemy && enemy.blockedBy === soldier.id) {
    enemy.blockedBy = 0;
    enemy.blockTime = 0;
  }
}

/** Frees every enemy blocked by these soldiers (barracks sold, rally point moved). */
export function releaseAll(soldiers: readonly Soldier[], enemies: readonly Enemy[]): void {
  const ids = new Set(soldiers.map((s) => s.id));
  for (const e of enemies) {
    if (ids.has(e.blockedBy)) {
      e.blockedBy = 0;
      e.blockTime = 0;
    }
  }
  for (const s of soldiers) s.targetId = 0;
}

const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) ** 2 + (az - bz) ** 2;

/** Best enemy for a soldier: a free one first (furthest along its route), else one to help on. */
function pickTarget(
  soldier: Soldier,
  rally: GridPoint,
  enemies: readonly Enemy[],
  claimed: ReadonlyMap<number, number>,
): Enemy | undefined {
  let free: Enemy | undefined;
  let help: Enemy | undefined;
  for (const e of enemies) {
    if (!e.alive || !inGuardZone(e, rally)) continue;
    const claimer = claimed.get(e.id);
    const isFree =
      canBeBlocked(e) && e.blockedBy === 0 && (claimer === undefined || claimer === soldier.id);
    if (isFree) {
      if (!free || e.progress > free.progress || (e.progress === free.progress && e.id < free.id))
        free = e;
    } else if (!help || e.progress > help.progress) {
      help = e;
    }
  }
  return free ?? help;
}

/** One step of every soldier, then the enemies they block hit back. */
export function updateSoldiers(
  soldiers: readonly Soldier[],
  world: SoldierWorld,
  dt: number,
): void {
  if (soldiers.length === 0) return;
  const towers = new Map<number, Tower>();
  for (const t of world.towers) if (t.rally) towers.set(t.id, t);
  const enemies = new Map<number, Enemy>();
  for (const e of world.enemies) if (e.alive) enemies.set(e.id, e);
  // Which soldier walks to which enemy (so two soldiers don't block the same one).
  const claimed = new Map<number, number>();
  for (const s of soldiers) if (s.alive && s.targetId) claimed.set(s.targetId, s.id);
  const stats = new Map<number, TowerStats>();
  const statsOf = (t: Tower) => {
    let st = stats.get(t.id);
    if (!st) {
      st = world.statsOf(t);
      stats.set(t.id, st);
    }
    return st;
  };

  for (const s of soldiers) {
    const tower = towers.get(s.towerId);
    if (!tower?.rally) continue;
    const st = statsOf(tower);
    s.prevX = s.x;
    s.prevZ = s.z;
    if (!s.alive) {
      s.respawnLeft = world.inWave ? s.respawnLeft - dt : 0;
      if (s.respawnLeft > 0) continue;
      s.alive = true;
      s.hp = s.maxHp;
      s.x = s.prevX = tower.x;
      s.z = s.prevZ = tower.z;
      s.cooldown = 0;
      world.soldierSpawned(s);
    }
    if (!world.inWave) s.hp = s.maxHp;
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.swingLeft = Math.max(0, s.swingLeft - dt);

    // Keep the current target while it stays in the zone (a blocked enemy stays put).
    let target = s.targetId ? enemies.get(s.targetId) : undefined;
    if (s.targetId && (!target || !inGuardZone(target, tower.rally))) {
      release(target, s);
      if (claimed.get(s.targetId) === s.id) claimed.delete(s.targetId);
      s.targetId = 0;
      target = undefined;
    }
    // A soldier that does not block anything looks for a better target (a free enemy).
    if (!target || target.blockedBy !== s.id) {
      const best = pickTarget(s, tower.rally, world.enemies, claimed);
      if (best !== target) {
        if (target && claimed.get(target.id) === s.id) claimed.delete(target.id);
        target = best;
        s.targetId = target?.id ?? 0;
        if (target && !claimed.has(target.id)) claimed.set(target.id, s.id);
      }
    }

    // Walk to the target (up to contact) or back to the post.
    const goal = target ?? postOf(tower.rally, s.slot);
    const stop = target ? SOLDIERS.reach * 0.9 : 0;
    const d = Math.sqrt(dist2(s.x, s.z, goal.x, goal.z));
    if (d > stop) {
      const step = Math.min(SOLDIERS.speed * dt, d - stop);
      s.x += ((goal.x - s.x) / d) * step;
      s.z += ((goal.z - s.z) / d) * step;
    }
    if (target) {
      s.aimX = target.x;
      s.aimZ = target.z;
    } else if (d > 1e-3) {
      s.aimX = goal.x;
      s.aimZ = goal.z;
    }
    if (!target || dist2(s.x, s.z, target.x, target.z) > SOLDIERS.reach ** 2) continue;

    // Contact: block it if nobody does, then strike.
    if (target.blockedBy === 0 && canBeBlocked(target)) {
      target.blockedBy = s.id;
      target.blockTime = 0;
      target.meleeCooldown = ENEMIES[target.type].melee.every ?? SOLDIERS.enemyMeleeEvery;
    }
    if (s.cooldown <= 0) {
      s.cooldown = 1 / st.fireRate;
      s.swingLeft = SOLDIERS.swingSeconds;
      world.strike(s, target, tower, st);
    }
  }

  // The blocked enemies: break free (bosses), or hit their soldier.
  const byId = new Map<number, Soldier>();
  for (const s of soldiers) byId.set(s.id, s);
  const meleeMult = 1 + SOLDIERS.enemyMeleePerWave * Math.max(0, world.wave - 1);
  for (const e of world.enemies) {
    if (!e.alive || e.blockedBy === 0) continue;
    const s = byId.get(e.blockedBy);
    const reach = SOLDIERS.reach * 1.5;
    if (!s || !s.alive || s.targetId !== e.id || dist2(s.x, s.z, e.x, e.z) > reach * reach) {
      e.blockedBy = 0;
      e.blockTime = 0;
      continue;
    }
    const def = ENEMIES[e.type];
    e.blockTime += dt;
    if (def.maxBlock !== undefined && e.blockTime >= def.maxBlock) {
      e.blockedBy = 0;
      e.blockTime = 0;
      e.blockImmuneLeft = SOLDIERS.breakFreeImmunity;
      world.enemyBrokeFree(e);
      continue;
    }
    e.meleeCooldown -= dt;
    if (e.meleeCooldown > 0) continue;
    e.meleeCooldown += def.melee.every ?? SOLDIERS.enemyMeleeEvery;
    const tower = towers.get(s.towerId);
    const armor = tower ? statsOf(tower).soldierArmor : 0;
    s.hp -= Math.max(ENEMY_RULES.minDamage, def.melee.damage * meleeMult - armor);
    if (s.hp > 0) continue;
    s.hp = 0;
    s.alive = false;
    s.targetId = 0;
    s.swingLeft = 0;
    s.respawnLeft = tower ? statsOf(tower).respawnTime : 0;
    e.blockedBy = 0;
    e.blockTime = 0;
    world.soldierDied(s);
  }
}
