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
  /** Wave budget multiplier (more enemies per wave). */
  readonly waveBudgetMult: number;
  /** HP of every enemy of the biome (bosses included) x this. */
  readonly enemyHpMult: number;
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
    icon: ':wheat:',
    description: 'Herbe, forêts et ruines. Le terrain d’apprentissage.',
    playable: true,
    enemies: ['goblin', 'wolf', 'orc', 'shaman', 'troll'],
    bosses: { 10: 'warlord', 20: 'warlord' },
    bossHpMult: 1,
    waveBudgetMult: 1,
    enemyHpMult: 0.97,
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
    icon: ':frog:',
    description: 'Eau sombre, brume et roseaux. Des ennemis qui sautent et se régénèrent.',
    playable: true,
    enemies: ['goblin', 'toad', 'orc', 'witch', 'swampTroll'],
    bosses: { 10: 'warlord', 20: 'trollKing' },
    bossHpMult: 1.05,
    waveBudgetMult: 1,
    enemyHpMult: 0.95,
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
    icon: ':castle:',
    description: 'Roche noire, lave et palissades. Des orcs blindés et organisés.',
    playable: true,
    enemies: ['goblin', 'wolf', 'orc', 'shieldOrc', 'drummer', 'ram'],
    bosses: { 10: 'warlord', 20: 'overlord' },
    bossHpMult: 1.2,
    waveBudgetMult: 1.2,
    enemyHpMult: 0.87,
    decor: [
      { id: 'boulder', chance: 0.05 },
      { id: 'lava', chance: 0.04 },
      { id: 'rampart', chance: 0.05 },
      { id: 'orcForge', chance: 0.012 },
      { id: 'grave', chance: 0.02 },
    ],
    skullMult: 1.5,
    features: [
      'Rempart : +10 % de portée pour la tour posée dessus',
      'Coulée de lave : brûle les ennemis qui passent à côté',
      'Forge orque : +1 point de chance de forge pour la tour posée dessus',
      'Orcs à bouclier très blindés (la magie ignore l’armure), Tambours qui accélèrent leurs voisins, Béliers qui enlèvent 5 PV au château',
      'Boss : le Seigneur de guerre orc, qui appelle des renforts à mi-vie',
    ],
  },
};

/** Unlock order: winning a biome in Threat 0 unlocks the next one. */
export const BIOME_ORDER: readonly BiomeId[] = ['plains', 'swamp', 'fortress'];
