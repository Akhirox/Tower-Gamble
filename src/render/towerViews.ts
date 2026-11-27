import * as THREE from 'three';
import type { Tower } from '../core/towers';
import { COLORS, ENTITY_VIEW } from '../data/render';
import type { GridSpace } from './coords';

export interface CrossbowMesh {
  readonly root: THREE.Group;
  /** Part that turns toward the target. */
  readonly head: THREE.Group;
  readonly materials: THREE.MeshLambertMaterial[];
}

/** Low-poly crossbow tower: stone base, wooden platform, turning crossbow. */
export function createCrossbowMesh(): CrossbowMesh {
  const stone = new THREE.MeshLambertMaterial({ color: COLORS.towerStone });
  const wood = new THREE.MeshLambertMaterial({ color: COLORS.towerWood });
  const dark = new THREE.MeshLambertMaterial({ color: COLORS.crossbow });
  const string = new THREE.MeshLambertMaterial({ color: COLORS.bowString });

  const root = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.6, 8), stone);
  base.position.y = 0.3;
  const platform = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), wood);
  platform.position.y = 0.65;
  root.add(base, platform);

  const head = new THREE.Group();
  head.position.y = 0.78;
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), dark);
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.07), dark);
  bow.position.z = 0.2;
  const cord = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.02), string);
  cord.position.z = 0.1;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.08), wood);
  post.position.y = -0.08;
  head.add(stock, bow, cord, post);
  root.add(head);

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { root, head, materials: [stone, wood, dark, string] };
}

function disposeMesh(mesh: CrossbowMesh): void {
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
  private readonly meshes = new Map<number, CrossbowMesh>();

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
  ) {}

  sync(towers: readonly Tower[], dt: number): void {
    for (const t of towers) {
      let mesh = this.meshes.get(t.id);
      if (!mesh) {
        mesh = createCrossbowMesh();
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
    }
  }

  dispose(): void {
    for (const m of this.meshes.values()) disposeMesh(m);
    this.meshes.clear();
    this.group.removeFromParent();
  }
}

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
  private readonly mesh: CrossbowMesh;

  constructor() {
    this.mesh = createCrossbowMesh();
    for (const m of this.mesh.materials) {
      m.transparent = true;
      m.opacity = ENTITY_VIEW.ghostOpacity;
      m.depthWrite = false;
    }
    this.mesh.root.traverse((o) => (o.castShadow = false));
    this.mesh.root.visible = false;
  }

  get object(): THREE.Object3D {
    return this.mesh.root;
  }

  show(x: number, y: number, z: number, valid: boolean): void {
    this.mesh.root.visible = true;
    this.mesh.root.position.set(x, y, z);
    const tint = valid ? 0xffffff : COLORS.invalid;
    for (const m of this.mesh.materials)
      m.emissive.setHex(valid ? 0x000000 : tint).multiplyScalar(0.5);
  }

  hide(): void {
    this.mesh.root.visible = false;
  }

  dispose(): void {
    disposeMesh(this.mesh);
    this.mesh.root.removeFromParent();
  }
}
