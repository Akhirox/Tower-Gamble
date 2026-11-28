import type { TowerId } from './towers';

/**
 * Mana (Phase 12). Magic towers (Wizard, Ice, Fire, Poison) consume mana every second of a
 * wave; Crossbow and Cannon consume nothing. The castle produces a little mana and keeps a
 * small reserve; extractors built on mana sources (a tile feature) produce more.
 *
 * When production + reserve can't cover the consumption, ALL magic towers run at the same
 * efficiency = clamp(supply / demand, minEfficiency, 1), applied to their fire rate (and so
 * to the damage per second of the poison clouds). Never below minEfficiency.
 */
export const MANA = {
  /**
   * Mana per second consumed by each tower during a wave (0 = not a magic tower). Flat per
   * tower: upgrading a magic tower is "free" in mana, building more of them is not.
   */
  upkeep: {
    crossbow: 0,
    cannon: 0,
    wizard: 1,
    ice: 0.5,
    fire: 0.75,
    poison: 0.75,
    barracks: 0,
  } as Record<TowerId, number>,
  /**
   * The castle's own production (mana per second during a wave): a start without any mana
   * source still runs 3 to 4 magic towers at full power.
   */
  castleProduction: 4,
  /** Reserve of the castle, refilled before each wave: covers the first seconds of a shortage. */
  reserve: 40,
  /** Magic towers never run below this efficiency (share of their fire rate). */
  minEfficiency: 0.25,
} as const;

/**
 * Extractor (mirrors the gold mine): built on any free buildable cell, in full on a mana
 * source, at `offSourceMult` elsewhere.
 */
export const EXTRACTOR = {
  cost: 125,
  /** Mana per second during a wave (on a mana source). */
  manaPerSecond: 3,
  /** Share of that production away from a mana source. */
  offSourceMult: 0.5,
} as const;
