import * as THREE from 'three';
import { COLORS } from '../data/render';

/** Placeholder low-poly castle built from primitives (keep + 4 corner towers). */
export function createCastleMesh(): THREE.Group {
  const group = new THREE.Group();
  const wall = new THREE.MeshLambertMaterial({ color: COLORS.castleWall });
  const roof = new THREE.MeshLambertMaterial({ color: COLORS.castleRoof });

  const keep = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.6), wall);
  keep.position.y = 0.35;
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.45, 4), roof);
  keepRoof.position.y = 0.7 + 0.225;
  keepRoof.rotation.y = Math.PI / 4;
  group.add(keep, keepRoof);

  for (const [x, z] of [
    [-0.32, -0.32],
    [0.32, -0.32],
    [0.32, 0.32],
    [-0.32, 0.32],
  ] as const) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.5, 6), wall);
    tower.position.set(x, 0.25, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.25, 6), roof);
    cap.position.set(x, 0.5 + 0.125, z);
    group.add(tower, cap);
  }

  group.scale.setScalar(COLORS.castleScale);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}
