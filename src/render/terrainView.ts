import * as THREE from 'three';
import type { CellKind, GridCell } from '../core/map/grid';
import { COLORS, WORLD } from '../data/render';
import type { GridSpace } from './coords';

const KIND_COLORS: Record<CellKind, number> = {
  grass: COLORS.grass,
  path: COLORS.path,
  rock: COLORS.rock,
  castle: COLORS.path,
};

/** Cheap deterministic hash of a cell, used only for visual colour jitter. */
function jitter(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1; // [-1, 1)
}

/**
 * Terrain as one InstancedMesh per block kind (never one mesh per cube).
 * Each cell is a single column scaled to its height.
 */
export class TerrainView {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<CellKind, THREE.InstancedMesh>();
  private readonly cellsByMesh = new Map<THREE.InstancedMesh, GridCell[]>();
  private readonly geometry: THREE.BoxGeometry;

  constructor(
    private readonly cells: readonly GridCell[],
    private readonly space: GridSpace,
  ) {
    this.geometry = new THREE.BoxGeometry(WORLD.cellSize, 1, WORLD.cellSize);
    this.geometry.translate(0, 0.5, 0); // origin at the bottom face
    this.build();
  }

  /** Meshes to raycast against. */
  get pickables(): THREE.Object3D[] {
    return [...this.meshes.values()];
  }

  /** Resolves a raycast hit back to the grid cell. */
  cellFromHit(object: THREE.Object3D, instanceId: number | undefined): GridCell | undefined {
    if (instanceId === undefined) return undefined;
    return this.cellsByMesh.get(object as THREE.InstancedMesh)?.[instanceId];
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) {
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.geometry.dispose();
    this.group.removeFromParent();
  }

  private build(): void {
    const byKind = new Map<CellKind, GridCell[]>();
    for (const cell of this.cells) {
      const list = byKind.get(cell.kind) ?? [];
      list.push(cell);
      byKind.set(cell.kind, list);
    }

    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const [kind, cells] of byKind) {
      const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const mesh = new THREE.InstancedMesh(this.geometry, material, cells.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `terrain:${kind}`;

      cells.forEach((cell, i) => {
        matrix.makeScale(1, this.space.topY(cell.h), 1);
        matrix.setPosition(this.space.toWorldX(cell.x), 0, this.space.toWorldZ(cell.z));
        mesh.setMatrixAt(i, matrix);
        color
          .setHex(KIND_COLORS[kind])
          .multiplyScalar(1 + jitter(cell.x, cell.z) * COLORS.tintJitter);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();

      this.meshes.set(kind, mesh);
      this.cellsByMesh.set(mesh, cells);
      this.group.add(mesh);
    }
  }
}
