import {
  FEATURE_ORDER,
  RARITIES,
  RARITY_ORDER,
  TILE_DECK,
  type ExpansionType,
  type FeatureId,
  type Rarity,
} from '../../data/tiles';
import type { RandomStream } from '../rng';
import type { TileLayout } from './tile';
import { TEMPLATES_BY_TYPE } from './tileTemplates';
import type { MapExit, TileMeta, WorldMap } from './worldMap';

/** A tile proposed to the player. A Mystery tile hides type, rarity, features and curse. */
export interface TileOffer extends TileMeta {
  readonly type: ExpansionType;
}

/** Where an offered tile can go: an open exit and every layout that fits there. */
export interface OfferPlacement {
  readonly exit: MapExit;
  readonly layouts: readonly TileLayout[];
}

const EXPANSION_TYPES: readonly ExpansionType[] = [
  'straight',
  'turn',
  'serpent',
  'fork',
  'crossroads',
];

/** Every exit where a tile of this type fits, with the fitting layouts. */
export function placementsForType(map: WorldMap, type: ExpansionType): OfferPlacement[] {
  const out: OfferPlacement[] = [];
  for (const exit of map.openExits()) {
    const layouts = map.validLayouts(exit, TEMPLATES_BY_TYPE[type]);
    if (layouts.length > 0) out.push({ exit, layouts });
  }
  return out;
}

/** Tile types that fit somewhere on the map right now. */
export function placeableTypes(map: WorldMap): Set<ExpansionType> {
  return new Set(EXPANSION_TYPES.filter((t) => placementsForType(map, t).length > 0));
}

function drawRarity(rng: RandomStream, mystery: boolean): Rarity {
  return rng.weighted(
    RARITY_ORDER.map((r) => {
      const boosted = mystery && (r === 'rare' || r === 'legendary');
      return {
        item: r,
        weight: RARITIES[r].weight * (boosted ? TILE_DECK.mysteryRareMultiplier : 1),
      };
    }),
  );
}

function drawType(rng: RandomStream, placeable: Set<ExpansionType>): ExpansionType {
  const entries = EXPANSION_TYPES.filter((t) => placeable.has(t) && TILE_DECK.typeWeights[t] > 0);
  if (entries.length === 0) {
    // Only crossroads fits: offer it.
    return rng.pick([...placeable]);
  }
  return rng.weighted(entries.map((t) => ({ item: t, weight: TILE_DECK.typeWeights[t] })));
}

function drawFeatures(rng: RandomStream, count: number): FeatureId[] {
  return rng.shuffle(FEATURE_ORDER).slice(0, count);
}

/** Draws one tile offer that is guaranteed to fit somewhere. Null if the map is full. */
export function drawOffer(map: WorldMap, rng: RandomStream): TileOffer | null {
  const placeable = placeableTypes(map);
  if (placeable.size === 0) return null;
  const mystery = rng.chance(TILE_DECK.mysteryChance);
  const rarity = drawRarity(rng, mystery);
  let type: ExpansionType;
  let features: FeatureId[] = [];

  if (rarity === 'legendary' && placeable.has(TILE_DECK.legendary.type)) {
    type = TILE_DECK.legendary.type;
    features = [...TILE_DECK.legendary.features];
  } else if (
    rarity === 'rare' &&
    placeable.has('crossroads') &&
    rng.chance(TILE_DECK.rareCrossroadsChance)
  ) {
    type = 'crossroads';
  } else {
    type = drawType(rng, placeable);
    features = drawFeatures(rng, TILE_DECK.featuresByRarity[rarity]);
  }
  const cursed = rng.chance(mystery ? TILE_DECK.mysteryCursedChance : TILE_DECK.cursedChance);
  return { type, rarity, features, cursed, mystery };
}

/** Draws the offers of one expansion (fewer if the map is almost full). */
export function drawOffers(map: WorldMap, rng: RandomStream): TileOffer[] {
  const out: TileOffer[] = [];
  for (let i = 0; i < TILE_DECK.offers; i++) {
    const offer = drawOffer(map, rng);
    if (offer) out.push(offer);
  }
  return out;
}

/** Price of the next reroll after `rerolls` rerolls in the same preparation. */
export function rerollCost(rerolls: number): number {
  return TILE_DECK.rerollBaseCost * Math.pow(TILE_DECK.rerollCostMultiplier, rerolls);
}
