import * as THREE from 'three';
import type { GridCell } from '../core/map/grid';
import { COLORS, WORLD } from '../data/render';
import type { GridSpace } from './coords';
import type { TerrainView } from './terrainView';

/** Mouse -> grid cell via raycasting on the terrain meshes. */
export class CellPicker {
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private hasPointer = false;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly camera: THREE.Camera,
    private readonly dom: HTMLElement,
    private readonly terrain: TerrainView,
  ) {
    const move = (e: PointerEvent) => {
      const rect = this.dom.getBoundingClientRect();
      this.ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.hasPointer = true;
    };
    const leave = () => (this.hasPointer = false);
    dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerleave', leave);
    this.cleanup.push(
      () => dom.removeEventListener('pointermove', move),
      () => dom.removeEventListener('pointerleave', leave),
    );
  }

  /** Cell currently under the mouse, or undefined. Call once per frame (camera moves too). */
  pick(): GridCell | undefined {
    if (!this.hasPointer) return undefined;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.terrain.pickables, false)[0];
    return hit ? this.terrain.cellFromHit(hit.object, hit.instanceId) : undefined;
  }

  /** Id of the enemy under the mouse (searching inside `group`), or null. */
  pickEnemy(group: THREE.Object3D): number | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    for (const hit of this.raycaster.intersectObjects(group.children, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.enemyId === undefined) o = o.parent;
      if (o) return o.userData.enemyId as number;
    }
    return null;
  }

  /** Point under the mouse on the horizontal plane at height y (world), or null. */
  groundPoint(y: number): THREE.Vector3 | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  dispose(): void {
    for (const off of this.cleanup) off();
  }
}

/** Glowing square drawn on top of the hovered cell. */
export class CellHighlight {
  readonly object = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly outline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private time = 0;

  constructor(private readonly space: GridSpace) {
    const size = WORLD.cellSize;
    this.fill = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: COLORS.highlight,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
    );
    const h = (size / 2) * 0.98;
    const pts = [
      new THREE.Vector3(-h, 0, -h),
      new THREE.Vector3(h, 0, -h),
      new THREE.Vector3(h, 0, h),
      new THREE.Vector3(-h, 0, h),
    ];
    this.outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: COLORS.highlight }),
    );
    this.object.add(this.fill, this.outline);
    this.object.visible = false;
    this.object.renderOrder = 10;
  }

  show(cell: GridCell | undefined, dt: number, color: number = COLORS.highlight): void {
    this.fill.material.color.setHex(color);
    this.outline.material.color.setHex(color);
    if (!cell) {
      this.object.visible = false;
      return;
    }
    this.time += dt;
    this.object.visible = true;
    this.object.position.set(
      this.space.toWorldX(cell.x),
      this.space.topY(cell.h) + 0.01,
      this.space.toWorldZ(cell.z),
    );
    this.fill.material.opacity = 0.22 + 0.12 * Math.sin(this.time * 6);
  }

  dispose(): void {
    this.fill.geometry.dispose();
    this.fill.material.dispose();
    this.outline.geometry.dispose();
    this.outline.material.dispose();
    this.object.removeFromParent();
  }
}
