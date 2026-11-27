import * as THREE from 'three';
import type { Dir } from '../core/map/tile';
import { PORTAL_LOOK as L } from '../data/castleLook';
import { texturedMaterial } from './terrainView';

/** Spiral texture of the vortex, drawn once in a small canvas (pixel art, no image file). */
let vortexTexture: THREE.CanvasTexture | null = null;
function getVortexTexture(): THREE.CanvasTexture {
  if (vortexTexture) return vortexTexture;
  const n = 32;
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5;
      const dy = (y + 0.5) / n - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const a = Math.atan2(dy, dx);
      // Three spiral arms, brighter towards the centre, fading at the rim.
      const arm = 0.5 + 0.5 * Math.cos(a * 3 + r * 9);
      const v = r > 1 ? 0 : Math.max(0, arm * (1 - r) * 1.4 + (1 - r) * 0.5);
      const i = (y * n + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, Math.round(v * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  vortexTexture = new THREE.CanvasTexture(canvas);
  vortexTexture.magFilter = THREE.NearestFilter;
  vortexTexture.minFilter = THREE.NearestFilter;
  vortexTexture.generateMipmaps = false;
  vortexTexture.colorSpace = THREE.SRGBColorSpace;
  return vortexTexture;
}

/**
 * Orc portal: a carved stone arch with bone spikes and a skull, glowing runes, two
 * braziers and a swirling purple vortex, placed across the path.
 */
export class PortalView {
  readonly root = new THREE.Group();
  private readonly vortexA: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly vortexB: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly runes: THREE.MeshBasicMaterial;
  private readonly flames: THREE.Mesh[] = [];
  private readonly light: THREE.PointLight;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(x: number, y: number, z: number, dir: Dir) {
    const flat = { flatShading: true };
    const stone = texturedMaterial('stone', L.stone, flat);
    const stoneLight = texturedMaterial('stone', L.stoneLight, flat);
    const bone = new THREE.MeshLambertMaterial({ color: L.bone, ...flat });
    const iron = new THREE.MeshLambertMaterial({ color: L.iron, ...flat });
    const fire = new THREE.MeshBasicMaterial({ color: L.fire });
    this.runes = new THREE.MeshBasicMaterial({ color: L.rune });
    this.disposables.push(stone, stoneLight, bone, iron, fire, this.runes);

    const add = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      px: number,
      py: number,
      pz: number,
      shadow = true,
    ) => {
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = shadow;
      this.root.add(m);
      return m;
    };

    const half = L.innerWidth / 2;
    // Two pillars made of stacked, slightly offset blocks.
    for (const side of [-1, 1]) {
      const px = side * (half + 0.1);
      add(new THREE.BoxGeometry(0.26, 0.12, 0.3), stoneLight, px, 0.06, 0);
      for (let i = 0; i < 4; i++) {
        const b = add(
          new THREE.BoxGeometry(0.2, 0.22, 0.24),
          i % 2 === 0 ? stone : stoneLight,
          px + side * (i % 2) * 0.015,
          0.12 + 0.11 + i * 0.22,
          0,
        );
        b.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.05;
      }
      // Glowing rune on the inner face.
      add(new THREE.BoxGeometry(0.02, 0.14, 0.06), this.runes, px - side * 0.105, 0.55, 0, false);
      // Bone spike on the outer side.
      const spike = add(new THREE.ConeGeometry(0.035, 0.22, 5), bone, px + side * 0.15, 0.85, 0);
      spike.rotation.z = -side * 1.2;
      // Brazier on a short iron stand in front of the pillar.
      add(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 5), iron, px + side * 0.05, 0.15, 0.24);
      add(new THREE.CylinderGeometry(0.08, 0.05, 0.07, 7), iron, px + side * 0.05, 0.33, 0.24);
      const flame = add(
        new THREE.ConeGeometry(0.055, 0.16, 6),
        fire,
        px + side * 0.05,
        0.43,
        0.24,
        false,
      );
      this.flames.push(flame);
    }

    // Arch: a half ring of blocks over the opening.
    const archR = half + 0.1;
    const top = 0.12 + 0.88;
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      const a = (i / (steps - 1)) * Math.PI;
      const block = add(
        new THREE.BoxGeometry(0.2, 0.17, 0.26),
        i === 3 ? stoneLight : stone,
        Math.cos(a) * archR,
        top + Math.sin(a) * archR * 0.55,
        0,
      );
      block.rotation.z = a - Math.PI / 2;
    }
    // Skull keystone with horns.
    const skullY = top + archR * 0.55 + 0.08;
    add(new THREE.BoxGeometry(0.16, 0.14, 0.12), bone, 0, skullY, 0.08);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.04, 0.04, 0.02), iron, side * 0.035, skullY + 0.01, 0.145, false);
      const horn = add(
        new THREE.ConeGeometry(0.03, 0.16, 5),
        bone,
        side * 0.1,
        skullY + 0.08,
        0.06,
      );
      horn.rotation.z = -side * 0.7;
    }

    // Vortex: two spinning spiral discs inside the opening, plus a soft back glow.
    const discGeo = new THREE.CircleGeometry(0.5, 24);
    const makeDisc = (color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        map: getVortexTexture(),
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    const matA = makeDisc(L.glow, 0.9);
    const matB = makeDisc(L.glowCore, 0.55);
    this.disposables.push(discGeo, matA, matB);
    this.vortexA = new THREE.Mesh(discGeo, matA);
    this.vortexB = new THREE.Mesh(discGeo, matB);
    for (const v of [this.vortexA, this.vortexB]) {
      v.position.y = 0.62;
      v.scale.set(L.innerWidth, L.innerHeight * 1.1, 1);
      this.root.add(v);
    }
    this.vortexB.position.z = 0.01;

    this.light = new THREE.PointLight(L.glow, 2, 3.5);
    this.light.position.y = 0.7;
    this.root.add(this.light);

    this.root.position.set(x, y, z);
    // The arch spans the X axis by default, which crosses a north/south path.
    this.root.rotation.y = dir === 'E' || dir === 'W' ? Math.PI / 2 : 0;
  }

  update(time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    this.vortexA.rotation.z = time * L.spinA;
    this.vortexB.rotation.z = time * L.spinB;
    this.vortexA.material.opacity = 0.65 + 0.3 * pulse;
    this.light.intensity = 1.2 + 1.5 * pulse;
    this.runes.color.setHex(L.rune).multiplyScalar(0.6 + 0.4 * pulse);
    this.flames.forEach((f, i) => {
      const flicker = 0.85 + 0.25 * Math.sin(time * 13 + i * 2.1) * Math.sin(time * 7.3 + i);
      f.scale.set(1, flicker, 1);
    });
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.removeFromParent();
  }
}
