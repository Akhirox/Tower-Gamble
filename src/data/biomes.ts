import type { DecorId } from './map';
import type { EnemyId } from './enemies';

/** Biomes (ROADMAP 3.13): one run = one biome, each with its enemies, decor and boss. */
export type BiomeId = 'plains' | 'swamp' | 'fortress';

export interface BiomeDef {
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  /** False while the biome is not built yet (shown as "coming soon"). */
  readonly playable: boolean;
  /** Enemies the wave generator may use (each from its own `fromWave`). */
  readonly enemies: readonly EnemyId[];
  /** Boss of each boss wave. */
  readonly bosses: Readonly<Record<number, EnemyId>>;
  /** HP multiplier of the bosses in this biome (the mid-run Warlord gets tougher). */
  readonly bossHpMult: number;
  /** Decor chance per terrain cell, checked in this order (first hit wins). */
  readonly decor: readonly { readonly id: DecorId; readonly chance: number }[];
  /** Crânes d'or multiplier at the end of a run. */
  readonly skullMult: number;
  /** Shown on the selection screen: what is special here. */
  readonly features: readonly string[];
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  plains: {
    name: 'Plaine des gobelins',
    icon: '🌾',
    description: 'Herbe, forêts et ruines. Le terrain d’apprentissage.',
    playable: true,
    enemies: ['goblin', 'wolf', 'orc', 'shaman', 'troll'],
    bosses: { 10: 'warlord', 20: 'warlord' },
    bossHpMult: 1,
    decor: [
      { id: 'tree', chance: 0.09 },
      { id: 'boulder', chance: 0.035 },
      { id: 'grave', chance: 0.015 },
      { id: 'flowers', chance: 0.06 },
    ],
    skullMult: 1,
    features: ['Gobelins, loups, orcs, chamans et trolls', 'Boss : le Chef de guerre orc'],
  },
  swamp: {
    name: 'Marais des trolls',
    icon: '🐸',
    description: 'Eau sombre, brume et roseaux. Des ennemis qui sautent et se régénèrent.',
    playable: true,
    enemies: ['goblin', 'toad', 'orc', 'witch', 'swampTroll'],
    bosses: { 10: 'warlord', 20: 'trollKing' },
    bossHpMult: 1.05,
    decor: [
      { id: 'bog', chance: 0.1 },
      { id: 'tree', chance: 0.05 },
      { id: 'islet', chance: 0.04 },
      { id: 'mist', chance: 0.08 },
      { id: 'reeds', chance: 0.06 },
    ],
    skullMult: 1.25,
    features: [
      'Tourbière : impossible de construire dessus',
      'Îlot : +15 % de portée pour la tour posée dessus',
      'Brume : −15 % de portée pour la tour posée dedans',
      'Crapauds qui sautent, Sorcières qui protègent de la magie, Trolls qui se régénèrent (sauf s’ils brûlent)',
      'Boss : le Roi troll, qui se divise en 2 à sa mort',
    ],
  },
  fortress: {
    name: 'Forteresse orque',
    icon: '🏰',
    description: 'Roche noire, lave et palissades.',
    playable: false,
    enemies: ['goblin', 'wolf', 'orc', 'shaman', 'troll'],
    bosses: { 10: 'warlord', 20: 'warlord' },
    bossHpMult: 1.3,
    decor: [{ id: 'boulder', chance: 0.08 }],
    skullMult: 1.5,
    features: ['Bientôt disponible (Phase 8c)'],
  },
};

/** Unlock order: winning a biome in Threat 0 unlocks the next one. */
export const BIOME_ORDER: readonly BiomeId[] = ['plains', 'swamp', 'fortress'];
