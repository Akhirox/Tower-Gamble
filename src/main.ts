import './ui/style.css';
import { createGameEventBus } from './core/events';
import { GameLoop } from './core/gameLoop';
import type { GridCell } from './core/map/grid';
import { randomSeed } from './core/rng';
import { Run, type PlaceError } from './core/runState';
import { ALL_TOWERS, type TowerId } from './data/towers';
import { MAP } from './data/map';
import { CAMERA } from './data/render';
import { IsoCameraController } from './render/camera';
import { SceneLights } from './render/lights';
import { CellPicker } from './render/picking';
import { createRenderContext } from './render/renderer';
import { WorldView } from './render/worldView';
import { Hud } from './ui/hud';
import { MainMenu } from './ui/menu';
import { TowerPanel, UPGRADE_ERRORS } from './ui/towerPanel';
import { CLEAR_ERRORS, DecorPanel } from './ui/decorPanel';

const appEl = document.getElementById('app');
const uiEl = document.getElementById('ui');
if (!appEl || !uiEl) throw new Error('Missing #app or #ui container');

const ctx = createRenderContext(appEl);
const lights = new SceneLights(ctx.scene);
const cameraController = new IsoCameraController(ctx.camera, ctx.canvas);

const PLACE_ERRORS: Record<PlaceError, string> = {
  gameOver: 'La partie est terminée',
  locked: 'Cette tour n’est pas encore débloquée',
  noCell: 'Hors de la carte',
  path: 'Impossible de construire sur le chemin',
  blocked: 'Case occupée par le décor (clique sur un arbre pour l’abattre)',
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
  /** Id of the tower whose panel is open, or null. */
  selectedId: number | null;
  /** Decor cell (tree) whose panel is open, or null. */
  selectedDecor: { x: number; z: number } | null;
  hovered: GridCell | undefined;
  cleanup: (() => void)[];
}
let session: Session | null = null;

const hud = new Hud(uiEl, {
  onStartWave: () => startWave(),
  onTogglePause: () => session?.loop.togglePause(),
  onCycleSpeed: () => session?.loop.cycleSpeed(),
  onSelectTower: (type) => selectBuild(type),
  onRestart: () => startSession(randomSeed()),
  onMenu: () => {
    endSession();
    hud.hide();
    panel.update(null as unknown as Run, undefined);
    decorPanel.update(null, undefined);
    menu.show();
  },
});

const panel = new TowerPanel(uiEl, {
  onUpgrade: (id, path) => {
    const error = session?.run.upgradeTower(id, path);
    if (error) hud.toast(UPGRADE_ERRORS[error]);
  },
  onSell: (id) => {
    session?.run.sellTower(id);
    if (session) session.selectedId = null;
  },
  onTargetMode: (id, mode) => session?.run.setTargetMode(id, mode),
  onClose: () => {
    if (session) session.selectedId = null;
  },
});

const decorPanel = new DecorPanel(uiEl, {
  onClear: (x, z) => {
    if (!session) return;
    const error = session.run.clearDecor(x, z);
    if (error) hud.toast(CLEAR_ERRORS[error]);
    else session.selectedDecor = null;
  },
  onClose: () => {
    if (session) session.selectedDecor = null;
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

  const updateBounds = () => {
    const bb = run.map.bounds();
    cameraController.setBounds(
      view.space.toWorldX(bb.minX),
      view.space.toWorldX(bb.maxX),
      view.space.toWorldZ(bb.minZ),
      view.space.toWorldZ(bb.maxZ),
    );
  };
  updateBounds();
  const b = run.map.bounds();
  // Frame the whole map: zoom out with the size of the map.
  const extent = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 1;
  cameraController.setHome(
    view.space.toWorldX((b.minX + b.maxX) / 2),
    view.space.toWorldZ((b.minZ + b.maxZ) / 2),
    view.space.toWorldLength(extent) * CAMERA.fitDistancePerCell,
  );

  const cleanup = [
    events.on('waveStarted', ({ wave, total }) => {
      hud.banner(wave === total ? 'Dernière vague !' : `Vague ${wave}`);
      if (wave === 1) hud.setHelpVisible(false);
    }),
    events.on('waveCompleted', ({ wave, bonus }) => {
      if (wave >= run.totalWaves) return;
      const grows = wave % MAP.autoExpandEvery === 0;
      hud.banner(
        `Vague ${wave} repoussée · +${bonus} 🪙${grows ? ' · 🗺️ Le territoire s’agrandit' : ''}`,
      );
    }),
    events.on('tilePlaced', () => updateBounds()),
    events.on('enemySpawned', ({ type }) => {
      if (type === 'warlord') hud.banner('👑 Le Chef de guerre arrive !');
    }),
    events.on('gameOver', ({ result }) => {
      if (session) {
        session.building = null;
        session.selectedId = null;
        session.selectedDecor = null;
      }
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

  session = {
    run,
    view,
    picker,
    loop,
    building: null,
    selectedId: null,
    selectedDecor: null,
    hovered: undefined,
    cleanup,
  };
  hud.show();
  hud.setHelpVisible(true);
  // Dev-only handle for inspecting the run from the browser console.
  if (import.meta.env.DEV) {
    Object.assign(window, { tdc: session, tdcCamera: cameraController });
  }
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

function selectBuild(type: TowerId): void {
  if (!session || session.run.isOver || !session.run.unlockedTowers.has(type)) return;
  session.building = session.building === type ? null : type;
  if (session.building) {
    session.selectedId = null;
    session.selectedDecor = null;
  }
}

/** Left click on the map: place the tower being built, or select/deselect a tower. */
function onMapClick(): void {
  if (!session) return;
  // Pick again now: the per-frame hover may be stale if the frame rate is low.
  const cell = session.picker.pick() ?? session.hovered;
  if (session.building) {
    if (!cell) return;
    const result = session.run.placeTower(session.building, cell.x, cell.z);
    if (typeof result === 'string') {
      hud.toast(PLACE_ERRORS[result]);
      return;
    }
    // Shift keeps build mode on to place several towers in a row.
    if (!keysDown.has('ShiftLeft') && !keysDown.has('ShiftRight')) session.building = null;
    return;
  }
  const tower = cell ? session.run.towerAt(cell.x, cell.z) : undefined;
  session.selectedId = tower ? tower.id : null;
  // Clicking a tree (or other decor) opens the panel to remove it.
  session.selectedDecor = !tower && cell?.decor ? { x: cell.x, z: cell.z } : null;
}

function cancel(): void {
  if (!session) return;
  session.building = null;
  session.selectedId = null;
  session.selectedDecor = null;
}

const keysDown = new Set<string>();
cameraController.onClick = () => onMapClick();
cameraController.onRightClick = () => cancel();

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
      // Between waves F launches the next one; during a wave it changes the speed.
      if (run.phase === 'prep') startWave();
      else loop.cycleSpeed();
      break;
    case 'Escape':
      cancel();
      break;
    case 'KeyG':
      if (hud.isDebugVisible) run.debugAddGold(500);
      break;
    case 'KeyK':
      if (hud.isDebugVisible) run.debugKillAll();
      break;
    case 'KeyT':
      if (hud.isDebugVisible && !run.expandMap()) hud.toast('La carte ne peut plus s’agrandir');
      break;
    case 'KeyP':
      if (hud.isDebugVisible) session.view.togglePathArrows();
      break;
    case 'KeyH':
      hud.toggleHelp();
      break;
    case 'KeyU':
      if (hud.isDebugVisible) run.debugUnlockAll();
      break;
    default: {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      const tower = m ? ALL_TOWERS[Number(m[1]) - 1] : undefined;
      if (tower) selectBuild(tower);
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
    const selected = session.selectedId !== null ? run.towerById(session.selectedId) : undefined;
    if (!selected) session.selectedId = null;
    view.update(loop.paused || run.isOver ? 1 : loop.alpha, dt, ctx.camera);
    view.showHover(session.hovered, dt, session.building, selected);
    panel.update(run, selected);
    const decorCell = session.selectedDecor
      ? run.map.getCell(session.selectedDecor.x, session.selectedDecor.z)
      : undefined;
    if (!decorCell?.decor) session.selectedDecor = null;
    decorPanel.update(run, decorCell);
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
