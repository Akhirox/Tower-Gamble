import { ECONOMY } from '../data/economy';
import { ENEMIES } from '../data/enemies';
import { TOWERS, type TowerId } from '../data/towers';
import { WAVES, type WaveDef } from '../data/waves';
import type { Projectile } from './combat/projectiles';
import { stepProjectile } from './combat/projectiles';
import { createEnemy, damageAfterArmor, moveEnemy, type Enemy } from './enemies';
import { createGameEventBus, type GameEventBus } from './events';
import { createFixedMap } from './map/fixedMap';
import { isPathKind, type GridPoint } from './map/grid';
import type { WorldMap } from './map/worldMap';
import { createRunRng, normalizeSeed, type RunRng } from './rng';
import { createTower, findFirstTarget, type Tower } from './towers';
import { buildSpawnSchedule, type SpawnEntry } from './waves';

/** prep = between waves (build), wave = enemies on the field. */
export type GamePhase = 'prep' | 'wave' | 'victory' | 'defeat';

export type PlaceError = 'gameOver' | 'noCell' | 'path' | 'occupied' | 'gold';

export interface RunOptions {
  events?: GameEventBus;
  waves?: readonly WaveDef[];
  map?: (rng: RunRng) => WorldMap;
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
  readonly waves: readonly WaveDef[];

  phase: GamePhase = 'prep';
  /** Number of the current wave (during 'wave') or of the last finished one (during 'prep'). */
  wave = 0;
  gold: number = ECONOMY.startingGold;
  castleHp: number = ECONOMY.castleHp;
  readonly maxCastleHp: number = ECONOMY.castleHp;

  readonly enemies: Enemy[] = [];
  readonly towers: Tower[] = [];
  readonly projectiles: Projectile[] = [];

  /** Total ticks simulated / seconds since the current wave started. */
  waveTime = 0;
  private schedule: SpawnEntry[] = [];
  private scheduleIndex = 0;
  private nextId = 1;
  private readonly towersByCell = new Map<string, Tower>();

  constructor(seed: number | string, options: RunOptions = {}) {
    this.seed = normalizeSeed(seed);
    this.rng = createRunRng(this.seed);
    this.events = options.events ?? createGameEventBus();
    this.waves = options.waves ?? WAVES;
    this.map = (options.map ?? ((rng) => createFixedMap(rng.map)))(this.rng);
    this.events.emit('runStarted', { seed: this.seed });
  }

  get totalWaves(): number {
    return this.waves.length;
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

  // --- commands --------------------------------------------------------------

  checkPlacement(type: TowerId, x: number, z: number): PlaceError | null {
    if (this.isOver) return 'gameOver';
    const cell = this.map.getCell(x, z);
    if (!cell) return 'noCell';
    if (isPathKind(cell.kind)) return 'path';
    if (this.towerAt(x, z)) return 'occupied';
    if (this.gold < TOWERS[type].cost) return 'gold';
    return null;
  }

  placeTower(type: TowerId, x: number, z: number): Tower | PlaceError {
    const error = this.checkPlacement(type, x, z);
    if (error) return error;
    const tower = createTower(this.nextId++, type, x, z);
    this.towers.push(tower);
    this.towersByCell.set(`${x},${z}`, tower);
    this.addGold(-TOWERS[type].cost);
    this.events.emit('towerPlaced', { id: tower.id, type, x, z });
    return tower;
  }

  /** Starts the next wave. Only possible between waves. */
  startWave(): boolean {
    if (this.phase !== 'prep' || this.wave >= this.totalWaves) return false;
    const def = this.waves[this.wave];
    if (!def) return false;
    this.wave++;
    this.phase = 'wave';
    this.waveTime = 0;
    this.schedule = buildSpawnSchedule(def, this.spawnPoints().length);
    this.scheduleIndex = 0;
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

  // --- simulation ------------------------------------------------------------

  tick(dt: number): void {
    if (this.isOver) return;
    if (this.phase === 'wave') {
      this.waveTime += dt;
      this.spawnDue();
    }
    this.moveEnemies(dt);
    if (this.isOver) return;
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.cleanup();
    this.checkWaveEnd();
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
      const target = findFirstTarget(t, this.enemies);
      if (!target) continue;
      const def = TOWERS[t.type];
      t.cooldown = 1 / def.fireRate;
      t.aimX = target.x;
      t.aimZ = target.z;
      const p: Projectile = {
        id: this.nextId++,
        towerId: t.id,
        targetId: target.id,
        damage: def.damage,
        damageType: def.damageType,
        speed: def.projectileSpeed,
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
      if (!target) continue; // target already dead or gone: the bolt is wasted
      target.hp -= damageAfterArmor(p.damage, p.damageType, target.armor);
      if (target.hp <= 0) this.killEnemy(target, p.towerId);
    }
  }

  private killEnemy(enemy: Enemy, towerId: number): void {
    enemy.alive = false;
    enemy.hp = 0;
    const gold = ENEMIES[enemy.type].gold;
    this.addGold(gold);
    const tower = this.towers.find((t) => t.id === towerId);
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
    }
  }

  private addGold(delta: number): void {
    if (delta === 0) return;
    this.gold += delta;
    this.events.emit('goldChanged', { gold: this.gold, delta });
  }
}
