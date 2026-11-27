import * as THREE from 'three';
import type { Projectile } from '../core/combat/projectiles';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { GridSpace } from './coords';

const boltGeo = new THREE.BoxGeometry(0.05, 0.05, 0.32);
const boltMat = new THREE.MeshLambertMaterial({ color: COLORS.bolt });
const lookTarget = new THREE.Vector3();

/** Pooled crossbow bolts. Height follows a straight line from the tower to the target. */
export class ProjectileViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, THREE.Mesh>();
  private readonly pool: THREE.Mesh[] = [];

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(projectiles: readonly Projectile[], alpha: number): void {
    const seen = new Set<number>();
    for (const p of projectiles) {
      if (p.done) continue;
      seen.add(p.id);
      let mesh = this.active.get(p.id);
      if (!mesh) {
        mesh = this.pool.pop() ?? new THREE.Mesh(boltGeo, boltMat);
        mesh.castShadow = true;
        mesh.visible = true;
        this.group.add(mesh);
        this.active.set(p.id, mesh);
      }
      const gx = p.prevX + (p.x - p.prevX) * alpha;
      const gz = p.prevZ + (p.z - p.prevZ) * alpha;
      const total = Math.hypot(p.targetX - p.originX, p.targetZ - p.originZ) || 1;
      const left = Math.hypot(p.targetX - gx, p.targetZ - gz);
      const t = THREE.MathUtils.clamp(1 - left / total, 0, 1);
      const startY =
        this.space.topY(this.heightAt(Math.round(p.originX), Math.round(p.originZ))) +
        ENTITY_VIEW.boltLaunchHeight;
      const endY = this.space.topY(0) + ENTITY_VIEW.boltHitHeight;
      mesh.position.set(
        this.space.toWorldX(gx),
        startY + (endY - startY) * t,
        this.space.toWorldZ(gz),
      );
      lookTarget.set(this.space.toWorldX(p.targetX), endY, this.space.toWorldZ(p.targetZ));
      if (lookTarget.distanceToSquared(mesh.position) > 1e-6) mesh.lookAt(lookTarget);
    }
    for (const [id, mesh] of this.active) {
      if (seen.has(id)) continue;
      mesh.visible = false;
      this.group.remove(mesh);
      this.active.delete(id);
      this.pool.push(mesh);
    }
  }

  dispose(): void {
    this.active.clear();
    this.pool.length = 0;
    this.group.removeFromParent();
  }
}
