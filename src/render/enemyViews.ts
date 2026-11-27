import * as THREE from 'three';
import { ENEMIES } from '../data/enemies';
import type { Enemy } from '../core/enemies';
import type { EnemyId } from '../data/enemies';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { GridSpace } from './coords';
import { createEnemyModel, type EnemyModel } from './enemyModels';

const barGeo = new THREE.PlaneGeometry(1, 1);
const barBackMat = new THREE.MeshBasicMaterial({ color: COLORS.hpBack, depthTest: false });
const lowColor = new THREE.Color(COLORS.hpLow);
const highColor = new THREE.Color(COLORS.hpHigh);

class EnemyMesh {
  readonly root = new THREE.Group();
  private readonly turn = new THREE.Group();
  private readonly bar = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly model: EnemyModel;
  private heading = 0;
  private aura: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly phase = Math.random() * Math.PI * 2;

  constructor(readonly type: EnemyId) {
    this.model = createEnemyModel(type);
    const scale = ENTITY_VIEW.enemyScale[type];
    this.turn.scale.setScalar(scale);
    this.turn.add(this.model.body);

    const back = new THREE.Mesh(barGeo, barBackMat);
    const def = ENEMIES[type];
    const width = ENTITY_VIEW.hpBarWidth * (def.boss ? 1.8 : def.heavy ? 1.3 : 1);
    back.scale.set(width + 0.04, ENTITY_VIEW.hpBarHeight + 0.04, 1);
    back.renderOrder = 20;
    this.fill = new THREE.Mesh(
      barGeo,
      new THREE.MeshBasicMaterial({ color: COLORS.hpHigh, depthTest: false }),
    );
    this.fill.renderOrder = 21;
    this.fill.userData.width = width;
    this.bar.add(back, this.fill);
    this.bar.position.y = ENTITY_VIEW.hpBarHeightByType[type] * scale;
    this.root.add(this.turn, this.bar);
    if (type === 'treasurer') {
      // Golden aura around the Treasurer.
      this.aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 16, 12),
        new THREE.MeshBasicMaterial({
          color: COLORS.crown,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        }),
      );
      this.aura.position.y = 0.3;
      this.root.add(this.aura);
    }
  }

  update(e: Enemy, space: GridSpace, alpha: number, time: number, camera: THREE.Camera): void {
    const gx = e.prevX + (e.x - e.prevX) * alpha;
    const gz = e.prevZ + (e.z - e.prevZ) * alpha;
    const moving = e.stunLeft <= 0;
    const bob = moving
      ? Math.abs(Math.sin(time * ENTITY_VIEW.bobFrequency * Math.PI + this.phase))
      : 0;
    // Leaping toads follow an arc.
    const leap = ENEMIES[e.type].jump;
    const hop = leap && e.jumpLeft > 0 ? Math.sin(Math.PI * (1 - e.jumpLeft / leap.duration)) : 0;
    this.root.position.set(
      space.toWorldX(gx),
      space.topY(0) + bob * ENTITY_VIEW.bobAmplitude + hop * ENTITY_VIEW.jumpHeight,
      space.toWorldZ(gz),
    );

    const dx = e.x - e.prevX;
    const dz = e.z - e.prevZ;
    if (dx !== 0 || dz !== 0) this.heading = Math.atan2(dx, dz);
    this.turn.rotation.y = this.heading;

    // Status tint: stun (cyan) > burn (flickering orange) > enrage (red).
    const em = this.model.skin.emissive;
    if (e.stunLeft > 0) em.setHex(COLORS.stun).multiplyScalar(0.6);
    else if (e.burnLeft > 0)
      em.setHex(COLORS.burn).multiplyScalar(0.35 + 0.25 * Math.sin(time * 25));
    else if (e.enraged) em.setHex(COLORS.enrage).multiplyScalar(0.3 + 0.15 * Math.sin(time * 8));
    else if (e.speedBuff > 1) {
      em.setHex(COLORS.speedBuff).multiplyScalar(0.25 + 0.1 * Math.sin(time * 10));
    } else if (e.magicShield > 0) {
      em.setHex(COLORS.magicShield).multiplyScalar(0.3 + 0.1 * Math.sin(time * 5));
    } else em.setHex(0x000000);

    const ratio = Math.max(0, e.hp / e.maxHp);
    const w = this.fill.userData.width as number;
    this.fill.scale.set(Math.max(0.001, w * ratio), ENTITY_VIEW.hpBarHeight, 1);
    this.fill.position.x = -(w * (1 - ratio)) / 2;
    this.fill.material.color.copy(lowColor).lerp(highColor, ratio);
    this.bar.quaternion.copy(camera.quaternion);
    if (this.aura) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      this.aura.material.opacity = 0.15 + 0.2 * pulse;
      this.aura.scale.setScalar(0.9 + 0.2 * pulse);
      this.model.skin.emissive.setHex(0x4a3500);
    }
  }

  dispose(): void {
    this.fill.material.dispose();
    this.model.skin.dispose();
    this.aura?.geometry.dispose();
    this.aura?.material.dispose();
  }
}

/** Keeps one pooled mesh per living enemy (one pool per enemy type). */
export class EnemyViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, EnemyMesh>();
  private readonly pools = new Map<EnemyId, EnemyMesh[]>();

  constructor(private readonly space: GridSpace) {}

  sync(enemies: readonly Enemy[], alpha: number, time: number, camera: THREE.Camera): void {
    const seen = new Set<number>();
    for (const e of enemies) {
      if (!e.alive) continue;
      seen.add(e.id);
      let mesh = this.active.get(e.id);
      if (!mesh) {
        mesh = this.pools.get(e.type)?.pop() ?? new EnemyMesh(e.type);
        this.group.add(mesh.root);
        this.active.set(e.id, mesh);
      }
      mesh.update(e, this.space, alpha, time, camera);
      mesh.root.userData.enemyId = e.id;
    }
    for (const [id, mesh] of this.active) {
      if (seen.has(id)) continue;
      this.group.remove(mesh.root);
      this.active.delete(id);
      const pool = this.pools.get(mesh.type) ?? [];
      pool.push(mesh);
      this.pools.set(mesh.type, pool);
    }
  }

  dispose(): void {
    for (const m of this.active.values()) m.dispose();
    for (const pool of this.pools.values()) for (const m of pool) m.dispose();
    this.active.clear();
    this.pools.clear();
    this.group.removeFromParent();
  }
}
