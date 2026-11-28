import * as THREE from 'three';
import type { GameEventBus } from '../core/events';
import { FORGE_TIERS } from '../data/forge';
import { MAP } from '../data/map';
import { COLORS, ENTITY_VIEW, TILE_ANIM } from '../data/render';
import type { GridSpace } from './coords';

interface Explosion {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  radius: number;
}

interface Dust {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  vx: number;
  vz: number;
  /** Size multiplier (dust clouds 1, forge sparks smaller). */
  size: number;
}

interface Nova {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  radius: number;
}

interface FireDisc {
  mesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
}

interface Bolt {
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  age: number;
}

const MAX_LIGHTNING_POINTS = 64;

/**
 * Short-lived visual effects driven by game events: cannon explosions and lightning arcs.
 * Everything is pooled.
 */
export class FxView {
  readonly group = new THREE.Group();
  private readonly explosions: Explosion[] = [];
  private readonly freeExplosions: Explosion[] = [];
  private readonly novas: Nova[] = [];
  private readonly freeNovas: Nova[] = [];
  /** Flat ring lying on the ground (scaled to the frost wave radius). */
  private readonly ring = new THREE.RingGeometry(0.62, 1, 40, 1).rotateX(-Math.PI / 2);
  private readonly fires: FireDisc[] = [];
  private readonly freeFires: FireDisc[] = [];
  private readonly disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  private readonly bolts: Bolt[] = [];
  private readonly freeBolts: Bolt[] = [];
  private readonly dust: Dust[] = [];
  private readonly freeDust: Dust[] = [];
  private readonly sphere = new THREE.SphereGeometry(1, 16, 12);
  private readonly offs: (() => void)[];

  constructor(
    events: GameEventBus,
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.offs = [
      events.on('explosion', (e) => this.spawnExplosion(e.x, e.z, e.radius)),
      events.on('lightning', (e) => this.spawnLightning(e.points)),
      events.on('frostNova', (e) => this.spawnNova(e.x, e.z, e.radius)),
      events.on('fireField', (e) => this.spawnFire(e.x, e.z, e.radius, e.seconds)),
      // Frost flakes on a freeze, yellow sparks on a stun.
      events.on('enemyHeld', (e) =>
        this.spawnSparks(e.x, e.z, e.freeze ? COLORS.iceShard : COLORS.stun, e.freeze ? 9 : 5),
      ),
    ];
  }

  /**
   * Burst on a tower after a forge: golden sparks for a success (more for a critical),
   * dark smoke for a failure, blue for a protected failure.
   */
  spawnForgeBurst(gx: number, gz: number, h: number, tier: number): void {
    const color = new THREE.Color(FORGE_TIERS[tier]?.color ?? '#ffffff').getHex();
    const count = 8 + tier * 4;
    const y = this.space.topY(h) + 0.9;
    for (let i = 0; i < count; i++) {
      let puff = this.freeDust.pop();
      if (!puff) {
        const mesh = new THREE.Mesh(
          this.sphere,
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        this.group.add(mesh);
        puff = { mesh, age: 0, vx: 0, vz: 0, size: 1 };
      }
      puff.mesh.material.color.setHex(color);
      puff.size = 0.22;
      const a = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() + tier * 0.2;
      puff.mesh.position.set(this.space.toWorldX(gx), y, this.space.toWorldZ(gz));
      puff.vx = Math.cos(a) * speed;
      puff.vz = Math.sin(a) * speed;
      puff.age = 0;
      puff.mesh.visible = true;
      this.dust.push(puff);
    }
  }

  /** A small burst of coloured sparks around an enemy (grid coordinates). */
  spawnSparks(gx: number, gz: number, color: number, count: number): void {
    const y = this.space.topY(0) + ENTITY_VIEW.boltHitHeight + 0.15;
    for (let i = 0; i < count; i++) {
      let puff = this.freeDust.pop();
      if (!puff) {
        const mesh = new THREE.Mesh(
          this.sphere,
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        this.group.add(mesh);
        puff = { mesh, age: 0, vx: 0, vz: 0, size: 1 };
      }
      puff.mesh.material.color.setHex(color);
      puff.size = 0.14;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const speed = 0.9 + Math.random() * 0.6;
      puff.mesh.position.set(this.space.toWorldX(gx), y, this.space.toWorldZ(gz));
      puff.vx = Math.cos(a) * speed;
      puff.vz = Math.sin(a) * speed;
      puff.age = 0;
      puff.mesh.visible = true;
      this.dust.push(puff);
    }
  }

  /** A gold coin falling behind the Goblin Treasurer. */
  spawnCoin(gx: number, gz: number): void {
    let puff = this.freeDust.pop();
    if (!puff) {
      const mesh = new THREE.Mesh(
        this.sphere,
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      this.group.add(mesh);
      puff = { mesh, age: 0, vx: 0, vz: 0, size: 1 };
    }
    puff.mesh.material.color.setHex(COLORS.crown);
    puff.size = 0.12;
    puff.mesh.position.set(
      this.space.toWorldX(gx),
      this.space.topY(0) + 0.45,
      this.space.toWorldZ(gz),
    );
    puff.vx = (Math.random() - 0.5) * 0.3;
    puff.vz = (Math.random() - 0.5) * 0.3;
    puff.age = 0;
    puff.mesh.visible = true;
    this.dust.push(puff);
  }

  /** Dust cloud when a tile rises (grid coordinates of the tile centre). */
  spawnDust(gx: number, gz: number): void {
    const half = (MAP.tileSize - 1) / 2;
    for (let i = 0; i < TILE_ANIM.dustPuffs; i++) {
      let puff = this.freeDust.pop();
      if (!puff) {
        const mesh = new THREE.Mesh(
          this.sphere,
          new THREE.MeshBasicMaterial({ color: COLORS.dust, transparent: true, depthWrite: false }),
        );
        this.group.add(mesh);
        puff = { mesh, age: 0, vx: 0, vz: 0, size: 1 };
      }
      puff.mesh.material.color.setHex(COLORS.dust);
      puff.size = 1;
      // Around the tile border, drifting outward.
      const a = (i / TILE_ANIM.dustPuffs) * Math.PI * 2 + Math.random() * 0.4;
      const r = half + 0.3;
      puff.mesh.position.set(
        this.space.toWorldX(gx + Math.cos(a) * r),
        this.space.topY(0),
        this.space.toWorldZ(gz + Math.sin(a) * r),
      );
      puff.vx = Math.cos(a) * 0.8;
      puff.vz = Math.sin(a) * 0.8;
      puff.age = -Math.random() * 0.15;
      puff.mesh.visible = true;
      this.dust.push(puff);
    }
  }

  update(dt: number): void {
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i] as Dust;
      p.age += dt;
      const t = p.age / TILE_ANIM.dustDuration;
      if (t >= 1) {
        p.mesh.visible = false;
        this.dust.splice(i, 1);
        this.freeDust.push(p);
        continue;
      }
      const k = Math.max(0, t);
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.position.y += 0.6 * dt;
      p.mesh.scale.setScalar((0.25 + 0.5 * k) * p.size);
      p.mesh.material.opacity = 0.55 * (1 - k);
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i] as Explosion;
      ex.age += dt;
      const t = ex.age / ENTITY_VIEW.explosionDuration;
      if (t >= 1) {
        ex.mesh.visible = false;
        this.explosions.splice(i, 1);
        this.freeExplosions.push(ex);
        continue;
      }
      const s = this.space.toWorldLength(ex.radius) * (0.3 + 0.7 * Math.sqrt(t));
      ex.mesh.scale.set(s, s * 0.6, s);
      ex.mesh.material.opacity = 0.75 * (1 - t);
    }
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i] as Nova;
      n.age += dt;
      const t = n.age / ENTITY_VIEW.frostNovaDuration;
      if (t >= 1) {
        n.mesh.visible = false;
        this.novas.splice(i, 1);
        this.freeNovas.push(n);
        continue;
      }
      // Expands fast then fades: ease-out on the radius.
      const s = this.space.toWorldLength(n.radius) * (0.15 + 0.85 * (1 - (1 - t) ** 3));
      n.mesh.scale.set(s, 1, s);
      n.mesh.material.opacity = 0.7 * (1 - t * t);
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i] as FireDisc;
      f.age += dt;
      if (f.age >= f.life) {
        f.mesh.visible = false;
        this.fires.splice(i, 1);
        this.freeFires.push(f);
        continue;
      }
      // Quick flicker, fade in and out at both ends.
      const fade = Math.min(1, f.age / 0.15, (f.life - f.age) / 0.4);
      const flicker = 0.8 + 0.2 * Math.sin(f.age * ENTITY_VIEW.fireFieldFlicker + f.life * 7);
      f.mesh.material.opacity = ENTITY_VIEW.fireFieldOpacity * fade * flicker;
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i] as Bolt;
      b.age += dt;
      const t = b.age / ENTITY_VIEW.lightningDuration;
      if (t >= 1) {
        b.line.visible = false;
        this.bolts.splice(i, 1);
        this.freeBolts.push(b);
        continue;
      }
      b.line.material.opacity = 1 - t;
    }
  }

  dispose(): void {
    for (const off of this.offs) off();
    for (const e of [...this.explosions, ...this.freeExplosions]) e.mesh.material.dispose();
    for (const d of [...this.dust, ...this.freeDust]) d.mesh.material.dispose();
    for (const n of [...this.novas, ...this.freeNovas]) n.mesh.material.dispose();
    for (const f of [...this.fires, ...this.freeFires]) f.mesh.material.dispose();
    this.disc.dispose();
    this.ring.dispose();
    for (const b of [...this.bolts, ...this.freeBolts]) {
      b.line.geometry.dispose();
      b.line.material.dispose();
    }
    this.sphere.dispose();
    this.group.removeFromParent();
  }

  private spawnExplosion(x: number, z: number, radius: number): void {
    let ex = this.freeExplosions.pop();
    if (!ex) {
      const mesh = new THREE.Mesh(
        this.sphere,
        new THREE.MeshBasicMaterial({
          color: COLORS.explosion,
          transparent: true,
          depthWrite: false,
        }),
      );
      this.group.add(mesh);
      ex = { mesh, age: 0, radius };
    }
    ex.age = 0;
    ex.radius = radius;
    ex.mesh.visible = true;
    ex.mesh.position.set(this.space.toWorldX(x), this.space.topY(0) + 0.1, this.space.toWorldZ(z));
    this.explosions.push(ex);
  }

  private spawnFire(x: number, z: number, radius: number, seconds: number): void {
    let fire = this.freeFires.pop();
    if (!fire) {
      const mesh = new THREE.Mesh(
        this.disc,
        new THREE.MeshBasicMaterial({
          color: COLORS.burn,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.group.add(mesh);
      fire = { mesh, age: 0, life: seconds };
    }
    fire.age = 0;
    fire.life = seconds;
    fire.mesh.visible = true;
    const s = this.space.toWorldLength(radius);
    fire.mesh.scale.set(s, 1, s);
    fire.mesh.position.set(
      this.space.toWorldX(x),
      this.space.topY(this.heightAt(Math.round(x), Math.round(z))) + 0.04,
      this.space.toWorldZ(z),
    );
    this.fires.push(fire);
  }

  private spawnNova(x: number, z: number, radius: number): void {
    let nova = this.freeNovas.pop();
    if (!nova) {
      const mesh = new THREE.Mesh(
        this.ring,
        new THREE.MeshBasicMaterial({
          color: COLORS.iceShard,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.group.add(mesh);
      nova = { mesh, age: 0, radius };
    }
    nova.age = 0;
    nova.radius = radius;
    nova.mesh.visible = true;
    // Just above the tallest cells around the tower, so the ring isn't hidden in the ground.
    nova.mesh.position.set(
      this.space.toWorldX(x),
      this.space.topY(this.heightAt(x, z)) + 0.06,
      this.space.toWorldZ(z),
    );
    this.novas.push(nova);
  }

  private spawnLightning(points: readonly { x: number; z: number }[]): void {
    if (points.length < 2) return;
    let bolt = this.freeBolts.pop();
    if (!bolt) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(MAX_LIGHTNING_POINTS * 3), 3),
      );
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: COLORS.lightning, transparent: true }),
      );
      line.frustumCulled = false;
      this.group.add(line);
      bolt = { line, age: 0 };
    }
    // Build a jagged polyline: 3 intermediate points per segment.
    const attr = bolt.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const jitter = ENTITY_VIEW.lightningJitter;
    let n = 0;
    const push = (x: number, y: number, z: number) => {
      if (n >= MAX_LIGHTNING_POINTS) return;
      attr.setXYZ(n++, x, y, z);
    };
    const first = points[0] as { x: number; z: number };
    const towerY = this.space.topY(this.heightAt(first.x, first.z)) + 1.65;
    const hitY = this.space.topY(0) + 0.35;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i] as { x: number; z: number };
      const b = points[i + 1] as { x: number; z: number };
      const ay = i === 0 ? towerY : hitY;
      const steps = 4;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const jx = s === 0 ? 0 : (Math.random() - 0.5) * 2 * jitter;
        const jz = s === 0 ? 0 : (Math.random() - 0.5) * 2 * jitter;
        push(
          this.space.toWorldX(a.x + (b.x - a.x) * t) + jx,
          ay + (hitY - ay) * t + (s === 0 ? 0 : (Math.random() - 0.5) * jitter),
          this.space.toWorldZ(a.z + (b.z - a.z) * t) + jz,
        );
      }
    }
    const last = points[points.length - 1] as { x: number; z: number };
    push(this.space.toWorldX(last.x), hitY, this.space.toWorldZ(last.z));
    attr.needsUpdate = true;
    bolt.line.geometry.setDrawRange(0, n);
    bolt.age = 0;
    bolt.line.visible = true;
    bolt.line.material.opacity = 1;
    this.bolts.push(bolt);
  }
}
