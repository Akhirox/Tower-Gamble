import * as THREE from 'three';
import type { GameEventBus } from '../core/events';
import { ENEMIES } from '../data/enemies';
import { JUICE } from '../data/render';
import type { GridSpace } from './coords';

interface Cube {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  age: number;
  life: number;
}

/**
 * Enemies burst into small cubes when they die. One InstancedMesh for every cube (fixed pool,
 * the oldest cubes are recycled when it is full).
 */
export class DeathBursts {
  readonly mesh: THREE.InstancedMesh;
  private readonly cubes: (Cube | null)[] = [];
  private next = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly off: () => void;

  constructor(
    events: GameEventBus,
    private readonly space: GridSpace,
  ) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(geo, mat, JUICE.maxCubes);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    for (let i = 0; i < JUICE.maxCubes; i++) {
      this.cubes.push(null);
      this.mesh.setColorAt(i, this.color.setHex(0xffffff));
    }
    this.off = events.on('enemyKilled', ({ type, x, z }) => {
      const def = ENEMIES[type];
      this.burst(x, z, JUICE.burstColor[type], def.boss ? JUICE.burstCubesBoss : JUICE.burstCubes);
    });
  }

  burst(gx: number, gz: number, color: number, count: number): void {
    const wx = this.space.toWorldX(gx);
    const wz = this.space.toWorldZ(gz);
    const y = this.space.topY(0) + 0.3;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % JUICE.maxCubes;
      const a = Math.random() * Math.PI * 2;
      const speed = JUICE.burstSpeed * (0.4 + Math.random() * 0.8);
      this.cubes[i] = {
        x: wx,
        y,
        z: wz,
        vx: Math.cos(a) * speed,
        vy: JUICE.burstUpSpeed * (0.5 + Math.random() * 0.7),
        vz: Math.sin(a) * speed,
        spin: (Math.random() - 0.5) * 12,
        age: 0,
        life: JUICE.burstLife * (0.7 + Math.random() * 0.6),
      };
      // Slight shade variation so the burst doesn't look flat.
      this.color.setHex(color).multiplyScalar(0.75 + Math.random() * 0.5);
      this.mesh.setColorAt(i, this.color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const ground = this.space.topY(0) + JUICE.burstCubeSize / 2;
    let highest = 0;
    for (let i = 0; i < this.cubes.length; i++) {
      const c = this.cubes[i];
      if (!c) {
        this.scale.setScalar(0);
        this.matrix.compose(this.pos.set(0, -100, 0), this.quat.identity(), this.scale);
        this.mesh.setMatrixAt(i, this.matrix);
        continue;
      }
      c.age += dt;
      if (c.age >= c.life) {
        this.cubes[i] = null;
        this.scale.setScalar(0);
        this.mesh.setMatrixAt(i, this.matrix.compose(this.pos, this.quat, this.scale));
        continue;
      }
      highest = i + 1;
      c.vy -= JUICE.burstGravity * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.y < ground) {
        // Bounce a little and slide to a stop.
        c.y = ground;
        c.vy = Math.abs(c.vy) * 0.3;
        c.vx *= 0.6;
        c.vz *= 0.6;
      }
      const t = c.age / c.life;
      this.euler.set(c.age * c.spin, c.age * c.spin * 0.7, 0);
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(JUICE.burstCubeSize * (1 - t * t));
      this.matrix.compose(this.pos.set(c.x, c.y, c.z), this.quat, this.scale);
      this.mesh.setMatrixAt(i, this.matrix);
    }
    this.mesh.count = highest;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.off();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}
