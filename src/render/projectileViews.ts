import * as THREE from 'three';
import type { Projectile, ProjectileKind } from '../core/combat/projectiles';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { GridSpace } from './coords';

const GEOMETRY: Record<ProjectileKind, THREE.BufferGeometry> = {
  bolt: new THREE.BoxGeometry(0.05, 0.05, 0.32),
  cannonball: new THREE.SphereGeometry(0.11, 10, 8),
  // Ice shard: a long crystal pointing along +Z.
  shard: new THREE.OctahedronGeometry(0.09).scale(0.6, 0.6, 2.2),
  firebolt: new THREE.IcosahedronGeometry(0.1, 0),
};
const MATERIAL: Record<ProjectileKind, THREE.Material> = {
  bolt: new THREE.MeshLambertMaterial({ color: COLORS.bolt }),
  cannonball: new THREE.MeshLambertMaterial({ color: COLORS.cannonball }),
  shard: new THREE.MeshLambertMaterial({
    color: COLORS.iceShard,
    emissive: COLORS.freeze,
    emissiveIntensity: 0.5,
    flatShading: true,
  }),
  firebolt: new THREE.MeshLambertMaterial({
    color: COLORS.fireBolt,
    emissive: COLORS.burn,
    emissiveIntensity: 0.9,
    flatShading: true,
  }),
};
/** Projectiles that turn to face their target (the others are round). */
const POINTED: ReadonlySet<ProjectileKind> = new Set(['bolt', 'shard']);
const lookTarget = new THREE.Vector3();

/**
 * Pooled projectiles. Bolts fly in a straight line from the tower top to the target;
 * cannonballs follow an arc.
 */
export class ProjectileViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, THREE.Mesh>();
  private readonly pools: Record<ProjectileKind, THREE.Mesh[]> = {
    bolt: [],
    cannonball: [],
    shard: [],
    firebolt: [],
  };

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
        mesh = this.pools[p.kind].pop() ?? new THREE.Mesh(GEOMETRY[p.kind], MATERIAL[p.kind]);
        mesh.userData.kind = p.kind;
        mesh.castShadow = true;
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
      const arc = p.kind === 'cannonball' ? Math.sin(Math.PI * t) * ENTITY_VIEW.cannonArc : 0;
      mesh.position.set(
        this.space.toWorldX(gx),
        startY + (endY - startY) * t + arc,
        this.space.toWorldZ(gz),
      );
      if (p.kind === 'firebolt') mesh.rotation.set(t * 9, t * 7, 0);
      if (POINTED.has(p.kind)) {
        lookTarget.set(this.space.toWorldX(p.targetX), endY, this.space.toWorldZ(p.targetZ));
        if (lookTarget.distanceToSquared(mesh.position) > 1e-6) mesh.lookAt(lookTarget);
      }
    }
    for (const [id, mesh] of this.active) {
      if (seen.has(id)) continue;
      this.group.remove(mesh);
      this.active.delete(id);
      this.pools[mesh.userData.kind as ProjectileKind].push(mesh);
    }
  }

  dispose(): void {
    this.active.clear();
    for (const pool of Object.values(this.pools)) pool.length = 0;
    this.group.removeFromParent();
  }
}
