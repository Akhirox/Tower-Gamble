import { DECOR, type DecorId } from '../../data/map';
import { FEATURES, type FeatureId } from '../../data/tiles';

export type CellKind = 'grass' | 'rock' | 'path' | 'castle';

/** A grid cell. Logic only knows integer grid coordinates and a height level. */
export interface GridCell {
  readonly x: number;
  readonly z: number;
  readonly h: number;
  readonly kind: CellKind;
  readonly decor?: DecorId;
  /** Special feature of a rare tile (gold vein, forge altar, ruins, promontory). */
  readonly feature?: FeatureId;
}

export interface GridPoint {
  readonly x: number;
  readonly z: number;
}

export function cellKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function isPathKind(kind: CellKind): boolean {
  return kind === 'path' || kind === 'castle';
}

/** True when decor or a feature on this cell prevents building a tower. */
export function isBlocked(cell: GridCell): boolean {
  if (cell.decor !== undefined && DECOR[cell.decor].blocking) return true;
  return cell.feature !== undefined && FEATURES[cell.feature].blocksTowers;
}
