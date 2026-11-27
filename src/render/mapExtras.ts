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
