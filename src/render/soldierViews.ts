import * as THREE from 'three';
import type { Soldier } from '../core/soldiers';
import type { Tower } from '../core/towers';
import { ENEMY_ANIM } from '../data/enemyLook';
import { COLORS, ENTITY_VIEW, WORLD } from '../data/render';
import { SOLDIERS } from '../data/soldiers';
import { SOLDIER_LOOK } from '../data/soldierLook';
import type { GridSpace } from './coords';
import { createSoldierModel, type SoldierModel } from './enemyModels';

const LOOK = SOLDIER_LOOK;
const barGeo = new THREE.PlaneGeometry(1, 1);
const barBackMat = new THREE.MeshBasicMaterial({ color: COLORS.hpBack, depthTest: false });
const lowColor = new THREE.Color(COLORS.hpLow);
const highColor = new THREE.Color(COLORS.hpHigh);

/** One pooled soldier: model, HP bar (shown when hurt), death fall and respawn pop. */
class SoldierMesh {
  readonly root = new THREE.Group();
  private readonly turn = new THREE.Group();
  private readonly bar = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly model: SoldierModel;
  private readonly seed = Math.random() * Math.PI * 2;
  private boundId = -1;
  private wasAlive = false;
  private heading = 0;
  private walkPhase = 0;
  private move = 0;
  private lastGx = 0;
  private lastGz = 0;
  private y = 0;
  /** Seconds since death (falling), or since the respawn (pop-in). */
  private deadFor = Infinity;
  private bornFor = Infinity;

  constructor() {
    this.model = createSoldierModel();
    this.turn.scale.setScalar(LOOK.scale);
    this.turn.add(this.model.body);
    const back = new THREE.Mesh(barGeo, barBackMat);
    back.scale.set(LOOK.hpBarWidth + 0.04, ENTITY_VIEW.hpBarHeight + 0.04, 1);
    back.renderOrder = 20;
    this.fill = new THREE.Mesh(
      barGeo,
      new THREE.MeshBasicMaterial({ color: COLORS.hpHigh, depthTest: false }),
    );
    this.fill.renderOrder = 21;
    this.bar.add(back, this.fill);
    this.bar.position.y = LOOK.hpBarHeight * LOOK.scale;
    this.root.add(this.turn, this.bar);
  }

  /** False once a dead soldier finished falling (the mesh can be hidden). */
  update(
    s: Soldier,
    space: GridSpace,
    heightAt: (x: number, z: number) => number,
    alpha: number,
    dt: number,
    time: number,
    camera: THREE.Camera,
  ): boolean {
    const gx = s.prevX + (s.x - s.prevX) * alpha;
    const gz = s.prevZ + (s.z - s.prevZ) * alpha;
    const groundY = space.topY(heightAt(Math.round(gx), Math.round(gz)));
    if (this.boundId !== s.id) {
      this.boundId = s.id;
      this.wasAlive = s.alive;
      this.lastGx = gx;
      this.lastGz = gz;
      this.y = groundY;
      this.deadFor = s.alive ? Infinity : LOOK.deathSeconds;
      this.bornFor = Infinity;
      this.heading = Math.atan2(s.aimX - s.x, s.aimZ - s.z);
    }
    if (s.alive && !this.wasAlive) {
      this.bornFor = 0;
      this.y = groundY;
      this.lastGx = gx;
      this.lastGz = gz;
    }
    if (!s.alive && this.wasAlive) this.deadFor = 0;
    this.wasAlive = s.alive;

    if (!s.alive) {
      this.deadFor += dt;
      const t = Math.min(1, this.deadFor / LOOK.deathSeconds);
      // Falls backward and sinks into the ground.
      this.turn.rotation.x = -t * (Math.PI / 2);
      this.root.position.y = this.y - t * t * 0.25;
      this.bar.visible = false;
      return t < 1;
    }
    this.turn.rotation.x = 0;
    this.bornFor += dt;
    const pop = Math.min(1, this.bornFor / LOOK.spawnSeconds);
    this.turn.scale.setScalar(
      LOOK.scale * (pop < 1 ? 0.3 + 0.7 * Math.sin((pop * Math.PI) / 2) : 1),
    );

    let dist = Math.hypot(gx - this.lastGx, gz - this.lastGz);
    if (dist > ENEMY_ANIM.maxFrameTravel) dist = 0;
    this.lastGx = gx;
    this.lastGz = gz;
    const speed = dt > 0 ? dist / dt : 0;
    const target = speed > ENEMY_ANIM.idleSpeed ? 1 : 0;
    this.move += (target - this.move) * Math.min(1, dt * ENEMY_ANIM.moveBlendRate);
    this.walkPhase = (this.walkPhase + dist * LOOK.cyclesPerCell * Math.PI * 2) % (Math.PI * 2000);
    this.y += (groundY - this.y) * Math.min(1, dt * LOOK.heightBlend);
    this.root.position.set(space.toWorldX(gx), this.y, space.toWorldZ(gz));

    const ax = s.aimX - gx;
    const az = s.aimZ - gz;
    if (ax * ax + az * az > 1e-6) {
      const want = Math.atan2(ax, az);
      let diff = want - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, dt * ENEMY_ANIM.turnRate);
    }
    this.turn.rotation.y = this.heading;
    this.model.animate(
      {
        phase: this.walkPhase,
        move: this.move,
        travel: (dist * WORLD.cellSize) / LOOK.scale,
        time,
        dt,
        seed: this.seed,
        leap: -1,
        crouch: 0,
      },
      s.swingLeft > 0 ? s.swingLeft / SOLDIERS.swingSeconds : 0,
    );

    const ratio = Math.max(0, s.hp / s.maxHp);
    this.bar.visible = ratio < 1;
    if (this.bar.visible) {
      const w = LOOK.hpBarWidth;
      this.fill.scale.set(Math.max(0.001, w * ratio), ENTITY_VIEW.hpBarHeight, 1);
      this.fill.position.x = -(w * (1 - ratio)) / 2;
      this.fill.material.color.copy(lowColor).lerp(highColor, ratio);
      this.bar.quaternion.copy(camera.quaternion);
    }
    // Reddish tint when badly hurt.
    this.model.skin.emissive.setHex(ratio < 0.35 ? COLORS.hpLow : 0x000000).multiplyScalar(0.3);
    return true;
  }

  dispose(): void {
    this.fill.material.dispose();
    this.model.skin.dispose();
  }
}

/** Blue flag on a pole and a faint ring on the ground: where a barracks' soldiers gather. */
class RallyFlag {
  readonly root = new THREE.Group();
  private readonly cloth = new THREE.Group();

  constructor(geo: FlagGeometry, mats: FlagMaterials) {
    const f = LOOK.flag;
    const pole = new THREE.Mesh(geo.pole, mats.pole);
    pole.position.y = f.pole / 2;
    pole.castShadow = true;
    this.cloth.position.y = f.pole - 0.02;
    const cloth = new THREE.Mesh(geo.cloth, mats.cloth);
    cloth.position.set(f.clothW / 2, -f.clothH / 2, 0);
    cloth.castShadow = true;
    const emblem = new THREE.Mesh(geo.emblem, mats.emblem);
    emblem.position.set(f.clothW / 2, -f.clothH / 2, 0.012);
    emblem.rotation.z = Math.PI / 4;
    this.cloth.add(cloth, emblem);
    const ring = new THREE.Mesh(geo.ring, mats.ring);
    ring.position.y = 0.03;
    ring.renderOrder = 4;
    this.root.add(pole, this.cloth, ring);
  }

  update(time: number, seed: number): void {
    const f = LOOK.flag;
    this.cloth.rotation.y = Math.sin(time * f.swaySpeed + seed) * f.sway;
  }
}

interface FlagGeometry {
  pole: THREE.BufferGeometry;
  cloth: THREE.BufferGeometry;
  emblem: THREE.BufferGeometry;
  ring: THREE.BufferGeometry;
}
interface FlagMaterials {
  pole: THREE.Material;
  cloth: THREE.Material;
  emblem: THREE.Material;
  ring: THREE.Material;
}

/** Soldiers of every barracks (pooled meshes) and the rally flags. */
export class SoldierViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, SoldierMesh>();
  private readonly pool: SoldierMesh[] = [];
  private readonly flags = new Map<number, RallyFlag>();
  private time = 0;
  private readonly flagGeo: FlagGeometry;
  private readonly flagMats: FlagMaterials;

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    const f = LOOK.flag;
    const c = LOOK.colors;
    const ringR = space.toWorldLength(f.ring);
    this.flagGeo = {
      pole: new THREE.CylinderGeometry(0.018, 0.022, f.pole, 6),
      cloth: new THREE.BoxGeometry(f.clothW, f.clothH, 0.015),
      emblem: new THREE.BoxGeometry(0.07, 0.07, 0.01),
      ring: new THREE.RingGeometry(ringR * 0.88, ringR, 32).rotateX(-Math.PI / 2),
    };
    this.flagMats = {
      pole: new THREE.MeshLambertMaterial({ color: c.pole }),
      cloth: new THREE.MeshLambertMaterial({ color: c.flag }),
      emblem: new THREE.MeshLambertMaterial({ color: c.flagEmblem }),
      ring: new THREE.MeshBasicMaterial({
        color: c.rallyRing,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    };
  }

  sync(
    soldiers: readonly Soldier[],
    towers: readonly Tower[],
    alpha: number,
    dt: number,
    camera: THREE.Camera,
  ): void {
    this.time += dt;
    const seen = new Set<number>();
    for (const s of soldiers) {
      let mesh = this.active.get(s.id);
      if (!mesh) {
        if (!s.alive) continue; // dead before we ever drew it
        mesh = this.pool.pop() ?? new SoldierMesh();
        this.group.add(mesh.root);
        this.active.set(s.id, mesh);
      }
      const visible = mesh.update(s, this.space, this.heightAt, alpha, dt, this.time, camera);
      mesh.root.visible = visible;
      seen.add(s.id);
    }
    for (const [id, mesh] of this.active) {
      if (seen.has(id)) continue;
      this.group.remove(mesh.root);
      this.active.delete(id);
      this.pool.push(mesh);
    }
    this.syncFlags(towers);
  }

  private syncFlags(towers: readonly Tower[]): void {
    const seen = new Set<number>();
    for (const t of towers) {
      if (!t.rally) continue;
      seen.add(t.id);
      let flag = this.flags.get(t.id);
      if (!flag) {
        flag = new RallyFlag(this.flagGeo, this.flagMats);
        this.group.add(flag.root);
        this.flags.set(t.id, flag);
      }
      flag.root.position.set(
        this.space.toWorldX(t.rally.x),
        this.space.topY(this.heightAt(t.rally.x, t.rally.z)),
        this.space.toWorldZ(t.rally.z),
      );
      flag.update(this.time, t.id);
    }
    for (const [id, flag] of this.flags) {
      if (seen.has(id)) continue;
      flag.root.removeFromParent();
      this.flags.delete(id);
    }
  }

  dispose(): void {
    for (const m of this.active.values()) m.dispose();
    for (const m of this.pool) m.dispose();
    this.active.clear();
    this.pool.length = 0;
    for (const g of Object.values(this.flagGeo)) g.dispose();
    for (const m of Object.values(this.flagMats)) m.dispose();
    this.flags.clear();
    this.group.removeFromParent();
  }
}
