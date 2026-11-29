import './ui/style.css';
import './ui/casino.css';
import { Sfx } from './audio/sfx';
import { createGameEventBus } from './core/events';
import { GameLoop } from './core/gameLoop';
import type { GridCell } from './core/map/grid';
import type { TileSlot } from './core/map/worldMap';
import {
  addEndlessSkulls,
  addRunSkulls,
  recordBiomeResult,
  recordEndlessWave,
  runPerks,
  skullsForRun,
} from './core/meta';
import type { GameEvents } from './core/events';
import { RUN_SAVE_VERSION, resumeLabel, type RunSnapshot, type SavedRun } from './core/save';
import { clearSavedRun, loadSavedRun, storeSavedRun } from './ui/runStorage';
import { META } from './data/meta';
import { randomSeed } from './core/rng';
import { Run, type PlaceError, type UnlockError } from './core/runState';
import { MAP } from './data/map';
import { BIOME_LOOK, CAMERA, JUICE } from './data/render';
import * as THREE from 'three';
import { AUDIO } from './data/audio';
import { ENEMIES } from './data/enemies';
import { FORGE_TIERS } from './data/forge';
import { ALL_TOWERS, TOWERS, type TowerId } from './data/towers';
import { isStructure, STRUCTURES, type BuildChoice } from './data/tiles';
import { IsoCameraController } from './render/camera';
import { SceneLights } from './render/lights';
import { CellPicker } from './render/picking';
import { createRenderContext } from './render/renderer';
import { WorldView } from './render/worldView';
import { CardPicker } from './ui/cardPicker';
import { manaEfficiency } from './core/mana';
import {
  CLEAR_ERRORS,
  DecorPanel,
  EXTRACTOR_ERRORS,
  hasCellInfo,
  MINE_ERRORS,
} from './ui/decorPanel';
import { ExpansionPanel } from './ui/expansionPanel';
import { Hud, type EndStats } from './ui/hud';
import { MainMenu } from './ui/menu';
import { Camp } from './ui/camp';
import { BiomeSelect, type BiomeChoice } from './ui/biomeSelect';
import { BIOMES } from './data/biomes';
import { loadMeta, saveMeta } from './ui/metaStorage';
import { RelicPicker } from './ui/relicPicker';
import { RelicReveal } from './ui/relicReveal';
import { ConfirmDialog } from './ui/confirmDialog';
import { CasinoInvite } from './ui/casinoInvite';
import { TowerPicker } from './ui/towerPicker';
import { FloatingNumbers } from './ui/floatingNumbers';
import { CoinRain } from './ui/coinRain';
import { createVolumeControl } from './ui/volumeControl';
import { installTooltips } from './ui/tooltip';
import { watchIcons } from './ui/icons';
import { createStatsConsent } from './ui/statsConsent';
import { Grimoire } from './ui/grimoire';
import { GAME_VERSION } from './telemetry/config';
import { buildRunReport } from './telemetry/runReport';
import { Telemetry } from './telemetry/telemetry';
import { MysteryReveal } from './ui/reveal';
import { ForgeRoller } from './ui/forgeRoller';
import { ChestRoulette } from './ui/chestRoulette';
import { Casino } from './ui/casino';
import { BET_ERRORS, BetGauge, BetPanel, BetStamp } from './ui/betPanel';
import { FORGE_ERRORS, TowerPanel, UPGRADE_ERRORS } from './ui/towerPanel';

const appEl = document.getElementById('app');
const uiEl = document.getElementById('ui');
if (!appEl || !uiEl) throw new Error('Missing #app or #ui container');

const meta = loadMeta();
// Anonymous playtest statistics (one row per run, see docs/MISE_EN_LIGNE.md).
const telemetry = new Telemetry();
/** Time played in the current run (real seconds, unpaused) and at x2 / x4 speed. */
let playTime = { real: 0, fast: 0 };
/** Run in progress saved in the browser (Phase 13), shown as « Reprendre la partie ». */
let savedRun: SavedRun | null = loadSavedRun();

/**
 * Sends the statistics row of a run. One row per run: 'victory' / 'defeat' at its end,
 * 'abandon' when left for good, and 'endless' when a run continued after its victory ends
 * (that run also sent its 'victory' row). A saved run sends nothing when left: its row goes
 * at its real end, or when the save is replaced by a new run.
 */
function reportRun(
  run: Run,
  result: string,
  skulls: number,
  onUnload = false,
  time: { real: number; fast: number } = playTime,
): void {
  const row = buildRunReport(run, {
    result,
    realSeconds: time.real,
    fastSeconds: time.fast,
    skullsEarned: skulls,
    campPerks: Object.entries(meta.perks)
      .map(([id, level]) => `${id}:${level}`)
      .join(' '),
    playerId: telemetry.playerId,
    sessionId: telemetry.sessionId,
    version: GAME_VERSION,
  });
  if (onUnload) telemetry.sendNow(row);
  else telemetry.send(row);
}

/**
 * The player leaves the current run (menu, new run, closed page). A saved run stays
 * resumable (its save gets the time played); otherwise it counts as abandoned (only once a
 * wave was played).
 */
function leaveRun(onUnload = false): void {
  const s = session;
  if (!s || s.run.isOver) return;
  if (s.run.canSave && s.run.wave > 0 && !s.run.pendingRoll) writeSave(s);
  if (s.lastSnapshot) {
    savedRun = { version: RUN_SAVE_VERSION, playTime: { ...playTime }, run: s.lastSnapshot };
    storeSavedRun(savedRun);
    return;
  }
  if (s.run.wave > 0) reportRun(s.run, s.run.endless ? 'endless' : 'abandon', 0, onUnload);
}
window.addEventListener('pagehide', () => leaveRun(true));

/** Auto-save of the run between two waves (called when something changed). */
function writeSave(s: Session): void {
  s.lastSnapshot = s.run.toSnapshot();
  s.saveDirty = false;
  savedRun = { version: RUN_SAVE_VERSION, playTime: { ...playTime }, run: s.lastSnapshot };
  storeSavedRun(savedRun);
}

/**
 * Forgets the saved run (a new run starts). Its statistics row is sent now, from the save:
 * it was left for good.
 */
function discardSavedRun(): void {
  const saved = savedRun;
  savedRun = null;
  clearSavedRun();
  refreshResume();
  if (!saved) return;
  try {
    const run = Run.fromSnapshot(saved.run);
    reportRun(run, run.endless ? 'endless' : 'abandon', 0, false, saved.playTime);
  } catch {
    // Unreadable save: nothing to report.
  }
}

/** Shows or hides « Reprendre la partie » in the main menu. */
function refreshResume(): void {
  menu.setResume(savedRun ? resumeLabel(savedRun) : null);
}

/** What marks the run as changed, so it is saved again (between waves only). */
const SAVE_EVENTS: readonly (keyof GameEvents)[] = [
  'waveCompleted',
  'endlessStarted',
  'goldChanged',
  'tilePlaced',
  'tilesOffered',
  'cardTaken',
  'relicGained',
  'startingTowersChosen',
  'towerPlaced',
  'towerUpgraded',
  'towerSold',
  'towerUnlocked',
  'rallyMoved',
  'forgeResolved',
  'mineBuilt',
  'mineUpgraded',
  'mineUnstableChanged',
  'extractorBuilt',
  'decorCleared',
  'chestOpened',
  'slotSpun',
  'slotCollected',
  'rouletteSpun',
  'blackjackChanged',
  'blackjackSettled',
  'betPlaced',
];
const ctx = createRenderContext(appEl);
installTooltips(uiEl);
// Turns every :coin:-style token shown in the page into a pixel icon.
watchIcons(document.body);
const lights = new SceneLights(ctx.scene);
const cameraController = new IsoCameraController(ctx.camera, ctx.canvas);
const sfx = new Sfx();
// Browsers only allow audio after a user gesture.
window.addEventListener('pointerdown', () => sfx.unlock());
window.addEventListener('keydown', () => sfx.unlock());

const UNLOCK_ERRORS: Record<UnlockError, string> = {
  gameOver: 'La partie est terminée',
  choice: 'Choisissez d’abord vos tours de départ',
  unlocked: 'Cette tour est déjà débloquée',
  gold: "Pas assez d'or pour débloquer cette tour",
};

const PLACE_ERRORS: Record<PlaceError, string> = {
  gameOver: 'La partie est terminée',
  locked: 'Cette tour n’est pas encore débloquée (cliquez sur sa carte pour l’acheter)',
  noCell: 'Hors de la carte',
  path: 'Impossible de construire sur le chemin',
  blocked: 'Case occupée (clique sur un arbre pour l’abattre)',
  occupied: 'Il y a déjà une tour ici',
  gold: "Pas assez d'or",
  noPath: 'Une caserne doit avoir le chemin à portée (ses soldats s’y postent)',
};

/** Placing an offered tile: which offer, which slot is aimed at, which orientation. */
interface TilePlacing {
  offer: number;
  /** Index in run.offerPlacements(offer) of the slot under the mouse, or null. */
  placement: number | null;
  layout: number;
}

interface Session {
  run: Run;
  view: WorldView;
  picker: CellPicker;
  loop: GameLoop;
  /** Tower type (or Mine / Extractor) being placed, or null. */
  building: BuildChoice | null;
  /** Id of the tower whose panel is open, or null. */
  selectedId: number | null;
  /** Cell (tree, gold vein…) whose panel is open, or null. */
  selectedCell: { x: number; z: number } | null;
  placing: TilePlacing | null;
  hovered: GridCell | undefined;
  cleanup: (() => void)[];
  /** Something changed since the last auto-save. */
  saveDirty: boolean;
  /** Last auto-save of this run (null: not saved yet, or the run ended). */
  lastSnapshot: RunSnapshot | null;
}
let session: Session | null = null;
/** Real seconds of slow motion left (big moments). */
let slowMo = 0;

const hud = new Hud(uiEl, {
  onStartWave: () => startWave(),
  onTogglePause: () => session?.loop.togglePause(),
  onCycleSpeed: () => session?.loop.cycleSpeed(),
  onSelectTower: (type) => selectBuild(type),
  onUnlockTower: (type) => unlockTower(type),
  onRestart: () => startSession(randomSeed()),
  onReplaySeed: () => {
    if (session) {
      const { run } = session;
      startSession(run.seed, { biome: run.biome, threat: run.threat.level });
    }
  },
  onGrimoire: () => openGrimoire(),
  onContinueEndless: () => {
    if (session?.run.continueEndless()) hud.hideEnd();
  },
  onMenu: () => returnToMenu(),
  onQuit: () => askQuit(),
  onToggleView: () => cameraController.toggleTopDown(),
});

const confirmDialog = new ConfirmDialog(uiEl);

/** Ends the current session and shows the main menu. */
function returnToMenu(): void {
  endSession();
  hud.hide();
  menu.setSkulls(meta.skulls);
  menu.show();
}

/** In-game « Menu » button: pauses, asks, then leaves (the run stays resumable). */
function askQuit(): void {
  const s = session;
  if (!s) return;
  if (s.run.isOver) {
    returnToMenu();
    return;
  }
  const wasPaused = s.loop.paused;
  s.loop.setPaused(true);
  const midWave = s.run.phase === 'wave';
  confirmDialog.open(
    {
      title: ':castle: Retour au menu ?',
      text:
        s.run.wave === 0
          ? 'La partie n’a pas encore commencé : elle ne sera pas sauvegardée.'
          : midWave
            ? 'La partie est sauvegardée : « Reprendre la partie » la relancera au début de cette vague.'
            : 'La partie est sauvegardée : « Reprendre la partie » la relancera ici.',
      confirm: 'Retour au menu',
      cancel: 'Continuer à jouer',
    },
    () => returnToMenu(),
    () => {
      if (session === s && !wasPaused) s.loop.setPaused(false);
    },
  );
}

const towerPanel = new TowerPanel(uiEl, {
  onUpgrade: (id, path) => {
    const error = session?.run.upgradeTower(id, path);
    if (error) hud.toast(UPGRADE_ERRORS[error]);
  },
  onRoll: (id, stat, pay, useStone) => {
    if (!session) return;
    const result = session.run.rollForge(id, stat, pay, useStone);
    if (typeof result === 'string') {
      hud.toast(FORGE_ERRORS[result]);
      return;
    }
    const tower = session.run.towerById(id);
    roller.show(result, tower ? TOWERS[tower.type].name : '');
  },
  onSell: (id) => {
    session?.run.sellTower(id);
    if (session) session.selectedId = null;
  },
  onTargetMode: (id, mode) => {
    session?.run.setTargetMode(id, mode);
    if (session) session.saveDirty = true;
  },
  onClose: () => {
    if (session) session.selectedId = null;
  },
});

const cellPanel = new DecorPanel(uiEl, {
  onClear: (x, z) => {
    if (!session) return;
    const error = session.run.clearDecor(x, z);
    if (error) hud.toast(CLEAR_ERRORS[error]);
    else session.selectedCell = null;
  },
  onOpenRuins: (x, z) => {
    const reward = session?.run.openRuins(x, z);
    if (reward && typeof reward === 'object') chestRoulette.show(reward, 'ruins');
  },
  onBuildMine: (x, z) => {
    const error = session?.run.buildMine(x, z);
    if (error) hud.toast(MINE_ERRORS[error]);
  },
  onUpgradeMine: (x, z) => {
    const error = session?.run.upgradeMine(x, z);
    if (error) hud.toast(MINE_ERRORS[error]);
  },
  onMineUnstable: (x, z, unstable) => {
    const error = session?.run.setMineUnstable(x, z, unstable);
    if (error) hud.toast(MINE_ERRORS[error]);
  },
  onBuildExtractor: (x, z) => {
    const error = session?.run.buildExtractor(x, z);
    if (error) hud.toast(EXTRACTOR_ERRORS[error]);
  },
  onClose: () => {
    if (session) session.selectedCell = null;
  },
});

const expansionPanel = new ExpansionPanel(uiEl, {
  onPick: (index) => {
    if (!session) return;
    session.placing = { offer: index, placement: null, layout: 0 };
    session.building = null;
    session.selectedId = null;
    session.selectedCell = null;
  },
  onReroll: () => {
    const error = session?.run.rerollTiles();
    if (error === 'gold') hud.toast("Pas assez d'or pour relancer");
  },
  onBack: () => {
    if (session) session.placing = null;
  },
});

const cardPicker = new CardPicker(
  uiEl,
  (index) => session?.run.takeCard(index),
  () => {
    const error = session?.run.rerollCards();
    if (error === 'gold') hud.toast("Pas assez d'or pour relancer");
    else if (!error) sfx.reelStop();
  },
);
const reveal = new MysteryReveal(uiEl);
const roller = new ForgeRoller(uiEl, sfx, {
  onResolve: () => session?.run.resolveForgeRoll(),
});
const betPanel = new BetPanel(uiEl, {
  onBet: (offer, fraction) => {
    const error = session?.run.placeBet(offer, fraction);
    if (error) hud.toast(BET_ERRORS[error]);
  },
  onCancel: (i) => {
    session?.run.cancelBet(i);
    if (session) session.saveDirty = true;
  },
  onSkip: () => sfx.unlock(),
});
const betGauge = new BetGauge(uiEl);
const chestRoulette = new ChestRoulette(uiEl, sfx);
// The Casino (slot machine, roulette, blackjack) replaces the old « Roue du Chaman » button.
const casino = new Casino(uiEl, sfx);
hud.addToWaveColumn(casino.button);
const casinoInvite = new CasinoInvite(uiEl, {
  onEnter: () => casino.openCasino(),
  onShow: () => sfx.jackpot(),
});
const betStamp = new BetStamp(uiEl);
const relicReveal = new RelicReveal(uiEl);

const grimoire = new Grimoire(uiEl);

/** Opens the Grimoire; during a run the game is paused until it is closed. */
function openGrimoire(): void {
  if (grimoire.visible) return;
  const loop = session?.loop;
  const wasPaused = loop?.paused ?? true;
  loop?.setPaused(true);
  grimoire.show(() => {
    if (!wasPaused) loop?.setPaused(false);
  });
}

const floatingNumbers = new FloatingNumbers(uiEl);
const coinRain = new CoinRain(
  uiEl,
  () => hud.goldRect(),
  () => sfx.coin(),
);
hud.addControl(createVolumeControl(sfx));

const relicPicker = new RelicPicker(uiEl, (index) => session?.run.takeStartingRelic(index));
const towerPicker = new TowerPicker(uiEl, (types) => session?.run.chooseStartingTowers(types));

/** Seed typed in the menu, used by the run started from the biome screen. */
let pendingSeed: string | null = null;
const biomeSelect = new BiomeSelect(uiEl, {
  onStart: (choice) => {
    biomeSelect.hide();
    startSession(pendingSeed ?? randomSeed(), choice);
  },
  onBack: () => {
    biomeSelect.hide();
    menu.show();
  },
});

const menu = new MainMenu(
  uiEl,
  (seed) => {
    menu.hide();
    pendingSeed = seed;
    biomeSelect.show(meta);
  },
  () => {
    menu.hide();
    camp.show(meta);
  },
);
const camp = new Camp(uiEl, meta, sfx, {
  onChange: () => saveMeta(meta),
  onClose: () => {
    camp.hide();
    menu.setSkulls(meta.skulls);
    menu.show();
  },
});
menu.setSkulls(meta.skulls);
menu.onResume(() => {
  menu.hide();
  resumeSession();
});
refreshResume();
menu.onGrimoire(() => grimoire.show());
menu.addFooter(createVolumeControl(sfx));
if (telemetry.configured) menu.addFooter(createStatsConsent(telemetry));
// Dev-only handle on the Camp progress (e.g. `tdcMeta.skulls = 500`).
if (import.meta.env.DEV) Object.assign(window, { tdcMeta: meta });

function startSession(seed: number | string, choice: BiomeChoice = biomeSelect.current): void {
  endSession();
  // A new run replaces the saved one.
  discardSavedRun();
  const events = createGameEventBus();
  // Camp bonuses are read at the start of each run.
  const run = new Run(seed, {
    events,
    perks: runPerks(meta),
    towers: 'choice',
    biome: choice.biome,
    threat: choice.threat,
  });
  openSession(run, events, null);
}

/** Main menu « Reprendre la partie »: rebuilds the saved run, exactly where it was. */
function resumeSession(): void {
  const saved = savedRun;
  if (!saved) return;
  endSession();
  const events = createGameEventBus();
  let run: Run;
  try {
    run = Run.fromSnapshot(saved.run, { events });
  } catch {
    // Broken save (should not happen): forget it and go back to the menu.
    savedRun = null;
    clearSavedRun();
    refreshResume();
    menu.show();
    return;
  }
  openSession(run, events, saved.run);
  playTime = { ...saved.playTime };
  hud.banner(`:play: Partie reprise · Vague ${run.wave + 1}${run.endless ? ' · Sans fin' : ''}`);
}

/** End-screen statistics of a run. */
function endStats(run: Run, canContinue: boolean): EndStats {
  return {
    seed: run.seed,
    wave: run.wave,
    totalWaves: run.totalWaves,
    castleHp: run.castleHp,
    killsByTower: run.stats.killsByTower,
    towersBuilt: [...new Set(run.towers.map((t) => t.type))],
    goldEarned: run.stats.goldEarned,
    tilesPlaced: run.stats.tilesPlaced,
    cards: run.stats.cards.length,
    forges: run.stats.forges,
    bets: run.betHistory,
    treasurers: run.stats.treasurers,
    chestsOpened: run.stats.chestsOpened,
    relics: run.relics,
    slots: run.stats.slots,
    casino: run.stats.casino,
    endless: run.endless,
    canContinue,
  };
}

/** End of an endless run (a defeat after the victory): record and endless skulls only. */
function endEndlessRun(run: Run): void {
  const record = recordEndlessWave(meta, run.biome, run.wave);
  saveMeta(meta);
  reportRun(run, 'endless', run.endlessSkulls);
  const waves = run.wave - 1 - run.totalWaves;
  const capped = run.endlessSkulls >= META.endlessSkullCap;
  const label = `${waves} vague(s) sans fin terminée(s)${capped ? ` (plafond de ${META.endlessSkullCap} atteint)` : ''}`;
  hud.showEnd('defeat', endStats(run, false), {
    total: run.endlessSkulls,
    lines: run.endlessSkulls > 0 ? [{ label, amount: run.endlessSkulls }] : [],
    balance: meta.skulls,
    unlocks: record
      ? [`:infinity: Nouveau record sans fin dans ${BIOMES[run.biome].name} : vague ${run.wave} !`]
      : [],
  });
}

function openSession(
  run: Run,
  events: ReturnType<typeof createGameEventBus>,
  snapshot: RunSnapshot | null,
): void {
  const look = BIOME_LOOK[run.biome];
  ctx.scene.background = new THREE.Color(look.background);
  lights.fog.color.setHex(look.background);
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
      hud.banner(
        run.endless
          ? `:infinity: Vague ${wave} · Sans fin`
          : wave === total
            ? 'Dernière vague !'
            : `Vague ${wave}`,
      );
    }),
    events.on('waveCompleted', ({ wave, bonus, mineGold }) => {
      if (wave >= run.totalWaves && !run.endless) return;
      const mines = mineGold > 0 ? ` · :pickaxe: +${mineGold}` : '';
      lastWaveBanner = `Vague ${wave} repoussée · +${bonus} :coin:${mines}`;
      hud.banner(lastWaveBanner);
    }),
    // Endless mode: skulls wave by wave (capped), granted at once so leaving loses nothing.
    events.on('endlessWaveCleared', ({ skulls }) => {
      if (skulls <= 0) return;
      addEndlessSkulls(meta, skulls);
      saveMeta(meta);
      hud.banner(`${lastWaveBanner} · +${skulls} :skull:`);
    }),
    events.on('endlessStarted', ({ wave }) => {
      hud.banner(`:infinity: Mode sans fin · prochaine vague : ${wave}`);
      sfx.success();
    }),
    events.on('tilePlaced', ({ type, meta }) => {
      updateBounds();
      if (meta.mystery) reveal.show(type as Exclude<typeof type, 'castle'>, meta);
    }),
    events.on('treasurerSpawned', () => {
      hud.banner(':sack: Un Trésorier gobelin apparaît !');
      sfx.bell();
    }),
    events.on('mineUpgraded', ({ level }) => {
      hud.banner(`:pickaxe: Mine niveau ${level}`);
      sfx.clank();
    }),
    events.on('mineCollapsed', ({ fromLevel, level }) => {
      hud.banner(`:pickaxe: Le filon instable s’effondre ! Mine niveau ${fromLevel} → ${level}`);
      cameraController.shake(JUICE.shakeExplosion * 2);
      sfx.collapse();
    }),
    events.on('extractorBuilt', () => {
      hud.banner(':mana: Extracteur de mana construit');
      sfx.success();
    }),
    events.on('manaShortage', () => {
      // Once the reserve is empty the towers settle at production / consumption.
      const settled = manaEfficiency(run.manaProduction, run.manaDemand);
      hud.toast(`:mana: Mana insuffisant : tours magiques à ${Math.round(settled * 100)} %`);
      sfx.manaLow();
    }),
    events.on('treasurerEscaped', () => hud.toast('Le Trésorier s’est enfui avec son trésor…')),
    events.on('chestDropped', () => hud.banner(':chest: Coffre lâché ! Cliquez dessus')),
    events.on('relicGained', ({ id }) => relicReveal.show(id)),
    events.on('betResolved', ({ bet, payout }) => {
      betStamp.show(bet, payout);
      if (bet.status === 'won') sfx.success();
      else if (bet.status === 'lost') sfx.fail();
    }),
    events.on('reinforcementsCalled', () => {
      hud.banner(':horn: Le Seigneur de guerre appelle des renforts !');
      cameraController.shake(JUICE.shakeBoss);
      sfx.roar();
    }),
    events.on('enemySpawned', ({ type }) => {
      if (!ENEMIES[type].boss) return;
      hud.banner(`:crown: ${ENEMIES[type].name} arrive !`);
      cameraController.shake(JUICE.shakeBoss);
      sfx.roar();
    }),
    // --- juice: sounds, shakes, slow motion, coins ---
    events.on('projectileFired', ({ towerId }) => {
      const type = run.towerById(towerId)?.type;
      if (type === 'cannon') sfx.shotCannon();
      else if (type === 'crossbow') sfx.shotCrossbow();
      else if (type === 'fire') sfx.shotFire();
    }),
    events.on('enemyHeld', ({ freeze }) => (freeze ? sfx.freeze() : sfx.stun())),
    events.on('towerUnlocked', ({ type }) => {
      hud.banner(`:unlock: ${TOWERS[type].name} débloquée !`);
      sfx.success();
    }),
    events.on('lightning', () => sfx.zap()),
    events.on('frostNova', () => sfx.shotIce()),
    events.on('soldierStrike', () => sfx.clang()),
    events.on('soldierDied', () => sfx.soldierDown()),
    events.on('soldierSpawned', () => {
      if (run.phase === 'wave') sfx.soldierUp();
    }),
    events.on('enemyBrokeFree', () => sfx.breakFree()),
    events.on('explosion', () => {
      sfx.boom();
      cameraController.shake(JUICE.shakeExplosion);
    }),
    events.on('enemyDamaged', ({ crit }) => sfx.hit(crit)),
    events.on('enemyKilled', ({ type }) => {
      sfx.pop();
      if (ENEMIES[type].boss) {
        cameraController.shake(JUICE.shakeBoss);
        sfx.roar();
        slowMo = JUICE.slowMoDuration;
      }
    }),
    events.on('castleDamaged', () => {
      sfx.castleHit();
      cameraController.shake(JUICE.shakeExplosion * 2);
    }),
    events.on('goldChanged', ({ delta }) => {
      if (delta >= AUDIO.bigGain) coinRain.burst(delta);
    }),
    events.on('forgeResolved', ({ roll, kept }) => {
      if (kept && roll.tier === 4) slowMo = JUICE.slowMoDuration;
    }),
    events.on('slotCollected', ({ outcome }) => {
      if (outcome.kind === 'tripleCoin') slowMo = JUICE.slowMoDuration;
    }),
    events.on('casinoChipsEarned', ({ amount, total, perfect }) => {
      const why = perfect
        ? ' (vague sans fuite' + (amount > 1 ? ' et défis)' : ')')
        : ' (défi réussi)';
      hud.toast(
        `:chip: +${amount} jeton${amount > 1 ? 's' : ''} de casino${why} · ${total} en réserve`,
      );
      sfx.coin();
    }),
    events.on('gameOver', ({ result }) => {
      if (session) {
        session.building = null;
        session.selectedId = null;
        session.selectedCell = null;
        session.placing = null;
      }
      // The run is over: its save is gone (a victory saves again if the player continues).
      savedRun = null;
      clearSavedRun();
      if (session) {
        session.lastSnapshot = null;
        session.saveDirty = false;
      }
      if (run.endless) {
        endEndlessRun(run);
        return;
      }
      const summary = run.summary();
      const reward = skullsForRun(summary);
      addRunSkulls(meta, reward.total);
      reportRun(run, result, reward.total);
      const unlocked = recordBiomeResult(meta, summary, run.wave);
      saveMeta(meta);
      const unlocks: string[] = [];
      if (unlocked.threat !== null) {
        unlocks.push(
          `:unlock: Menace ${unlocked.threat} débloquée dans ${BIOMES[run.biome].name} !`,
        );
      }
      if (unlocked.biome) {
        const b = BIOMES[unlocked.biome];
        unlocks.push(`:unlock: Nouveau biome débloqué : ${b.icon} ${b.name} !`);
      }
      hud.showEnd(result, endStats(run, result === 'victory'), {
        ...reward,
        balance: meta.skulls,
        unlocks,
      });
    }),
  ];
  let lastWaveBanner = '';
  const markDirty = () => {
    if (session) session.saveDirty = true;
  };
  for (const type of SAVE_EVENTS) cleanup.push(events.on(type, markDirty));

  floatingNumbers.attach(events, (gx, gz) => view.toScreen(gx, gz, ctx.camera, ctx.canvas));

  session = {
    run,
    view,
    picker,
    loop,
    building: null,
    selectedId: null,
    selectedCell: null,
    placing: null,
    hovered: undefined,
    cleanup,
    saveDirty: false,
    lastSnapshot: snapshot,
  };
  hud.show();
  hud.setHelpVisible(false);
  // Dev-only handle for inspecting the run from the browser console.
  if (import.meta.env.DEV) {
    Object.assign(window, { tdc: session, tdcCamera: cameraController });
  }
}

function endSession(): void {
  if (!session) return;
  leaveRun();
  playTime = { real: 0, fast: 0 };
  for (const off of session.cleanup) off();
  session.view.dispose();
  session.picker.dispose();
  session = null;
  refreshResume();
  towerPanel.update(null, undefined);
  cellPanel.update(null, undefined);
  expansionPanel.update(null, null, 0);
  cardPicker.update(null);
  relicPicker.update(null);
  towerPicker.update(null);
  floatingNumbers.detach();
  coinRain.clear();
  slowMo = 0;
  reveal.hide();
  roller.hide();
  chestRoulette.hide();
  casino.hide();
  casinoInvite.hide();
  betPanel.update(null);
  betGauge.update(null);
  betStamp.hide();
  relicReveal.hide();
}

function startWave(): void {
  if (!session) return;
  const { run } = session;
  if (run.towerChoice !== null) {
    hud.toast('Choisissez d’abord vos tours de départ');
    return;
  }
  if (run.relicChoice) {
    hud.toast('Choisissez d’abord une relique');
    return;
  }
  if (run.tileChoice) {
    hud.toast('Choisissez d’abord une tuile');
    return;
  }
  if (run.cardChoice) {
    hud.toast('Choisissez d’abord une carte');
    return;
  }
  if (betPanel.needsDecision(run)) {
    hud.toast('Choisissez un pari ou « Ne pas parier »');
    betPanel.nudge();
    return;
  }
  if (session.loop.paused) session.loop.setPaused(false);
  run.startWave();
}

/** Buys a locked tower (build bar). */
function unlockTower(type: TowerId): void {
  const error = session?.run.buyTowerUnlock(type);
  if (error) hud.toast(UNLOCK_ERRORS[error]);
}

function selectBuild(type: BuildChoice): void {
  if (!session || session.run.isOver) return;
  if (!isStructure(type) && !session.run.unlockedTowers.has(type)) return;
  session.building = session.building === type ? null : type;
  if (session.building) {
    session.selectedId = null;
    session.selectedCell = null;
    session.placing = null;
  }
}

/** Tile slot under the mouse (ground plane), or null. */
function slotUnderMouse(s: Session): TileSlot | null {
  const p = s.picker.groundPoint(s.view.space.topY(0));
  if (!p) return null;
  const gx = Math.round(s.view.space.toGridX(p.x));
  const gz = Math.round(s.view.space.toGridZ(p.z));
  return { tx: Math.floor(gx / MAP.tileSize), tz: Math.floor(gz / MAP.tileSize) };
}

/** While placing a tile: which placement (if any) is under the mouse. */
function updatePlacingTarget(s: Session): void {
  if (!s.placing) return;
  const slot = slotUnderMouse(s);
  const placements = s.run.offerPlacements(s.placing.offer);
  const index = slot
    ? placements.findIndex((p) => p.exit.slot.tx === slot.tx && p.exit.slot.tz === slot.tz)
    : -1;
  const next = index >= 0 ? index : null;
  if (next !== s.placing.placement) {
    s.placing.placement = next;
    s.placing.layout = 0;
  }
}

/** Left click on the map. */
function onMapClick(): void {
  if (!session) return;
  const s = session;
  if (s.placing) {
    updatePlacingTarget(s);
    if (s.placing.placement === null) {
      hud.toast('Cliquez sur un emplacement doré');
      return;
    }
    const error = s.run.placeOffer(s.placing.offer, s.placing.placement, s.placing.layout);
    if (error) hud.toast('Impossible de poser la tuile ici');
    else s.placing = null;
    return;
  }
  // Pick again now: the per-frame hover may be stale if the frame rate is low.
  const cell = s.picker.pick() ?? s.hovered;
  if (s.building) {
    if (!cell) return;
    if (s.building === 'mine') {
      const error = s.run.buildMine(cell.x, cell.z);
      if (error) {
        hud.toast(MINE_ERRORS[error]);
        return;
      }
    } else if (s.building === 'extractor') {
      const error = s.run.buildExtractor(cell.x, cell.z);
      if (error) {
        hud.toast(EXTRACTOR_ERRORS[error]);
        return;
      }
    } else {
      const result = s.run.placeTower(s.building, cell.x, cell.z);
      if (typeof result === 'string') {
        hud.toast(PLACE_ERRORS[result]);
        return;
      }
    }
    // Shift keeps build mode on to place several towers in a row.
    if (!keysDown.has('ShiftLeft') && !keysDown.has('ShiftRight')) s.building = null;
    return;
  }
  // The chest floats a little above its cell: accept a click on a neighbouring cell too.
  const chest = cell
    ? (s.run.chestAt(cell.x, cell.z) ??
      s.run.chests.find((c) => Math.abs(c.x - cell.x) <= 1 && Math.abs(c.z - cell.z) <= 1))
    : undefined;
  if (chest) {
    const reward = s.run.openChest(chest.id);
    if (typeof reward === 'object') chestRoulette.show(reward, 'treasurer');
    return;
  }
  const tower = cell ? s.run.towerAt(cell.x, cell.z) : undefined;
  // A barracks is selected and a path cell is clicked: move its rally point there.
  const barracks = s.selectedId !== null ? s.run.towerById(s.selectedId) : undefined;
  if (barracks?.rally && cell?.kind === 'path') {
    const error = s.run.setRallyPoint(barracks.id, cell.x, cell.z);
    hud.toast(
      error === null
        ? 'Point de ralliement déplacé'
        : 'Hors de portée : le point de ralliement doit être un chemin dans la portée de la caserne',
    );
    return;
  }
  s.selectedId = tower ? tower.id : null;
  // Clicking a tree, a gold vein, an altar… opens the cell panel.
  s.selectedCell = !tower && hasCellInfo(cell, s.run) && cell ? { x: cell.x, z: cell.z } : null;
}

function cancel(): void {
  if (!session) return;
  session.building = null;
  session.selectedId = null;
  session.selectedCell = null;
  session.placing = null;
}

const keysDown = new Set<string>();
cameraController.onClick = () => onMapClick();
cameraController.onRightClick = () => cancel();

window.addEventListener('keyup', (e) => keysDown.delete(e.code));
window.addEventListener('blur', () => keysDown.clear());
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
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
      if (confirmDialog.isOpen) confirmDialog.close(false);
      else cancel();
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
    case 'KeyI':
      openGrimoire();
      break;
    case 'KeyJ':
      if (hud.isDebugVisible) {
        run.debugAddForgeItems(3);
        run.debugAddChips(3);
      }
      break;
    case 'KeyO':
      if (hud.isDebugVisible) {
        const order = [null, 0, 1, 2, 3, 4] as const;
        const i = order.indexOf(run.debugForgeTier);
        run.debugForgeTier = order[(i + 1) % order.length] ?? null;
        const name =
          run.debugForgeTier === null ? 'aléatoire' : FORGE_TIERS[run.debugForgeTier]?.name;
        hud.toast(`Forge forcée : ${name}`);
      }
      break;
    case 'KeyM':
      if (hud.isDebugVisible) {
        const combos = [
          null,
          ['coin', 'coin', 'coin'],
          ['skull', 'skull', 'skull'],
          ['bolt', 'bolt', 'bolt'],
          ['gem', 'gem', 'gem'],
        ] as const;
        const i = combos.findIndex((c) => JSON.stringify(c) === JSON.stringify(run.debugSlotReels));
        const next = combos[(i + 1) % combos.length] ?? null;
        run.debugSlotReels = next ? [...next] : null;
        hud.toast(`Machine à sous forcée : ${next ? next.join(' ') : 'aléatoire'}`);
      }
      break;
    case 'KeyY':
      if (hud.isDebugVisible) {
        run.debugSpawnTreasurer();
        hud.toast(
          run.phase === 'wave' ? 'Trésorier en approche' : 'Trésorier forcé à la prochaine vague',
        );
      }
      break;
    case 'KeyL':
      if (hud.isDebugVisible) {
        const order = [null, 'gold', 'tokens', 'stone', 'relic', 'jackpot'] as const;
        const i = order.indexOf(run.debugLootKind);
        run.debugLootKind = order[(i + 1) % order.length] ?? null;
        hud.toast(`Loot forcé : ${run.debugLootKind ?? 'aléatoire'}`);
      }
      break;
    case 'KeyR':
      if (session.placing) {
        session.placing.layout++;
      } else if (hud.isDebugVisible) {
        const relic = run.relicsLeft[0];
        if (relic) run.gainRelic(relic);
      }
      break;
    case 'KeyB':
      if (hud.isDebugVisible) {
        const order = [null, 'won', 'lost'] as const;
        const i = order.indexOf(run.debugBetOutcome);
        run.debugBetOutcome = order[(i + 1) % order.length] ?? null;
        hud.toast(`Paris forcés : ${run.debugBetOutcome ?? 'normal'}`);
      }
      break;
    case 'KeyU':
      if (hud.isDebugVisible) run.debugUnlockAll();
      break;
    case 'KeyV':
      if (hud.isDebugVisible && run.debugSkipToBossWave()) {
        hud.toast(`Prochaine vague : ${run.wave + 1}`);
      }
      break;
    case 'KeyN':
      if (hud.isDebugVisible) {
        const labels = { normal: 'normal', dry: 'à sec', unlimited: 'illimité' } as const;
        hud.toast(`Mana : ${labels[run.debugCycleMana()]}`);
      }
      break;
    default: {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      // 1-7: towers, then 8-9: Mine and Extractor.
      const choice: BuildChoice | undefined = m
        ? [...ALL_TOWERS, ...STRUCTURES][Number(m[1]) - 1]
        : undefined;
      if (choice) selectBuild(choice);
    }
  }
});

let last = performance.now();
function frame(now: number): void {
  const dtMs = Math.min(now - last, 250);
  last = now;
  const dt = dtMs / 1000;

  if (session) {
    const s = session;
    const { run, loop, view, picker } = s;
    // Short slow motion on big moments (real time only: the simulation stays the same).
    const timeScale = slowMo > 0 ? JUICE.slowMoScale : 1;
    slowMo = Math.max(0, slowMo - dt);
    if (!run.isOver) loop.advance(dtMs * timeScale);
    if (!run.isOver && !loop.paused) {
      playTime.real += dt;
      if (loop.speed > 1) playTime.fast += dt;
    }
    // Auto-save between two waves, once something changed (not during a forge reveal).
    if (s.saveDirty && run.canSave && run.wave > 0 && !run.pendingRoll) writeSave(s);
    cameraController.update(dt);
    lights.update(cameraController.target, cameraController.currentDistance);
    if (!run.tileChoice) s.placing = null;
    s.hovered = cameraController.isDragging || s.placing ? undefined : picker.pick();

    // Tile placement preview.
    let layoutCount = 0;
    if (s.placing) {
      updatePlacingTarget(s);
      const placements = run.offerPlacements(s.placing.offer);
      const offer = run.tileChoice?.offers[s.placing.offer] ?? null;
      const current = s.placing.placement !== null ? placements[s.placing.placement] : undefined;
      layoutCount = current?.layouts.length ?? 0;
      const layout = current ? current.layouts[s.placing.layout % layoutCount] : undefined;
      if (current && layoutCount > 0) s.placing.layout %= layoutCount;
      view.expansion.setPlacementsOnce(placements);
      view.expansion.showGhost(current?.exit.slot ?? null, layout ?? null, offer);
    } else {
      view.expansion.setPlacementsOnce(null);
    }

    const selected = s.selectedId !== null ? run.towerById(s.selectedId) : undefined;
    if (!selected) s.selectedId = null;
    view.update(loop.paused || run.isOver ? 1 : loop.alpha, dt, ctx.camera);
    view.showHover(s.hovered, dt, s.building, selected);
    view.showAllRanges(cameraController.isTopDown);
    towerPanel.update(run, selected);
    const enemyId =
      s.placing || cameraController.isDragging ? null : picker.pickEnemy(view.enemyGroup);
    hud.showEnemy(enemyId === null ? undefined : run.enemies.find((e) => e.id === enemyId));
    // The tower was sold mid-roll: nothing left to reveal.
    if (roller.spinning && !run.pendingRoll) roller.hide();
    roller.update(dt);
    chestRoulette.update(dt);
    casino.update(run, dt);
    casinoInvite.update(run, betPanel.needsDecision(run) || confirmDialog.isOpen);
    betPanel.update(run);
    betGauge.update(run);
    betStamp.update(dt);
    relicReveal.update(dt);
    const cell = s.selectedCell ? run.map.getCell(s.selectedCell.x, s.selectedCell.z) : undefined;
    if (!hasCellInfo(cell, run)) s.selectedCell = null;
    cellPanel.update(run, cell);
    expansionPanel.update(run, s.placing?.offer ?? null, layoutCount);
    cardPicker.update(run);
    towerPicker.update(run);
    relicPicker.update(run);
    reveal.update(dt);
    floatingNumbers.update(dt);
    coinRain.update(dt);
    hud.update(dt, {
      run,
      paused: loop.paused,
      speed: loop.speed,
      building: s.building,
      cell: s.hovered,
      topDown: cameraController.isTopDown,
      zoom: cameraController.currentDistance,
    });
    ctx.canvas.style.cursor = s.building || s.placing ? 'crosshair' : '';
    ctx.renderer.render(ctx.scene, ctx.camera);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
