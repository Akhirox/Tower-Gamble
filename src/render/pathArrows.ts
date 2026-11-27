import * as THREE from 'three';
import { isPathKind } from '../core/map/grid';
import type { WorldMap } from '../core/map/worldMap';
import { COLORS } from '../data/render';
import type { GridSpace } from './coords';

/**
 * Debug view: a small arrow on every path cell pointing to its "next" cell toward the
 * castle. Makes path-tree bugs visible at a glance.
 */
export class PathArrows {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.ConeGeometry(0.12, 0.34, 4).rotateX(Math.PI / 2);
  private readonly material = new THREE.MeshBasicMaterial({ color: COLORS.pathArrow });
  private mesh: THREE.InstancedMesh | null = null;

  constructor(
    private readonly map: WorldMap,
    private readonly space: GridSpace,
  ) {
    this.group.visible = false;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
    if (visible) this.rebuild();
  }

  /** Call when the map changed. */
  rebuild(): void {
    if (!this.group.visible) return;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
    }
    const path = this.map.cellList.filter((c) => isPathKind(c.kind));
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, path.length);
    const m = new THREE.Matrix4();
    const y = this.space.topY(0) + 0.08;
    let n = 0;
    for (const c of path) {
      const next = this.map.nextOf(c.x, c.z);
      if (!next) continue;
      const angle = Math.atan2(next.x - c.x, next.z - c.z);
      m.makeRotationY(angle).setPosition(this.space.toWorldX(c.x), y, this.space.toWorldZ(c.z));
      mesh.setMatrixAt(n++, m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 30;
    this.mesh = mesh;
    this.group.add(mesh);
  }

  dispose(): void {
    this.mesh?.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
