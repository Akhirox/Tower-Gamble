/**
 * Save and resume of a run in progress (Phase 13). Pure logic: the browser storage lives in
 * ui/runStorage.ts.
 *
 * A run is only saved between two waves (phase 'prep'): no enemy is on the field, so the
 * snapshot is small and exact. It holds everything the run needs to go on as if it had never
 * stopped, the RNG stream states included: the same choices after a resume give the same
 * waves, tiles, cards and rolls as an uninterrupted run (tested in tests/save.test.ts).
 */
import { BIOMES, type BiomeId } from '../data/biomes';
import type { CardId, Synergy } from '../data/cards';
import type { DecorId } from '../data/map';
import type { RelicId } from '../data/relics';
import type { FeatureId } from '../data/tiles';
import type { TowerId } from '../data/towers';
import type { WaveDef } from '../data/waves';
import type { ActiveBet, BetOffer, WaveTracker } from './bets';
import type { CasinoState } from './casino';
import type { TowerBonus } from './cards';
import type { Projectile } from './combat/projectiles';
import type { Mine } from './mana';
import type { CellKind, GridCell, GridPoint } from './map/grid';
import type { DecorTable } from './map/terrain';
import { mirrorLayout, parseTemplate, rotateLayout } from './map/tile';
import { TILE_TEMPLATES } from './map/tileTemplates';
import { WorldMap, type PlacedTile, type TileMeta } from './map/worldMap';
import type { RunPerks } from './meta';
import type { RandomStream, RngStreamName } from './rng';
import type {
  BetRecord,
  Chest,
  ForgeRoll,
  RunStats,
  SlotSpin,
  TileChoice,
  WaveModifiers,
} from './runState';
import type { Tower } from './towers';

/** Version of the run save format. A save of another version is ignored (not resumable). */
export const RUN_SAVE_VERSION = 1;

/** A placed tile: its template and orientation are enough to rebuild its layout. */
export interface TileSnapshot {
  readonly tx: number;
  readonly tz: number;
  readonly index: number;
  readonly templateId: string;
  readonly rotation: number;
  readonly mirrored: boolean;
  readonly meta: TileMeta;
}

/** A cell, compact: x, z, h, kind, decor (or null), feature (or null). */
export type CellTuple = [number, number, number, CellKind, DecorId | null, FeatureId | null];

export interface MapSnapshot {
  readonly tiles: TileSnapshot[];
  readonly cells: CellTuple[];
  /** Exits that already have a child tile ("tx,tz,dir"). */
  readonly connected: string[];
}

/** Everything a run needs to go on after a resume (see Run.toSnapshot / Run.fromSnapshot). */
export interface RunSnapshot {
  readonly seed: number;
  readonly biome: BiomeId;
  readonly threat: number;
  readonly perks: RunPerks;
  readonly expansion: 'choice' | 'random' | 'none';
  readonly cards: boolean;
  readonly totalWaves: number;
  readonly rng: Record<RngStreamName, number>;
  readonly map: MapSnapshot;
  readonly wave: number;
  readonly gold: number;
  readonly castleHp: number;
  readonly maxCastleHp: number;
  readonly endless: boolean;
  readonly endlessSkulls: number;
  readonly unlockedTowers: TowerId[];
  readonly startingTowers: TowerId[];
  readonly towerChoice: number | null;
  readonly unlocksBought: number;
  readonly synergies: Synergy[];
  readonly tileChoice: TileChoice | null;
  readonly cardChoice: CardId[] | null;
  /** Rerolls of the current card draw (absent in older saves). */
  readonly cardRerolls?: number;
  readonly relicChoice: RelicId[] | null;
  readonly towerBonuses: Record<TowerId, TowerBonus>;
  readonly mines: Mine[];
  readonly extractors: GridPoint[];
  readonly manaReserve: number;
  readonly forgeTokens: number;
  readonly fortuneStones: number;
  readonly pendingRoll: ForgeRoll | null;
  readonly relics: RelicId[];
  readonly betOffers: BetOffer[] | null;
  readonly activeBets: ActiveBet[];
  readonly betHistory: BetRecord[];
  readonly waveTracker: WaveTracker;
  readonly chests: Chest[];
  readonly openedRuins: string[];
  readonly slotSpinsThisPrep: number;
  readonly slotSpin: SlotSpin | null;
  readonly eyeUsedThisPrep: boolean;
  readonly nextWaveModifiers: WaveModifiers;
  /** Casino: free chip, blackjack hand in progress, roulette history (absent in old saves). */
  readonly casino?: CasinoState;
  readonly stats: RunStats;
  readonly nextWave: WaveDef | null;
  readonly towers: Tower[];
  readonly projectiles: Projectile[];
  readonly nextId: number;
}

/** What is written in the browser: the run plus the real time already played (statistics). */
export interface SavedRun {
  readonly version: typeof RUN_SAVE_VERSION;
  /** Real seconds played (and at x2 / x4) before this save: one coherent statistics row. */
  readonly playTime: { readonly real: number; readonly fast: number };
  readonly run: RunSnapshot;
}

/** Deep copy through JSON: exactly what will be stored, nothing shared with the run. */
export function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function snapshotMap(map: WorldMap): MapSnapshot {
  return {
    tiles: map.tileList.map((t) => ({
      tx: t.tx,
      tz: t.tz,
      index: t.index,
      templateId: t.layout.templateId,
      rotation: t.layout.rotation,
      mirrored: t.layout.mirrored,
      meta: cloneData(t.meta),
    })),
    cells: map.cellList.map((c) => [c.x, c.z, c.h, c.kind, c.decor ?? null, c.feature ?? null]),
    connected: [...map.connectedExits],
  };
}

export function restoreMap(snap: MapSnapshot, rng: RandomStream, decor?: DecorTable): WorldMap {
  const tiles: PlacedTile[] = snap.tiles.map((t) => {
    const template = TILE_TEMPLATES.find((tpl) => tpl.id === t.templateId);
    if (!template) throw new Error(`Unknown tile template ${t.templateId}`);
    const base = parseTemplate(template);
    const layout = rotateLayout(t.mirrored ? mirrorLayout(base) : base, t.rotation);
    return { tx: t.tx, tz: t.tz, index: t.index, layout, meta: t.meta };
  });
  const cells: GridCell[] = snap.cells.map(([x, z, h, kind, decor, feature]) => ({
    x,
    z,
    h,
    kind,
    ...(decor ? { decor } : {}),
    ...(feature ? { feature } : {}),
  }));
  return WorldMap.restore(rng, decor, tiles, cells, snap.connected);
}

export function serializeSavedRun(saved: SavedRun): string {
  return JSON.stringify(saved);
}

/** Reads a saved run; null when missing, unreadable or of another version. */
export function parseSavedRun(raw: string | null): SavedRun | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<SavedRun> | null;
    if (!data || data.version !== RUN_SAVE_VERSION || !data.run) return null;
    const run = data.run;
    if (typeof run.seed !== 'number' || typeof run.wave !== 'number') return null;
    if (!(run.biome in BIOMES) || !run.map || !run.rng) return null;
    const time = data.playTime;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
    return {
      version: RUN_SAVE_VERSION,
      playTime: { real: num(time?.real), fast: num(time?.fast) },
      run,
    };
  } catch {
    return null;
  }
}

/** Wave the resumed run will play next (the save is always taken between two waves). */
export function savedNextWave(saved: SavedRun): number {
  return saved.run.wave + 1;
}

/** Text of the main menu button, e.g. « Reprendre la partie (Vague 7, Marais des trolls) ». */
export function resumeLabel(saved: SavedRun): string {
  const run = saved.run;
  const parts = [`Vague ${savedNextWave(saved)}`, BIOMES[run.biome].name];
  if (run.threat > 0) parts.push(`Menace ${run.threat}`);
  if (run.endless) parts.push('Sans fin');
  return `Reprendre la partie (${parts.join(', ')})`;
}
