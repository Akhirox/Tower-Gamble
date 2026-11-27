import './ui/style.css';
import { createGameEventBus } from './core/events';
import { GameLoop } from './core/gameLoop';
import { createRun, type RunState } from './core/runState';
import { randomSeed } from './core/rng';
import { IsoCameraController } from './render/camera';
import { createCastleMesh } from './render/castleView';
import { GridSpace } from './render/coords';
import { SceneLights } from './render/lights';
import { CellHighlight, CellPicker } from './render/picking';
import { createRenderContext } from './render/renderer';
import { TerrainView } from './render/terrainView';
import { Hud } from './ui/hud';
import { MainMenu } from './ui/menu';

const appEl = document.getElementById('app');
const uiEl = document.getElementById('ui');
if (!appEl || !uiEl) throw new Error('Missing #app or #ui container');

const events = createGameEventBus();
const ctx = createRenderContext(appEl);
const lights = new SceneLights(ctx.scene);
const cameraController = new IsoCameraController(ctx.camera, ctx.canvas);
const hud = new Hud(uiEl);

interface ActiveRun {
  state: RunState;
  terrain: TerrainView;
  picker: CellPicker;
  highlight: CellHighlight;
  castle: ReturnType<typeof createCastleMesh>;
  loop: GameLoop;
}
let active: ActiveRun | null = null;

function startRun(seed: number): void {
  stopRun();
  const state = createRun(seed, events);
  const space = new GridSpace(state.grid.width, state.grid.depth);

  const terrain = new TerrainView(state.grid, space);
  ctx.scene.add(terrain.group);

  const castle = createCastleMesh();
  castle.position.set(
    space.toWorldX(state.castle.x),
    space.topY(0),
    space.toWorldZ(state.castle.z),
  );
  ctx.scene.add(castle);

  const highlight = new CellHighlight(space);
  ctx.scene.add(highlight.object);
  const picker = new CellPicker(ctx.camera, ctx.canvas, terrain);

  cameraController.setBounds(
    space.toWorldX(0),
    space.toWorldX(state.grid.width - 1),
    space.toWorldZ(0),
    space.toWorldZ(state.grid.depth - 1),
  );
  cameraController.setHome(space.toWorldX(state.castle.x), space.toWorldZ(state.castle.z));

  // Simulation ticks will drive enemies/towers from Phase 1 on.
  const loop = new GameLoop(() => {}, { events });

  active = { state, terrain, picker, highlight, castle, loop };
  hud.show();
}

function stopRun(): void {
  if (!active) return;
  active.terrain.dispose();
  active.picker.dispose();
  active.highlight.dispose();
  active.castle.removeFromParent();
  active = null;
}

const menu = new MainMenu(uiEl, () => {
  menu.hide();
  startRun(randomSeed());
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'F1') {
    e.preventDefault();
    hud.toggleDebug();
  }
});

let last = performance.now();
function frame(now: number): void {
  const dtMs = Math.min(now - last, 250);
  last = now;
  const dt = dtMs / 1000;

  if (active) {
    active.loop.advance(dtMs);
    cameraController.update(dt);
    lights.update(cameraController.target, cameraController.currentDistance);
    const cell = cameraController.isDragging ? undefined : active.picker.pick();
    active.highlight.show(cell, dt);
    hud.update(dt, { seed: active.state.seed, cell, zoom: cameraController.currentDistance });
    ctx.renderer.render(ctx.scene, ctx.camera);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
