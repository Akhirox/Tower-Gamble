import * as THREE from 'three';
import type { GridCell } from '../core/map/grid';
import { DIR_VECTORS } from '../core/map/tile';
import type { Run } from '../core/runState';
import { TOWERS, type TowerId } from '../data/towers';
import { COLORS } from '../data/render';
import { createCastleMesh } from './castleView';
import { GridSpace } from './coords';
import { EnemyViews } from './enemyViews';
import { CellHighlight } from './picking';
import { PortalView } from './portalView';
import { ProjectileViews } from './projectileViews';
import { TerrainView } from './terrainView';
import { RangeIndicator, TowerGhost, TowerViews } from './towerViews';

/** Everything drawn for one run. Reads the Run state; never changes it. */
export class WorldView {
  readonly space: GridSpace;
  readonly terrain: TerrainView;
  private readonly castle: THREE.Group;
  private readonly portals: PortalView[] = [];
  private readonly towers: TowerViews;
  private readonly enemies: EnemyViews;
  private readonly projectiles: ProjectileViews;
  private readonly highlight: CellHighlight;
  private readonly range = new RangeIndicator();
  private readonly ghost = new TowerGhost();
  private time = 0;

  constructor(
    scene: THREE.Scene,
    private readonly run: Run,
  ) {
    const { map } = run;
    this.space = new GridSpace(map.castle.x, map.castle.z);
    const heightAt = (x: number, z: number) => map.getCell(x, z)?.h ?? 0;

    this.terrain = new TerrainView(map.cellList, this.space);
    this.castle = createCastleMesh();
    this.castle.position.set(
      this.space.toWorldX(map.castle.x),
      this.space.topY(0),
      this.space.toWorldZ(map.castle.z),
    );
    for (const exit of map.openExits()) {
      const v = DIR_VECTORS[exit.dir];
      this.portals.push(
        new PortalView(
          this.space.toWorldX(exit.cell.x + v.dx * 0.5),
          this.space.topY(0),
          this.space.toWorldZ(exit.cell.z + v.dz * 0.5),
          exit.dir,
        ),
      );
    }
    this.towers = new TowerViews(this.space, heightAt);
    this.enemies = new EnemyViews(this.space);
    this.projectiles = new ProjectileViews(this.space, heightAt);
    this.highlight = new CellHighlight(this.space);

    scene.add(
      this.terrain.group,
      this.castle,
      ...this.portals.map((p) => p.root),
      this.towers.group,
      this.enemies.group,
      this.projectiles.group,
      this.highlight.object,
      this.range.object,
      this.ghost.object,
    );
  }

  /** Called every rendered frame. alpha = interpolation between the last two ticks. */
  update(alpha: number, dt: number, camera: THREE.Camera): void {
    this.time += dt;
    for (const p of this.portals) p.update(this.time);
    this.towers.sync(this.run.towers, dt);
    this.enemies.sync(this.run.enemies, alpha, this.time, camera);
    this.projectiles.sync(this.run.projectiles, alpha);
  }

  /**
   * Hover feedback. In build mode: ghost tower + range, green if valid, red otherwise.
   * Otherwise: white highlight, and the range of a hovered tower.
   */
  showHover(cell: GridCell | undefined, dt: number, building: TowerId | null): void {
    this.ghost.hide();
    this.range.hide();
    if (!cell) {
      this.highlight.show(undefined, dt);
      return;
    }
    const wx = this.space.toWorldX(cell.x);
    const wz = this.space.toWorldZ(cell.z);
    const top = this.space.topY(cell.h);
    if (building) {
      const valid = this.run.checkPlacement(building, cell.x, cell.z) === null;
      const color = valid ? COLORS.valid : COLORS.invalid;
      this.highlight.show(cell, dt, color);
      this.ghost.show(wx, top, wz, valid);
      this.range.show(wx, top + 0.02, wz, this.space.toWorldLength(TOWERS[building].range), color);
      return;
    }
    this.highlight.show(cell, dt);
    const tower = this.run.towerAt(cell.x, cell.z);
    if (tower) {
      this.range.show(
        wx,
        top + 0.02,
        wz,
        this.space.toWorldLength(TOWERS[tower.type].range),
        COLORS.highlight,
      );
    }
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
    this.projectiles.dispose();
    this.highlight.dispose();
    this.range.dispose();
    this.ghost.dispose();
  }
}
