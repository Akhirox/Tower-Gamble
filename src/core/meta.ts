import {
  META,
  META_RARITIES,
  META_RARITY_ORDER,
  PERK_ORDER,
  PERK_VALUES,
  PERKS,
  type MetaRarity,
  type PerkId,
} from '../data/meta';
import { BIOME_ORDER, BIOMES, type BiomeId } from '../data/biomes';
import { MAX_THREAT } from '../data/threat';
import { threatModifiers } from './threat';
import type { RandomStream } from './rng';

/** Best results in one biome. */
export interface BiomeRecord {
  /** Highest Threat level won (-1 = never won). */
  bestThreatWon: number;
  /** Furthest wave reached (any Threat). */
  bestWave: number;
  /**
   * Furthest wave reached in endless mode, after a victory (0 = never). Added in Phase 13
   * without a version bump: older saves simply read 0.
   */
  bestEndlessWave: number;
}

/** What is kept between runs. */
export interface MetaState {
  version: 2;
  skulls: number;
  perks: Partial<Record<PerkId, number>>;
  chestsOpened: number;
  /** Chests in a row without Epic or Legendary. */
  chestPity: number;
  /** Skulls earned since the first run (statistics). */
  totalSkulls: number;
  runs: number;
  /** Progress per biome (missing = never played). */
  biomes: Partial<Record<BiomeId, BiomeRecord>>;
}

export function newMetaState(): MetaState {
  return {
    version: 2,
    skulls: 0,
    perks: {},
    chestsOpened: 0,
    chestPity: 0,
    totalSkulls: 0,
    runs: 0,
    biomes: {},
  };
}

/**
 * Reads a saved state; anything missing or invalid falls back to a fresh state.
 * Version 1 saves (before the biomes) are upgraded without losing anything.
 */
export function parseMetaState(raw: string | null): MetaState {
  if (!raw) return newMetaState();
  try {
    const data = JSON.parse(raw) as Omit<Partial<MetaState>, 'version'> & { version?: number };
    if (data.version !== 1 && data.version !== 2) return newMetaState();
    const state = newMetaState();
    const num = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    state.skulls = num(data.skulls);
    state.chestsOpened = num(data.chestsOpened);
    state.chestPity = num(data.chestPity);
    state.totalSkulls = num(data.totalSkulls);
    state.runs = num(data.runs);
    for (const id of PERK_ORDER) {
      const level = num(data.perks?.[id]);
      if (level > 0) state.perks[id] = Math.min(level, PERKS[id].maxLevel);
    }
    for (const id of BIOME_ORDER) {
      const rec = data.biomes?.[id];
      if (!rec || typeof rec !== 'object') continue;
      const won = typeof rec.bestThreatWon === 'number' ? Math.floor(rec.bestThreatWon) : -1;
      state.biomes[id] = {
        bestThreatWon: Math.min(MAX_THREAT, Math.max(-1, won)),
        bestWave: num(rec.bestWave),
        bestEndlessWave: num(rec.bestEndlessWave),
      };
    }
    return state;
  } catch {
    return newMetaState();
  }
}

export function perkLevel(state: MetaState, id: PerkId): number {
  return state.perks[id] ?? 0;
}

export function isMaxed(state: MetaState, id: PerkId): boolean {
  return perkLevel(state, id) >= PERKS[id].maxLevel;
}

/** End-of-run facts that give skulls. */
export interface RunSummary {
  wavesCompleted: number;
  bossesKilled: number;
  victory: boolean;
  treasurersKilled: number;
  betsWon: number;
  biome: BiomeId;
  threat: number;
}

export interface SkullLine {
  readonly label: string;
  readonly amount: number;
}

export function skullsForRun(s: RunSummary): { total: number; lines: SkullLine[] } {
  const lines: SkullLine[] = [
    {
      label: `${s.wavesCompleted} vague(s) terminée(s)`,
      amount: s.wavesCompleted * META.skullsPerWave,
    },
    { label: `${s.bossesKilled} boss tué(s)`, amount: s.bossesKilled * META.skullsPerBoss },
    { label: 'Victoire', amount: s.victory ? META.skullsVictory : 0 },
    {
      label: `${s.treasurersKilled} Trésorier(s) tué(s)`,
      amount: s.treasurersKilled * META.skullsPerTreasurer,
    },
    { label: `${s.betsWon} pari(s) gagné(s)`, amount: s.betsWon * META.skullsPerBetWon },
  ].filter((l) => l.amount > 0);
  const base = lines.reduce((sum, l) => sum + l.amount, 0);
  const mult = BIOMES[s.biome].skullMult * threatModifiers(s.threat).skullMult;
  const total = Math.round(base * mult);
  if (mult !== 1 && total > base) {
    lines.push({
      label: `Bonus ${BIOMES[s.biome].name}${s.threat > 0 ? ` · Menace ${s.threat}` : ''} (×${formatMult(mult)})`,
      amount: total - base,
    });
  }
  return { total, lines };
}

function formatMult(m: number): string {
  return String(Math.round(m * 100) / 100).replace('.', ',');
}

// --- biomes and Threat levels (ROADMAP 3.13) ------------------------------------------

/** A biome is open when it is the first one, or the previous one was won in Threat 0. */
export function isBiomeUnlocked(state: MetaState, id: BiomeId): boolean {
  if (!BIOMES[id].playable) return false;
  const i = BIOME_ORDER.indexOf(id);
  if (i <= 0) return true;
  const previous = BIOME_ORDER[i - 1] as BiomeId;
  return (state.biomes[previous]?.bestThreatWon ?? -1) >= 0;
}

/** Highest Threat level that can be chosen in a biome (one above the best win). */
export function maxThreatUnlocked(state: MetaState, id: BiomeId): number {
  if (!isBiomeUnlocked(state, id)) return -1;
  return Math.min(MAX_THREAT, (state.biomes[id]?.bestThreatWon ?? -1) + 1);
}

/** What a finished run unlocked (for the end screen). */
export interface Unlocks {
  readonly threat: number | null;
  readonly biome: BiomeId | null;
}

/** Records a finished run: best wave, best Threat won, and what it unlocked. */
export function recordBiomeResult(state: MetaState, s: RunSummary, wave: number): Unlocks {
  const beforeThreat = maxThreatUnlocked(state, s.biome);
  const nextBiome = BIOME_ORDER[BIOME_ORDER.indexOf(s.biome) + 1];
  const nextWasOpen = nextBiome ? isBiomeUnlocked(state, nextBiome) : true;
  const rec = state.biomes[s.biome] ?? newBiomeRecord();
  rec.bestWave = Math.max(rec.bestWave, wave);
  if (s.victory) rec.bestThreatWon = Math.max(rec.bestThreatWon, s.threat);
  state.biomes[s.biome] = rec;
  const afterThreat = maxThreatUnlocked(state, s.biome);
  return {
    threat: afterThreat > beforeThreat ? afterThreat : null,
    biome: nextBiome && !nextWasOpen && isBiomeUnlocked(state, nextBiome) ? nextBiome : null,
  };
}

function newBiomeRecord(): BiomeRecord {
  return { bestThreatWon: -1, bestWave: 0, bestEndlessWave: 0 };
}

/**
 * Endless mode: records the wave reached (the last wave cleared + 1 on a defeat). Returns
 * true when it is a new record for this biome.
 */
export function recordEndlessWave(state: MetaState, biome: BiomeId, wave: number): boolean {
  const rec = state.biomes[biome] ?? newBiomeRecord();
  state.biomes[biome] = rec;
  if (wave <= rec.bestEndlessWave) return false;
  rec.bestEndlessWave = wave;
  return true;
}

/** Skulls of an endless wave: added at once, the run itself was counted at the victory. */
export function addEndlessSkulls(state: MetaState, amount: number): void {
  state.skulls += amount;
  state.totalSkulls += amount;
}

/** Adds the skulls of a finished run. */
export function addRunSkulls(state: MetaState, amount: number): void {
  state.skulls += amount;
  state.totalSkulls += amount;
  state.runs++;
}

/** Probability of each rarity for the next chest (pity included). */
export function chestOdds(state: MetaState): Record<MetaRarity, number> {
  const pity = state.chestPity >= META.pityAfter;
  const weights = META_RARITY_ORDER.map((r) =>
    pity && (r === 'common' || r === 'rare') ? 0 : META_RARITIES[r].weight,
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const out = {} as Record<MetaRarity, number>;
  META_RARITY_ORDER.forEach((r, i) => (out[r] = (weights[i] ?? 0) / total));
  return out;
}

export interface ChestResult {
  readonly rarity: MetaRarity;
  /** Perk that gained a level, or null when every perk of that rarity was maxed. */
  readonly perk: PerkId | null;
  readonly newLevel: number;
  /** Skulls given back for a duplicate. */
  readonly refund: number;
}

export type MetaError = 'skulls' | 'maxed';

/** Opens a war chest: a rarity, then a perk of that rarity that is not maxed yet. */
export function openWarChest(state: MetaState, rng: RandomStream): ChestResult | MetaError {
  if (state.skulls < META.chestCost) return 'skulls';
  state.skulls -= META.chestCost;
  state.chestsOpened++;
  const odds = chestOdds(state);
  const rarity = rng.weighted(META_RARITY_ORDER.map((r) => ({ item: r, weight: odds[r] })));
  state.chestPity = rarity === 'epic' || rarity === 'legendary' ? 0 : state.chestPity + 1;
  const pool = PERK_ORDER.filter((id) => PERKS[id].rarity === rarity && !isMaxed(state, id));
  if (pool.length === 0) {
    const refund = Math.floor(META.chestCost * META.duplicateRefund);
    state.skulls += refund;
    return { rarity, perk: null, newLevel: 0, refund };
  }
  const perk = rng.pick(pool);
  const newLevel = perkLevel(state, perk) + 1;
  state.perks[perk] = newLevel;
  return { rarity, perk, newLevel, refund: 0 };
}

/** Price of buying one level of a perk directly (no chance involved). */
export function directPrice(id: PerkId): number {
  return META.chestCost * META.directBuyMult[PERKS[id].rarity];
}

export function buyPerk(state: MetaState, id: PerkId): MetaError | null {
  if (isMaxed(state, id)) return 'maxed';
  const price = directPrice(id);
  if (state.skulls < price) return 'skulls';
  state.skulls -= price;
  state.perks[id] = perkLevel(state, id) + 1;
  return null;
}

/** What the perks change at the start of a run. */
export interface RunPerks {
  readonly startGold: number;
  readonly castleHp: number;
  readonly tokens: number;
  readonly stones: number;
  readonly cartographer: boolean;
  /** Extra towers picked at the start of the run (Arsenal). */
  readonly extraStartingTowers: number;
  /** Discount on the first tower unlock bought during the run (0.5 = -50 %). */
  readonly firstUnlockDiscount: number;
  readonly heritage: boolean;
  readonly extraCard: boolean;
}

export const NO_PERKS: RunPerks = {
  startGold: 0,
  castleHp: 0,
  tokens: 0,
  stones: 0,
  cartographer: false,
  extraStartingTowers: 0,
  firstUnlockDiscount: 0,
  heritage: false,
  extraCard: false,
};

export function runPerks(state: MetaState): RunPerks {
  return {
    startGold: perkLevel(state, 'warChest') * PERK_VALUES.startGoldPerLevel,
    castleHp: perkLevel(state, 'ramparts') * PERK_VALUES.castleHpPerLevel,
    tokens: perkLevel(state, 'smithReserve') * PERK_VALUES.tokensPerLevel,
    stones: perkLevel(state, 'stoneBag') * PERK_VALUES.stonesPerLevel,
    cartographer: perkLevel(state, 'cartographer') > 0,
    extraStartingTowers: perkLevel(state, 'artillery') > 0 ? PERK_VALUES.artilleryExtraTowers : 0,
    firstUnlockDiscount: perkLevel(state, 'mageCircle') > 0 ? PERK_VALUES.mageCircleDiscount : 0,
    heritage: perkLevel(state, 'heritage') > 0,
    extraCard: perkLevel(state, 'strategist') > 0,
  };
}
