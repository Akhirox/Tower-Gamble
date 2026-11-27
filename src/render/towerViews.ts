import * as THREE from 'three';
import type { Tower } from '../core/towers';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { TowerId } from '../data/towers';
import type { GridSpace } from './coords';

export interface TowerMesh {
  readonly root: THREE.Group;
  /** Part that turns toward the target. */
  readonly head: THREE.Group;
  /** Upgrade pips: [path A pips, path B pips]. */
  readonly pips: [THREE.Mesh[], THREE.Mesh[]];
  readonly materials: THREE.MeshLambertMaterial[];
  /** Optional glowing part animated over time (wizard orb). */
  readonly orb?: THREE.Mesh;
  /** Golden star shown once the tower is "Forgée ★". */
  star?: THREE.Mesh;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** Three small pips per path on the front and back of the base. */
function addPips(root: THREE.Group, y: number, radius: number, mats: THREE.MeshLambertMaterial[]) {
  const a = new THREE.MeshLambertMaterial({ color: COLORS.pipA, emissive: 0x3a0a05 });
  const b = new THREE.MeshLambertMaterial({ color: COLORS.pipB, emissive: 0x05153a });
  mats.push(a, b);
  const geo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  const pips: [THREE.Mesh[], THREE.Mesh[]] = [[], []];
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * 0.11;
    pips[0].push(addMesh(root, geo, a, off, y, radius));
    pips[1].push(addMesh(root, geo, b, off, y, -radius));
  }
  for (const list of pips) for (const p of list) p.visible = false;
  return pips;
}

function crossbowMesh(): TowerMesh {
  const stone = new THREE.MeshLambertMaterial({ color: COLORS.towerStone });
  const wood = new THREE.MeshLambertMaterial({ color: COLORS.towerWood });
  const dark = new THREE.MeshLambertMaterial({ color: COLORS.crossbow });
  const string = new THREE.MeshLambertMaterial({ color: COLORS.bowString });
  const materials = [stone, wood, dark, string];

  const root = new THREE.Group();
  addMesh(root, new THREE.CylinderGeometry(0.3, 0.38, 0.6, 8), stone, 0, 0.3, 0);
  addMesh(root, new THREE.BoxGeometry(0.62, 0.1, 0.62), wood, 0, 0.65, 0);
  const head = new THREE.Group();
  head.position.y = 0.78;
  addMesh(head, new THREE.BoxGeometry(0.1, 0.1, 0.5), dark, 0, 0, 0);
  addMesh(head, new THREE.BoxGeometry(0.56, 0.06, 0.07), dark, 0, 0, 0.2);
  addMesh(head, new THREE.BoxGeometry(0.5, 0.02, 0.02), string, 0, 0, 0.1);
  addMesh(head, new THREE.BoxGeometry(0.08, 0.14, 0.08), wood, 0, -0.08, 0);
  root.add(head);
  const pips = addPips(root, 0.42, 0.33, materials);
  return { root, head, pips, materials };
}

function cannonMesh(): TowerMesh {
  const stone = new THREE.MeshLambertMaterial({ color: COLORS.towerStone });
  const wood = new THREE.MeshLambertMaterial({ color: COLORS.towerWood });
  const iron = new THREE.MeshLambertMaterial({ color: COLORS.cannonBarrel });
  const materials = [stone, wood, iron];

  const root = new THREE.Group();
  addMesh(root, new THREE.BoxGeometry(0.74, 0.42, 0.74), stone, 0, 0.21, 0);
  addMesh(root, new THREE.CylinderGeometry(0.32, 0.34, 0.12, 8), wood, 0, 0.48, 0);
  const head = new THREE.Group();
  head.position.y = 0.66;
  addMesh(head, new THREE.BoxGeometry(0.34, 0.2, 0.36), wood, 0, -0.04, -0.04);
  const barrel = addMesh(
    head,
    new THREE.CylinderGeometry(0.1, 0.13, 0.62, 10),
    iron,
    0,
    0.06,
    0.12,
  );
  barrel.rotation.x = Math.PI / 2 - 0.25;
  addMesh(head, new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10), iron, 0, 0.13, 0.42).rotation.x =
    Math.PI / 2 - 0.25;
  root.add(head);
  const pips = addPips(root, 0.3, 0.375, materials);
  return { root, head, pips, materials };
}

function wizardMesh(): TowerMesh {
  const stone = new THREE.MeshLambertMaterial({ color: COLORS.wizardStone });
  const roof = new THREE.MeshLambertMaterial({ color: COLORS.wizardRoof });
  const orbMat = new THREE.MeshLambertMaterial({ color: COLORS.wizardOrb, emissive: 0x3a6a8a });
  const materials = [stone, roof, orbMat];

  const root = new THREE.Group();
  addMesh(root, new THREE.CylinderGeometry(0.26, 0.34, 0.95, 8), stone, 0, 0.475, 0);
  addMesh(root, new THREE.CylinderGeometry(0.33, 0.33, 0.1, 8), stone, 0, 0.98, 0);
  addMesh(root, new THREE.ConeGeometry(0.36, 0.5, 8), roof, 0, 1.28, 0);
  const head = new THREE.Group();
  head.position.y = 1.65;
  const orb = addMesh(head, new THREE.OctahedronGeometry(0.12), orbMat, 0, 0, 0);
  root.add(head);
  const pips = addPips(root, 0.5, 0.31, materials);
  return { root, head, pips, materials, orb };
}

const BUILDERS: Record<TowerId, () => TowerMesh> = {
  crossbow: crossbowMesh,
  cannon: cannonMesh,
  wizard: wizardMesh,
};

export function createTowerMesh(type: TowerId): TowerMesh {
  const mesh = BUILDERS[type]();
  mesh.root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return mesh;
}

function disposeMesh(mesh: TowerMesh): void {
  mesh.root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  for (const m of mesh.materials) m.dispose();
}

/** Shortest-path angle interpolation. */
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class TowerViews {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<number, TowerMesh>();
  private time = 0;

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  /** `hiddenStars`: towers whose new "Forgée ★" star must not show yet. */
  sync(towers: readonly Tower[], dt: number, hiddenStars?: ReadonlySet<number>): void {
    this.time += dt;
    const seen = new Set<number>();
    for (const t of towers) {
      seen.add(t.id);
      let mesh = this.meshes.get(t.id);
      if (!mesh) {
        mesh = createTowerMesh(t.type);
        mesh.root.position.set(
          this.space.toWorldX(t.x),
          this.space.topY(this.heightAt(t.x, t.z)),
          this.space.toWorldZ(t.z),
        );
        mesh.head.rotation.y = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
        this.group.add(mesh.root);
        this.meshes.set(t.id, mesh);
      }
      const goal = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
      mesh.head.rotation.y = lerpAngle(mesh.head.rotation.y, goal, 1 - Math.exp(-18 * dt));
      t.levels.forEach((level, path) => {
        mesh.pips[path as 0 | 1].forEach((pip, i) => (pip.visible = i < level));
      });
      if (t.starred && !mesh.star && !hiddenStars?.has(t.id)) this.addStar(mesh);
      if (mesh.star) {
        mesh.star.rotation.y = this.time * 2;
        mesh.star.position.y = STAR_HEIGHT + Math.sin(this.time * 3 + t.id) * 0.05;
      }
      if (mesh.orb) {
        mesh.orb.position.y = Math.sin(this.time * 2 + t.id) * 0.06;
        mesh.orb.rotation.y = this.time * 1.5;
      }
    }
    for (const [id, mesh] of this.meshes) {
      if (seen.has(id)) continue;
      disposeMesh(mesh);
      mesh.root.removeFromParent();
      this.meshes.delete(id);
    }
  }

  /** Golden star above the tower and a warm golden tint on its materials. */
  private addStar(mesh: TowerMesh): void {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffd34a, emissive: 0x8a6000 });
    mesh.materials.push(mat);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), mat);
    star.scale.set(1, 1.4, 0.45);
    star.position.y = STAR_HEIGHT;
    star.castShadow = true;
    mesh.root.add(star);
    mesh.star = star;
    for (const m of mesh.materials) if (m !== mat) m.emissive.setHex(0x2a1c00);
  }

  dispose(): void {
    for (const m of this.meshes.values()) disposeMesh(m);
    this.meshes.clear();
    this.group.removeFromParent();
  }
}

/** Height of the "Forgée ★" star above the tower base. */
const STAR_HEIGHT = 2.05;

/** Flat range circle drawn on the ground. */
export class RangeIndicator {
  readonly object = new THREE.Group();
  private readonly disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false }),
    );
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.disc.renderOrder = 5;
    this.ring.renderOrder = 6;
    this.object.add(this.disc, this.ring);
    this.object.visible = false;
  }

  show(x: number, y: number, z: number, radius: number, color: number): void {
    this.object.visible = true;
    this.object.position.set(x, y, z);
    this.object.scale.set(radius, 1, radius);
    this.disc.material.color.setHex(color);
    this.ring.material.color.setHex(color);
  }

  hide(): void {
    this.object.visible = false;
  }

  dispose(): void {
    this.disc.geometry.dispose();
    this.disc.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.object.removeFromParent();
  }
}

/** Semi-transparent tower shown under the mouse while building. */
export class TowerGhost {
  readonly object = new THREE.Group();
  private readonly meshes = new Map<TowerId, TowerMesh>();

  private meshFor(type: TowerId): TowerMesh {
    let mesh = this.meshes.get(type);
    if (!mesh) {
      mesh = createTowerMesh(type);
      for (const m of mesh.materials) {
        m.transparent = true;
        m.opacity = ENTITY_VIEW.ghostOpacity;
        m.depthWrite = false;
      }
      mesh.root.traverse((o) => (o.castShadow = false));
      this.object.add(mesh.root);
      this.meshes.set(type, mesh);
    }
    return mesh;
  }

  show(type: TowerId, x: number, y: number, z: number, valid: boolean): void {
    this.object.visible = true;
    for (const [t, m] of this.meshes) m.root.visible = t === type;
    const mesh = this.meshFor(type);
    mesh.root.visible = true;
    this.object.position.set(x, y, z);
    for (const m of mesh.materials) {
      m.emissive.setHex(valid ? 0x000000 : COLORS.invalid).multiplyScalar(0.5);
    }
  }

  hide(): void {
    this.object.visible = false;
  }

  dispose(): void {
    for (const m of this.meshes.values()) disposeMesh(m);
    this.meshes.clear();
    this.object.removeFromParent();
  }
}
