import { CARD_RULES, CARDS, type CardId } from '../data/cards';
import type { TowerId } from '../data/towers';
import type { RandomStream } from './rng';

/** Global bonuses granted by cards, per tower type. */
export interface TowerBonus {
  rangeMult: number;
  damageMult: number;
  fireRateMult: number;
  extraChain: number;
}

export function neutralBonus(): TowerBonus {
  return { rangeMult: 1, damageMult: 1, fireRateMult: 1, extraChain: 0 };
}

/** Cards that make sense now (unlock cards only for locked towers, boosts for owned ones). */
export function availableCards(unlocked: ReadonlySet<TowerId>, relicsLeft = true): CardId[] {
  return (Object.keys(CARDS) as CardId[]).filter((id) => {
    const def = CARDS[id];
    if (id === 'relic') return relicsLeft;
    if (def.unlocks) return !unlocked.has(def.unlocks);
    if (def.needsTower) return unlocked.has(def.needsTower);
    return true;
  });
}

/**
 * Draws distinct cards. While only one tower type is unlocked, an unlock card is guaranteed
 * (ROADMAP 3.10: Cannon or Wizard in the first draw).
 */
export function drawCards(
  unlocked: ReadonlySet<TowerId>,
  rng: RandomStream,
  relicsLeft = true,
  count: number = CARD_RULES.offers,
): CardId[] {
  let pool = availableCards(unlocked, relicsLeft);
  const out: CardId[] = [];
  if (unlocked.size <= 1) {
    const unlocks = pool.filter((id) => CARDS[id].unlocks);
    if (unlocks.length > 0) {
      const pick = rng.pick(unlocks);
      out.push(pick);
      pool = pool.filter((id) => id !== pick);
    }
  }
  while (out.length < count && pool.length > 0) {
    const pick = rng.weighted(pool.map((id) => ({ item: id, weight: CARDS[id].weight })));
    out.push(pick);
    pool = pool.filter((id) => id !== pick);
  }
  return rng.shuffle(out);
}
