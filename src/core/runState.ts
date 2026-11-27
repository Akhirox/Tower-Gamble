import { ECONOMY } from '../data/economy';
import { ENEMIES } from '../data/enemies';
import {
  ALL_TOWERS,
  STARTING_TOWERS,
  TOWERS,
  UPGRADE_RULES,
  type TargetMode,
  type TowerId,
} from '../data/towers';
import { DECOR, MAP, type DecorId } from '../data/map';
import { WAVE_GEN, type WaveDef } from '../data/waves';
import { stepProjectile, type HitPayload, type Projectile } from './combat/projectiles';
import {
  createEnemy,
  damageAfterArmor,
  moveEnemy,
  updateEnemyAbilities,
  type Enemy,
} from './enemies';
import { createGameEventBus, type GameEventBus } from './events';
import { createStartMap, expandRandomly } from './map/expansion';
import { isBlocked, isPathKind, type GridPoint } from './map/grid';
import type { PlacedTile } from './map/worldMap';
import type { WorldMap } from './map/worldMap';
import { createRunRng, normalizeSeed, type RunRng } from './rng';
import {
  createTower,
  selectTargets,
  sellValue,
  towerStats,
  upgradeBlock,
  upgradeCost,
  type PathIndex,
  type Tower,
  type TowerStats,
} from './towers';
import { buildSpawnSchedule, generateWave, type SpawnEntry } from './waves';

/** prep = between waves (build), wave = enemies on the field. */
export type GamePhase = 'prep' | 'wave' | 'victory' | 'defeat';

export type PlaceError =
  'gameOver' | 'locked' | 'noCell' | 'path' | 'blocked' | 'occupied' | 'gold';
export type ClearError = 'gameOver' | 'noDecor' | 'notClearable' | 'gold';
export type UpgradeError = 'gameOver' | 'noTower' | 'max' | 'locked' | 'gold';

export interface RunOptions {
  events?: GameEventBus;
  /** Fixed list of waves (tests). By default waves are generated from the budget. */
  waves?: readonly WaveDef[];
  map?: (rng: RunRng) => WorldMap;
  /** Towers available at the start (default: data/towers STARTING_TOWERS). */
  towers?: readonly TowerId[];
  /** Grow the map by one random tile every MAP.autoExpandEvery waves (default true). */
  autoExpand?: boolean;
}

/**
 * The whole state of a run and the rules that advance it. Pure logic: no rendering,
 * no DOM, no real time. Call {@link tick} with a fixed dt.
 */
export class Run {
  readonly seed: number;
  readonly rng: RunRng;
  readonly events: GameEventBus;
  readonly map: WorldMap;
  readonly totalWaves: number;
  private readonly fixedWaves: readonly WaveDef[] | undefined;

  phase: GamePhase = 'prep';
  /** Number of the current wave (during 'wave') or of the last finished one (during 'prep'). */
  wave = 0;
  gold: number = ECONOMY.startingGold;
  castleHp: number = ECONOMY.castleHp;
  readonly maxCastleHp: number = ECONOMY.castleHp;
  readonly unlockedTowers = new Set<TowerId>();
  /** The wave that the "start" button will launch (already generated, so it can be previewed). */
  nextWave: WaveDef | null = null;

  readonly enemies: Enemy[] = [];
  readonly towers: Tower[] = [];
  readonly projectiles: Projectile[] = [];

  /** Seconds since the current wave started. */
  waveTime = 0;
  private schedule: SpawnEntry[] = [];
  private scheduleIndex = 0;
  private nextId = 1;
  private readonly towersByCell = new Map<string, Tower>();
  private readonly autoExpand: boolean;

  constructor(seed: number | string, options: RunOptions = {}) {
    this.seed = normalizeSeed(seed);
    this.rng = createRunRng(this.seed);
    this.events = options.events ?? createGameEventBus();
    this.fixedWaves = options.waves;
    this.totalWaves = options.waves?.length ?? WAVE_GEN.totalWaves;
    this.map = (options.map ?? ((rng) => createStartMap(rng.map)))(this.rng);
    this.autoExpand = options.autoExpand ?? true;
    for (const t of options.towers ?? STARTING_TOWERS) this.unlockedTowers.add(t);
    this.prepareNextWave();
    this.events.emit('runStarted', { seed: this.seed });
  }

  get isOver(): boolean {
    return this.phase === 'victory' || this.phase === 'defeat';
  }

  /** Wave number shown to the player: the one being played, or the next one in prep. */
  get displayWave(): number {
    return this.phase === 'prep' ? Math.min(this.wave + 1, this.totalWaves) : this.wave;
  }

  /** Portals: where enemies enter the map. */
  spawnPoints(): GridPoint[] {
    return this.map.openExits().map((e) => e.cell);
  }

  towerAt(x: number, z: number): Tower | undefined {
    return this.towersByCell.get(`${x},${z}`);
  }

  towerById(id: number): Tower | undefined {
    return this.towers.find((t) => t.id === id);
  }

  // --- commands --------------------------------------------------------------

  checkPlacement(type: TowerId, x: number, z: number): PlaceError | null {
    if (this.isOver) return 'gameOver';
    if (!this.unlockedTowers.has(type)) return 'locked';
    const cell = this.map.getCell(x, z);
    if (!cell) return 'noCell';
    if (isPathKind(cell.kind)) return 'path';
    if (isBlocked(cell)) return 'blocked';
    if (this.towerAt(x, z)) return 'occupied';
    if (this.gold < TOWERS[type].cost) return 'gold';
    return null;
  }

  placeTower(type: TowerId, x: number, z: number): Tower | PlaceError {
    const error = this.checkPlacement(type, x, z);
    if (error) return error;
    const h = this.map.getCell(x, z)?.h ?? 0;
    const tower = createTower(this.nextId++, type, x, z, h);
    this.towers.push(tower);
    this.towersByCell.set(`${x},${z}`, tower);
    this.addGold(-TOWERS[type].cost);
    this.events.emit('towerPlaced', { id: tower.id, type, x, z });
    return tower;
  }

  checkUpgrade(towerId: number, path: PathIndex): UpgradeError | null {
    if (this.isOver) return 'gameOver';
    const tower = this.towerById(towerId);
    if (!tower) return 'noTower';
    const block = upgradeBlock(tower, path);
    if (block) return block;
    if (this.gold < upgradeCost(tower.type, tower.levels[path] + 1)) return 'gold';
    return null;
  }

  /** Normal upgrade: full price, always succeeds. */
  upgradeTower(towerId: number, path: PathIndex): UpgradeError | null {
    const error = this.checkUpgrade(towerId, path);
    if (error) return error;
    const tower = this.towerById(towerId) as Tower;
    const cost = upgradeCost(tower.type, tower.levels[path] + 1);
    tower.levels[path]++;
    tower.invested += cost;
    this.addGold(-cost);
    this.events.emit('towerUpgraded', { id: tower.id, path, level: tower.levels[path] });
    return null;
  }

  sellTower(towerId: number): number {
    const index = this.towers.findIndex((t) => t.id === towerId);
    const tower = this.towers[index];
    if (!tower || this.isOver) return 0;
    const refund = sellValue(tower);
    this.towers.splice(index, 1);
    this.towersByCell.delete(`${tower.x},${tower.z}`);
    this.addGold(refund);
    this.events.emit('towerSold', { id: tower.id, refund });
    return refund;
  }

  setTargetMode(towerId: number, mode: TargetMode): void {
    const tower = this.towerById(towerId);
    if (tower) tower.targetMode = mode;
  }

  /** Starts the next wave. Only possible between waves. */
  startWave(): boolean {
    if (this.phase !== 'prep' || !this.nextWave) return false;
    this.wave++;
    this.phase = 'wave';
    this.waveTime = 0;
    this.schedule = buildSpawnSchedule(this.nextWave, this.spawnPoints().length);
    this.scheduleIndex = 0;
    this.nextWave = null;
    this.events.emit('waveStarted', { wave: this.wave, total: this.totalWaves });
    return true;
  }

  /** Debug: adds gold. */
  debugAddGold(amount: number): void {
    this.addGold(amount);
  }

  /** Debug: kills every enemy on the field (gold is earned). */
  debugKillAll(): void {
    for (const e of this.enemies) if (e.alive) this.killEnemy(e, 0);
    this.cleanup();
  }

  checkClearDecor(x: number, z: number): ClearError | null {
    if (this.isOver) return 'gameOver';
    const decor = this.map.getCell(x, z)?.decor;
    if (!decor) return 'noDecor';
    const cost = DECOR[decor].clearCost;
    if (cost === undefined) return 'notClearable';
    if (this.gold < cost) return 'gold';
    return null;
  }

  /** Pays to remove a decor element (cut a tree) so the cell becomes buildable. */
  clearDecor(x: number, z: number): ClearError | null {
    const error = this.checkClearDecor(x, z);
    if (error) return error;
    const decor = this.map.getCell(x, z)?.decor as DecorId;
    const cost = DECOR[decor].clearCost as number;
    this.map.removeDecor(x, z);
    this.addGold(-cost);
    this.events.emit('decorCleared', { x, z, decor, cost });
    return null;
  }

  /** Debug: unlocks every tower. */
  debugUnlockAll(): void {
    for (const t of ALL_TOWERS) this.unlockedTowers.add(t);
  }

  // --- simulation ------------------------------------------------------------

  tick(dt: number): void {
    if (this.isOver) return;
    if (this.phase === 'wave') {
      this.waveTime += dt;
      this.spawnDue();
    }
    updateEnemyAbilities(this.enemies, dt);
    this.applyBurns(dt);
    this.moveEnemies(dt);
    if (this.isOver) return;
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.cleanup();
    this.checkWaveEnd();
  }

  private prepareNextWave(): void {
    if (this.wave >= this.totalWaves) {
      this.nextWave = null;
      return;
    }
    const n = this.wave + 1;
    this.nextWave =
      this.fixedWaves?.[n - 1] ?? generateWave(n, this.spawnPoints().length, this.rng.waves);
  }

  private spawnDue(): void {
    const portals = this.spawnPoints();
    while (this.scheduleIndex < this.schedule.length) {
      const entry = this.schedule[this.scheduleIndex] as SpawnEntry;
      if (entry.time > this.waveTime) break;
      this.scheduleIndex++;
      const portal = portals[entry.spawnIndex % portals.length];
      if (!portal) continue;
      const enemy = createEnemy(this.nextId++, entry.enemy, this.wave, this.map.routeFrom(portal));
      this.enemies.push(enemy);
      this.events.emit('enemySpawned', { id: enemy.id, type: enemy.type });
    }
  }

  private applyBurns(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive || e.burnLeft <= 0) continue;
      const step = Math.min(dt, e.burnLeft);
      e.burnLeft -= step;
      this.dealDamage(e, e.burnDps * step, e.burnTowerId);
      if (e.burnLeft <= 0) e.burnDps = 0;
    }
  }

  private moveEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (moveEnemy(e, dt)) {
        e.alive = false;
        const damage = ENEMIES[e.type].castleDamage;
        this.castleHp = Math.max(0, this.castleHp - damage);
        this.events.emit('enemyLeaked', { id: e.id, type: e.type, damage });
        this.events.emit('castleDamaged', { hp: this.castleHp, damage });
        if (this.castleHp <= 0) {
          this.phase = 'defeat';
          this.events.emit('gameOver', { result: 'defeat', wave: this.wave });
          return;
        }
      }
    }
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown > 0) continue;
      const stats = towerStats(t);
      const targets = selectTargets(t, stats, this.enemies, stats.multiShot);
      const first = targets[0];
      if (!first) continue;
      t.cooldown = 1 / stats.fireRate;
      t.aimX = first.x;
      t.aimZ = first.z;
      if (stats.attack === 'lightning') {
        this.castLightning(t, stats, first);
        continue;
      }
      for (const target of targets) this.fireProjectile(t, stats, target);
    }
  }

  private fireProjectile(t: Tower, stats: TowerStats, target: Enemy): void {
    const hit: HitPayload = {
      damage: stats.damage,
      damageType: stats.damageType,
      armorPierce: stats.armorPierce,
      ignoreArmor: stats.ignoreArmor,
      splashRadius: stats.splashRadius,
      pierceExtra: stats.pierceExtra,
      burnDps: stats.burnDps,
    };
    const p: Projectile = {
      id: this.nextId++,
      kind: stats.attack === 'cannonball' ? 'cannonball' : 'bolt',
      towerId: t.id,
      targetId: target.id,
      speed: stats.projectileSpeed,
      hit,
      originX: t.x,
      originZ: t.z,
      x: t.x,
      z: t.z,
      prevX: t.x,
      prevZ: t.z,
      targetX: target.x,
      targetZ: target.z,
      done: false,
    };
    this.projectiles.push(p);
    this.events.emit('projectileFired', { id: p.id, towerId: t.id });
  }

  /** Instant chain lightning: each bounce jumps to the nearest enemy not hit yet. */
  private castLightning(t: Tower, stats: TowerStats, first: Enemy): void {
    const hitIds = new Set<number>();
    const points: GridPoint[] = [{ x: t.x, z: t.z }];
    let current: Enemy | undefined = first;
    let damage = stats.damage;
    const r2 = stats.chainRange * stats.chainRange;
    for (let i = 0; i < stats.chainTargets && current; i++) {
      hitIds.add(current.id);
      points.push({ x: current.x, z: current.z });
      const target: Enemy = current;
      this.hitEnemy(target, damage, t.id, stats);
      damage *= 1 - stats.chainFalloff;
      let next: Enemy | undefined;
      let best = Infinity;
      for (const e of this.enemies) {
        if (!e.alive || hitIds.has(e.id)) continue;
        const d = (e.x - target.x) ** 2 + (e.z - target.z) ** 2;
        if (d <= r2 && d < best) {
          best = d;
          next = e;
        }
      }
      current = next;
    }
    this.events.emit('lightning', { towerId: t.id, points });
  }

  private hitEnemy(
    e: Enemy,
    rawDamage: number,
    towerId: number,
    stats: Pick<
      TowerStats,
      'damageType' | 'armorPierce' | 'ignoreArmor' | 'burnDps' | 'stunChance'
    >,
  ): void {
    if (!e.alive) return;
    if (stats.burnDps > 0) {
      e.burnDps = Math.max(e.burnDps, stats.burnDps);
      e.burnLeft = UPGRADE_RULES.burnDuration;
      e.burnTowerId = towerId;
    }
    if (stats.stunChance > 0 && !ENEMIES[e.type].stunImmune) {
      if (this.rng.combat.chance(stats.stunChance)) {
        e.stunLeft = Math.max(e.stunLeft, UPGRADE_RULES.stunDuration);
      }
    }
    const dmg = damageAfterArmor(
      rawDamage,
      stats.damageType,
      e.armor,
      stats.armorPierce,
      stats.ignoreArmor,
    );
    this.dealDamage(e, dmg, towerId);
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.done) continue;
      const target = this.enemies.find((e) => e.id === p.targetId && e.alive);
      if (target) {
        p.targetX = target.x;
        p.targetZ = target.z;
      }
      if (!stepProjectile(p, dt)) continue;
      p.done = true;
      this.resolveImpact(p, target);
    }
  }

  private resolveImpact(p: Projectile, target: Enemy | undefined): void {
    const stats = { ...p.hit, stunChance: 0 };
    if (p.hit.splashRadius > 0) {
      // Cannonballs explode where they land, even if the target died on the way.
      const r2 = p.hit.splashRadius * p.hit.splashRadius;
      for (const e of this.enemies) {
        if (e.alive && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 <= r2) {
          this.hitEnemy(e, p.hit.damage, p.towerId, stats);
        }
      }
      this.events.emit('explosion', { x: p.x, z: p.z, radius: p.hit.splashRadius });
      return;
    }
    if (!target) return; // bolt whose target is already gone: wasted
    this.hitEnemy(target, p.hit.damage, p.towerId, stats);
    if (p.hit.pierceExtra > 0) {
      const r2 = UPGRADE_RULES.pierceRadius ** 2;
      const extra = this.enemies
        .filter((e) => e.alive && e !== target && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 <= r2)
        .sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2))
        .slice(0, p.hit.pierceExtra);
      for (const e of extra) this.hitEnemy(e, p.hit.damage, p.towerId, stats);
    }
  }

  private dealDamage(e: Enemy, amount: number, towerId: number): void {
    if (!e.alive || amount <= 0) return;
    e.hp -= amount;
    if (e.hp <= 0) this.killEnemy(e, towerId);
  }

  private killEnemy(enemy: Enemy, towerId: number): void {
    enemy.alive = false;
    enemy.hp = 0;
    const gold = ENEMIES[enemy.type].gold;
    this.addGold(gold);
    const tower = this.towerById(towerId);
    if (tower) tower.kills++;
    this.events.emit('enemyKilled', {
      id: enemy.id,
      type: enemy.type,
      gold,
      x: enemy.x,
      z: enemy.z,
      towerId,
    });
  }

  private cleanup(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i]?.alive) this.enemies.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i]?.done) this.projectiles.splice(i, 1);
    }
  }

  private checkWaveEnd(): void {
    if (this.phase !== 'wave') return;
    if (this.scheduleIndex < this.schedule.length || this.enemies.length > 0) return;
    const bonus = ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave * this.wave;
    this.addGold(bonus);
    this.events.emit('waveCompleted', { wave: this.wave, bonus });
    if (this.wave >= this.totalWaves) {
      this.phase = 'victory';
      this.events.emit('gameOver', { result: 'victory', wave: this.wave });
    } else {
      this.phase = 'prep';
      // Grow the map before generating the next wave: new portals raise its budget.
      if (this.autoExpand && this.wave % MAP.autoExpandEvery === 0) this.expandMap();
      this.prepareNextWave();
    }
  }

  /** Adds one random tile to the map (auto-expansion, or the debug key). */
  expandMap(): PlacedTile | null {
    const tile = expandRandomly(this.map, this.rng.map);
    if (!tile) return null;
    this.events.emit('tilePlaced', {
      tx: tile.tx,
      tz: tile.tz,
      index: tile.index,
      type: tile.layout.type,
    });
    // The next wave preview must account for new portals.
    if (this.phase === 'prep' && this.nextWave && !this.fixedWaves) this.prepareNextWave();
    return tile;
  }

  private addGold(delta: number): void {
    if (delta === 0) return;
    this.gold += delta;
    this.events.emit('goldChanged', { gold: this.gold, delta });
  }
}
