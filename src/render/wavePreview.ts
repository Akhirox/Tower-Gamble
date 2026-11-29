import * as THREE from 'three';
import { ENEMIES, type EnemyId } from '../data/enemies';
import { ENTITY_VIEW, WAVE_PREVIEW } from '../data/render';
import { createEnemyModel, type EnemyModel } from './enemyModels';

/**
 * Small live 3D scene of the next wave: one model per enemy type, side by side, walking on
 * the spot in a 3/4 view (bosses a little bigger). One shared renderer; it only draws while
 * it is on screen.
 */
export class WavePreview {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(WAVE_PREVIEW.fov, 1, 0.05, 60);
  private readonly row = new THREE.Group();
  private models: { model: EnemyModel; holder: THREE.Group; seed: number }[] = [];
  private shownKey = '';
  private frame = 0;
  private last = 0;
  private time = 0;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'wave-preview__canvas';
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a3040, 1.7));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.3);
    sun.position.set(3, 5, 4);
    this.scene.add(sun, this.row);
  }

  /** Shows these enemy types (in this order). Starts the animation if needed. */
  show(types: readonly EnemyId[]): void {
    const key = types.join(',');
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.build(types);
    }
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame((t) => this.tick(t));
    }
  }

  stop(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private build(types: readonly EnemyId[]): void {
    for (const m of this.models) {
      m.holder.removeFromParent();
      m.model.skin.dispose();
    }
    this.models = types.map((type, i) => {
      const model = createEnemyModel(type);
      const holder = new THREE.Group();
      const boss = ENEMIES[type].boss === true;
      holder.scale.setScalar(ENTITY_VIEW.enemyScale[type] * (boss ? WAVE_PREVIEW.bossScale : 1));
      holder.add(model.body);
      holder.rotation.y = WAVE_PREVIEW.facing;
      holder.position.x = (i - (types.length - 1) / 2) * WAVE_PREVIEW.spacing;
      this.row.add(holder);
      return { model, holder, seed: i * 0.37 };
    });
    // Frame the whole row: wider rows get a wider canvas and a farther camera.
    const width = Math.max(1, types.length) * WAVE_PREVIEW.spacing;
    const w = Math.round(Math.max(WAVE_PREVIEW.minWidth, types.length * WAVE_PREVIEW.pxPerEnemy));
    const h = WAVE_PREVIEW.height;
    this.renderer.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const fitW = width / 2 / (Math.tan(halfFov) * this.camera.aspect);
    const fitH = WAVE_PREVIEW.frameHeight / 2 / Math.tan(halfFov);
    const dist = Math.max(fitW, fitH) * WAVE_PREVIEW.margin;
    const look = new THREE.Vector3(0, WAVE_PREVIEW.lookHeight, 0);
    this.camera.position.set(0, look.y + dist * 0.35, dist);
    this.camera.lookAt(look);
  }

  private tick(now: number): void {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    for (const m of this.models) {
      m.model.animate({
        phase: this.time * WAVE_PREVIEW.walkSpeed + m.seed * 6,
        move: 1,
        travel: 0,
        time: this.time,
        dt,
        seed: m.seed,
        leap: -1,
        crouch: 0,
      });
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }
}
