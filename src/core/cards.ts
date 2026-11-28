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

/** Cards that make sense now (tower boosts and synergies only for owned towers). */
export function availableCards(unlocked: ReadonlySet<TowerId>, relicsLeft = true): CardId[] {
  return (Object.keys(CARDS) as CardId[]).filter((id) => {
    if (id === 'relic') return relicsLeft;
    return (CARDS[id].needs ?? []).every((t) => unlocked.has(t));
  });
}

/** Draws distinct cards, weighted. */
export function drawCards(
  unlocked: ReadonlySet<TowerId>,
  rng: RandomStream,
  relicsLeft = true,
  count: number = CARD_RULES.offers,
): CardId[] {
  let pool = availableCards(unlocked, relicsLeft);
  const out: CardId[] = [];
  while (out.length < count && pool.length > 0) {
    const pick = rng.weighted(pool.map((id) => ({ item: id, weight: CARDS[id].weight })));
    out.push(pick);
    pool = pool.filter((id) => id !== pick);
  }
  return rng.shuffle(out);
}
