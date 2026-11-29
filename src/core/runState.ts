import { ECONOMY } from '../data/economy';
import { ENEMIES, type EnemyId } from '../data/enemies';
import {
  ALL_TOWERS,
  STARTING_TOWERS,
  TOWER_UNLOCK,
  TOWERS,
  UPGRADE_RULES,
  type TargetMode,
  type TowerId,
} from '../data/towers';
import { BET_RULES, BETS, type BetId } from '../data/bets';
import { CARD_RULES, CARDS, type CardId, type EnemyStatus, type Synergy } from '../data/cards';
import { FORGE, type ForgeStat, type ForgeTier } from '../data/forge';
import { RELIC_RULES, RELICS, type RelicId } from '../data/relics';
import { TREASURER, type LootKind } from '../data/loot';
import { SLOTS, type SlotSymbol } from '../data/slots';
import { META, PERK_VALUES } from '../data/meta';
import { BIOMES, type BiomeId } from '../data/biomes';
import { threatModifiers, type ThreatModifiers } from './threat';
import { NO_PERKS, type RunPerks, type RunSummary } from './meta';
import { evaluateSpin, rollSymbol, spinCost, type SlotOutcome } from './slots';
import {
  dealBlackjack,
  doubleBlackjack,
  drawCard,
  isCasinoWave,
  hitBlackjack,
  isValidRouletteBet,
  newCasinoState,
  newCasinoStats,
  resolveRoulette,
  spinRouletteNumber,
  standBlackjack,
  type BlackjackHand,
  type CasinoState,
  type CasinoStats,
  type RouletteBet,
  type RouletteSpin,
} from './casino';
import { CASINO } from '../data/casino';
import { openChestLoot, pickRelic, remainingRelics, type LootReward } from './loot';
import { rollCost, rollTier, tierOdds } from './forge';
import { DECOR, type DecorId, LAVA_BURN_SECONDS } from '../data/map';
import { CURSE, MINE, TILE_DECK, type FeatureId } from '../data/tiles';
import { EXTRACTOR, MANA } from '../data/mana';
import {
  isMagicTower,
  manaEfficiency,
  manaUpkeep,
  MINE_MAX_LEVEL,
  mineIncome,
  mineUpgradeCost,
  stepMana,
  type Mine,
} from './mana';
import { ENDLESS, WAVE_GEN, type WaveDef } from '../data/waves';
import {
  stepProjectile,
  type HitPayload,
  type Projectile,
  type ProjectileKind,
} from './combat/projectiles';
import {
  canBeHeld,
  createEnemy,
  damageAfterArmor,
  effectiveArmor,
  holdEnemy,
  isHeld,
  isSlowed,
  moveEnemy,
  resistMult,
  setProgress,
  slowEnemy,
  type EnemyMods,
  updateEnemyAbilities,
  type Enemy,
} from './enemies';
import { createGameEventBus, type GameEventBus } from './events';
import {
  blitzSeconds,
  drawBets,
  evaluateBet,
  betWaveModifier,
  isKnownBet,
  newWaveTracker,
  trackKill,
  type ActiveBet,
  type BetOffer,
  type BetStatus,
  type WaveTracker,
} from './bets';
import { drawCards, neutralBonus, type TowerBonus } from './cards';
import { createStartMap, expandRandomly } from './map/expansion';
import {
  drawOffers,
  placementsForType,
  rerollCost,
  type OfferPlacement,
  type TileOffer,
} from './map/tileDeck';
import { isBlocked, isPathKind, type GridPoint } from './map/grid';
import type { PlacedTile } from './map/worldMap';
import type { WorldMap } from './map/worldMap';
import { createRunRng, normalizeSeed, RNG_STREAMS, type RunRng } from './rng';
import { cloneData, restoreMap, snapshotMap, type RunSnapshot } from './save';
import {
  findRallyPoint,
  isValidRally,
  releaseAll,
  resetSoldiers,
  healSoldiers,
  syncSoldiers,
  updateSoldiers,
  type Soldier,
  type SoldierWorld,
} from './soldiers';
import {
  computeStats,
  createTower,
  poisonDps,
  selectTargets,
  sellValue,
  startingGoldBonus,
  towerStats,
  upgradeBlock,
  upgradeCost,
  type PathIndex,
  type Tower,
  type TowerStats,
} from './towers';
import {
  amplifySchedule,
  buildSpawnSchedule,
  endlessBudgetMult,
  endlessHpMult,
  generateWave,
  type SpawnEntry,
} from './waves';

/** What a hit does besides its raw damage (a projectile payload or a tower's stats). */
type HitEffects = Pick<
  TowerStats,
  | 'damageType'
  | 'armorPierce'
  | 'ignoreArmor'
  | 'burnDps'
  | 'burnDuration'
  | 'stunChance'
  | 'armorShred'
  | 'slow'
  | 'slowDuration'
  | 'freezeChance'
  | 'critChance'
>;

/** prep = between waves (build), wave = enemies on the field. */
export type GamePhase = 'prep' | 'wave' | 'victory' | 'defeat';

export type PlaceError =
  'gameOver' | 'locked' | 'noCell' | 'path' | 'blocked' | 'occupied' | 'gold' | 'noPath';
/** Moving a barracks' rally point: not a barracks, or not a path cell within its range. */
export type RallyError = 'gameOver' | 'noTower' | 'notBarracks' | 'badCell';
export type ClearError = 'gameOver' | 'noDecor' | 'notClearable' | 'gold';
export type UpgradeError = 'gameOver' | 'noTower' | 'max' | 'locked' | 'gold';

export interface RunOptions {
  events?: GameEventBus;
  /** Fixed list of waves (tests). By default waves are generated from the budget. */
  waves?: readonly WaveDef[];
  map?: (rng: RunRng) => WorldMap;
  /**
   * Towers available at the start (default: data/towers STARTING_TOWERS), or 'choice': the
   * player picks them before the first wave (the real game). Tests and the simulator can
   * pass a fixed list to skip the choice.
   */
  towers?: readonly TowerId[] | 'choice';
  /**
   * How the map grows every TILE_DECK.expandEvery waves: the player picks 1 of 3 tiles
   * ('choice', default), a random tile is added ('random'), or it doesn't grow ('none').
   */
  expansion?: 'choice' | 'random' | 'none';
  /** Offer a card every CARD_RULES.every waves (default true). */
  cards?: boolean;
  /** Permanent Camp bonuses (meta-progression). */
  perks?: RunPerks;
  /** Biome of the run (default: the plains). */
  biome?: BiomeId;
  /** Threat level 0..5 (default 0). */
  threat?: number;
}

export type TileChoiceError = 'gameOver' | 'noChoice' | 'badOffer' | 'badPlacement' | 'gold';
/** Why a Mine or an Extractor can't be built on a cell (same rules as a tower). */
export type BuildSiteError = 'noCell' | 'path' | 'blocked' | 'occupied';
export type CardRerollError = 'gameOver' | 'noChoice' | 'gold';

/** A circle of fire on the ground (cannon upgrade). Grid coordinates. */
export interface FireField {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly dps: number;
  left: number;
  readonly towerId: number;
}

export type MineError = 'gameOver' | BuildSiteError | 'built' | 'gold' | 'noMine' | 'max' | 'level';
export type ExtractorError = 'gameOver' | BuildSiteError | 'built' | 'gold';
/** Debug override of the mana (F1 + N): normal, no mana at all, or unlimited. */
export type ManaDebug = 'normal' | 'dry' | 'unlimited';
export type ForgePayment = 'gold' | 'token';
export type BetError = 'gameOver' | 'notNow' | 'noOffer' | 'limit' | 'choice' | 'gold';
export type UnlockError = 'gameOver' | 'choice' | 'unlocked' | 'gold';
export type StartingTowersError = 'noChoice' | 'count' | 'unknown';

/** One resolved bet, for the end-of-run history. */
export interface BetRecord {
  wave: number;
  id: BetId;
  stake: number;
  odds: number;
  status: BetStatus;
  /** Gold given back (stake x odds on a win, the stake on a refund, 0 on a loss). */
  payout: number;
}
export type ForgeError = 'gameOver' | 'noTower' | 'pending' | 'gold' | 'noToken' | 'noStone';

export type SlotError =
  'gameOver' | 'notNow' | 'closed' | 'limit' | 'gold' | 'pending' | 'noSpin' | 'noEye';

/** A spin of the slot machine. With the Shaman's Eye it waits for the player before paying. */
export interface SlotSpin {
  reels: SlotSymbol[];
  readonly stake: number;
  /** Paid already (no more reel reroll). */
  collected: boolean;
  /** Outcome once collected. */
  outcome: SlotOutcome | null;
}

/**
 * Why a casino action was refused: run over, not between two waves, not enough gold, bad
 * stake, over the table limit, no bet, free chip missing or misused, a hand already being
 * played, no hand to play, doubling not allowed.
 */
export type CasinoError =
  | 'gameOver'
  | 'notNow'
  | 'closed'
  | 'gold'
  | 'stake'
  | 'limit'
  | 'noBet'
  | 'freeChip'
  | 'handInProgress'
  | 'noHand'
  | 'cannotDouble';

/** Effects bought at the slot machine for the next wave. */
export interface WaveModifiers {
  fireRateBuff: boolean;
  curse: boolean;
}

/** A chest on the map (dropped by a Goblin Treasurer) or in ruins. */
export interface Chest {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly source: 'treasurer' | 'ruins';
}

export type ChestError = 'gameOver' | 'noChest' | 'opened';

/** A forge roll waiting for the player's keep/discard decision. */
export interface ForgeRoll {
  towerId: number;
  stat: ForgeStat;
  tier: ForgeTier;
  /** Tier of the slot before this roll (null = empty). */
  previous: ForgeTier | null;
  /** Odds of each tier at the moment of the roll. */
  odds: number[];
}

/** Running totals shown on the end screen. */
export interface RunStats {
  goldEarned: number;
  killsByTower: Record<TowerId, number>;
  /** Damage dealt by each tower type (hits, burns and poison; balance statistics). */
  damageByTower: Record<TowerId, number>;
  tilesPlaced: number;
  cards: CardId[];
  leaked: number;
  treasurers: { spawned: number; killed: number };
  chestsOpened: number;
  bossesKilled: number;
  slots: { spins: number; goldSpent: number; goldWon: number; triples: number };
  forges: { rolls: number; kept: number; legendaries: number };
  /** Mines that collapsed (unstable vein). */
  minesCollapsed: number;
  /**
   * Mana: seconds of wave with magic towers on the field, and the same seconds weighted by
   * their efficiency (average efficiency = efficientSeconds / magicSeconds).
   */
  mana: { magicSeconds: number; efficientSeconds: number };
  /** Casino: games played, gold wagered and won per game, free chips. */
  casino: CasinoStats;
}

/** A pending expansion: the offered tiles and how many rerolls were bought. */
export interface TileChoice {
  offers: TileOffer[];
  rerolls: number;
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
  maxCastleHp: number = ECONOMY.castleHp;
  readonly unlockedTowers = new Set<TowerId>();
  /** Towers the run started with (picked or preset), in order. */
  startingTowers: TowerId[] = [];
  /** Starting choice: how many towers the player must pick before wave 1 (null = done). */
  towerChoice: number | null = null;
  /** Towers bought during the run (the unlock price rises with each). */
  unlocksBought = 0;
  /** Synergy cards taken (their bonuses add up). */
  readonly synergies: Synergy[] = [];
  /** Expansion waiting for the player's choice (blocks the next wave). */
  tileChoice: TileChoice | null = null;
  /** Cards waiting for the player's choice (blocks the next wave). */
  cardChoice: CardId[] | null = null;
  /** Rerolls already used on the current card draw. */
  cardRerolls = 0;
  /** Global tower bonuses from cards. */
  readonly towerBonuses = Object.fromEntries(ALL_TOWERS.map((t) => [t, neutralBonus()])) as Record<
    TowerId,
    TowerBonus
  >;
  /** Mines built on gold veins (level, unstable vein). */
  readonly mines: Mine[] = [];
  /** Extractors built on mana sources. */
  readonly extractors: GridPoint[] = [];
  /** Mana left in the castle reserve (refilled before each wave). */
  manaReserve: number = MANA.reserve;
  /** Efficiency of the magic towers at the last step of the wave (1 = full power). */
  private waveManaEfficiency = 1;
  /** The mana shortage of this wave was announced already. */
  private manaShortageAnnounced = false;
  /** Debug: mana override. */
  debugMana: ManaDebug = 'normal';
  /** Forge tokens: pay a forge attempt instead of gold. */
  forgeTokens = 0;
  /** Fortune stones: a forge roll with one gives at least the Rare tier. */
  fortuneStones = 0;
  /** Forge roll waiting for keep/discard. */
  pendingRoll: ForgeRoll | null = null;
  /** Relics owned (Phase 6). */
  readonly relics: RelicId[] = [];
  /** Bets offered for the next wave (null when none: before wave 3, or already used). */
  betOffers: BetOffer[] | null = null;
  /** Bets placed for the coming/current wave. Their stake is already taken from the gold. */
  activeBets: ActiveBet[] = [];
  /** What happened during the current wave, for the bets. */
  waveTracker: WaveTracker = newWaveTracker();
  readonly betHistory: BetRecord[] = [];
  /** Debug: forces the result of every bet at the end of the wave. */
  debugBetOutcome: 'won' | 'lost' | null = null;
  /** Chests waiting to be opened on the map. */
  readonly chests: Chest[] = [];
  /** Ruins cells whose chest was already opened. */
  private readonly openedRuins = new Set<string>();
  /** Debug: the Treasurer is forced in the next wave. */
  debugForceTreasurer = false;
  /** Debug: forces the next chest reward. */
  debugLootKind: LootKind | null = null;
  /** Spins used during the current preparation. */
  slotSpinsThisPrep = 0;
  /** Last spin (the one shown by the machine). */
  slotSpin: SlotSpin | null = null;
  /** The Shaman's Eye reroll was used during this preparation. */
  private eyeUsedThisPrep = false;
  /** Slot effects waiting for the next wave, and the ones of the current wave. */
  readonly nextWaveModifiers: WaveModifiers = { fireRateBuff: false, curse: false };
  waveModifiers: WaveModifiers = { fireRateBuff: false, curse: false };
  /** Challenge bets of the current wave (Horde, Peau dure, Sprint): set when it starts. */
  private betModifier = betWaveModifier([]);
  /** Heritage perk: relics to choose from at the start (blocks the first wave). */
  relicChoice: RelicId[] | null = null;
  readonly perks: RunPerks;
  readonly biome: BiomeId;
  readonly threat: ThreatModifiers;
  /** Debug: forces the reels of the next spin. */
  debugSlotReels: SlotSymbol[] | null = null;
  readonly stats: RunStats = {
    goldEarned: 0,
    killsByTower: Object.fromEntries(ALL_TOWERS.map((t) => [t, 0])) as Record<TowerId, number>,
    damageByTower: Object.fromEntries(ALL_TOWERS.map((t) => [t, 0])) as Record<TowerId, number>,
    tilesPlaced: 0,
    cards: [],
    leaked: 0,
    treasurers: { spawned: 0, killed: 0 },
    chestsOpened: 0,
    bossesKilled: 0,
    slots: { spins: 0, goldSpent: 0, goldWon: 0, triples: 0 },
    forges: { rolls: 0, kept: 0, legendaries: 0 },
    minesCollapsed: 0,
    mana: { magicSeconds: 0, efficientSeconds: 0 },
    casino: newCasinoStats(),
  };
  /** Casino: free chip, blackjack hand in progress, roulette history (saved with the run). */
  casino: CasinoState = newCasinoState();
  /** Casino chips won during the current wave (given when it ends). */
  private waveChips = 0;
  /** Debug: forces the pocket of the next roulette spin. */
  debugRouletteNumber: number | null = null;
  /** The wave that the "start" button will launch (already generated, so it can be previewed). */
  nextWave: WaveDef | null = null;
  /**
   * Endless mode: the player went on after the victory (wave totalWaves). Waves keep coming
   * until a defeat; the victory reward was granted already.
   */
  endless = false;
  /** Crânes d'or earned by the endless waves of this run (capped by META.endlessSkullCap). */
  endlessSkulls = 0;

  readonly enemies: Enemy[] = [];
  readonly towers: Tower[] = [];
  readonly projectiles: Projectile[] = [];
  /** Circles of fire left by upgraded cannons (only during a wave, never saved). */
  readonly fireFields: FireField[] = [];
  /**
   * Soldiers of the barracks (Phase 14). Not saved: between two waves the survivors are at
   * their post with full health, so they are rebuilt from the towers (and Tower.fallen).
   */
  readonly soldiers: Soldier[] = [];

  /** Seconds since the current wave started. */
  waveTime = 0;
  private schedule: SpawnEntry[] = [];
  private scheduleIndex = 0;
  private nextId = 1;
  private readonly towersByCell = new Map<string, Tower>();
  private readonly expansion: 'choice' | 'random' | 'none';
  private readonly cardsEnabled: boolean;

  constructor(seed: number | string, options: RunOptions = {}) {
    this.seed = normalizeSeed(seed);
    this.rng = createRunRng(this.seed);
    this.events = options.events ?? createGameEventBus();
    this.fixedWaves = options.waves;
    this.totalWaves = options.waves?.length ?? WAVE_GEN.totalWaves;
    this.biome = options.biome ?? 'plains';
    this.threat = threatModifiers(options.threat ?? 0);
    this.castleHp = Math.max(1, this.castleHp + this.threat.castleHpDelta);
    this.maxCastleHp = this.castleHp;
    const decor = BIOMES[this.biome].decor;
    this.map = (options.map ?? ((rng) => createStartMap(rng.map, decor)))(this.rng);
    this.expansion = options.expansion ?? 'choice';
    this.perks = options.perks ?? NO_PERKS;
    this.cardsEnabled = options.cards ?? true;
    const towers = options.towers ?? STARTING_TOWERS;
    if (towers === 'choice') {
      this.towerChoice = TOWER_UNLOCK.startingChoices + this.perks.extraStartingTowers;
    } else {
      for (const t of towers) this.unlockedTowers.add(t);
      this.startingTowers = [...towers];
      this.gold += startingGoldBonus(towers);
    }
    this.applyPerks();
    this.prepareNextWave();
    this.events.emit('runStarted', { seed: this.seed });
  }

  // --- save / resume (Phase 13, see core/save.ts) -----------------------------------

  /** A run can be saved between two waves only (and not with the fixed test waves). */
  get canSave(): boolean {
    return this.phase === 'prep' && !this.fixedWaves;
  }

  /** Captures the run between two waves (see {@link canSave}). Throws otherwise. */
  toSnapshot(): RunSnapshot {
    if (!this.canSave) throw new Error('A run can only be saved between two waves');
    const rng = {} as Record<(typeof RNG_STREAMS)[number], number>;
    for (const name of RNG_STREAMS) rng[name] = this.rng[name].getState();
    return cloneData<RunSnapshot>({
      seed: this.seed,
      biome: this.biome,
      threat: this.threat.level,
      perks: this.perks,
      expansion: this.expansion,
      cards: this.cardsEnabled,
      totalWaves: this.totalWaves,
      rng,
      map: snapshotMap(this.map),
      wave: this.wave,
      gold: this.gold,
      castleHp: this.castleHp,
      maxCastleHp: this.maxCastleHp,
      endless: this.endless,
      endlessSkulls: this.endlessSkulls,
      unlockedTowers: [...this.unlockedTowers],
      startingTowers: this.startingTowers,
      towerChoice: this.towerChoice,
      unlocksBought: this.unlocksBought,
      synergies: this.synergies,
      tileChoice: this.tileChoice,
      cardChoice: this.cardChoice,
      cardRerolls: this.cardRerolls,
      relicChoice: this.relicChoice,
      towerBonuses: this.towerBonuses,
      mines: this.mines,
      extractors: this.extractors,
      manaReserve: this.manaReserve,
      forgeTokens: this.forgeTokens,
      fortuneStones: this.fortuneStones,
      pendingRoll: this.pendingRoll,
      relics: this.relics,
      betOffers: this.betOffers,
      activeBets: this.activeBets,
      betHistory: this.betHistory,
      waveTracker: this.waveTracker,
      chests: this.chests,
      openedRuins: [...this.openedRuins],
      slotSpinsThisPrep: this.slotSpinsThisPrep,
      slotSpin: this.slotSpin,
      eyeUsedThisPrep: this.eyeUsedThisPrep,
      nextWaveModifiers: this.nextWaveModifiers,
      casino: this.casino,
      stats: this.stats,
      nextWave: this.nextWave,
      towers: this.towers,
      projectiles: this.projectiles,
      nextId: this.nextId,
    });
  }

  /**
   * Rebuilds a saved run (see {@link toSnapshot}): it goes on exactly as the original would.
   * A forge roll that was still being revealed is applied at once.
   */
  static fromSnapshot(
    snapshot: RunSnapshot,
    options: Pick<RunOptions, 'events' | 'waves'> = {},
  ): Run {
    const snap = cloneData(snapshot);
    const decor = BIOMES[snap.biome].decor;
    const run = new Run(snap.seed, {
      ...options,
      biome: snap.biome,
      threat: snap.threat,
      perks: snap.perks,
      expansion: snap.expansion,
      cards: snap.cards,
      towers: [],
      map: (rng) => restoreMap(snap.map, rng.map, decor),
    });
    run.phase = 'prep';
    run.wave = snap.wave;
    run.gold = snap.gold;
    run.castleHp = snap.castleHp;
    run.maxCastleHp = snap.maxCastleHp;
    run.endless = snap.endless;
    run.endlessSkulls = snap.endlessSkulls;
    run.unlockedTowers.clear();
    for (const t of snap.unlockedTowers) run.unlockedTowers.add(t);
    run.startingTowers = snap.startingTowers;
    run.towerChoice = snap.towerChoice;
    run.unlocksBought = snap.unlocksBought;
    run.synergies.push(...snap.synergies);
    run.tileChoice = snap.tileChoice;
    run.cardChoice = snap.cardChoice;
    run.cardRerolls = snap.cardRerolls ?? 0;
    run.relicChoice = snap.relicChoice;
    Object.assign(run.towerBonuses, snap.towerBonuses);
    run.mines.push(...snap.mines);
    run.extractors.push(...snap.extractors);
    run.manaReserve = snap.manaReserve;
    run.forgeTokens = snap.forgeTokens;
    run.fortuneStones = snap.fortuneStones;
    run.relics.length = 0;
    run.relics.push(...snap.relics);
    // Bets removed since the save was made: dropped (a placed one gives its stake back).
    run.betOffers = snap.betOffers?.filter((b) => isKnownBet(b.id)) ?? null;
    run.activeBets = snap.activeBets.filter((b) => isKnownBet(b.id));
    run.gold += snap.activeBets.filter((b) => !isKnownBet(b.id)).reduce((s, b) => s + b.stake, 0);
    run.betHistory.push(...snap.betHistory.filter((b) => isKnownBet(b.id)));
    run.waveTracker = snap.waveTracker;
    run.chests.push(...snap.chests);
    for (const key of snap.openedRuins) run.openedRuins.add(key);
    run.slotSpinsThisPrep = snap.slotSpinsThisPrep;
    run.slotSpin = snap.slotSpin;
    run.eyeUsedThisPrep = snap.eyeUsedThisPrep;
    Object.assign(run.nextWaveModifiers, snap.nextWaveModifiers);
    run.waveModifiers = { fireRateBuff: false, curse: false };
    Object.assign(run.stats, snap.stats);
    // Saves made before the casino have no casino state nor statistics.
    run.casino = { ...newCasinoState(), ...snap.casino };
    run.casino.chips ??= 0;
    run.stats.casino = snap.stats.casino ?? newCasinoStats();
    run.nextWave = snap.nextWave;
    for (const tower of snap.towers) {
      tower.rally ??= null;
      tower.fallen ??= [];
      run.towers.push(tower);
      run.towersByCell.set(`${tower.x},${tower.z}`, tower);
    }
    for (const tower of run.towers) syncSoldiers(run.soldiers, tower, run.statsOf(tower), true);
    run.projectiles.push(...snap.projectiles);
    run.nextId = snap.nextId;
    for (const name of RNG_STREAMS) run.rng[name].setState(snap.rng[name]);
    run.pendingRoll = snap.pendingRoll;
    if (run.pendingRoll) run.resolveForgeRoll();
    return run;
  }

  get isOver(): boolean {
    return this.phase === 'victory' || this.phase === 'defeat';
  }

  /** Wave number shown to the player: the one being played, or the next one in prep. */
  get displayWave(): number {
    if (this.phase !== 'prep') return this.wave;
    return this.endless ? this.wave + 1 : Math.min(this.wave + 1, this.totalWaves);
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

  /** Price of a new tower (Threat levels can raise it). */
  towerPrice(type: TowerId): number {
    return Math.round(TOWERS[type].cost * this.threat.priceMult);
  }

  /** Price of the next level of an upgrade path (Infinity when maxed). */
  upgradePrice(tower: Tower, path: PathIndex): number {
    const base = upgradeCost(tower.type, tower.levels[path] + 1);
    return Number.isFinite(base) ? Math.round(base * this.threat.priceMult) : base;
  }

  /** Final stats of a tower: upgrades, height, card bonuses and its cell (islet, mist). */
  statsOf(tower: Tower): TowerStats {
    let s = towerStats(tower, this.towerBonuses[tower.type]);
    const decor = this.map.getCell(tower.x, tower.z)?.decor;
    const rangeMult = decor ? (DECOR[decor].rangeMult ?? 1) : 1;
    if (rangeMult !== 1 && !s.globalRange) s = { ...s, range: s.range * rangeMult };
    if (this.phase !== 'wave') return s;
    let rateMult = this.waveModifiers.fireRateBuff ? SLOTS.boltFireRateMult : 1;
    // Mana: every magic tower runs at the same efficiency (fire rate, cloud damage).
    if (isMagicTower(tower.type)) rateMult *= this.waveManaEfficiency;
    return rateMult === 1 ? s : { ...s, fireRate: s.fireRate * rateMult };
  }

  /** True while the player still has a tile or a card to choose. */
  get choicePending(): boolean {
    return (
      this.tileChoice !== null ||
      this.cardChoice !== null ||
      this.relicChoice !== null ||
      this.towerChoice !== null
    );
  }

  /** Starting choice: unlocks the picked towers (exactly {@link towerChoice} distinct ones). */
  chooseStartingTowers(types: readonly TowerId[]): StartingTowersError | null {
    if (this.towerChoice === null) return 'noChoice';
    if (types.some((t) => !ALL_TOWERS.includes(t))) return 'unknown';
    if (new Set(types).size !== types.length || types.length !== this.towerChoice) return 'count';
    this.towerChoice = null;
    for (const t of types) this.unlockedTowers.add(t);
    this.startingTowers = [...types];
    const bonus = startingGoldBonus(types);
    if (bonus > 0) this.addGold(bonus);
    this.events.emit('startingTowersChosen', { types: [...types] });
    return null;
  }

  /** Price to unlock a locked tower now (rises with each unlock; Cercle des bâtisseurs). */
  unlockPrice(): number {
    const base = TOWER_UNLOCK.basePrice + TOWER_UNLOCK.priceStep * this.unlocksBought;
    const discount = this.unlocksBought === 0 ? this.perks.firstUnlockDiscount : 0;
    return Math.round(base * (1 - discount) * this.threat.priceMult);
  }

  checkUnlock(type: TowerId): UnlockError | null {
    if (this.isOver) return 'gameOver';
    if (this.towerChoice !== null) return 'choice';
    if (this.unlockedTowers.has(type)) return 'unlocked';
    if (this.gold < this.unlockPrice()) return 'gold';
    return null;
  }

  /** Buys a locked tower: it can be built for the rest of the run. Allowed at any time. */
  buyTowerUnlock(type: TowerId): UnlockError | null {
    const error = this.checkUnlock(type);
    if (error) return error;
    const price = this.unlockPrice();
    this.addGold(-price);
    this.unlocksBought++;
    this.unlockedTowers.add(type);
    this.events.emit('towerUnlocked', { type, price });
    return null;
  }

  /** Camp bonuses at the start of the run. */
  private applyPerks(): void {
    const p = this.perks;
    this.gold += p.startGold;
    this.castleHp += p.castleHp;
    this.maxCastleHp += p.castleHp;
    this.forgeTokens += p.tokens;
    this.fortuneStones += p.stones;
    if (p.heritage) {
      const choices: RelicId[] = [];
      for (let i = 0; i < PERK_VALUES.heritageChoices; i++) {
        const relic = pickRelic(choices, this.rng.loot);
        if (relic) choices.push(relic);
      }
      this.relicChoice = choices.length > 0 ? choices : null;
    }
  }

  /** Heritage: takes one of the offered starting relics. */
  takeStartingRelic(index: number): boolean {
    const id = this.relicChoice?.[index];
    if (!id) return false;
    this.relicChoice = null;
    this.gainRelic(id);
    return true;
  }

  /** Facts of the run that give skulls at the end (meta-progression). */
  summary(): RunSummary {
    return {
      wavesCompleted: this.phase === 'victory' ? this.wave : Math.max(0, this.wave - 1),
      bossesKilled: this.stats.bossesKilled,
      victory: this.phase === 'victory',
      treasurersKilled: this.stats.treasurers.killed,
      betsWon: this.betHistory.filter((b) => b.status === 'won').length,
      biome: this.biome,
      threat: this.threat.level,
    };
  }

  hasMine(x: number, z: number): boolean {
    return this.mineAt(x, z) !== undefined;
  }

  mineAt(x: number, z: number): Mine | undefined {
    return this.mines.find((m) => m.x === x && m.z === z);
  }

  hasExtractor(x: number, z: number): boolean {
    return this.extractors.some((m) => m.x === x && m.z === z);
  }

  // --- mana ----------------------------------------------------------------------

  /** Mana per second produced during a wave: the castle plus every extractor. */
  get manaProduction(): number {
    if (this.debugMana === 'dry') return 0;
    return (
      MANA.castleProduction +
      this.extractors.reduce((sum, e) => sum + this.extractorMana(e.x, e.z), 0)
    );
  }

  /** Mana per second the magic towers consume during a wave. */
  get manaDemand(): number {
    return this.towers.reduce((sum, t) => sum + manaUpkeep(t.type), 0);
  }

  /**
   * Efficiency of the magic towers: the real one during a wave, otherwise the one they will
   * settle at once the reserve is empty (production / consumption).
   */
  get manaEfficiency(): number {
    if (this.phase === 'wave') return this.waveManaEfficiency;
    if (this.debugMana === 'unlimited') return 1;
    return manaEfficiency(this.manaProduction, this.manaDemand);
  }

  /** One step of mana during a wave: production + reserve pay the magic towers. */
  private updateMana(dt: number): void {
    const demand = this.manaDemand;
    if (this.debugMana === 'unlimited') {
      this.waveManaEfficiency = 1;
      this.manaReserve = MANA.reserve;
    } else {
      if (this.debugMana === 'dry') this.manaReserve = 0;
      const step = stepMana(this.manaReserve, this.manaProduction, demand, dt);
      this.waveManaEfficiency = step.efficiency;
      this.manaReserve = step.reserve;
    }
    if (demand <= 0) return;
    this.stats.mana.magicSeconds += dt;
    this.stats.mana.efficientSeconds += dt * this.waveManaEfficiency;
    if (this.waveManaEfficiency < 1 && !this.manaShortageAnnounced) {
      this.manaShortageAnnounced = true;
      this.events.emit('manaShortage', { efficiency: this.waveManaEfficiency });
    }
  }

  /** For each portal (same order as spawnPoints), whether its branch crosses a cursed tile. */
  cursedPortals(): boolean[] {
    return this.spawnPoints().map((p) => this.isRouteCursed(this.map.routeFrom(p)));
  }

  private isRouteCursed(route: readonly GridPoint[]): boolean {
    let lastTile: unknown = null;
    for (const p of route) {
      const tile = this.map.tileOfCell(p.x, p.z);
      if (tile === lastTile) continue;
      lastTile = tile;
      if (tile?.meta.cursed) return true;
    }
    return false;
  }

  // --- commands --------------------------------------------------------------

  checkPlacement(type: TowerId, x: number, z: number): PlaceError | null {
    if (this.isOver) return 'gameOver';
    if (!this.unlockedTowers.has(type)) return 'locked';
    const cell = this.map.getCell(x, z);
    if (!cell) return 'noCell';
    if (isPathKind(cell.kind)) return 'path';
    if (isBlocked(cell)) return 'blocked';
    if (this.towerAt(x, z) || this.hasMine(x, z) || this.hasExtractor(x, z)) return 'occupied';
    if (this.gold < this.towerPrice(type)) return 'gold';
    if (TOWERS[type].attack === 'melee' && !this.rallyFor(type, x, z, cell.h)) return 'noPath';
    return null;
  }

  /** Default rally point of a barracks built at (x, z): the nearest path cell in range. */
  private rallyFor(type: TowerId, x: number, z: number, h: number): GridPoint | null {
    const range = computeStats(type, [0, 0], h, this.towerBonuses[type]).range;
    return findRallyPoint(this.map.cellList, x, z, range);
  }

  /** Soldiers of one barracks. */
  soldiersOf(towerId: number): Soldier[] {
    return this.soldiers.filter((s) => s.towerId === towerId);
  }

  /** Adds the soldiers a barracks is missing (new barracks, Garrison upgrade). */
  private syncBarracks(tower: Tower): void {
    if (!tower.rally) return;
    for (const s of syncSoldiers(this.soldiers, tower, this.statsOf(tower))) {
      this.events.emit('soldierSpawned', { id: s.id, towerId: tower.id, x: s.x, z: s.z });
    }
  }

  checkRallyPoint(towerId: number, x: number, z: number): RallyError | null {
    if (this.isOver) return 'gameOver';
    const tower = this.towerById(towerId);
    if (!tower) return 'noTower';
    if (!tower.rally) return 'notBarracks';
    const range = this.statsOf(tower).range;
    if (!isValidRally(this.map.getCell(x, z), tower.x, tower.z, range)) return 'badCell';
    return null;
  }

  /** Moves a barracks' rally point to a path cell within its range (free, at any time). */
  setRallyPoint(towerId: number, x: number, z: number): RallyError | null {
    const error = this.checkRallyPoint(towerId, x, z);
    if (error) return error;
    const tower = this.towerById(towerId) as Tower;
    releaseAll(this.soldiersOf(tower.id), this.enemies);
    tower.rally = { x, z };
    this.events.emit('rallyMoved', { towerId, x, z });
    return null;
  }

  placeTower(type: TowerId, x: number, z: number): Tower | PlaceError {
    const error = this.checkPlacement(type, x, z);
    if (error) return error;
    const h = this.map.getCell(x, z)?.h ?? 0;
    const tower = createTower(this.nextId++, type, x, z, h);
    const price = this.towerPrice(type);
    tower.invested = price;
    if (TOWERS[type].attack === 'melee') tower.rally = this.rallyFor(type, x, z, h);
    this.towers.push(tower);
    this.towersByCell.set(`${x},${z}`, tower);
    this.addGold(-price);
    this.events.emit('towerPlaced', { id: tower.id, type, x, z });
    this.syncBarracks(tower);
    return tower;
  }

  checkUpgrade(towerId: number, path: PathIndex): UpgradeError | null {
    if (this.isOver) return 'gameOver';
    const tower = this.towerById(towerId);
    if (!tower) return 'noTower';
    const block = upgradeBlock(tower, path);
    if (block) return block;
    if (this.gold < this.upgradePrice(tower, path)) return 'gold';
    return null;
  }

  /** Normal upgrade: full price, always succeeds. */
  upgradeTower(towerId: number, path: PathIndex): UpgradeError | null {
    const error = this.checkUpgrade(towerId, path);
    if (error) return error;
    const tower = this.towerById(towerId) as Tower;
    const cost = this.upgradePrice(tower, path);
    tower.levels[path]++;
    tower.invested += cost;
    this.addGold(-cost);
    this.events.emit('towerUpgraded', { id: tower.id, path, level: tower.levels[path] });
    this.syncBarracks(tower);
    return null;
  }

  sellTower(towerId: number): number {
    const index = this.towers.findIndex((t) => t.id === towerId);
    const tower = this.towers[index];
    if (!tower || this.isOver) return 0;
    const refund = sellValue(tower);
    const soldiers = this.soldiersOf(tower.id);
    releaseAll(soldiers, this.enemies);
    for (let i = this.soldiers.length - 1; i >= 0; i--) {
      if (this.soldiers[i]?.towerId === tower.id) this.soldiers.splice(i, 1);
    }
    this.towers.splice(index, 1);
    this.towersByCell.delete(`${tower.x},${tower.z}`);
    if (this.pendingRoll?.towerId === tower.id) this.pendingRoll = null;
    this.addGold(refund);
    this.events.emit('towerSold', { id: tower.id, refund });
    return refund;
  }

  setTargetMode(towerId: number, mode: TargetMode): void {
    const tower = this.towerById(towerId);
    if (tower) tower.targetMode = mode;
  }

  /** Starts the next wave. Only possible between waves, once tiles and cards are chosen. */
  startWave(): boolean {
    if (this.phase !== 'prep' || !this.nextWave || this.choicePending) return false;
    if (this.slotSpin && !this.slotSpin.collected) this.collectSpin();
    this.closeCasino();
    this.waveModifiers = { ...this.nextWaveModifiers };
    this.nextWaveModifiers.fireRateBuff = false;
    this.nextWaveModifiers.curse = false;
    this.slotSpinsThisPrep = 0;
    this.eyeUsedThisPrep = false;
    this.slotSpin = null;
    this.wave++;
    this.phase = 'wave';
    this.waveTime = 0;
    this.manaReserve = MANA.reserve;
    this.waveManaEfficiency = 1;
    this.manaShortageAnnounced = false;
    resetSoldiers(this.soldiers, this.towers);
    this.schedule = buildSpawnSchedule(
      this.nextWave,
      this.spawnPoints().length,
      this.cursedPortals(),
      CURSE.enemyMultiplier,
    );
    if (this.waveModifiers.curse) {
      this.schedule = amplifySchedule(this.schedule, SLOTS.curseEnemyMult);
    }
    this.betModifier = betWaveModifier(this.activeBets);
    if (this.betModifier.enemyMult > 1) {
      this.schedule = amplifySchedule(this.schedule, this.betModifier.enemyMult);
    }
    this.scheduleIndex = 0;
    this.addTreasurerToSchedule();
    this.nextWave = null;
    this.waveTracker = newWaveTracker();
    this.betOffers = null;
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

  /**
   * Debug (F1 + V): the next wave becomes the next boss wave (the last normal wave, then
   * every ENDLESS.bossEvery waves in endless mode). Only between two waves.
   */
  debugSkipToBossWave(): boolean {
    if (this.phase !== 'prep' || this.fixedWaves) return false;
    const target = this.endless
      ? (Math.floor((this.wave + 1) / ENDLESS.bossEvery) + 1) * ENDLESS.bossEvery
      : this.totalWaves;
    if (this.wave + 1 >= target) return false;
    this.wave = target - 1;
    this.prepareNextWave();
    return true;
  }

  /** Debug: unlocks every tower. */
  debugUnlockAll(): void {
    for (const t of ALL_TOWERS) this.unlockedTowers.add(t);
  }

  // --- expansion (tile choice) -------------------------------------------------

  /** Price of the next reroll of the offered tiles. */
  get rerollPrice(): number {
    const rerolls = this.tileChoice?.rerolls ?? 0;
    if (rerolls === 0 && this.hasRelic('compass')) return 0;
    if (rerolls === 0 && this.perks.cartographer) {
      return Math.round(rerollCost(0) * (1 - PERK_VALUES.cartographerDiscount));
    }
    return rerollCost(rerolls);
  }

  /** Pays to replace the 3 offered tiles. The price doubles at each reroll. */
  rerollTiles(): TileChoiceError | null {
    if (this.isOver) return 'gameOver';
    if (!this.tileChoice) return 'noChoice';
    const cost = this.rerollPrice;
    if (this.gold < cost) return 'gold';
    this.addGold(-cost);
    this.tileChoice = {
      offers: drawOffers(this.map, this.rng.map, this.tileRarityBoost, this.rng.mana),
      rerolls: this.tileChoice.rerolls + 1,
    };
    this.events.emit('tilesOffered', { offers: this.tileChoice.offers, rerolled: true });
    return null;
  }

  /** Where offered tile n can go: every open exit that fits, with its layouts. */
  offerPlacements(offerIndex: number): OfferPlacement[] {
    const offer = this.tileChoice?.offers[offerIndex];
    return offer ? placementsForType(this.map, offer.type) : [];
  }

  /**
   * Places offered tile n on placement p with layout l (see {@link offerPlacements}).
   * A Mystery tile ignores `layoutIndex`: its orientation is drawn at random.
   */
  placeOffer(offerIndex: number, placementIndex: number, layoutIndex = 0): TileChoiceError | null {
    if (this.isOver) return 'gameOver';
    if (!this.tileChoice) return 'noChoice';
    const offer = this.tileChoice.offers[offerIndex];
    if (!offer) return 'badOffer';
    const placement = this.offerPlacements(offerIndex)[placementIndex];
    if (!placement) return 'badPlacement';
    const layout = offer.mystery
      ? this.rng.map.pick(placement.layouts)
      : placement.layouts[layoutIndex];
    if (!layout) return 'badPlacement';
    const { type: _type, ...meta } = offer;
    void _type;
    this.tileChoice = null;
    this.addTile(this.map.placeOnExit(placement.exit, layout, meta));
    return null;
  }

  /** Adds one random tile to the map (debug key, or 'random' expansion mode). */
  expandMap(): PlacedTile | null {
    const tile = expandRandomly(this.map, this.rng.map);
    if (tile) this.addTile(tile);
    return tile;
  }

  private addTile(tile: PlacedTile): void {
    this.stats.tilesPlaced++;
    this.events.emit('tilePlaced', {
      tx: tile.tx,
      tz: tile.tz,
      index: tile.index,
      type: tile.layout.type,
      meta: tile.meta,
    });
    // The next wave preview must account for new portals.
    if (this.phase === 'prep' && this.nextWave && !this.fixedWaves) this.prepareNextWave();
  }

  // --- cards -------------------------------------------------------------------

  /** Price of the next reroll of the offered cards (0 = free). */
  get cardRerollPrice(): number {
    const paid = this.cardRerolls - CARD_RULES.freeRerolls;
    if (paid < 0) return 0;
    return Math.round(CARD_RULES.rerollBaseCost * CARD_RULES.rerollCostMultiplier ** paid);
  }

  /** Replaces the offered cards (first reroll free, then a growing price). Loot stream. */
  rerollCards(): CardRerollError | null {
    if (this.isOver) return 'gameOver';
    if (!this.cardChoice) return 'noChoice';
    const cost = this.cardRerollPrice;
    if (this.gold < cost) return 'gold';
    if (cost > 0) this.addGold(-cost);
    this.cardRerolls++;
    this.cardChoice = this.drawCardOffer();
    this.events.emit('cardsOffered', { cards: this.cardChoice });
    return null;
  }

  private drawCardOffer(): CardId[] {
    return drawCards(
      this.unlockedTowers,
      this.rng.loot,
      remainingRelics(this.relics).length > 0,
      this.perks.extraCard ? PERK_VALUES.strategistCards : CARD_RULES.offers,
    );
  }

  takeCard(index: number): boolean {
    const id = this.cardChoice?.[index];
    if (!id || this.isOver) return false;
    this.cardChoice = null;
    this.stats.cards.push(id);
    const def = CARDS[id];
    if (def.synergy) this.synergies.push(def.synergy);
    switch (id) {
      case 'gold':
        this.earnGold(CARD_RULES.goldAmount);
        break;
      case 'castleHp':
        this.maxCastleHp += CARD_RULES.castleHpAmount;
        this.castleHp += CARD_RULES.castleHpAmount;
        break;
      case 'crossbowRange':
        this.towerBonuses.crossbow.rangeMult *= CARD_RULES.crossbowRangeMult;
        break;
      case 'cannonDamage':
        this.towerBonuses.cannon.damageMult *= CARD_RULES.cannonDamageMult;
        break;
      case 'wizardChain':
        this.towerBonuses.wizard.extraChain += CARD_RULES.wizardExtraChain;
        break;
      case 'relic': {
        const relic = pickRelic(this.relics, this.rng.loot);
        if (relic) this.gainRelic(relic);
        else this.earnGold(CARD_RULES.goldAmount);
        break;
      }
      case 'forgeKit':
        this.forgeTokens += CARD_RULES.forgeKitTokens;
        this.fortuneStones += CARD_RULES.forgeKitStones;
        break;
      case 'allFireRate':
        for (const t of ALL_TOWERS) this.towerBonuses[t].fireRateMult *= CARD_RULES.allFireRateMult;
        break;
    }
    this.events.emit('cardTaken', { id });
    return true;
  }

  // --- forge -------------------------------------------------------------------

  hasRelic(id: RelicId): boolean {
    return this.relics.includes(id);
  }

  /** True if the tower stands within FORGE.altarRadius of a forge altar. */
  isNearAltar(tower: Tower): boolean {
    const r = FORGE.altarRadius;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > r * r) continue;
        if (this.map.getCell(tower.x + dx, tower.z + dz)?.feature === 'forgeAltar') return true;
      }
    }
    return false;
  }

  /** Luck points of a tower's forge rolls, with their sources (for the UI). */
  forgeLuck(tower: Tower): { total: number; sources: string[] } {
    const sources: string[] = [];
    let total = 0;
    if (this.isNearAltar(tower)) {
      total += FORGE.altarLuck;
      sources.push('Autel de forge');
    }
    const decor = this.map.getCell(tower.x, tower.z)?.decor;
    const cellLuck = decor ? (DECOR[decor].forgeLuck ?? 0) : 0;
    if (cellLuck > 0 && decor) {
      total += cellLuck;
      sources.push(DECOR[decor].name);
    }
    if (this.hasRelic('horseshoe')) {
      total += RELIC_RULES.horseshoeLuck;
      sources.push(RELICS.horseshoe.name);
    }
    return { total, sources };
  }

  /** Lowest tier the next roll of this tower can give. */
  forgeMinTier(tower: Tower, useStone: boolean): ForgeTier {
    let min = 0;
    if (this.hasRelic('dwarfAnvil')) min = Math.max(min, RELIC_RULES.dwarfAnvilMinTier);
    if (useStone || tower.forgePity >= FORGE.pityAfter) min = Math.max(min, FORGE.guaranteedTier);
    return min as ForgeTier;
  }

  /** Price of the next paid roll on a slot. */
  forgeRollCost(tower: Tower, stat: ForgeStat): number {
    return rollCost(TOWERS[tower.type].cost, tower.forge[stat].rolls);
  }

  /** Odds of each tier for the next roll of this tower (what the panel shows). */
  forgeOdds(tower: Tower, useStone = false): number[] {
    return tierOdds({
      luck: this.forgeLuck(tower).total,
      minTier: this.forgeMinTier(tower, useStone),
    });
  }

  checkForgeRoll(
    towerId: number,
    stat: ForgeStat,
    pay: ForgePayment,
    useStone: boolean,
  ): ForgeError | null {
    if (this.isOver) return 'gameOver';
    const tower = this.towerById(towerId);
    if (!tower) return 'noTower';
    if (this.pendingRoll) return 'pending';
    if (useStone && this.fortuneStones <= 0) return 'noStone';
    if (pay === 'token') return this.forgeTokens > 0 ? null : 'noToken';
    return this.gold >= this.forgeRollCost(tower, stat) ? null : 'gold';
  }

  /**
   * Rolls a forge bonus slot (gold or a forge token; a fortune stone guarantees Rare+).
   * The result waits in {@link pendingRoll} until {@link resolveForgeRoll} (end of the reveal).
   * Allowed at any time, even mid-wave.
   */
  rollForge(
    towerId: number,
    stat: ForgeStat,
    pay: ForgePayment = 'gold',
    useStone = false,
  ): ForgeRoll | ForgeError {
    const error = this.checkForgeRoll(towerId, stat, pay, useStone);
    if (error) return error;
    const tower = this.towerById(towerId) as Tower;
    if (pay === 'token') {
      this.forgeTokens--;
    } else {
      const cost = this.forgeRollCost(tower, stat);
      this.addGold(-cost);
      tower.invested += cost;
      tower.forge[stat].rolls++;
    }
    if (useStone) this.fortuneStones--;
    const odds = this.forgeOdds(tower, useStone);
    const ctx = { luck: this.forgeLuck(tower).total, minTier: this.forgeMinTier(tower, useStone) };
    const tier = this.debugForgeTier ?? rollTier(ctx, this.rng.gamble);
    tower.forgePity = tier >= FORGE.guaranteedTier ? 0 : tower.forgePity + 1;
    const roll: ForgeRoll = { towerId, stat, tier, previous: tower.forge[stat].tier, odds };
    this.pendingRoll = roll;
    this.stats.forges.rolls++;
    if (tier === FORGE.starTier) this.stats.forges.legendaries++;
    this.events.emit('forgeRolled', roll);
    return roll;
  }

  /** Applies the pending roll: the new tier replaces the slot only if it is better. */
  resolveForgeRoll(): boolean {
    const roll = this.pendingRoll;
    if (!roll) return false;
    this.pendingRoll = null;
    const tower = this.towerById(roll.towerId);
    if (!tower) return false;
    const keep = roll.previous === null || roll.tier > roll.previous;
    if (keep) {
      tower.forge[roll.stat].tier = roll.tier;
      this.stats.forges.kept++;
    }
    this.events.emit('forgeResolved', { roll, kept: keep });
    return true;
  }

  /** Debug: the next rolls all give this tier (null = real roll). */
  debugForgeTier: ForgeTier | null = null;

  /** Debug: adds forge tokens and fortune stones. */
  debugAddForgeItems(n: number): void {
    this.forgeTokens += n;
    this.fortuneStones += n;
  }

  // --- slot machine (Casino) -------------------------------------------------------

  /** Price of a spin now (it grows with the waves). */
  get spinPrice(): number {
    return spinCost(this.wave + 1);
  }

  /** The Shaman's Eye can reroll one reel of the current spin. */
  get eyeAvailable(): boolean {
    return this.hasRelic('shamanEye') && !this.eyeUsedThisPrep;
  }

  checkSpin(): SlotError | null {
    if (this.isOver) return 'gameOver';
    if (this.phase !== 'prep') return 'notNow';
    if (!this.casinoOpen) return 'closed';
    if (this.slotSpin && !this.slotSpin.collected) return 'pending';
    if (this.slotSpinsThisPrep >= SLOTS.maxSpinsPerPrep) return 'limit';
    if (this.gold < this.spinPrice) return 'gold';
    return null;
  }

  /**
   * Spins the 3 reels (gamble RNG stream). Without the Shaman's Eye the spin is paid at once;
   * with it, the player may reroll one reel before collecting.
   */
  spinSlots(): SlotSpin | SlotError {
    const error = this.checkSpin();
    if (error) return error;
    const stake = this.spinPrice;
    this.addGold(-stake);
    this.slotSpinsThisPrep++;
    this.stats.slots.spins++;
    this.stats.slots.goldSpent += stake;
    this.stats.casino.games.slots.games++;
    this.stats.casino.games.slots.wagered += stake;
    const reels = this.debugSlotReels
      ? [...this.debugSlotReels]
      : [rollSymbol(this.rng.gamble), rollSymbol(this.rng.gamble), rollSymbol(this.rng.gamble)];
    this.debugSlotReels = null;
    const spin: SlotSpin = { reels, stake, collected: false, outcome: null };
    this.slotSpin = spin;
    this.events.emit('slotSpun', { spin });
    if (!this.eyeAvailable) this.collectSpin();
    return spin;
  }

  /** Shaman's Eye: rerolls one reel of the pending spin (once per preparation), then pays. */
  rerollReel(index: number): SlotError | null {
    const spin = this.slotSpin;
    if (!spin || spin.collected) return 'noSpin';
    if (!this.eyeAvailable) return 'noEye';
    if (index < 0 || index > 2) return 'noSpin';
    this.eyeUsedThisPrep = true;
    spin.reels[index] = rollSymbol(this.rng.gamble);
    this.events.emit('slotSpun', { spin });
    this.collectSpin();
    return null;
  }

  /** Pays the current spin. */
  collectSpin(): SlotOutcome | null {
    const spin = this.slotSpin;
    if (!spin || spin.collected) return null;
    const outcome = evaluateSpin(spin.reels, spin.stake);
    spin.collected = true;
    spin.outcome = outcome;
    if (outcome.gold > 0) {
      this.addGold(outcome.gold);
      this.stats.slots.goldWon += outcome.gold;
      this.stats.casino.games.slots.won += outcome.gold;
      this.stats.goldEarned += Math.max(0, outcome.gold - spin.stake);
    }
    this.forgeTokens += outcome.tokens;
    if (outcome.relic) {
      const relic = pickRelic(this.relics, this.rng.loot);
      if (relic) this.gainRelic(relic);
    }
    if (outcome.fireRateBuff) this.nextWaveModifiers.fireRateBuff = true;
    if (outcome.curse) this.nextWaveModifiers.curse = true;
    if (outcome.kind.startsWith('triple')) this.stats.slots.triples++;
    this.events.emit('slotCollected', { spin, outcome });
    return outcome;
  }

  // --- casino: roulette and blackjack (core/casino.ts) -----------------------------------

  /** The casino opens during the preparation of waves 4, 8, 12... (CASINO.openEvery). */
  get casinoOpen(): boolean {
    if (this.isOver || this.phase !== 'prep') return false;
    return this.debugCasinoOpen || isCasinoWave(this.wave + 1);
  }

  /** Debug / tests: the casino is open at every preparation. */
  debugCasinoOpen = false;

  /** Debug: gives casino chips. */
  debugAddChips(amount: number): void {
    this.earnChips(amount);
  }

  checkCasino(): CasinoError | null {
    if (this.isOver) return 'gameOver';
    if (this.phase !== 'prep') return 'notNow';
    if (!this.casinoOpen) return 'closed';
    return null;
  }

  /** Stake of one casino chip (0 when the player has none). */
  get casinoChipValue(): number {
    return this.casino.chips > 0 ? CASINO.chipValue : 0;
  }

  /** Gives casino chips (challenges of the waves). */
  private earnChips(amount: number): void {
    if (amount <= 0) return;
    this.casino.chips += amount;
    this.stats.casino.freeChips.given += amount;
  }

  /** A blackjack hand is being played (the player must hit, stand or double). */
  get blackjackInProgress(): boolean {
    return this.casino.hand?.status === 'playing';
  }

  /** When a wave starts: a hand in progress stands (the chips are kept). */
  private closeCasino(): void {
    if (this.blackjackInProgress) this.blackjackAction('auto');
  }

  /** Takes one casino chip for a bet worth `stake` (it must be exactly one chip). */
  private useFreeChip(stake: number): boolean {
    if (this.casino.chips <= 0 || stake !== CASINO.chipValue) return false;
    this.casino.chips--;
    this.stats.casino.freeChips.used++;
    this.stats.casino.freeChips.gold += stake;
    return true;
  }

  /**
   * Spins the roulette with all the bets of this spin (stakes taken first, winnings paid
   * after). At most one bet may use the free chip (`free: true`, stake = the chip's value).
   */
  casinoRoulette(bets: readonly RouletteBet[]): RouletteSpin | CasinoError {
    const error = this.checkCasino();
    if (error) return error;
    if (bets.length === 0) return 'noBet';
    if (!bets.every(isValidRouletteBet)) return 'stake';
    const free = bets.filter((b) => b.free);
    if (free.length > 1 || (free[0] && free[0].stake !== this.casinoChipValue)) return 'freeChip';
    const total = bets.reduce((s, b) => s + b.stake, 0);
    if (total > CASINO.rouletteTableLimit) return 'limit';
    const real = total - (free[0]?.stake ?? 0);
    if (real > this.gold) return 'gold';
    if (free[0]) this.useFreeChip(free[0].stake);
    this.addGold(-real);
    const pocket = this.debugRouletteNumber ?? spinRouletteNumber(this.rng.gamble);
    this.debugRouletteNumber = null;
    const spin = resolveRoulette(bets, pocket);
    if (spin.payout > 0) this.addGold(spin.payout);
    this.stats.goldEarned += Math.max(0, spin.payout - real);
    const stats = this.stats.casino.games.roulette;
    stats.games++;
    stats.wagered += spin.wagered;
    stats.won += spin.payout;
    this.casino.rouletteHistory.unshift(pocket);
    this.casino.rouletteHistory.length = Math.min(
      this.casino.rouletteHistory.length,
      CASINO.rouletteHistory,
    );
    this.events.emit('rouletteSpun', { spin });
    return spin;
  }

  /**
   * Deals a blackjack hand. With `useFreeChip` the stake is the free chip (no gold taken);
   * otherwise `stake` gold, up to CASINO.blackjackMaxStake.
   */
  blackjackDeal(stake: number, useFreeChip = false): BlackjackHand | CasinoError {
    const error = this.checkCasino();
    if (error) return error;
    if (this.blackjackInProgress) return 'handInProgress';
    if (useFreeChip) {
      if (this.casino.chips <= 0) return 'freeChip';
      stake = CASINO.chipValue;
    } else {
      if (!Number.isInteger(stake) || stake <= 0 || stake > CASINO.blackjackMaxStake) {
        return 'stake';
      }
      if (stake > this.gold) return 'gold';
    }
    const free = useFreeChip && this.useFreeChip(stake) ? stake : 0;
    this.addGold(-(stake - free));
    const hand = dealBlackjack(stake, free, () => drawCard(this.rng.gamble));
    this.casino.hand = hand;
    const stats = this.stats.casino.games.blackjack;
    stats.games++;
    stats.wagered += stake;
    this.events.emit('blackjackChanged', { hand, action: 'deal' });
    if (hand.status !== 'playing') this.settleBlackjack(hand);
    return hand;
  }

  /** « Tirer »: one more card for the player. */
  blackjackHit(): BlackjackHand | CasinoError {
    return this.blackjackAction('hit');
  }

  /** « Rester »: the dealer plays and the hand is settled. */
  blackjackStand(): BlackjackHand | CasinoError {
    return this.blackjackAction('stand');
  }

  /** « Doubler »: pays the stake once more (gold), one card, then stands. */
  blackjackDouble(): BlackjackHand | CasinoError {
    return this.blackjackAction('double');
  }

  /** Price of « Doubler » now (null when not allowed). */
  get blackjackDoublePrice(): number | null {
    const hand = this.casino.hand;
    if (!hand || hand.status !== 'playing' || hand.player.length !== 2) return null;
    return hand.stake;
  }

  private blackjackAction(
    action: 'hit' | 'stand' | 'double' | 'auto',
  ): BlackjackHand | CasinoError {
    // 'auto' (the wave starts) stands whatever the phase.
    if (action !== 'auto') {
      const error = this.checkCasino();
      if (error) return error;
    }
    const hand = this.casino.hand;
    if (!hand || hand.status !== 'playing') return 'noHand';
    const draw = () => drawCard(this.rng.gamble);
    if (action === 'double') {
      const price = this.blackjackDoublePrice;
      if (price === null) return 'cannotDouble';
      if (price > this.gold) return 'gold';
      this.addGold(-price);
      this.stats.casino.games.blackjack.wagered += price;
      doubleBlackjack(hand, draw);
    } else if (action === 'hit') hitBlackjack(hand, draw);
    else standBlackjack(hand, draw);
    this.events.emit('blackjackChanged', { hand, action });
    if (hand.status !== 'playing') this.settleBlackjack(hand);
    return hand;
  }

  private settleBlackjack(hand: BlackjackHand): void {
    if (hand.payout > 0) this.addGold(hand.payout);
    this.stats.casino.games.blackjack.won += hand.payout;
    this.stats.goldEarned += Math.max(0, hand.payout - (hand.stake - hand.freeStake));
    this.events.emit('blackjackSettled', { hand });
  }

  // --- treasurer, chests, relics ---------------------------------------------------

  /** Chance that the Goblin Treasurer shows up in a wave. */
  get treasurerChance(): number {
    return TREASURER.chance * (this.hasRelic('clover') ? RELIC_RULES.cloverMultiplier : 1);
  }

  get maxBetsPerWave(): number {
    return this.hasRelic('doubleBet') ? RELIC_RULES.doubleBetMax : BET_RULES.maxPerWave;
  }

  private get tileRarityBoost(): number {
    return this.hasRelic('compass') ? RELIC_RULES.compassRarityBoost : 1;
  }

  /**
   * Maybe adds the Goblin Treasurer to the wave just started: at a random time, from a
   * cursed portal if there is one. Always draws from the loot stream (deterministic).
   */
  private addTreasurerToSchedule(): void {
    if (this.wave < TREASURER.fromWave) return;
    const roll = this.rng.loot.next();
    if (!this.debugForceTreasurer && roll >= this.treasurerChance) return;
    this.debugForceTreasurer = false;
    const last = this.schedule.reduce((m, e) => Math.max(m, e.time), 0);
    const time = this.rng.loot.range(0, Math.max(1, last));
    const cursed = this.cursedPortals();
    const cursedIndex = cursed.findIndex(Boolean);
    const spawnIndex =
      cursedIndex >= 0 ? cursedIndex : this.rng.loot.int(0, Math.max(0, cursed.length - 1));
    this.schedule.push({ time, enemy: 'treasurer', spawnIndex });
    this.schedule.sort((a, b) => a.time - b.time);
  }

  /** Debug: brings the Treasurer now (mid-wave) or in the next wave. */
  debugSpawnTreasurer(): void {
    if (this.phase === 'wave') {
      this.schedule.splice(this.scheduleIndex, 0, {
        time: this.waveTime,
        enemy: 'treasurer',
        spawnIndex: 0,
      });
    } else {
      this.debugForceTreasurer = true;
    }
  }

  chestAt(x: number, z: number): Chest | undefined {
    return this.chests.find((c) => c.x === x && c.z === z);
  }

  /** Opens a chest dropped on the map. */
  openChest(chestId: number): LootReward | ChestError {
    if (this.isOver) return 'gameOver';
    const index = this.chests.findIndex((c) => c.id === chestId);
    const chest = this.chests[index];
    if (!chest) return 'noChest';
    this.chests.splice(index, 1);
    return this.giveChestLoot(chest);
  }

  canOpenRuins(x: number, z: number): boolean {
    return this.map.getCell(x, z)?.feature === 'ruins' && !this.openedRuins.has(`${x},${z}`);
  }

  /** Opens the chest of a ruins cell (once). */
  openRuins(x: number, z: number): LootReward | ChestError {
    if (this.isOver) return 'gameOver';
    if (this.map.getCell(x, z)?.feature !== 'ruins') return 'noChest';
    if (this.openedRuins.has(`${x},${z}`)) return 'opened';
    this.openedRuins.add(`${x},${z}`);
    return this.giveChestLoot({ id: -1, x, z, source: 'ruins' });
  }

  private giveChestLoot(chest: Chest): LootReward {
    const reward = openChestLoot(this.wave, this.relics, this.rng.loot, this.debugLootKind);
    this.debugLootKind = null;
    if (reward.gold > 0) this.earnGold(reward.gold);
    this.forgeTokens += reward.tokens;
    this.fortuneStones += reward.stones;
    if (reward.relic) this.gainRelic(reward.relic);
    this.stats.chestsOpened++;
    this.events.emit('chestOpened', { chest, reward });
    return reward;
  }

  /** Adds a relic; effects that change what is already on screen apply now. */
  gainRelic(id: RelicId): void {
    if (this.relics.includes(id)) return;
    this.relics.push(id);
    if (id === 'loadedDie' && this.betOffers) {
      this.betOffers = this.betOffers.map((b) => ({
        ...b,
        odds: b.odds + RELIC_RULES.loadedDieOdds,
      }));
    }
    this.events.emit('relicGained', { id });
  }

  /** Relics that can still be won. */
  get relicsLeft(): RelicId[] {
    return remainingRelics(this.relics);
  }

  // --- mines -------------------------------------------------------------------

  /**
   * Whether a Mine / Extractor fits on a cell: its own special cell (gold vein, mana source),
   * or any cell a tower could take (free, not a path, not blocked).
   */
  private checkBuildSite(x: number, z: number, own: FeatureId): BuildSiteError | null {
    const cell = this.map.getCell(x, z);
    if (!cell) return 'noCell';
    if (isPathKind(cell.kind)) return 'path';
    if (cell.feature !== own && isBlocked(cell)) return 'blocked';
    if (this.towerAt(x, z) || this.hasMine(x, z) || this.hasExtractor(x, z)) return 'occupied';
    return null;
  }

  checkMine(x: number, z: number): MineError | null {
    if (this.isOver) return 'gameOver';
    if (this.hasMine(x, z)) return 'built';
    const site = this.checkBuildSite(x, z, 'goldVein');
    if (site) return site;
    if (this.gold < MINE.cost) return 'gold';
    return null;
  }

  /** The cell is a gold vein (full income) / a mana source (full production). */
  isOnVein(x: number, z: number): boolean {
    return this.map.getCell(x, z)?.feature === 'goldVein';
  }

  isOnManaSource(x: number, z: number): boolean {
    return this.map.getCell(x, z)?.feature === 'manaSource';
  }

  /** Gold a mine pays per wave at a level (less away from a gold vein). */
  mineGold(mine: Pick<Mine, 'x' | 'z'>, level: number, unstable = false): number {
    const gold = mineIncome(level, unstable);
    return this.isOnVein(mine.x, mine.z) ? gold : Math.round(gold * MINE.offVeinMult);
  }

  /** Mana per second of an extractor on this cell (less away from a mana source). */
  extractorMana(x: number, z: number): number {
    return EXTRACTOR.manaPerSecond * (this.isOnManaSource(x, z) ? 1 : EXTRACTOR.offSourceMult);
  }

  /** Builds a level 1 Mine (any free cell, best on a gold vein): gold after every wave. */
  buildMine(x: number, z: number): MineError | null {
    const error = this.checkMine(x, z);
    if (error) return error;
    this.addGold(-MINE.cost);
    this.mines.push({ x, z, level: 1, unstable: false });
    this.events.emit('mineBuilt', { x, z });
    return null;
  }

  checkMineUpgrade(x: number, z: number): MineError | null {
    if (this.isOver) return 'gameOver';
    const mine = this.mineAt(x, z);
    if (!mine) return 'noMine';
    if (mine.level >= MINE_MAX_LEVEL) return 'max';
    if (this.gold < mineUpgradeCost(mine.level)) return 'gold';
    return null;
  }

  /** Raises a mine by one level (more gold per wave). Always succeeds once paid. */
  upgradeMine(x: number, z: number): MineError | null {
    const error = this.checkMineUpgrade(x, z);
    if (error) return error;
    const mine = this.mineAt(x, z) as Mine;
    this.addGold(-mineUpgradeCost(mine.level));
    mine.level++;
    this.events.emit('mineUpgraded', { x, z, level: mine.level });
    return null;
  }

  /**
   * Turns the « Filon instable » of a mine on or off (from MINE.unstable.fromLevel): it pays
   * more but may collapse after each wave. Free, and can be turned off at any time.
   */
  setMineUnstable(x: number, z: number, unstable: boolean): MineError | null {
    if (this.isOver) return 'gameOver';
    const mine = this.mineAt(x, z);
    if (!mine) return 'noMine';
    if (unstable && mine.level < MINE.unstable.fromLevel) return 'level';
    if (mine.unstable === unstable) return null;
    mine.unstable = unstable;
    this.events.emit('mineUnstableChanged', { x, z, unstable });
    return null;
  }

  /**
   * Pays every mine at the end of a wave, then rolls the collapse of the unstable ones (in
   * build order, on the gamble stream): a collapsed mine falls back to
   * MINE.unstable.collapseLevel and its vein is stable again.
   */
  private payMines(): number {
    let gold = 0;
    for (const mine of this.mines) {
      gold += this.mineGold(mine, mine.level, mine.unstable);
      if (!mine.unstable || !this.rng.gamble.chance(MINE.unstable.collapseChance)) continue;
      const fromLevel = mine.level;
      mine.level = Math.min(mine.level, MINE.unstable.collapseLevel);
      mine.unstable = false;
      this.stats.minesCollapsed++;
      this.events.emit('mineCollapsed', { x: mine.x, z: mine.z, fromLevel, level: mine.level });
    }
    return gold;
  }

  // --- mana extractors -------------------------------------------------------------

  checkExtractor(x: number, z: number): ExtractorError | null {
    if (this.isOver) return 'gameOver';
    if (this.hasExtractor(x, z)) return 'built';
    const site = this.checkBuildSite(x, z, 'manaSource');
    if (site) return site;
    if (this.gold < EXTRACTOR.cost) return 'gold';
    return null;
  }

  /** Builds an Extractor (any free cell, best on a mana source): mana during every wave. */
  buildExtractor(x: number, z: number): ExtractorError | null {
    const error = this.checkExtractor(x, z);
    if (error) return error;
    this.addGold(-EXTRACTOR.cost);
    this.extractors.push({ x, z });
    this.events.emit('extractorBuilt', { x, z });
    return null;
  }

  /** Debug: cycles the mana override (normal, dry, unlimited). */
  debugCycleMana(): ManaDebug {
    const order: readonly ManaDebug[] = ['normal', 'dry', 'unlimited'];
    this.debugMana = order[(order.indexOf(this.debugMana) + 1) % order.length] as ManaDebug;
    return this.debugMana;
  }

  // --- simulation ------------------------------------------------------------

  tick(dt: number): void {
    if (this.isOver) return;
    if (this.phase === 'wave') {
      this.waveTime += dt;
      this.spawnDue();
      this.updateMana(dt);
    }
    updateEnemyAbilities(this.enemies, dt);
    this.callReinforcements();
    this.applyLava();
    this.applyFireFields(dt);
    this.applyPoisonClouds();
    this.applyDamageOverTime(dt);
    updateSoldiers(this.soldiers, this.soldierWorld(), dt);
    this.moveEnemies(dt);
    if (this.isOver) return;
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    if (this.phase === 'wave') this.updateBets();
    this.cleanup();
    this.checkWaveEnd();
  }

  private prepareNextWave(): void {
    if (!this.endless && this.wave >= this.totalWaves) {
      this.nextWave = null;
      return;
    }
    const n = this.wave + 1;
    const biome = BIOMES[this.biome];
    this.nextWave =
      this.fixedWaves?.[n - 1] ??
      generateWave(n, this.spawnPoints().length, this.rng.waves, {
        enemies: biome.enemies,
        bosses: biome.bosses,
        budgetMult:
          biome.waveBudgetMult *
          (n === this.totalWaves ? this.threat.lastWaveBudgetMult : 1) *
          endlessBudgetMult(n, this.totalWaves),
      });
    this.prepareBets();
  }

  // --- bets --------------------------------------------------------------------

  /** Draws the bets of the coming wave (from wave BET_RULES.fromWave, if none placed yet). */
  private prepareBets(): void {
    if (this.activeBets.length > 0) return;
    const n = this.wave + 1;
    if (n < BET_RULES.fromWave || !this.nextWave) {
      this.betOffers = null;
      return;
    }
    const heavyEnemy = this.nextWave.groups.some((g) => ENEMIES[g.enemy].heavy === true);
    this.betOffers = drawBets(
      {
        unlocked: this.unlockedTowers,
        heavyEnemy,
        treasurer: n >= TREASURER.fromWave,
        blitzSeconds: this.blitzLimit(),
        oddsBonus: this.hasRelic('loadedDie') ? RELIC_RULES.loadedDieOdds : 0,
      },
      this.rng.gamble,
    );
    this.events.emit('betsOffered', { offers: this.betOffers });
  }

  /** Blitz time limit of the next wave (from its spawn schedule and the routes). */
  blitzLimit(): number {
    if (!this.nextWave) return 0;
    const portals = this.spawnPoints();
    const schedule = buildSpawnSchedule(
      this.nextWave,
      portals.length,
      this.cursedPortals(),
      CURSE.enemyMultiplier,
    );
    const last = schedule.reduce((m, e) => Math.max(m, e.time), 0);
    const shortest = Math.min(...portals.map((p) => this.map.routeFrom(p).length - 1));
    const speed =
      schedule.reduce((sum, e) => sum + ENEMIES[e.enemy].speed, 0) / Math.max(1, schedule.length);
    return blitzSeconds(last, shortest, speed);
  }

  /** Gold a stake fraction (0.25 / 0.5 / 1) would put on the table right now. */
  stakeFor(fraction: number): number {
    return Math.floor(this.gold * fraction);
  }

  checkBet(offerIndex: number, fraction: number): BetError | null {
    if (this.isOver) return 'gameOver';
    if (this.phase !== 'prep') return 'notNow';
    if (this.choicePending) return 'choice';
    if (!this.betOffers?.[offerIndex]) return 'noOffer';
    if (this.activeBets.length >= this.maxBetsPerWave) return 'limit';
    if (this.stakeFor(fraction) < 1) return 'gold';
    return null;
  }

  /**
   * Places a bet: the stake leaves the gold right away (so it is locked: it can't be spent
   * on towers) and comes back x odds if the bet is won.
   */
  placeBet(offerIndex: number, fraction: number): BetError | null {
    const error = this.checkBet(offerIndex, fraction);
    if (error) return error;
    const offers = this.betOffers as BetOffer[];
    const offer = offers[offerIndex] as BetOffer;
    const stake = this.stakeFor(fraction);
    this.addGold(-stake);
    const bet: ActiveBet = { ...offer, stake, status: 'pending' };
    this.activeBets.push(bet);
    this.betOffers = offers.filter((_, i) => i !== offerIndex);
    this.events.emit('betPlaced', { bet });
    return null;
  }

  /** Takes a bet back before the wave starts (the stake is refunded). */
  cancelBet(index: number): boolean {
    if (this.phase !== 'prep' || this.isOver) return false;
    const bet = this.activeBets[index];
    if (!bet) return false;
    this.activeBets.splice(index, 1);
    this.addGold(bet.stake);
    const { stake: _stake, status: _status, ...offer } = bet;
    void _stake;
    void _status;
    this.betOffers = [...(this.betOffers ?? []), offer];
    return true;
  }

  /** Gold locked in the bets of the current wave. */
  get lockedGold(): number {
    return this.activeBets.reduce((sum, b) => sum + b.stake, 0);
  }

  /** Updates early results (a leak loses Sans fuite immediately...). */
  private updateBets(): void {
    for (const bet of this.activeBets) {
      if (bet.status !== 'pending') continue;
      const status = evaluateBet(bet, this.waveTracker, this.waveTime, false);
      if (status !== 'pending') {
        bet.status = status;
        this.events.emit('betDecided', { bet });
      }
    }
  }

  /** Pays the bets at the end of the wave (or loses them on defeat). */
  private resolveBets(defeat: boolean): void {
    let purseUsed = false;
    for (const bet of this.activeBets) {
      let status: BetStatus =
        bet.status !== 'pending'
          ? bet.status
          : evaluateBet(bet, this.waveTracker, this.waveTime, true);
      if (defeat && status !== 'refunded') status = 'lost';
      if (this.debugBetOutcome && !defeat) status = this.debugBetOutcome;
      bet.status = status;
      if (status === 'won') {
        const r = CASINO.chipRewards;
        this.waveChips += BETS[bet.id].waveModifier ? r.challengeWon : r.betWon;
      }
      let payout =
        status === 'won' ? Math.round(bet.stake * bet.odds) : status === 'refunded' ? bet.stake : 0;
      // Bourse percée: the first lost bet of the wave gives half its stake back.
      if (status === 'lost' && this.hasRelic('leakyPurse') && !purseUsed) {
        purseUsed = true;
        payout = Math.floor(bet.stake * RELIC_RULES.leakyPurseRefund);
      }
      if (payout > 0) {
        this.addGold(payout);
        this.stats.goldEarned += Math.max(0, payout - bet.stake);
      }
      this.betHistory.push({
        wave: this.wave,
        id: bet.id,
        stake: bet.stake,
        odds: bet.odds,
        status,
        payout,
      });
      this.events.emit('betResolved', { bet, payout });
    }
    this.activeBets = [];
  }

  private spawnDue(): void {
    const portals = this.spawnPoints();
    while (this.scheduleIndex < this.schedule.length) {
      const entry = this.schedule[this.scheduleIndex] as SpawnEntry;
      if (entry.time > this.waveTime) break;
      this.scheduleIndex++;
      const portal = portals[entry.spawnIndex % portals.length];
      if (!portal) continue;
      const route = this.map.routeFrom(portal);
      const goldMult =
        (this.isRouteCursed(route) ? CURSE.goldMultiplier : 1) *
        (this.waveModifiers.curse ? SLOTS.curseGoldMult : 1);
      const enemy = createEnemy(
        this.nextId++,
        entry.enemy,
        this.wave,
        route,
        goldMult,
        this.enemyMods(entry.enemy),
      );
      if (ENEMIES[entry.enemy].treasurer) {
        this.waveTracker.treasurerSpawned = true;
        this.stats.treasurers.spawned++;
        this.events.emit('treasurerSpawned', { id: enemy.id });
      }
      this.enemies.push(enemy);
      this.events.emit('enemySpawned', { id: enemy.id, type: enemy.type });
    }
  }

  /** Burns and poison tick (they ignore armor; resistances and synergies apply). */
  private applyDamageOverTime(dt: number): void {
    for (const e of this.enemies) {
      if (e.alive && e.burnLeft > 0) {
        const step = Math.min(dt, e.burnLeft);
        e.burnLeft -= step;
        const mult = resistMult(e.type, 'fire') * this.synergyMult(e.burnTowerId, e);
        this.dealDamage(e, e.burnDps * step * mult, e.burnTowerId);
        if (e.burnLeft <= 0) e.burnDps = 0;
      }
      if (e.alive && e.poisonLeft > 0) {
        const step = Math.min(dt, e.poisonLeft);
        e.poisonLeft -= step;
        const mult = resistMult(e.type, 'poison') * this.synergyMult(e.poisonTowerId, e);
        this.dealDamage(e, e.poisonDps * step * mult, e.poisonTowerId);
        if (e.poisonLeft <= 0) {
          e.poisonDps = 0;
          e.healReduction = 0;
        }
      }
    }
  }

  /**
   * Poison towers: every enemy inside a cloud is poisoned (clouds add up). The poison
   * lingers UPGRADE_RULES.poisonLinger seconds after leaving the cloud.
   */
  private applyPoisonClouds(): void {
    const clouds = this.towers.filter((t) => TOWERS[t.type].attack === 'aura');
    if (clouds.length === 0) return;
    const stats = clouds.map((t) => this.statsOf(t));
    for (const e of this.enemies) {
      if (!e.alive) continue;
      let dps = 0;
      let best = 0;
      let reduction = 0;
      let towerId = 0;
      clouds.forEach((t, i) => {
        const s = stats[i] as TowerStats;
        if ((e.x - t.x) ** 2 + (e.z - t.z) ** 2 > s.range * s.range) return;
        const towerDps = poisonDps(s);
        dps += towerDps;
        reduction = Math.max(reduction, s.healReduction);
        if (towerDps > best) {
          best = towerDps;
          towerId = t.id;
        }
      });
      if (dps <= 0) continue;
      e.poisonDps = dps;
      e.poisonLeft = UPGRADE_RULES.poisonLinger;
      e.healReduction = reduction;
      e.poisonTowerId = towerId;
    }
  }

  /** Whether an enemy is in a state a synergy card looks at. */
  private hasStatus(e: Enemy, status: EnemyStatus): boolean {
    switch (status) {
      case 'slowed':
        return isSlowed(e) || e.freezeLeft > 0;
      case 'burning':
        return e.burnLeft > 0;
      case 'poisoned':
        return e.poisonLeft > 0;
    }
  }

  /** Damage multiplier of a tower against an enemy, from the synergy cards taken. */
  synergyMult(towerId: number, e: Enemy): number {
    if (this.synergies.length === 0 || towerId === 0) return 1;
    const type = this.towerById(towerId)?.type;
    let mult = 1;
    for (const s of this.synergies) {
      if (s.attacker === type && this.hasStatus(e, s.when)) mult += s.bonus;
    }
    return mult;
  }

  private moveEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (moveEnemy(e, dt)) {
        e.alive = false;
        if (ENEMIES[e.type].treasurer) {
          // The Treasurer just runs away with his gold: no damage, not a leak.
          this.events.emit('treasurerEscaped', { id: e.id });
          continue;
        }
        this.stats.leaked++;
        this.waveTracker.leaks++;
        const damage = ENEMIES[e.type].castleDamage;
        this.castleHp = Math.max(0, this.castleHp - damage);
        this.events.emit('enemyLeaked', { id: e.id, type: e.type, damage });
        this.events.emit('castleDamaged', { hp: this.castleHp, damage });
        if (this.castleHp <= 0) {
          this.phase = 'defeat';
          this.resolveBets(true);
          this.events.emit('gameOver', { result: 'defeat', wave: this.wave });
          return;
        }
      }
    }
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      const attack = TOWERS[t.type].attack;
      // Poison clouds: applyPoisonClouds; barracks: their soldiers fight (updateSoldiers).
      if (attack === 'aura' || attack === 'melee') continue;
      t.cooldown = Math.max(0, t.cooldown - dt);
      if (t.cooldown > 0) continue;
      const stats = this.statsOf(t);
      const targets = selectTargets(t, stats, this.enemies, stats.multiShot);
      const first = targets[0];
      if (!first) continue;
      t.cooldown = 1 / stats.fireRate;
      t.aimX = first.x;
      t.aimZ = first.z;
      if (stats.attack === 'nova') {
        this.castFrostNova(t, stats);
        continue;
      }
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
      burnDuration: stats.burnDuration,
      stunChance: stats.stunChance,
      armorShred: stats.armorShred,
      slow: stats.slow,
      slowDuration: stats.slowDuration,
      freezeChance: stats.freezeChance,
      fireFieldDps: stats.fireFieldDps,
      fireFieldSeconds: stats.fireFieldSeconds,
      critChance: stats.critChance,
    };
    // Lobbed shot: same flight time whatever the distance (a slow, far ball is dodgeable).
    const distance = Math.hypot(target.x - t.x, target.z - t.z);
    const speed =
      stats.lobSeconds > 0
        ? Math.max(distance / stats.lobSeconds, UPGRADE_RULES.minLobSpeed)
        : stats.projectileSpeed;
    const kind: ProjectileKind =
      stats.attack === 'cannonball' || stats.attack === 'firebolt' ? stats.attack : 'bolt';
    const p: Projectile = {
      id: this.nextId++,
      kind,
      towerId: t.id,
      targetId: target.id,
      speed,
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

  /** Ice tower: a frost wave that hits (and slows) every enemy in range at once. */
  private castFrostNova(t: Tower, stats: TowerStats): void {
    const r2 = stats.range * stats.range;
    for (const e of this.enemies) {
      if (!e.alive || (e.x - t.x) ** 2 + (e.z - t.z) ** 2 > r2) continue;
      this.hitEnemy(e, stats.damage, t.id, stats);
    }
    this.events.emit('frostNova', { towerId: t.id, x: t.x, z: t.z, radius: stats.range });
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

  /**
   * One hit of a tower on an enemy: damage (crit, synergies, armor), then the on-hit effects
   * (burn, slow, shrapnel, stun or freeze). Random rolls use the combat stream.
   */
  private hitEnemy(e: Enemy, rawDamage: number, towerId: number, stats: HitEffects): void {
    if (!e.alive) return;
    const crit = stats.critChance > 0 && this.rng.combat.chance(stats.critChance);
    if (crit) this.events.emit('criticalHit', { x: e.x, z: e.z, towerId });
    const dmg = damageAfterArmor(
      rawDamage * (crit ? FORGE.critMultiplier : 1) * this.synergyMult(towerId, e),
      stats.damageType,
      effectiveArmor(e),
      stats.armorPierce,
      stats.ignoreArmor,
      e.magicShield,
    );
    if (stats.burnDps > 0) {
      if (stats.burnDps >= e.burnDps || e.burnLeft <= 0) {
        e.burnDps = stats.burnDps;
        e.burnTowerId = towerId;
      }
      e.burnLeft = Math.max(e.burnLeft, stats.burnDuration);
    }
    if (stats.slow > 0) slowEnemy(e, stats.slow, stats.slowDuration);
    if (stats.armorShred > 0) {
      e.armorShred = Math.max(e.armorShred, stats.armorShred);
      e.armorShredLeft = UPGRADE_RULES.armorShredDuration;
    }
    // Stun (cannon) and freeze (ice): no roll at all while the enemy can't be held.
    if (canBeHeld(e) && !isHeld(e)) {
      if (stats.freezeChance > 0 && this.rng.combat.chance(stats.freezeChance)) {
        holdEnemy(e, UPGRADE_RULES.freezeDuration, true);
        this.events.emit('enemyHeld', { id: e.id, x: e.x, z: e.z, freeze: true });
      } else if (stats.stunChance > 0 && this.rng.combat.chance(stats.stunChance)) {
        holdEnemy(e, UPGRADE_RULES.stunDuration, false);
        this.events.emit('enemyHeld', { id: e.id, x: e.x, z: e.z, freeze: false });
      }
    }
    this.events.emit('enemyDamaged', { id: e.id, x: e.x, z: e.z, amount: dmg, crit });
    this.dealDamage(e, dmg, towerId);
  }

  /** What the soldiers see of the run and how their actions come back (core/soldiers.ts). */
  private soldierWorld(): SoldierWorld {
    return {
      towers: this.towers,
      enemies: this.enemies,
      wave: this.wave,
      inWave: this.phase === 'wave',
      statsOf: (t) => this.statsOf(t),
      strike: (s, e, tower, stats) => {
        this.events.emit('soldierStrike', { id: s.id, enemyId: e.id, x: e.x, z: e.z });
        this.hitEnemy(e, stats.damage, tower.id, stats);
      },
      soldierSpawned: (s) =>
        this.events.emit('soldierSpawned', { id: s.id, towerId: s.towerId, x: s.x, z: s.z }),
      soldierDied: (s) =>
        this.events.emit('soldierDied', { id: s.id, towerId: s.towerId, x: s.x, z: s.z }),
      enemyBrokeFree: (e) => this.events.emit('enemyBrokeFree', { id: e.id, x: e.x, z: e.z }),
    };
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.done) continue;
      const target = this.enemies.find((e) => e.id === p.targetId && e.alive);
      // Cannonballs are lobbed at a point: they don't follow their target.
      if (target && p.kind !== 'cannonball') {
        p.targetX = target.x;
        p.targetZ = target.z;
      }
      if (!stepProjectile(p, dt)) continue;
      p.done = true;
      this.resolveImpact(p, target);
    }
  }

  private resolveImpact(p: Projectile, target: Enemy | undefined): void {
    const stats = p.hit;
    if (p.hit.splashRadius > 0) {
      // Cannonballs explode where they land, even if the target died on the way.
      const r2 = p.hit.splashRadius * p.hit.splashRadius;
      for (const e of this.enemies) {
        if (e.alive && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 <= r2) {
          this.hitEnemy(e, p.hit.damage, p.towerId, stats);
        }
      }
      if (p.kind === 'cannonball') {
        this.events.emit('explosion', { x: p.x, z: p.z, radius: p.hit.splashRadius });
      }
      if (p.hit.fireFieldDps > 0 && p.hit.fireFieldSeconds > 0) {
        const field: FireField = {
          x: p.x,
          z: p.z,
          radius: p.hit.splashRadius,
          dps: p.hit.fireFieldDps,
          left: p.hit.fireFieldSeconds,
          towerId: p.towerId,
        };
        this.fireFields.push(field);
        this.events.emit('fireField', {
          x: field.x,
          z: field.z,
          radius: field.radius,
          seconds: field.left,
        });
      }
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
    const type = towerId > 0 ? this.towerById(towerId)?.type : undefined;
    if (type) this.stats.damageByTower[type] += Math.min(amount, e.hp);
    e.hp -= amount;
    if (e.hp <= 0) this.killEnemy(e, towerId);
  }

  private killEnemy(enemy: Enemy, towerId: number): void {
    enemy.alive = false;
    enemy.hp = 0;
    const gold = ENEMIES[enemy.type].gold * enemy.goldMult;
    this.earnGold(gold);
    const tower = this.towerById(towerId);
    if (tower) {
      tower.kills++;
      this.stats.killsByTower[tower.type]++;
    }
    if (this.phase === 'wave') {
      trackKill(this.waveTracker, enemy.type, tower?.type);
    }
    if (ENEMIES[enemy.type].boss) this.stats.bossesKilled++;
    this.splitEnemy(enemy);
    if (ENEMIES[enemy.type].treasurer) {
      this.waveTracker.treasurerKilled = true;
      this.stats.treasurers.killed++;
      const chest: Chest = {
        id: this.nextId++,
        x: Math.round(enemy.x),
        z: Math.round(enemy.z),
        source: 'treasurer',
      };
      this.chests.push(chest);
      this.events.emit('chestDropped', { chest });
    }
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
    this.resolveBets(false);
    // Casino chips: the challenges of the wave (won bets, no leak at all).
    if (this.waveTracker.leaks === 0) this.waveChips += CASINO.chipRewards.perfectWave;
    if (this.waveChips > 0) {
      const amount = this.waveChips;
      this.earnChips(amount);
      this.events.emit('casinoChipsEarned', {
        amount,
        total: this.casino.chips,
        perfect: this.waveTracker.leaks === 0,
      });
    }
    this.waveChips = 0;
    this.waveModifiers = { fireRateBuff: false, curse: false };
    this.waveManaEfficiency = 1;
    const bonus = ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave * this.wave;
    const mineGold = this.payMines();
    this.earnGold(bonus + mineGold);
    this.events.emit('waveCompleted', { wave: this.wave, bonus, mineGold });
    if (this.endless) {
      const skulls = Math.min(META.endlessSkullsPerWave, META.endlessSkullCap - this.endlessSkulls);
      this.endlessSkulls += skulls;
      this.events.emit('endlessWaveCleared', {
        wave: this.wave,
        skulls,
        totalSkulls: this.endlessSkulls,
      });
    } else if (this.wave >= this.totalWaves) {
      this.phase = 'victory';
      this.events.emit('gameOver', { result: 'victory', wave: this.wave });
      return;
    }
    this.beginPrep();
  }

  /**
   * Endless mode: after the victory, goes on with wave totalWaves + 1 and the next ones
   * (same run: towers, map, relics...). Only possible on the victory screen, once.
   */
  continueEndless(): boolean {
    if (this.phase !== 'victory' || this.endless) return false;
    this.endless = true;
    this.beginPrep();
    this.events.emit('endlessStarted', { wave: this.wave + 1 });
    return true;
  }

  /** After a wave: back to the preparation, with the tile / card choices and the next wave. */
  private beginPrep(): void {
    this.phase = 'prep';
    this.fireFields.length = 0;
    healSoldiers(this.soldiers);
    // Grow the map before generating the next wave: new portals raise its budget.
    if (this.wave % TILE_DECK.expandEvery === 0) {
      if (this.expansion === 'random') this.expandMap();
      if (this.expansion === 'choice') {
        const offers = drawOffers(this.map, this.rng.map, this.tileRarityBoost, this.rng.mana);
        if (offers.length > 0) {
          this.tileChoice = { offers, rerolls: 0 };
          this.events.emit('tilesOffered', { offers, rerolled: false });
        }
      }
    }
    if (this.cardsEnabled && this.wave % CARD_RULES.every === 0) {
      this.cardChoice = this.drawCardOffer();
      this.cardRerolls = 0;
      this.events.emit('cardsOffered', { cards: this.cardChoice });
    }
    this.prepareNextWave();
  }

  /** Gold the player earns (counts in the end-of-run stats). */
  private earnGold(amount: number): void {
    this.stats.goldEarned += amount;
    this.addGold(amount);
  }

  /** HP / speed changes of a new enemy: Threat level, and the biome's tougher bosses. */
  private enemyMods(type: EnemyId): EnemyMods {
    const boss = ENEMIES[type].boss === true;
    return {
      hpMult:
        BIOMES[this.biome].enemyHpMult *
        this.threat.enemyHpMult *
        endlessHpMult(this.wave, this.totalWaves) *
        (boss ? BIOMES[this.biome].bossHpMult * this.threat.bossHpMult : 1) *
        this.betModifier.hpMult,
      speedMult: this.threat.enemySpeedMult * this.betModifier.speedMult,
    };
  }

  /** An enraged boss with reinforcements (Orc Overlord) calls them once, behind it. */
  private callReinforcements(): void {
    for (const boss of [...this.enemies]) {
      const call = ENEMIES[boss.type].reinforcements;
      if (!call || !boss.alive || !boss.enraged || boss.reinforced) continue;
      boss.reinforced = true;
      let n = 0;
      for (const { enemy, count } of call.enemies) {
        for (let i = 0; i < count; i++) {
          n++;
          const e = createEnemy(
            this.nextId++,
            enemy,
            this.wave,
            boss.route,
            boss.goldMult,
            this.enemyMods(enemy),
          );
          setProgress(e, boss.progress - n * call.spacing);
          this.enemies.push(e);
          this.events.emit('enemySpawned', { id: e.id, type: e.type });
        }
      }
      this.events.emit('reinforcementsCalled', { id: boss.id, type: boss.type });
    }
  }

  /** Cells next to lava, with their burn (rebuilt when the map grows). */
  private lavaCells = new Map<string, number>();
  private lavaCellCount = -1;

  /** Lava burns enemies walking next to it (refreshes a short burn). */
  /**
   * Circles of fire left by upgraded cannons: every enemy standing in one burns (the
   * strongest burn wins, credited to the cannon). They fade after their lifetime.
   */
  private applyFireFields(dt: number): void {
    for (let i = this.fireFields.length - 1; i >= 0; i--) {
      const f = this.fireFields[i] as FireField;
      f.left -= dt;
      if (f.left <= 0) {
        this.fireFields.splice(i, 1);
        continue;
      }
      const r2 = f.radius * f.radius;
      for (const e of this.enemies) {
        if (!e.alive || (e.x - f.x) ** 2 + (e.z - f.z) ** 2 > r2) continue;
        if (e.burnDps <= f.dps || e.burnLeft <= 0) {
          e.burnDps = f.dps;
          e.burnTowerId = f.towerId;
        }
        e.burnLeft = Math.max(e.burnLeft, UPGRADE_RULES.fireFieldBurnLinger);
      }
    }
  }

  private applyLava(): void {
    const cells = this.map.cellList;
    if (cells.length !== this.lavaCellCount) {
      this.lavaCellCount = cells.length;
      this.lavaCells.clear();
      for (const c of cells) {
        const dps = c.decor ? DECOR[c.decor].burnDps : undefined;
        if (!dps) continue;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const key = `${c.x + dx},${c.z + dz}`;
            this.lavaCells.set(key, Math.max(this.lavaCells.get(key) ?? 0, dps));
          }
        }
      }
    }
    if (this.lavaCells.size === 0) return;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dps = this.lavaCells.get(`${Math.round(e.x)},${Math.round(e.z)}`);
      if (!dps) continue;
      if (e.burnDps <= dps) {
        e.burnDps = dps;
        e.burnTowerId = 0;
        e.burnLeft = Math.max(e.burnLeft, LAVA_BURN_SECONDS);
      }
    }
  }

  /** A dying enemy that splits (Troll King) leaves its children on the same spot. */
  private splitEnemy(parent: Enemy): void {
    const split = ENEMIES[parent.type].splitInto;
    if (!split) return;
    for (let i = 0; i < split.count; i++) {
      const child = createEnemy(
        this.nextId++,
        split.enemy,
        this.wave,
        parent.route,
        parent.goldMult,
        this.enemyMods(split.enemy),
      );
      setProgress(child, parent.progress - i * split.spacing);
      this.enemies.push(child);
      this.events.emit('enemySpawned', { id: child.id, type: child.type });
    }
  }

  private addGold(delta: number): void {
    if (delta === 0) return;
    this.gold += delta;
    this.events.emit('goldChanged', { gold: this.gold, delta });
  }
}
