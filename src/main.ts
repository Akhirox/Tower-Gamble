import './ui/style.css';
import { createGameEventBus } from './core/events';
import { GameLoop } from './core/gameLoop';
import type { GridCell } from './core/map/grid';
import { randomSeed } from './core/rng';
import { Run, type PlaceError } from './core/runState';
import { AVAILABLE_TOWERS, type TowerId } from './data/towers';
import { IsoCameraController } from './render/camera';
import { SceneLights } from './render/lights';
import { CellPicker } from './render/picking';
import { createRenderContext } from './render/renderer';
import { WorldView } from './render/worldView';
import { Hud } from './ui/hud';
import { MainMenu } from './ui/menu';

const appEl = document.getElementById('app');
const uiEl = document.getElementById('ui');
if (!appEl || !uiEl) throw new Error('Missing #app or #ui container');

const ctx = createRenderContext(appEl);
const lights = new SceneLights(ctx.scene);
const cameraController = new IsoCameraController(ctx.camera, ctx.canvas);

const PLACE_ERRORS: Record<PlaceError, string> = {
  gameOver: 'La partie est terminée',
  noCell: 'Hors de la carte',
  path: 'Impossible de construire sur le chemin',
  occupied: 'Il y a déjà une tour ici',
  gold: "Pas assez d'or",
};

interface Session {
  run: Run;
  view: WorldView;
  picker: CellPicker;
  loop: GameLoop;
  /** Tower type being placed, or null. */
  building: TowerId | null;
  hovered: GridCell | undefined;
  cleanup: (() => void)[];
}
let session: Session | null = null;

const hud = new Hud(uiEl, {
  onStartWave: () => startWave(),
  onTogglePause: () => session?.loop.togglePause(),
  onCycleSpeed: () => session?.loop.cycleSpeed(),
  onSelectTower: (type) => selectTower(type),
  onRestart: () => startSession(randomSeed()),
  onMenu: () => {
    endSession();
    hud.hide();
    menu.show();
  },
});

const menu = new MainMenu(uiEl, () => {
  menu.hide();
  startSession(randomSeed());
});

function startSession(seed: number): void {
  endSession();
  const events = createGameEventBus();
  const run = new Run(seed, { events });
  const view = new WorldView(ctx.scene, run);
  const picker = new CellPicker(ctx.camera, ctx.canvas, view.terrain);
  const loop = new GameLoop((dt) => run.tick(dt), { events });

  const b = run.map.bounds();
  cameraController.setBounds(
    view.space.toWorldX(b.minX),
    view.space.toWorldX(b.maxX),
    view.space.toWorldZ(b.minZ),
    view.space.toWorldZ(b.maxZ),
  );
  // Frame the whole map: aim between the castle and the far end of the path.
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  cameraController.setHome(view.space.toWorldX(cx), view.space.toWorldZ(cz));

  const cleanup = [
    events.on('waveStarted', ({ wave, total }) =>
      hud.banner(wave === total ? 'Dernière vague !' : `Vague ${wave}`),
    ),
    events.on('waveCompleted', ({ wave, bonus }) => {
      if (wave < run.totalWaves) hud.banner(`Vague ${wave} repoussée · +${bonus} 🪙`);
    }),
    events.on('gameOver', ({ result }) => {
      if (session) session.building = null;
      const kills = run.towers.reduce((sum, t) => sum + t.kills, 0);
      hud.showEnd(result, {
        wave: run.wave,
        totalWaves: run.totalWaves,
        kills,
        towers: run.towers.length,
        castleHp: run.castleHp,
      });
    }),
  ];

  session = { run, view, picker, loop, building: null, hovered: undefined, cleanup };
  hud.show();
  // Dev-only handle for inspecting the run from the browser console.
  if (import.meta.env.DEV) (window as unknown as { tdc: Session }).tdc = session;
}

function endSession(): void {
  if (!session) return;
  for (const off of session.cleanup) off();
  session.view.dispose();
  session.picker.dispose();
  session = null;
}

function startWave(): void {
  if (!session) return;
  if (session.loop.paused) session.loop.setPaused(false);
  session.run.startWave();
}

function selectTower(type: TowerId): void {
  if (!session || session.run.isOver) return;
  session.building = session.building === type ? null : type;
}

function tryPlace(): void {
  if (!session?.building) return;
  // Pick again now: the per-frame hover may be stale if the frame rate is low.
  const cell = session.picker.pick() ?? session.hovered;
  if (!cell) return;
  const result = session.run.placeTower(session.building, cell.x, cell.z);
  if (typeof result === 'string') {
    hud.toast(PLACE_ERRORS[result]);
    return;
  }
  // Shift keeps build mode on to place several towers in a row.
  if (!keysDown.has('ShiftLeft') && !keysDown.has('ShiftRight')) session.building = null;
}

const keysDown = new Set<string>();
cameraController.onClick = () => tryPlace();
cameraController.onRightClick = () => {
  if (session) session.building = null;
};

window.addEventListener('keyup', (e) => keysDown.delete(e.code));
window.addEventListener('blur', () => keysDown.clear());
window.addEventListener('keydown', (e) => {
  keysDown.add(e.code);
  if (e.code === 'F1') {
    e.preventDefault();
    hud.toggleDebug();
    return;
  }
  if (!session || e.repeat) return;
  const { run, loop } = session;
  switch (e.code) {
    case 'Space':
      e.preventDefault();
      if (!run.isOver) loop.togglePause();
      break;
    case 'Enter':
    case 'NumpadEnter':
      startWave();
      break;
    case 'KeyF':
      loop.cycleSpeed();
      break;
    case 'Escape':
      session.building = null;
      break;
    case 'KeyG':
      if (hud.isDebugVisible) run.debugAddGold(500);
      break;
    case 'KeyK':
      if (hud.isDebugVisible) run.debugKillAll();
      break;
    default: {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      const tower = m ? AVAILABLE_TOWERS[Number(m[1]) - 1] : undefined;
      if (tower) selectTower(tower);
    }
  }
});

let last = performance.now();
function frame(now: number): void {
  const dtMs = Math.min(now - last, 250);
  last = now;
  const dt = dtMs / 1000;

  if (session) {
    const { run, loop, view, picker } = session;
    if (!run.isOver) loop.advance(dtMs);
    cameraController.update(dt);
    lights.update(cameraController.target, cameraController.currentDistance);
    session.hovered = cameraController.isDragging ? undefined : picker.pick();
    view.update(loop.paused || run.isOver ? 1 : loop.alpha, dt, ctx.camera);
    view.showHover(session.hovered, dt, session.building);
    hud.update(dt, {
      run,
      paused: loop.paused,
      speed: loop.speed,
      building: session.building,
      cell: session.hovered,
      zoom: cameraController.currentDistance,
    });
    ctx.canvas.style.cursor = session.building ? 'crosshair' : '';
    ctx.renderer.render(ctx.scene, ctx.camera);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
