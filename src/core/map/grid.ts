import { DECOR, type DecorId } from '../../data/map';

export type CellKind = 'grass' | 'rock' | 'path' | 'castle';

/** A grid cell. Logic only knows integer grid coordinates and a height level. */
export interface GridCell {
  readonly x: number;
  readonly z: number;
  readonly h: number;
  readonly kind: CellKind;
  readonly decor?: DecorId;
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

/** True when the decor on this cell prevents building. */
export function isBlocked(cell: GridCell): boolean {
  return cell.decor !== undefined && DECOR[cell.decor].blocking;
}
