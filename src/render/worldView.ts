import * as THREE from 'three';
import type { GridCell } from '../core/map/grid';
import { DIR_VECTORS } from '../core/map/tile';
import type { Run } from '../core/runState';
import { isStructure, type BuildChoice } from '../data/tiles';
import { BIOME_LOOK, COLORS, RANGE_COLORS } from '../data/render';
import { animateCastle, createCastleMesh } from './castleView';
import { GridSpace } from './coords';
import { EnemyViews } from './enemyViews';
import { FxView } from './fx';
import { DeathBursts } from './deathBursts';
import { PathArrows } from './pathArrows';
import { TreeFellFx } from './treeFellFx';
import { ChestViews, CurseViews, ExtractorViews, MineViews } from './mapExtras';
import { ExpansionPreview } from './expansionPreview';
import { MAP } from '../data/map';
import { computeStats, type Tower } from '../core/towers';
import { CellHighlight } from './picking';
import { PortalView } from './portalView';
import { ProjectileViews } from './projectileViews';
import { TerrainView } from './terrainView';
import { RangeIndicator, TowerGhost, TowerViews } from './towerViews';
import { SoldierViews } from './soldierViews';

/** Everything drawn for one run. Reads the Run state; never changes it. */
export class WorldView {
  readonly space: GridSpace;
  readonly terrain: TerrainView;
  private readonly castle: THREE.Group;
  private readonly portals: PortalView[] = [];
  private readonly towers: TowerViews;
  private readonly enemies: EnemyViews;
  private readonly soldiers: SoldierViews;

  /** Group holding the enemy meshes (for hover picking). */
  get enemyGroup(): THREE.Object3D {
    return this.enemies.group;
  }
  private readonly projectiles: ProjectileViews;
  private readonly highlight: CellHighlight;
  private readonly range = new RangeIndicator();
  /** Top-down view: one range circle per tower (pooled). */
  private readonly allRanges: RangeIndicator[] = [];
  private readonly rangeGroup = new THREE.Group();
  private readonly ghost = new TowerGhost();
  private readonly fx: FxView;
  private readonly bursts: DeathBursts;
  private readonly arrows: PathArrows;
  private readonly portalGroup = new THREE.Group();
  private readonly offTile: () => void;
  private readonly offDecor: () => void;
  private readonly offForge: () => void;
  private readonly treeFell: TreeFellFx;
  private readonly mines: MineViews;
  private readonly extractors: ExtractorViews;
  private readonly curses: CurseViews;
  private readonly chests: ChestViews;
  private coinTimer = 0;
  /** Tile placement preview (frames + ghost), driven by the controller. */
  readonly expansion: ExpansionPreview;
  private readonly cameraPosition = new THREE.Vector3(0, 20, 20);
  private readonly projected = new THREE.Vector3();
  private time = 0;

  constructor(
    scene: THREE.Scene,
    private readonly run: Run,
  ) {
    const { map } = run;
    this.space = new GridSpace(map.castle.x, map.castle.z);
    const heightAt = (x: number, z: number) => map.getCell(x, z)?.h ?? 0;

    const look = BIOME_LOOK[run.biome];
    this.terrain = new TerrainView(map.cellList, this.space, look);
    this.castle = createCastleMesh();
    this.castle.position.set(
      this.space.toWorldX(map.castle.x),
      this.space.topY(0),
      this.space.toWorldZ(map.castle.z),
    );
    // The gate (+Z of the model) faces the path leaving the castle.
    const exit = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].find(
      ([dx, dz]) =>
        map.getCell(map.castle.x + (dx ?? 0), map.castle.z + (dz ?? 0))?.kind === 'path',
    );
    if (exit) this.castle.rotation.y = Math.atan2(exit[0] ?? 0, exit[1] ?? 0);
    this.towers = new TowerViews(this.space, heightAt, (t) => run.statsOf(t).range);
    this.enemies = new EnemyViews(this.space);
    this.soldiers = new SoldierViews(this.space, heightAt);
    this.projectiles = new ProjectileViews(this.space, heightAt);
    this.highlight = new CellHighlight(this.space);
    this.fx = new FxView(run.events, this.space, heightAt);
    this.bursts = new DeathBursts(run.events, this.space);
    this.arrows = new PathArrows(map, this.space);
    this.offTile = run.events.on('tilePlaced', ({ tx, tz }) => this.onTilePlaced(tx, tz));
    this.treeFell = new TreeFellFx(this.space, look.treeLeaves);
    this.mines = new MineViews(this.space, heightAt);
    this.extractors = new ExtractorViews(this.space, heightAt);
    this.curses = new CurseViews(this.space);
    this.chests = new ChestViews(this.space, heightAt);
    this.expansion = new ExpansionPreview(this.space);
    // Burst of the tier's colour when a forge roll is kept (the star follows by itself).
    this.offForge = run.events.on('forgeResolved', ({ roll, kept }) => {
      const t = run.towerById(roll.towerId);
      if (t && kept) this.fx.spawnForgeBurst(t.x, t.z, t.h, roll.tier);
    });
    this.offDecor = run.events.on('decorCleared', ({ x, z }) => {
      const cell = map.getCell(x, z);
      if (!cell) return;
      this.terrain.replaceCell(cell);
      this.treeFell.spawn(x, z, cell.h, this.cameraPosition);
    });
    this.refreshPortals();
    this.curses.sync(map);

    scene.add(
      this.portalGroup,
      this.arrows.group,
      this.treeFell.group,
      this.mines.group,
      this.extractors.group,
      this.curses.group,
      this.chests.group,
      this.expansion.group,
      this.fx.group,
      this.bursts.mesh,
      this.terrain.group,
      this.castle,
      this.towers.group,
      this.enemies.group,
      this.soldiers.group,
      this.projectiles.group,
      this.highlight.object,
      this.range.object,
      this.rangeGroup,
      this.ghost.object,
    );
  }

  /** Screen position (CSS px in the canvas) of a point a little above a grid cell. */
  toScreen(
    gx: number,
    gz: number,
    camera: THREE.Camera,
    canvas: HTMLCanvasElement,
  ): { x: number; y: number } | null {
    const p = this.projected
      .set(this.space.toWorldX(gx), this.space.topY(0) + 0.8, this.space.toWorldZ(gz))
      .project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((p.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - p.y) / 2) * rect.height,
    };
  }

  /** Debug: shows/hides the "next cell" arrows. */
  togglePathArrows(): void {
    this.arrows.setVisible(!this.arrows.visible);
  }

  private onTilePlaced(tx: number, tz: number): void {
    const size = MAP.tileSize;
    const cells = this.run.map.cellList.filter(
      (c) => Math.floor(c.x / size) === tx && Math.floor(c.z / size) === tz,
    );
    this.terrain.addCells(cells);
    this.fx.spawnDust(tx * size + (size - 1) / 2, tz * size + (size - 1) / 2);
    this.refreshPortals();
    this.curses.sync(this.run.map);
    this.arrows.rebuild();
  }

  /** One orc portal per open exit, placed half a cell outside the tile. */
  private refreshPortals(): void {
    for (const p of this.portals) p.dispose();
    this.portals.length = 0;
    for (const exit of this.run.map.openExits()) {
      const v = DIR_VECTORS[exit.dir];
      const portal = new PortalView(
        this.space.toWorldX(exit.cell.x + v.dx * 0.5),
        this.space.topY(0),
        this.space.toWorldZ(exit.cell.z + v.dz * 0.5),
        exit.dir,
      );
      this.portals.push(portal);
      this.portalGroup.add(portal.root);
    }
  }

  update(alpha: number, dt: number, camera: THREE.Camera): void {
    this.time += dt;
    this.terrain.update(dt);
    this.treeFell.update(dt);
    this.cameraPosition.copy(camera.position);
    for (const p of this.portals) p.update(this.time);
    animateCastle(this.castle, this.time);
    this.towers.sync(this.run.towers, dt);
    this.mines.sync(this.run.mines, dt);
    this.extractors.sync(this.run.extractors, this.run.manaEfficiency, dt);
    this.chests.sync(this.run.chests, dt);
    // Trail of coins behind the Goblin Treasurer.
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this.coinTimer = 0.12;
      for (const e of this.run.enemies) if (e.type === 'treasurer') this.fx.spawnCoin(e.x, e.z);
    }
    this.curses.update(dt);
    this.expansion.update(dt);
    this.enemies.sync(this.run.enemies, alpha, this.time, camera);
    this.soldiers.sync(this.run.soldiers, this.run.towers, alpha, dt, camera);
    this.projectiles.sync(this.run.projectiles, alpha);
    this.fx.update(dt);
    this.bursts.update(dt);
  }

  /**
   * Hover feedback. In build mode: ghost tower + range, green if valid, red otherwise.
   * Otherwise: white highlight, and the range of a hovered tower.
   */
  showHover(
    cell: GridCell | undefined,
    dt: number,
    building: BuildChoice | null,
    selected: Tower | undefined,
  ): void {
    this.ghost.hide();
    this.range.hide();
    if (building && isStructure(building)) {
      // Mine / Extractor: green or red cell, gold for a vein / mana source (full yield).
      if (!cell) return;
      const valid =
        (building === 'mine'
          ? this.run.checkMine(cell.x, cell.z)
          : this.run.checkExtractor(cell.x, cell.z)) === null;
      const best = cell.feature === (building === 'mine' ? 'goldVein' : 'manaSource');
      this.highlight.show(cell, dt, !valid ? COLORS.invalid : best ? COLORS.crown : COLORS.valid);
      return;
    }
    if (building && cell) {
      const wx = this.space.toWorldX(cell.x);
      const wz = this.space.toWorldZ(cell.z);
      const top = this.space.topY(cell.h);
      const valid = this.run.checkPlacement(building, cell.x, cell.z) === null;
      const color = valid ? COLORS.valid : COLORS.invalid;
      this.highlight.show(cell, dt, color);
      this.ghost.show(building, wx, top, wz, valid);
      const range = computeStats(building, [0, 0], cell.h, this.run.towerBonuses[building]).range;
      this.range.show(wx, top + 0.02, wz, this.space.toWorldLength(range), color);
      return;
    }
    this.highlight.show(cell, dt);
    // Range of the selected tower, else of the hovered one.
    const tower = selected ?? (cell ? this.run.towerAt(cell.x, cell.z) : undefined);
    if (tower) this.showTowerRange(tower, selected ? COLORS.crown : COLORS.highlight);
  }

  /** Shows (or hides) the range of every tower, for the top-down view. */
  showAllRanges(on: boolean): void {
    let n = 0;
    if (on) {
      for (const tower of this.run.towers) {
        const stats = this.run.statsOf(tower);
        if (stats.globalRange) continue;
        let ring = this.allRanges[n];
        if (!ring) {
          ring = new RangeIndicator();
          this.allRanges.push(ring);
          this.rangeGroup.add(ring.object);
        }
        n++;
        const h = this.run.map.getCell(tower.x, tower.z)?.h ?? 0;
        ring.show(
          this.space.toWorldX(tower.x),
          this.space.topY(h) + 0.015,
          this.space.toWorldZ(tower.z),
          this.space.toWorldLength(stats.range),
          RANGE_COLORS[tower.type],
        );
      }
    }
    for (let i = n; i < this.allRanges.length; i++) this.allRanges[i]?.hide();
  }

  private showTowerRange(tower: Tower, color: number): void {
    const stats = this.run.statsOf(tower);
    if (stats.globalRange) return;
    const h = this.run.map.getCell(tower.x, tower.z)?.h ?? 0;
    this.range.show(
      this.space.toWorldX(tower.x),
      this.space.topY(h) + 0.02,
      this.space.toWorldZ(tower.z),
      this.space.toWorldLength(stats.range),
      color,
    );
  }

  dispose(): void {
    this.terrain.dispose();
    this.castle.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.castle.removeFromParent();
    for (const p of this.portals) p.dispose();
    this.towers.dispose();
    this.enemies.dispose();
    this.soldiers.dispose();
    this.projectiles.dispose();
    this.highlight.dispose();
    this.range.dispose();
    for (const r of this.allRanges) r.dispose();
    this.rangeGroup.removeFromParent();
    this.ghost.dispose();
    this.fx.dispose();
    this.bursts.dispose();
    this.arrows.dispose();
    this.offTile();
    this.offDecor();
    this.offForge();
    this.treeFell.dispose();
    this.mines.dispose();
    this.extractors.dispose();
    this.curses.dispose();
    this.chests.dispose();
    this.expansion.dispose();
    this.portalGroup.removeFromParent();
  }
}
