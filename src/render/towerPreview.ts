import * as THREE from 'three';
import { PORTRAIT } from '../data/render';
import { isStructure, type BuildChoice, type Structure } from '../data/tiles';
import { GridSpace } from './coords';
import { ExtractorViews, MineViews } from './mapExtras';
import { createTowerMesh, TowerKit } from './towerViews';

/**
 * Small live 3D view of a tower (or of the Mine / the Extractor), turning on itself, shown
 * above a build-bar card while the mouse is over it. One shared renderer; the meshes are
 * built once and cached.
 */
export class TowerPreview {
  readonly element: HTMLDivElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(PORTRAIT.fov, 1, 0.05, 50);
  private readonly pivot = new THREE.Group();
  private readonly kit = new TowerKit();
  private readonly meshes = new Map<BuildChoice, THREE.Object3D>();
  private readonly label: HTMLDivElement;
  private current: BuildChoice | null = null;
  private frame = 0;
  private last = 0;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'tower-preview';
    this.element.hidden = true;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(PORTRAIT.previewSize, PORTRAIT.previewSize, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'tower-preview__canvas';
    this.label = document.createElement('div');
    this.label.className = 'tower-preview__name';
    this.element.append(this.renderer.domElement, this.label);
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a3040, 1.6));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.4);
    sun.position.set(3, 5, 4);
    this.scene.add(sun, this.pivot);
    parent.appendChild(this.element);
  }

  /** Shows `type` turning above `anchor` (a build-bar card). */
  show(type: BuildChoice, name: string, anchor: HTMLElement): void {
    if (this.current !== type) {
      this.pivot.clear();
      this.pivot.add(this.meshOf(type));
      this.frameCamera(isStructure(type) ? PORTRAIT.previewZoomStructure : PORTRAIT.previewZoom);
      this.current = type;
    }
    this.label.textContent = name;
    this.element.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const size = this.element.offsetWidth || PORTRAIT.previewSize;
    const left = Math.min(
      window.innerWidth - size - 8,
      Math.max(8, rect.left + rect.width / 2 - size / 2),
    );
    this.element.style.left = `${left}px`;
    this.element.style.top = `${Math.max(8, rect.top - this.element.offsetHeight - 10)}px`;
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame((t) => this.tick(t));
    }
  }

  hide(): void {
    this.element.hidden = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private tick(now: number): void {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.pivot.rotation.y += dt * PORTRAIT.previewSpin;
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private meshOf(type: BuildChoice): THREE.Object3D {
    let root = this.meshes.get(type);
    if (!root) {
      const model = isStructure(type) ? structureModel(type) : this.towerModel(type);
      // Centred on the pivot so it turns on itself.
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      root = new THREE.Group();
      root.add(model);
      this.meshes.set(type, root);
    }
    return root;
  }

  private towerModel(type: Exclude<BuildChoice, Structure>): THREE.Object3D {
    const mesh = createTowerMesh(type, this.kit);
    // The first upgrade parts, like the Grimoire portrait.
    for (const u of mesh.upgrades) u.object.visible = u.level <= 1;
    return mesh.root;
  }

  /** 3/4 view from slightly above, the whole tower in frame. */
  private frameCamera(zoom: number): void {
    this.pivot.rotation.y = 0;
    this.pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.pivot);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    // Bounding sphere: the tower never leaves the frame while it turns.
    const radius = Math.hypot(size.x, size.y, size.z) * 0.5;
    const dist = (radius / Math.sin((this.camera.fov * Math.PI) / 180 / 2)) * zoom;
    const dir = new THREE.Vector3(0, 0.45, 1).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.lookAt(center);
  }
}

/** The in-game model of a Mine (level 2, to show its gold cart) or of an Extractor. */
function structureModel(type: Structure): THREE.Object3D {
  const space = new GridSpace();
  const flat = () => 0;
  if (type === 'mine') {
    const views = new MineViews(space, flat);
    views.sync([{ x: 0, z: 0, level: 2, unstable: false }]);
    return views.group;
  }
  const views = new ExtractorViews(space, flat);
  views.sync([{ x: 0, z: 0 }], 1, 0);
  return views.group;
}
