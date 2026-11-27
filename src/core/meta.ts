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
import type { TowerId } from '../data/towers';
import type { RandomStream } from './rng';

/** What is kept between runs. */
export interface MetaState {
  version: 1;
  skulls: number;
  perks: Partial<Record<PerkId, number>>;
  chestsOpened: number;
  /** Chests in a row without Epic or Legendary. */
  chestPity: number;
  /** Skulls earned since the first run (statistics). */
  totalSkulls: number;
  runs: number;
}

export function newMetaState(): MetaState {
  return {
    version: 1,
    skulls: 0,
    perks: {},
    chestsOpened: 0,
    chestPity: 0,
    totalSkulls: 0,
    runs: 0,
  };
}

/** Reads a saved state; anything missing or invalid falls back to a fresh state. */
export function parseMetaState(raw: string | null): MetaState {
  if (!raw) return newMetaState();
  try {
    const data = JSON.parse(raw) as Partial<MetaState>;
    if (data.version !== 1) return newMetaState();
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
  return { total: lines.reduce((sum, l) => sum + l.amount, 0), lines };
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
  readonly towers: readonly TowerId[];
  readonly heritage: boolean;
  readonly extraCard: boolean;
}

export const NO_PERKS: RunPerks = {
  startGold: 0,
  castleHp: 0,
  tokens: 0,
  stones: 0,
  cartographer: false,
  towers: [],
  heritage: false,
  extraCard: false,
};

export function runPerks(state: MetaState): RunPerks {
  const towers: TowerId[] = [];
  if (perkLevel(state, 'artillery') > 0) towers.push('cannon');
  if (perkLevel(state, 'mageCircle') > 0) towers.push('wizard');
  return {
    startGold: perkLevel(state, 'warChest') * PERK_VALUES.startGoldPerLevel,
    castleHp: perkLevel(state, 'ramparts') * PERK_VALUES.castleHpPerLevel,
    tokens: perkLevel(state, 'smithReserve') * PERK_VALUES.tokensPerLevel,
    stones: perkLevel(state, 'stoneBag') * PERK_VALUES.stonesPerLevel,
    cartographer: perkLevel(state, 'cartographer') > 0,
    towers,
    heritage: perkLevel(state, 'heritage') > 0,
    extraCard: perkLevel(state, 'strategist') > 0,
  };
}
