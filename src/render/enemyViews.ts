import * as THREE from 'three';
import { ENEMIES } from '../data/enemies';
import type { Enemy } from '../core/enemies';
import type { EnemyId } from '../data/enemies';
import { ENEMY_ANIM } from '../data/enemyLook';
import { COLORS, ENTITY_VIEW, WORLD } from '../data/render';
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
  /** Per-mesh random offset for idle animations. */
  private readonly seed = Math.random() * Math.PI * 2;
  private readonly scale: number;
  // Walk animation state (reset when the pooled mesh is given to another enemy).
  private boundId = -1;
  private lastGx = 0;
  private lastGz = 0;
  private lastTime = 0;
  private walkPhase = 0;
  private move = 0;
  private snapHeading = true;

  constructor(readonly type: EnemyId) {
    this.model = createEnemyModel(type);
    const scale = ENTITY_VIEW.enemyScale[type];
    this.scale = scale;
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
    if (this.boundId !== e.id) {
      // Fresh enemy (or pooled mesh reused): restart the walk cycle here.
      this.boundId = e.id;
      this.lastGx = gx;
      this.lastGz = gz;
      this.lastTime = time;
      this.move = 0;
      this.snapHeading = true;
    }
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;

    // Walk speed from the distance actually travelled since the last frame, so faster
    // enemies (drummer buff, enrage, game speed x2) stride faster and stunned ones idle.
    let dist = Math.hypot(gx - this.lastGx, gz - this.lastGz);
    if (dist > ENEMY_ANIM.maxFrameTravel) dist = 0;
    this.lastGx = gx;
    this.lastGz = gz;
    const speed = dt > 0 ? dist / dt : 0;
    const target = speed > ENEMY_ANIM.idleSpeed ? 1 : 0;
    this.move += (target - this.move) * Math.min(1, dt * ENEMY_ANIM.moveBlendRate);
    this.walkPhase =
      (this.walkPhase + dist * ENEMY_ANIM.cyclesPerCell[this.type] * Math.PI * 2) %
      (Math.PI * 2000);

    // Leaping toads follow an arc (and crouch just before).
    const jump = ENEMIES[e.type].jump;
    const leap = jump && e.jumpLeft > 0 ? 1 - e.jumpLeft / jump.duration : -1;
    const hop = leap >= 0 ? Math.sin(Math.PI * leap) : 0;
    const crouch =
      jump && leap < 0
        ? Math.min(
            1,
            Math.max(
              0,
              (e.jumpTimer - (jump.every - ENEMY_ANIM.toadCrouchTime)) / ENEMY_ANIM.toadCrouchTime,
            ),
          )
        : 0;
    this.root.position.set(
      space.toWorldX(gx),
      space.topY(0) + hop * ENTITY_VIEW.jumpHeight,
      space.toWorldZ(gz),
    );

    const dx = e.x - e.prevX;
    const dz = e.z - e.prevZ;
    if (dx !== 0 || dz !== 0) {
      const want = Math.atan2(dx, dz);
      if (this.snapHeading) {
        this.heading = want;
        this.snapHeading = false;
      } else {
        // Turn smoothly along the shortest way.
        let diff = want - this.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.heading += diff * Math.min(1, dt * ENEMY_ANIM.turnRate);
      }
    }
    this.turn.rotation.y = this.heading;

    this.model.animate({
      phase: this.walkPhase,
      move: this.move,
      travel: (dist * WORLD.cellSize) / this.scale,
      time,
      dt,
      seed: this.seed,
      leap,
      crouch,
    });

    // Status tint: frozen (ice blue) > stun (yellow) > burn (flickering orange) >
    // poison (green pulse) > slowed (frost blue) > enrage (red) > auras.
    const em = this.model.skin.emissive;
    if (e.freezeLeft > 0) em.setHex(COLORS.freeze).multiplyScalar(0.75);
    else if (e.stunLeft > 0) em.setHex(COLORS.stun).multiplyScalar(0.5);
    else if (e.burnLeft > 0)
      em.setHex(COLORS.burn).multiplyScalar(0.35 + 0.25 * Math.sin(time * 25));
    else if (e.poisonLeft > 0)
      em.setHex(COLORS.poisoned).multiplyScalar(0.25 + 0.15 * Math.sin(time * 6));
    else if (e.slowLeft > 0) em.setHex(COLORS.frost).multiplyScalar(0.45);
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
