import * as THREE from 'three';
import type { GridPoint } from '../core/map/grid';
import type { WorldMap } from '../core/map/worldMap';
import { MAP } from '../data/map';
import { COLORS } from '../data/render';
import { MANA_LOOK, MINE_LOOK } from '../data/manaLook';
import type { GridSpace } from './coords';

/** A mine on the map, as the render needs it (level and unstable vein). */
export interface MineState {
  readonly x: number;
  readonly z: number;
  readonly level: number;
  readonly unstable: boolean;
}

/**
 * Mines built on gold veins: a wooden hut with gold piles. It grows with its level (bigger
 * hut, more piles, gold carts) and shows a glowing red crack and shakes while its vein is
 * unstable.
 */
export class MineViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, { root: THREE.Group; key: string; baseX: number }>();
  private readonly wood = new THREE.MeshLambertMaterial({ color: COLORS.towerWood });
  private readonly roof = new THREE.MeshLambertMaterial({ color: 0x5a3a1c });
  private readonly gold = new THREE.MeshLambertMaterial({
    color: COLORS.crown,
    emissive: 0x4a3500,
  });
  private readonly iron = new THREE.MeshLambertMaterial({ color: 0x4a4650 });
  private readonly crack = new THREE.MeshBasicMaterial({ color: MINE_LOOK.unstableColor });
  private readonly geos = {
    hut: new THREE.BoxGeometry(0.5, 0.4, 0.45).translate(0, 0.2, 0),
    roof: new THREE.ConeGeometry(0.42, 0.3, 4).rotateY(Math.PI / 4).translate(0, 0.55, 0),
    pile: new THREE.ConeGeometry(0.16, 0.16, 6).translate(0, 0.08, 0),
    cart: new THREE.BoxGeometry(0.22, 0.1, 0.14).translate(0, 0.1, 0),
    wheel: new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8).rotateX(Math.PI / 2),
    load: new THREE.DodecahedronGeometry(0.07).translate(0, 0.17, 0),
    crack: new THREE.BoxGeometry(0.03, 0.3, 0.46).translate(0, 0.2, 0),
  };
  private time = 0;

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(mines: readonly MineState[], dt = 0): void {
    this.time += dt;
    for (const m of mines) {
      const id = `${m.x},${m.z}`;
      const key = `${m.level}|${m.unstable}`;
      let view = this.views.get(id);
      if (view?.key !== key) {
        view?.root.removeFromParent();
        const root = this.build(m);
        this.group.add(root);
        view = { root, key, baseX: root.position.x };
        this.views.set(id, view);
      }
      // An unstable vein shakes the hut a little.
      view.root.position.x = m.unstable
        ? view.baseX + Math.sin(this.time * 40) * MINE_LOOK.unstableShake
        : view.baseX;
    }
  }

  private build(m: MineState): THREE.Group {
    const i = Math.max(0, m.level - 1);
    const scale = MINE_LOOK.scale[i] ?? 1;
    const root = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, z = 0, s = 1, y = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(s);
      mesh.castShadow = true;
      root.add(mesh);
    };
    add(this.geos.hut, this.wood, -0.05, -0.05, scale);
    add(this.geos.roof, this.roof, -0.05, -0.05, scale);
    if (m.unstable) add(this.geos.crack, this.crack, 0.21 * scale, -0.05, scale);
    const piles = MINE_LOOK.piles[i] ?? 1;
    for (let p = 0; p < piles; p++) {
      add(this.geos.pile, this.gold, 0.3, 0.25 - p * 0.2, 1 - p * 0.15);
    }
    const carts = MINE_LOOK.carts[i] ?? 0;
    for (let c = 0; c < carts; c++) {
      const cx = -0.3 + c * 0.25;
      const cz = 0.33;
      add(this.geos.cart, this.iron, cx, cz);
      add(this.geos.load, this.gold, cx, cz);
      add(this.geos.wheel, this.iron, cx - 0.07, cz, 1, 0.045);
      add(this.geos.wheel, this.iron, cx + 0.07, cz, 1, 0.045);
    }
    root.position.set(
      this.space.toWorldX(m.x),
      this.space.topY(this.heightAt(m.x, m.z)),
      this.space.toWorldZ(m.z),
    );
    return root;
  }

  dispose(): void {
    this.wood.dispose();
    this.roof.dispose();
    this.gold.dispose();
    this.iron.dispose();
    this.crack.dispose();
    for (const g of Object.values(this.geos)) g.dispose();
    this.group.removeFromParent();
  }
}

/**
 * Mana extractors on mana sources: a stone base, a wooden frame and a glowing orb that
 * bobs and pulses (it flickers while the magic towers are starved of mana).
 */
export class ExtractorViews {
  readonly group = new THREE.Group();
  private readonly built = new Set<string>();
  private readonly orbs: { mesh: THREE.Mesh; light: THREE.PointLight; baseY: number }[] = [];
  private readonly stone = new THREE.MeshLambertMaterial({ color: MANA_LOOK.extractorStone });
  private readonly wood = new THREE.MeshLambertMaterial({ color: MANA_LOOK.extractorWood });
  private readonly orb = new THREE.MeshLambertMaterial({
    color: MANA_LOOK.orb,
    emissive: MANA_LOOK.orbEmissive,
  });
  private readonly geos = {
    base: new THREE.CylinderGeometry(0.3, 0.36, 0.18, 8).translate(0, 0.09, 0),
    post: new THREE.BoxGeometry(0.06, 0.55, 0.06).translate(0, 0.45, 0),
    beam: new THREE.BoxGeometry(0.5, 0.06, 0.06).translate(0, 0.72, 0),
    orb: new THREE.IcosahedronGeometry(0.13, 1),
  };
  private time = 0;

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(extractors: readonly GridPoint[], efficiency: number, dt: number): void {
    this.time += dt;
    for (const e of extractors) {
      const key = `${e.x},${e.z}`;
      if (this.built.has(key)) continue;
      this.built.add(key);
      const root = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.x = x;
        mesh.castShadow = true;
        root.add(mesh);
        return mesh;
      };
      add(this.geos.base, this.stone);
      add(this.geos.post, this.wood, -0.22);
      add(this.geos.post, this.wood, 0.22);
      add(this.geos.beam, this.wood);
      const orb = add(this.geos.orb, this.orb);
      orb.castShadow = false;
      const baseY = 0.45;
      orb.position.y = baseY;
      const light = new THREE.PointLight(
        MANA_LOOK.orb,
        MANA_LOOK.lightIntensity,
        MANA_LOOK.lightDistance,
      );
      light.position.y = baseY;
      root.add(light);
      root.position.set(
        this.space.toWorldX(e.x),
        this.space.topY(this.heightAt(e.x, e.z)),
        this.space.toWorldZ(e.z),
      );
      this.group.add(root);
      this.orbs.push({ mesh: orb, light, baseY });
    }
    const phase = this.time * MANA_LOOK.orbPulseSpeed;
    const pulse = 0.5 + 0.5 * Math.sin(phase);
    // Starved: the orb flickers instead of pulsing calmly.
    const flicker =
      efficiency < 1 ? 1 - MANA_LOOK.starvedFlicker * Math.abs(Math.sin(this.time * 17)) : 1;
    for (const o of this.orbs) {
      o.mesh.position.y = o.baseY + Math.sin(phase) * MANA_LOOK.orbBob;
      o.mesh.rotation.y = this.time;
      o.light.intensity = MANA_LOOK.lightIntensity * (0.6 + 0.4 * pulse) * flicker;
    }
  }

  dispose(): void {
    this.stone.dispose();
    this.wood.dispose();
    this.orb.dispose();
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
