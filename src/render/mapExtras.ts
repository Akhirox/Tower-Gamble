import * as THREE from 'three';
import type { GridPoint } from '../core/map/grid';
import type { WorldMap } from '../core/map/worldMap';
import { MAP } from '../data/map';
import { COLORS } from '../data/render';
import type { GridSpace } from './coords';

/** Mines built on gold veins: a small wooden hut with a gold pile. */
export class MineViews {
  readonly group = new THREE.Group();
  private readonly built = new Set<string>();
  private readonly wood = new THREE.MeshLambertMaterial({ color: COLORS.towerWood });
  private readonly roof = new THREE.MeshLambertMaterial({ color: 0x5a3a1c });
  private readonly gold = new THREE.MeshLambertMaterial({
    color: COLORS.crown,
    emissive: 0x4a3500,
  });
  private readonly geos = {
    hut: new THREE.BoxGeometry(0.5, 0.4, 0.45).translate(0, 0.2, 0),
    roof: new THREE.ConeGeometry(0.42, 0.3, 4).rotateY(Math.PI / 4).translate(0, 0.55, 0),
    pile: new THREE.ConeGeometry(0.16, 0.16, 6).translate(0, 0.08, 0),
  };

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(mines: readonly GridPoint[]): void {
    for (const m of mines) {
      const key = `${m.x},${m.z}`;
      if (this.built.has(key)) continue;
      this.built.add(key);
      const root = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, z = 0) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, 0, z);
        mesh.castShadow = true;
        root.add(mesh);
      };
      add(this.geos.hut, this.wood, -0.05, -0.05);
      add(this.geos.roof, this.roof, -0.05, -0.05);
      add(this.geos.pile, this.gold, 0.28, 0.25);
      root.position.set(
        this.space.toWorldX(m.x),
        this.space.topY(this.heightAt(m.x, m.z)),
        this.space.toWorldZ(m.z),
      );
      this.group.add(root);
    }
  }

  dispose(): void {
    this.wood.dispose();
    this.roof.dispose();
    this.gold.dispose();
    for (const g of Object.values(this.geos)) g.dispose();
    this.group.removeFromParent();
  }
}

/** Chests waiting on the map (dropped by Treasurers): bobbing, glowing, clickable. */
export class ChestViews {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<number, THREE.Group>();
  private readonly wood = new THREE.MeshLambertMaterial({ color: COLORS.chestWood });
  private readonly band = new THREE.MeshLambertMaterial({
    color: COLORS.chestBand,
    emissive: 0x4a3500,
  });
  private readonly glow = new THREE.MeshBasicMaterial({
    color: COLORS.chestBand,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  private readonly geos = {
    body: new THREE.BoxGeometry(0.5, 0.28, 0.34).translate(0, 0.14, 0),
    lid: new THREE.CylinderGeometry(0.17, 0.17, 0.5, 10, 1, false, 0, Math.PI)
      .rotateZ(Math.PI / 2)
      .translate(0, 0.28, 0),
    band: new THREE.BoxGeometry(0.08, 0.3, 0.36).translate(0, 0.15, 0),
    lock: new THREE.BoxGeometry(0.08, 0.1, 0.04),
    ring: new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2),
  };
  private time = 0;

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(chests: readonly { id: number; x: number; z: number }[], dt: number): void {
    this.time += dt;
    const seen = new Set<number>();
    for (const c of chests) {
      seen.add(c.id);
      let mesh = this.meshes.get(c.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z);
          m.castShadow = true;
          mesh?.add(m);
        };
        add(this.geos.body, this.wood);
        add(this.geos.lid, this.wood);
        add(this.geos.band, this.band, -0.16);
        add(this.geos.band, this.band, 0.16);
        add(this.geos.lock, this.band, 0, 0.24, 0.18);
        const ring = new THREE.Mesh(this.geos.ring, this.glow);
        ring.position.y = 0.02;
        mesh.add(ring);
        mesh.position.set(
          this.space.toWorldX(c.x),
          this.space.topY(this.heightAt(c.x, c.z)),
          this.space.toWorldZ(c.z),
        );
        mesh.userData.baseY = mesh.position.y;
        this.group.add(mesh);
        this.meshes.set(c.id, mesh);
      }
      mesh.position.y =
        (mesh.userData.baseY as number) + 0.08 + Math.abs(Math.sin(this.time * 3)) * 0.1;
      mesh.rotation.y = Math.sin(this.time * 1.5) * 0.3;
    }
    for (const [id, mesh] of this.meshes) {
      if (seen.has(id)) continue;
      mesh.removeFromParent();
      this.meshes.delete(id);
    }
    this.glow.opacity = 0.2 + 0.2 * Math.abs(Math.sin(this.time * 3));
  }

  dispose(): void {
    this.wood.dispose();
    this.band.dispose();
    this.glow.dispose();
    for (const g of Object.values(this.geos)) g.dispose();
    this.group.removeFromParent();
  }
}

/** Cursed tiles: a pulsing purple light and a low purple mist over the whole tile. */
export class CurseViews {
  readonly group = new THREE.Group();
  private readonly done = new Set<string>();
  private readonly lights: THREE.PointLight[] = [];
  private readonly mists: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly mistGeo: THREE.BoxGeometry;
  private time = 0;

  constructor(private readonly space: GridSpace) {
    const size = MAP.tileSize;
    this.mistGeo = new THREE.BoxGeometry(size, 0.6, size).translate(0, 0.3, 0);
  }

  sync(map: WorldMap): void {
    for (const tile of map.tileList) {
      if (!tile.meta.cursed) continue;
      const key = `${tile.tx},${tile.tz}`;
      if (this.done.has(key)) continue;
      this.done.add(key);
      const half = (MAP.tileSize - 1) / 2;
      const cx = this.space.toWorldX(tile.tx * MAP.tileSize + half);
      const cz = this.space.toWorldZ(tile.tz * MAP.tileSize + half);
      const light = new THREE.PointLight(COLORS.portalGlow, 4, 9);
      light.position.set(cx, 2.2, cz);
      const mist = new THREE.Mesh(
        this.mistGeo,
        new THREE.MeshBasicMaterial({
          color: 0x7a2fb0,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        }),
      );
      mist.position.set(cx, this.space.topY(0), cz);
      this.group.add(light, mist);
      this.lights.push(light);
      this.mists.push(mist);
    }
  }

  update(dt: number): void {
    this.time += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.7);
    for (const l of this.lights) l.intensity = 3 + 2.5 * pulse;
    for (const m of this.mists) m.material.opacity = 0.12 + 0.1 * pulse;
  }

  dispose(): void {
    for (const m of this.mists) m.material.dispose();
    this.mistGeo.dispose();
    this.group.removeFromParent();
  }
}
