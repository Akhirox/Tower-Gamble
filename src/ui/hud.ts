import type { GridCell } from '../core/map/grid';

const KIND_LABELS: Record<GridCell['kind'], string> = {
  grass: 'Herbe',
  path: 'Chemin',
  rock: 'Roche',
};

/** Controls reminder + F1 debug panel (seed, FPS, hovered cell). */
export class Hud {
  private readonly root: HTMLDivElement;
  private readonly debug: HTMLDivElement;
  private debugVisible = false;
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud__help">
        <kbd>ZQSD</kbd>/<kbd>WASD</kbd> ou glisser : déplacer ·
        <kbd>Molette</kbd> : zoom ·
        <kbd>A</kbd>/<kbd>E</kbd> (<kbd>Q</kbd>/<kbd>E</kbd> en QWERTY) : rotation ·
        <kbd>C</kbd> : château ·
        <kbd>F1</kbd> : debug
      </div>`;
    this.debug = document.createElement('div');
    this.debug.className = 'hud__debug';
    this.debug.hidden = true;
    this.root.appendChild(this.debug);
    parent.appendChild(this.root);
    this.hide();
  }

  show(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debug.hidden = !this.debugVisible;
  }

  /** Call every frame with real elapsed seconds. */
  update(dt: number, info: { seed: number; cell: GridCell | undefined; zoom: number }): void {
    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
    }
    if (!this.debugVisible) return;
    const c = info.cell;
    const cell = c ? `(${c.x}, ${c.z}) h=${c.h} · ${KIND_LABELS[c.kind]}` : '—';
    this.debug.textContent = `Seed : ${info.seed}\nFPS : ${this.fps}\nCase : ${cell}\nZoom : ${info.zoom.toFixed(1)}`;
  }
}
