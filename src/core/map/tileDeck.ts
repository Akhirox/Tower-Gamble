import {
  RARITIES,
  RARITY_ORDER,
  TILE_DECK,
  type ExpansionType,
  type FeatureId,
  type Rarity,
} from '../../data/tiles';
import type { RandomStream } from '../rng';
import { OPPOSITE, type TileLayout } from './tile';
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

function drawRarity(rng: RandomStream, mystery: boolean, rarityBoost: number): Rarity {
  return rng.weighted(
    RARITY_ORDER.map((r) => {
      const rare = r === 'rare' || r === 'legendary';
      const mult =
        (mystery && rare ? TILE_DECK.mysteryRareMultiplier : 1) * (rare ? rarityBoost : 1);
      return { item: r, weight: RARITIES[r].weight * mult };
    }),
  );
}

function drawType(
  rng: RandomStream,
  placeable: Set<ExpansionType>,
  noStraight: boolean,
): ExpansionType {
  const entries = EXPANSION_TYPES.filter(
    (t) => placeable.has(t) && TILE_DECK.typeWeights[t] > 0 && !(noStraight && t === 'straight'),
  );
  if (entries.length === 0) {
    // Only crossroads fits: offer it.
    return rng.pick([...placeable]);
  }
  return rng.weighted(entries.map((t) => ({ item: t, weight: TILE_DECK.typeWeights[t] })));
}

/** `count` different features among TILE_DECK.mapFeatures (map stream). */
function drawFeatures(rng: RandomStream, count: number): FeatureId[] {
  return rng.shuffle(TILE_DECK.mapFeatures).slice(0, count);
}

/**
 * Mana sources (Phase 12): a tile with features turns its first one into a mana source with
 * TILE_DECK.manaSourceChance. Rolled on its own stream so the map stream (tile types,
 * rarities, other features) stays exactly what it was before mana existed.
 */
function addManaSource(features: FeatureId[], manaRng: RandomStream | undefined): FeatureId[] {
  if (!manaRng || features.length === 0) return features;
  if (!manaRng.chance(TILE_DECK.manaSourceChance)) return features;
  return ['manaSource', ...features.slice(1)];
}

/** Tiles placed last that go straight through (single exit facing the entry), in a row. */
export function straightStreak(map: WorldMap): number {
  const tiles = [...map.tileList].sort((a, b) => b.index - a.index);
  let streak = 0;
  for (const t of tiles) {
    const { entry, exits } = t.layout;
    if (!entry || exits.length !== 1 || exits[0] !== OPPOSITE[entry]) break;
    streak++;
  }
  return streak;
}

/**
 * Draws one tile offer that is guaranteed to fit somewhere. Null if the map is full.
 * `noStraight` removes Straight tiles from the draw (after a long straight stretch).
 */
export function drawOffer(
  map: WorldMap,
  rng: RandomStream,
  noStraight = false,
  rarityBoost = 1,
  manaRng?: RandomStream,
): TileOffer | null {
  const placeable = placeableTypes(map);
  if (placeable.size === 0) return null;
  const mystery = rng.chance(TILE_DECK.mysteryChance);
  const rarity = drawRarity(rng, mystery, rarityBoost);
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
    type = drawType(rng, placeable, noStraight);
    features = addManaSource(drawFeatures(rng, TILE_DECK.featuresByRarity[rarity]), manaRng);
  }
  const cursed = rng.chance(mystery ? TILE_DECK.mysteryCursedChance : TILE_DECK.cursedChance);
  return { type, rarity, features, cursed, mystery };
}

/**
 * Draws the offers of one expansion (fewer if the map is almost full). `rarityBoost`
 * multiplies the Rare and Legendary weights (Compass relic); `manaRng` (the run's mana
 * stream) turns some features into mana sources.
 */
export function drawOffers(
  map: WorldMap,
  rng: RandomStream,
  rarityBoost = 1,
  manaRng?: RandomStream,
): TileOffer[] {
  const noStraight = straightStreak(map) >= TILE_DECK.maxStraightStreak;
  const out: TileOffer[] = [];
  for (let i = 0; i < TILE_DECK.offers; i++) {
    const offer = drawOffer(map, rng, noStraight, rarityBoost, manaRng);
    if (offer) out.push(offer);
  }
  return TILE_DECK.guaranteeTurn ? ensureTurn(map, out) : out;
}

/**
 * Makes sure at least one visible offer is a Turn: a visible Straight (or, failing that,
 * a visible common tile) becomes a Turn, keeping its rarity and features.
 */
function ensureTurn(map: WorldMap, offers: TileOffer[]): TileOffer[] {
  if (offers.some((o) => o.type === 'turn' && !o.mystery)) return offers;
  if (placementsForType(map, 'turn').length === 0) return offers;
  // Preference: a Straight, then a common tile, then any visible non-legendary tile.
  const candidates = [
    (o: TileOffer) => o.type === 'straight',
    (o: TileOffer) => o.rarity === 'common',
    (o: TileOffer) => o.rarity !== 'legendary',
    () => true,
  ];
  let pick = -1;
  for (const test of candidates) {
    pick = offers.findIndex((o) => !o.mystery && test(o));
    if (pick >= 0) break;
  }
  if (pick < 0) return offers;
  return offers.map((o, i) => (i === pick ? { ...o, type: 'turn' as const } : o));
}

/** Price of the next reroll after `rerolls` rerolls in the same preparation. */
export function rerollCost(rerolls: number): number {
  return TILE_DECK.rerollBaseCost * Math.pow(TILE_DECK.rerollCostMultiplier, rerolls);
}
