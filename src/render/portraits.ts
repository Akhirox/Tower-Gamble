import * as THREE from 'three';
import type { EnemyId } from '../data/enemies';
import { ENTITY_VIEW, PORTRAIT } from '../data/render';
import type { TowerId } from '../data/towers';
import { createEnemyModel } from './enemyModels';
import { createTowerMesh, TowerKit } from './towerViews';

/**
 * Still pictures of the 3D models for the Grimoire: one small offscreen renderer shoots
 * each model once (3/4 view, game lighting) and the result is cached as a PNG data URL.
 */
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let towerKit: TowerKit | null = null;
const cache = new Map<string, string>();

function setup(): { r: THREE.WebGLRenderer; s: THREE.Scene; c: THREE.PerspectiveCamera } {
  if (!renderer || !scene || !camera) {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(PORTRAIT.size, PORTRAIT.size, false);
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a3040, 1.6));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.4);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    camera = new THREE.PerspectiveCamera(PORTRAIT.fov, 1, 0.05, 50);
  }
  return { r: renderer, s: scene, c: camera };
}

/** Frames `object` in a 3/4 view and returns a PNG data URL. */
function shoot(object: THREE.Object3D): string {
  const { r, s, c } = setup();
  s.add(object);
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5;
  const dist = (radius / Math.sin((c.fov * Math.PI) / 180 / 2)) * PORTRAIT.margin;
  const dir = new THREE.Vector3(0.7, 0.45, 1).normalize();
  c.position.copy(center).addScaledVector(dir, dist);
  c.lookAt(center);
  r.render(s, c);
  const url = r.domElement.toDataURL('image/png');
  s.remove(object);
  return url;
}

export function towerPortrait(type: TowerId): string {
  const key = `tower:${type}`;
  const cached = cache.get(key);
  if (cached) return cached;
  towerKit ??= new TowerKit();
  const mesh = createTowerMesh(type, towerKit);
  // Show the first upgrade parts so the picture is not the bare tower.
  for (const u of mesh.upgrades) u.object.visible = u.level <= 1;
  const url = shoot(mesh.root);
  cache.set(key, url);
  return url;
}

export function enemyPortrait(type: EnemyId): string {
  const key = `enemy:${type}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const model = createEnemyModel(type);
  // Caught mid-stride, a little more alive than standing still.
  model.animate({
    phase: 0.9,
    move: 1,
    travel: 0,
    time: 1,
    dt: 0.016,
    seed: 0.3,
    leap: -1,
    crouch: 0,
  });
  const holder = new THREE.Group();
  holder.scale.setScalar(ENTITY_VIEW.enemyScale[type]);
  holder.add(model.body);
  const url = shoot(holder);
  model.skin.dispose();
  cache.set(key, url);
  return url;
}
