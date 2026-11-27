import * as THREE from 'three';
import type { Enemy } from '../core/enemies';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { GridSpace } from './coords';

/** Shared resources for every goblin. */
const S = ENTITY_VIEW.goblinSize;
const bodyGeo = new THREE.BoxGeometry(S, S, S).translate(0, S / 2, 0);
const eyeGeo = new THREE.BoxGeometry(S * 0.22, S * 0.22, 0.02);
const pupilGeo = new THREE.BoxGeometry(S * 0.1, S * 0.12, 0.02);
const earGeo = new THREE.ConeGeometry(S * 0.12, S * 0.35, 4).rotateZ(Math.PI / 2);
const bodyMat = new THREE.MeshLambertMaterial({ color: COLORS.goblin });
const eyeMat = new THREE.MeshBasicMaterial({ color: COLORS.eyeWhite });
const pupilMat = new THREE.MeshBasicMaterial({ color: COLORS.eyePupil });
const barGeo = new THREE.PlaneGeometry(1, 1);
const barBackMat = new THREE.MeshBasicMaterial({ color: COLORS.hpBack, depthTest: false });

const lowColor = new THREE.Color(COLORS.hpLow);
const highColor = new THREE.Color(COLORS.hpHigh);

class GoblinMesh {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly bar = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private heading = 0;
  private phase = Math.random() * Math.PI * 2;

  constructor() {
    const box = new THREE.Mesh(bodyGeo, bodyMat);
    box.castShadow = true;
    this.body.add(box);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * S * 0.2, S * 0.68, S / 2 + 0.011);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(side * S * 0.2, S * 0.66, S / 2 + 0.022);
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(side * (S / 2 + S * 0.15), S * 0.75, 0);
      ear.rotation.y = side > 0 ? 0 : Math.PI;
      this.body.add(eye, pupil, ear);
    }

    const back = new THREE.Mesh(barGeo, barBackMat);
    back.scale.set(ENTITY_VIEW.hpBarWidth + 0.04, ENTITY_VIEW.hpBarHeight + 0.04, 1);
    back.renderOrder = 20;
    this.fill = new THREE.Mesh(
      barGeo,
      new THREE.MeshBasicMaterial({ color: COLORS.hpHigh, depthTest: false }),
    );
    this.fill.renderOrder = 21;
    this.bar.add(back, this.fill);
    this.bar.position.y = ENTITY_VIEW.hpBarOffsetY;
    this.root.add(this.body, this.bar);
  }

  update(enemy: Enemy, space: GridSpace, alpha: number, time: number, camera: THREE.Camera): void {
    const gx = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
    const gz = enemy.prevZ + (enemy.z - enemy.prevZ) * alpha;
    const bob = Math.abs(Math.sin(time * ENTITY_VIEW.bobFrequency * Math.PI + this.phase));
    this.root.position.set(
      space.toWorldX(gx),
      space.topY(0) + bob * ENTITY_VIEW.bobAmplitude,
      space.toWorldZ(gz),
    );

    const dx = enemy.x - enemy.prevX;
    const dz = enemy.z - enemy.prevZ;
    if (dx !== 0 || dz !== 0) this.heading = Math.atan2(dx, dz);
    this.body.rotation.y = this.heading;

    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    const w = ENTITY_VIEW.hpBarWidth;
    this.fill.scale.set(Math.max(0.001, w * ratio), ENTITY_VIEW.hpBarHeight, 1);
    this.fill.position.x = -(w * (1 - ratio)) / 2;
    this.fill.material.color.copy(lowColor).lerp(highColor, ratio);
    this.bar.quaternion.copy(camera.quaternion);
  }

  dispose(): void {
    this.fill.material.dispose();
  }
}

/** Keeps one pooled goblin mesh per living enemy. */
export class EnemyViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, GoblinMesh>();
  private readonly pool: GoblinMesh[] = [];

  constructor(private readonly space: GridSpace) {}

  sync(enemies: readonly Enemy[], alpha: number, time: number, camera: THREE.Camera): void {
    const seen = new Set<number>();
    for (const e of enemies) {
      if (!e.alive) continue;
      seen.add(e.id);
      let mesh = this.active.get(e.id);
      if (!mesh) {
        mesh = this.pool.pop() ?? new GoblinMesh();
        mesh.root.visible = true;
        this.group.add(mesh.root);
        this.active.set(e.id, mesh);
      }
      mesh.update(e, this.space, alpha, time, camera);
    }
    for (const [id, mesh] of this.active) {
      if (seen.has(id)) continue;
      mesh.root.visible = false;
      this.group.remove(mesh.root);
      this.active.delete(id);
      this.pool.push(mesh);
    }
  }

  dispose(): void {
    for (const m of [...this.active.values(), ...this.pool]) m.dispose();
    this.active.clear();
    this.pool.length = 0;
    this.group.removeFromParent();
  }
}
