import * as THREE from 'three';
import { COLORS, TREE_FELL } from '../data/render';
import type { GridSpace } from './coords';
import { pixelTexture } from './textures';
import {
  createTreeLeavesGeometry,
  createTreeTrunkGeometry,
  decorPlacement,
  treeLeafColor,
} from './terrainView';

interface Chip {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
}

interface Felling {
  root: THREE.Group;
  /** Pivot at the base of the trunk; rotates to tip the tree over. */
  pivot: THREE.Group;
  axis: THREE.Vector3;
  leafMat: THREE.MeshLambertMaterial;
  trunkMat: THREE.MeshLambertMaterial;
  chips: Chip[];
  age: number;
}

const trunkGeo = createTreeTrunkGeometry();
const leavesGeo = createTreeLeavesGeometry();
const chipGeo = new THREE.BoxGeometry(0.05, 0.03, 0.05);
const chipMat = new THREE.MeshLambertMaterial({ color: COLORS.treeTrunk });
const stumpGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.06, 6).translate(0, 0.03, 0);

/**
 * "Timber!" effect when the player cuts a tree: the tree tips over away from the camera,
 * wood chips fly, then it sinks and fades. A small stump stays a moment.
 */
export class TreeFellFx {
  readonly group = new THREE.Group();
  private readonly active: Felling[] = [];

  constructor(
    private readonly space: GridSpace,
    /** Leaf colour of the biome's trees. */
    private readonly leaves?: number,
  ) {}

  /** Starts the effect for the tree that stood on cell (x, z) at height level h. */
  spawn(x: number, z: number, h: number, cameraPosition: THREE.Vector3): void {
    const p = decorPlacement(x, z);
    const root = new THREE.Group();
    root.position.set(
      this.space.toWorldX(x) + p.ox,
      this.space.topY(h),
      this.space.toWorldZ(z) + p.oz,
    );
    const pivot = new THREE.Group();
    pivot.scale.setScalar(p.scale);
    // Same pixel-art textures as the standing trees (shared textures, not disposed here).
    const bark = pixelTexture('bark');
    const leafTex = pixelTexture('leaves');
    const trunkMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(COLORS.treeTrunk).multiplyScalar(bark.gain),
      map: bark.texture,
      transparent: true,
    });
    const leafMat = new THREE.MeshLambertMaterial({
      color: treeLeafColor(x, z, this.leaves).multiplyScalar(leafTex.gain),
      map: leafTex.texture,
      transparent: true,
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    const leaves = new THREE.Mesh(leavesGeo, leafMat);
    trunk.castShadow = leaves.castShadow = true;
    trunk.rotation.y = leaves.rotation.y = p.rot;
    pivot.add(trunk, leaves);
    const stump = new THREE.Mesh(stumpGeo, trunkMat);
    root.add(pivot, stump);

    // Fall away from the camera: rotate around the horizontal axis perpendicular to it.
    const away = new THREE.Vector3(
      root.position.x - cameraPosition.x,
      0,
      root.position.z - cameraPosition.z,
    );
    if (away.lengthSq() < 1e-6) away.set(0, 0, 1);
    away.normalize();
    const axis = new THREE.Vector3(away.z, 0, -away.x);

    const chips: Chip[] = [];
    for (let i = 0; i < TREE_FELL.chips; i++) {
      const mesh = new THREE.Mesh(chipGeo, chipMat);
      mesh.position.set(0, 0.12, 0);
      const a = Math.random() * Math.PI * 2;
      chips.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * 1.2, 1.5 + Math.random() * 1.2, Math.sin(a) * 1.2),
      });
      root.add(mesh);
    }

    this.group.add(root);
    this.active.push({ root, pivot, axis, leafMat, trunkMat, chips, age: 0 });
  }

  update(dt: number): void {
    const total = TREE_FELL.fallDuration + TREE_FELL.fadeDuration;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const f = this.active[i] as Felling;
      f.age += dt;
      // Tip over with an accelerating fall (ease-in), plus a tiny bounce at the end.
      const t = Math.min(1, f.age / TREE_FELL.fallDuration);
      const bounce =
        t >= 1
          ? Math.sin(Math.min(1, (f.age - TREE_FELL.fallDuration) / 0.15) * Math.PI) * 0.06
          : 0;
      f.pivot.quaternion.setFromAxisAngle(f.axis, (Math.PI / 2) * t * t - bounce);
      for (const c of f.chips) {
        c.vel.y -= 9 * dt;
        c.mesh.position.addScaledVector(c.vel, dt);
        if (c.mesh.position.y < 0) c.mesh.visible = false;
        c.mesh.rotation.x += dt * 10;
      }
      if (f.age > TREE_FELL.fallDuration) {
        const k = (f.age - TREE_FELL.fallDuration) / TREE_FELL.fadeDuration;
        f.leafMat.opacity = f.trunkMat.opacity = Math.max(0, 1 - k);
        f.pivot.position.y = -0.15 * k;
      }
      if (f.age >= total) {
        f.leafMat.dispose();
        f.trunkMat.dispose();
        f.root.removeFromParent();
        this.active.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const f of this.active) {
      f.leafMat.dispose();
      f.trunkMat.dispose();
    }
    this.active.length = 0;
    this.group.removeFromParent();
  }
}
