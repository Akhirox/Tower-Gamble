import * as THREE from 'three';
import { cellKey, type CellKind, type GridCell } from '../core/map/grid';
import type { DecorId } from '../data/map';
import { COLORS, TILE_ANIM, WORLD } from '../data/render';
import type { GridSpace } from './coords';

const KIND_COLORS: Record<CellKind, number> = {
  grass: COLORS.grass,
  path: COLORS.path,
  rock: COLORS.rock,
  castle: COLORS.path,
};

/** Cheap deterministic hash of a cell, used only for visual variation. */
function hash(x: number, z: number, salt = 0): number {
  const s = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return s - Math.floor(s); // [0, 1)
}

/**
 * Small random offset, rotation and size of the decor on a cell, so decor doesn't look
 * gridded. Deterministic per cell (shared with the tree-felling effect).
 */
export function decorPlacement(
  x: number,
  z: number,
): { ox: number; oz: number; rot: number; scale: number } {
  return {
    ox: (hash(x, z, 1) - 0.5) * 0.3,
    oz: (hash(x, z, 2) - 0.5) * 0.3,
    rot: hash(x, z, 3) * Math.PI * 2,
    scale: 0.8 + hash(x, z, 4) * 0.45,
  };
}

/** Leaf colour of the tree on a cell (shared with the tree-felling effect). */
export function treeLeafColor(x: number, z: number): THREE.Color {
  return new THREE.Color(COLORS.treeLeaves).multiplyScalar(0.85 + hash(x, z, 5) * 0.3);
}

function easeOutBack(t: number): number {
  const c1 = TILE_ANIM.overshoot;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** One instance: which cell it belongs to and its resting transform. */
interface Instance {
  readonly key: string;
  readonly base: THREE.Matrix4;
}

/** A batch of identical shapes drawn with one InstancedMesh. */
interface Batch {
  readonly name: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly castShadow: boolean;
  instances: Instance[];
  colors: THREE.Color[];
  mesh: THREE.InstancedMesh | null;
}

/**
 * Terrain and decor, one InstancedMesh per block kind / decor part (never one mesh per cube).
 * The map only grows: {@link addCells} rebuilds the batches and animates the new cells
 * rising from the ground.
 */
export class TerrainView {
  readonly group = new THREE.Group();
  private readonly batches = new Map<string, Batch>();
  private readonly cellsByMesh = new Map<THREE.InstancedMesh, GridCell[]>();
  private readonly blockGeometry: THREE.BufferGeometry;
  /** Cell key -> animation start time (seconds, may be in the future for the wave effect). */
  private readonly anim = new Map<string, number>();
  private time = 0;
  private readonly cells: GridCell[] = [];
  private readonly tmp = new THREE.Matrix4();

  constructor(
    cells: readonly GridCell[],
    private readonly space: GridSpace,
  ) {
    this.blockGeometry = new THREE.BoxGeometry(WORLD.cellSize, 1, WORLD.cellSize).translate(
      0,
      0.5,
      0,
    );
    for (const kind of Object.keys(KIND_COLORS) as CellKind[]) {
      this.addBatch(`block:${kind}`, this.blockGeometry, new THREE.MeshLambertMaterial(), true);
    }
    this.createDecorBatches();
    this.addCells(cells, false);
  }

  /** Meshes to raycast against (terrain blocks only, not decor). */
  get pickables(): THREE.Object3D[] {
    return [...this.cellsByMesh.keys()];
  }

  /** True while new cells are still rising. */
  get animating(): boolean {
    return this.anim.size > 0;
  }

  /** Resolves a raycast hit back to the grid cell. */
  cellFromHit(object: THREE.Object3D, instanceId: number | undefined): GridCell | undefined {
    if (instanceId === undefined) return undefined;
    return this.cellsByMesh.get(object as THREE.InstancedMesh)?.[instanceId];
  }

  /**
   * Adds cells (a new tile). With `animate`, they rise from the ground in a wave starting
   * from the tile centre.
   */
  addCells(cells: readonly GridCell[], animate = true): void {
    if (cells.length === 0) return;
    let cx = 0;
    let cz = 0;
    for (const c of cells) {
      cx += c.x;
      cz += c.z;
    }
    cx /= cells.length;
    cz /= cells.length;
    for (const c of cells) {
      this.cells.push(c);
      if (animate) {
        const d = Math.hypot(c.x - cx, c.z - cz);
        this.anim.set(cellKey(c.x, c.z), this.time + d * TILE_ANIM.delayPerCell);
      }
    }
    this.rebuild();
  }

  /** Replaces a cell that changed (e.g. a tree was cut) and redraws. */
  replaceCell(cell: GridCell): void {
    const i = this.cells.findIndex((c) => c.x === cell.x && c.z === cell.z);
    if (i < 0) return;
    this.cells[i] = cell;
    this.rebuild();
  }

  /** Advances the rising animation. */
  update(dt: number): void {
    this.time += dt;
    if (this.anim.size === 0) return;
    for (const batch of this.batches.values()) {
      const mesh = batch.mesh;
      if (!mesh) continue;
      let dirty = false;
      batch.instances.forEach((inst, i) => {
        const start = this.anim.get(inst.key);
        if (start === undefined) return;
        mesh.setMatrixAt(i, this.animatedMatrix(inst, start));
        dirty = true;
      });
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [key, start] of this.anim) {
      if (this.time - start >= TILE_ANIM.duration) this.anim.delete(key);
    }
  }

  dispose(): void {
    for (const b of this.batches.values()) {
      b.mesh?.dispose();
      b.material.dispose();
      if (b.geometry !== this.blockGeometry) b.geometry.dispose();
    }
    this.blockGeometry.dispose();
    this.group.removeFromParent();
  }

  // --- internals -------------------------------------------------------------

  private addBatch(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    castShadow: boolean,
  ): void {
    this.batches.set(name, {
      name,
      geometry,
      material,
      castShadow,
      instances: [],
      colors: [],
      mesh: null,
    });
  }

  private createDecorBatches(): void {
    const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
    this.addBatch(
      'tree:trunk',
      new THREE.CylinderGeometry(0.07, 0.09, 0.32, 6).translate(0, 0.16, 0),
      lambert(COLORS.treeTrunk),
      true,
    );
    this.addBatch(
      'tree:leaves',
      new THREE.ConeGeometry(0.3, 0.7, 6).translate(0, 0.6, 0),
      lambert(0xffffff),
      true,
    );
    this.addBatch(
      'boulder',
      new THREE.DodecahedronGeometry(0.26).translate(0, 0.14, 0),
      lambert(0xffffff),
      true,
    );
    this.addBatch(
      'grave',
      new THREE.BoxGeometry(0.26, 0.38, 0.08).translate(0, 0.19, 0),
      lambert(COLORS.grave),
      true,
    );
    this.addBatch(
      'flowers',
      new THREE.BoxGeometry(0.07, 0.1, 0.07).translate(0, 0.05, 0),
      lambert(0xffffff),
      false,
    );
  }

  private rebuild(): void {
    for (const b of this.batches.values()) {
      b.instances = [];
      b.colors = [];
    }
    this.cellsByMesh.clear();
    const blockCells = new Map<CellKind, GridCell[]>();

    for (const c of this.cells) {
      const key = cellKey(c.x, c.z);
      const wx = this.space.toWorldX(c.x);
      const wz = this.space.toWorldZ(c.z);
      const top = this.space.topY(c.h);
      const block = this.batches.get(`block:${c.kind}`) as Batch;
      block.instances.push({
        key,
        base: new THREE.Matrix4().makeScale(1, top, 1).setPosition(wx, 0, wz),
      });
      const jitter = 1 + (hash(c.x, c.z) * 2 - 1) * COLORS.tintJitter;
      block.colors.push(new THREE.Color(KIND_COLORS[c.kind]).multiplyScalar(jitter));
      const list = blockCells.get(c.kind) ?? [];
      list.push(c);
      blockCells.set(c.kind, list);
      if (c.decor) this.addDecor(c.decor, c, key, wx, top, wz);
    }

    for (const b of this.batches.values()) {
      if (b.mesh) {
        this.group.remove(b.mesh);
        b.mesh.dispose();
        b.mesh = null;
      }
      if (b.instances.length === 0) continue;
      const mesh = new THREE.InstancedMesh(b.geometry, b.material, b.instances.length);
      mesh.name = b.name;
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = true;
      b.instances.forEach((inst, i) => {
        const start = this.anim.get(inst.key);
        mesh.setMatrixAt(i, start === undefined ? inst.base : this.animatedMatrix(inst, start));
        const color = b.colors[i];
        if (color) mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      b.mesh = mesh;
      this.group.add(mesh);
      if (b.name.startsWith('block:')) {
        const kind = b.name.slice('block:'.length) as CellKind;
        this.cellsByMesh.set(mesh, blockCells.get(kind) ?? []);
      }
    }
  }

  private addDecor(
    decor: DecorId,
    c: GridCell,
    key: string,
    wx: number,
    top: number,
    wz: number,
  ): void {
    const { ox, oz, rot, scale } = decorPlacement(c.x, c.z);
    const place = (name: string, color?: THREE.Color, dx = 0, dz = 0, s = scale) => {
      const b = this.batches.get(name) as Batch;
      const m = new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(s, s, s));
      m.setPosition(wx + ox + dx, top, wz + oz + dz);
      b.instances.push({ key, base: m });
      b.colors.push(color ?? new THREE.Color(0xffffff));
    };
    const tint = (hex: number, salt: number) =>
      new THREE.Color(hex).multiplyScalar(0.85 + hash(c.x, c.z, salt) * 0.3);
    switch (decor) {
      case 'tree':
        place('tree:trunk');
        place('tree:leaves', treeLeafColor(c.x, c.z));
        break;
      case 'boulder':
        place('boulder', tint(COLORS.boulder, 6));
        break;
      case 'grave':
        place('grave');
        break;
      case 'flowers':
        for (let i = 0; i < 4; i++) {
          const pickIndex = Math.floor(hash(c.x, c.z, 10 + i) * COLORS.flowerColors.length);
          place(
            'flowers',
            new THREE.Color(COLORS.flowerColors[pickIndex] ?? 0xffffff),
            (hash(c.x, c.z, 20 + i) - 0.5) * 0.6,
            (hash(c.x, c.z, 30 + i) - 0.5) * 0.6,
            1,
          );
        }
        break;
    }
  }

  /** Resting matrix shifted down according to the rising animation. */
  private animatedMatrix(inst: Instance, start: number): THREE.Matrix4 {
    const t = THREE.MathUtils.clamp((this.time - start) / TILE_ANIM.duration, 0, 1);
    const offset = -(1 - easeOutBack(t)) * TILE_ANIM.depth;
    this.tmp.copy(inst.base);
    this.tmp.elements[13] = (inst.base.elements[13] ?? 0) + offset;
    return this.tmp;
  }
}
