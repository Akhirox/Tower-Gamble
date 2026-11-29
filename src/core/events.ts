/**
 * Typed event bus. Core logic emits, UI / audio / render listen.
 * Add new events to {@link GameEvents} as phases introduce them.
 */
import type { EnemyId } from '../data/enemies';
import type { DecorId, TileType } from '../data/map';
import type { TowerId } from '../data/towers';
import type { CardId } from '../data/cards';
import type { TileOffer } from './map/tileDeck';
import type { TileMeta } from './map/worldMap';
import type { Chest, ForgeRoll, SlotSpin } from './runState';
import type { SlotOutcome } from './slots';
import type { LootReward } from './loot';
import type { RelicId } from '../data/relics';
import type { ActiveBet, BetOffer } from './bets';
import type { BlackjackHand, RouletteSpin } from './casino';

export type GameOverResult = 'victory' | 'defeat';

export interface GameEvents {
  runStarted: { seed: number };
  pausedChanged: { paused: boolean };
  speedChanged: { speed: number };
  goldChanged: { gold: number; delta: number };
  castleDamaged: { hp: number; damage: number };
  waveStarted: { wave: number; total: number };
  waveCompleted: { wave: number; bonus: number; mineGold: number };
  enemySpawned: { id: number; type: EnemyId };
  enemyKilled: { id: number; type: EnemyId; gold: number; x: number; z: number; towerId: number };
  enemyLeaked: { id: number; type: EnemyId; damage: number };
  towerPlaced: { id: number; type: TowerId; x: number; z: number };
  /** The towers picked before the first wave. */
  startingTowersChosen: { types: TowerId[] };
  /** A locked tower was bought during the run. */
  towerUnlocked: { type: TowerId; price: number };
  /** An enemy was stunned (cannon) or frozen solid (ice). */
  enemyHeld: { id: number; x: number; z: number; freeze: boolean };
  projectileFired: { id: number; towerId: number };
  towerUpgraded: { id: number; path: 0 | 1; level: number };
  towerSold: { id: number; refund: number };
  /** Instant chain lightning: tower position then every enemy hit, in grid coordinates. */
  lightning: { towerId: number; points: { x: number; z: number }[] };
  explosion: { x: number; z: number; radius: number };
  /** An upgraded cannon's impact sets the ground on fire (radius in cells, lifetime in s). */
  fireField: { x: number; z: number; radius: number; seconds: number };
  /** An ice tower releases a frost wave (radius in cells). */
  frostNova: { towerId: number; x: number; z: number; radius: number };
  /** A tile was added to the map (tile coordinates). */
  tilePlaced: { tx: number; tz: number; index: number; type: TileType; meta: TileMeta };
  /** The player must pick 1 of these tiles (or rerolled them). */
  tilesOffered: { offers: TileOffer[]; rerolled: boolean };
  cardsOffered: { cards: CardId[] };
  cardTaken: { id: CardId };
  mineBuilt: { x: number; z: number };
  mineUpgraded: { x: number; z: number; level: number };
  /** The « Filon instable » of a mine was turned on or off. */
  mineUnstableChanged: { x: number; z: number; unstable: boolean };
  /** An unstable mine collapsed at the end of a wave: back to `level`, vein stable again. */
  mineCollapsed: { x: number; z: number; fromLevel: number; level: number };
  extractorBuilt: { x: number; z: number };
  /** First moment of a wave when the magic towers lack mana (efficiency below 1). */
  manaShortage: { efficiency: number };
  forgeRolled: ForgeRoll;
  forgeResolved: { roll: ForgeRoll; kept: boolean };
  criticalHit: { x: number; z: number; towerId: number };
  /** A boss enraged and called reinforcements (Orc Overlord). */
  reinforcementsCalled: { id: number; type: EnemyId };
  /** A tower hit (burn ticks excluded), after armor. For floating damage numbers. */
  enemyDamaged: { id: number; x: number; z: number; amount: number; crit: boolean };
  treasurerSpawned: { id: number };
  treasurerEscaped: { id: number };
  chestDropped: { chest: Chest };
  chestOpened: { chest: Chest; reward: LootReward };
  relicGained: { id: RelicId };
  slotSpun: { spin: SlotSpin };
  slotCollected: { spin: SlotSpin; outcome: SlotOutcome };
  /** The casino gives its free chip of the preparation (gold value of the stake). */
  /** Casino chips won by the challenges of the wave that just ended. */
  casinoChipsEarned: { amount: number; total: number; perfect: boolean };
  rouletteSpun: { spin: RouletteSpin };
  /** A blackjack hand was dealt or played ('auto': it stood because the wave started). */
  blackjackChanged: { hand: BlackjackHand; action: 'deal' | 'hit' | 'stand' | 'double' | 'auto' };
  /** A blackjack hand is over and paid. */
  blackjackSettled: { hand: BlackjackHand };
  betsOffered: { offers: BetOffer[] };
  betPlaced: { bet: ActiveBet };
  /** A bet was decided before the end of the wave (e.g. a leak loses "Sans fuite"). */
  betDecided: { bet: ActiveBet };
  betResolved: { bet: ActiveBet; payout: number };
  decorCleared: { x: number; z: number; decor: DecorId; cost: number };
  gameOver: { result: GameOverResult; wave: number };
  /** The player chose to go on after the victory: endless waves start (Phase 13). */
  endlessStarted: { wave: number };
  /** A barracks soldier appeared (new barracks, upgrade, respawn). Grid coordinates. */
  soldierSpawned: { id: number; towerId: number; x: number; z: number };
  soldierDied: { id: number; towerId: number; x: number; z: number };
  /** A soldier's sword hit on an enemy (sound, swing). */
  soldierStrike: { id: number; enemyId: number; x: number; z: number };
  /** A boss held by a soldier broke free (it can't be blocked again for a few seconds). */
  enemyBrokeFree: { id: number; x: number; z: number };
  /** The player moved a barracks' rally point. */
  rallyMoved: { towerId: number; x: number; z: number };
  /** An endless wave was cleared: Crânes d'or earned now (0 once the cap is reached). */
  endlessWaveCleared: { wave: number; skulls: number; totalSkulls: number };
}

type Handler<P> = (payload: P) => void;

export class EventBus<Events extends object> {
  private handlers = new Map<keyof Events, Set<Handler<never>>>();

  /** Subscribes and returns an unsubscribe function. */
  on<K extends keyof Events>(type: K, handler: Handler<Events[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(type, handler);
  }

  once<K extends keyof Events>(type: K, handler: Handler<Events[K]>): () => void {
    const off = this.on(type, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  off<K extends keyof Events>(type: K, handler: Handler<Events[K]>): void {
    this.handlers.get(type)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    // Copy so handlers may unsubscribe while being called.
    for (const handler of [...set]) (handler as Handler<Events[K]>)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}

export type GameEventBus = EventBus<GameEvents>;

export function createGameEventBus(): GameEventBus {
  return new EventBus<GameEvents>();
}
