import { LOOT_ORDER, LOOT_RULES, LOOT_TABLE, type LootKind } from '../data/loot';
import { RELICS, type RelicId } from '../data/relics';
import type { RandomStream } from './rng';

/** What a chest gave. */
export interface LootReward {
  readonly kind: LootKind;
  readonly gold: number;
  readonly tokens: number;
  readonly stones: number;
  /** Relic obtained (relic and jackpot rewards), if any was left to win. */
  readonly relic: RelicId | null;
}

/** Relics that can still be won (available in the game and not owned yet). */
export function remainingRelics(owned: readonly RelicId[]): RelicId[] {
  return (Object.keys(RELICS) as RelicId[]).filter(
    (id) => RELICS[id].available && !owned.includes(id),
  );
}

export function pickRelic(owned: readonly RelicId[], rng: RandomStream): RelicId | null {
  const left = remainingRelics(owned);
  return left.length > 0 ? rng.pick(left) : null;
}

export function drawLootKind(rng: RandomStream): LootKind {
  return rng.weighted(LOOT_ORDER.map((k) => ({ item: k, weight: LOOT_TABLE[k].weight })));
}

/** Opens a chest: draws the reward of the table and resolves it for this wave. */
export function openChestLoot(
  wave: number,
  owned: readonly RelicId[],
  rng: RandomStream,
  forced: LootKind | null = null,
): LootReward {
  const kind = forced ?? drawLootKind(rng);
  const baseGold = LOOT_RULES.goldBase + LOOT_RULES.goldPerWave * wave;
  switch (kind) {
    case 'gold':
      return { kind, gold: baseGold, tokens: 0, stones: 0, relic: null };
    case 'tokens':
      return { kind, gold: 0, tokens: LOOT_RULES.tokens, stones: 0, relic: null };
    case 'stone':
      return { kind, gold: 0, tokens: 0, stones: 1, relic: null };
    case 'relic': {
      const relic = pickRelic(owned, rng);
      // Every relic owned already: gold instead.
      const gold = relic ? 0 : baseGold * LOOT_RULES.noRelicGoldMult;
      return { kind, gold, tokens: 0, stones: 0, relic };
    }
    case 'jackpot':
      return {
        kind,
        gold: baseGold * LOOT_RULES.jackpotGoldMult,
        tokens: 0,
        stones: 0,
        relic: pickRelic(owned, rng),
      };
  }
}
