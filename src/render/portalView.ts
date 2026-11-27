import * as THREE from 'three';
import type { Dir } from '../core/map/tile';
import { COLORS } from '../data/render';

/** Orc portal: a stone arch with a pulsing purple glow, placed across the path. */
export class PortalView {
  readonly root = new THREE.Group();
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly light: THREE.PointLight;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(x: number, y: number, z: number, dir: Dir) {
    const stone = new THREE.MeshLambertMaterial({ color: COLORS.portalStone });
    const pillarGeo = new THREE.BoxGeometry(0.18, 1.1, 0.22);
    const lintelGeo = new THREE.BoxGeometry(1.08, 0.2, 0.26);
    const glowGeo = new THREE.PlaneGeometry(0.72, 0.95);
    const glowMat = new THREE.MeshBasicMaterial({
      color: COLORS.portalGlow,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(stone, pillarGeo, lintelGeo, glowGeo, glowMat);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, stone);
      pillar.position.set(side * 0.45, 0.55, 0);
      pillar.castShadow = true;
      this.root.add(pillar);
    }
    const lintel = new THREE.Mesh(lintelGeo, stone);
    lintel.position.y = 1.15;
    lintel.castShadow = true;
    this.glow = new THREE.Mesh(glowGeo, glowMat);
    this.glow.position.y = 0.5;
    this.light = new THREE.PointLight(COLORS.portalGlow, 2, 3.5);
    this.light.position.y = 0.7;
    this.root.add(lintel, this.glow, this.light);

    this.root.position.set(x, y, z);
    // The arch spans the X axis by default, which crosses a north/south path.
    this.root.rotation.y = dir === 'E' || dir === 'W' ? Math.PI / 2 : 0;
  }

  update(time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    this.glow.material.opacity = 0.45 + 0.35 * pulse;
    this.light.intensity = 1.2 + 1.5 * pulse;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.removeFromParent();
  }
}
