import * as THREE from 'three';
import type { OfferPlacement, TileOffer } from '../core/map/tileDeck';
import type { TileLayout } from '../core/map/tile';
import type { TileSlot } from '../core/map/worldMap';
import { MAP } from '../data/map';
import { COLORS } from '../data/render';
import type { GridSpace } from './coords';

const SIZE = MAP.tileSize;

/**
 * While the player places a tile: a golden frame on every slot where it fits, and a
 * semi-transparent ghost of the tile on the slot under the mouse.
 */
export class ExpansionPreview {
  readonly group = new THREE.Group();
  private readonly frames = new THREE.Group();
  private readonly ghost: THREE.InstancedMesh;
  private readonly ghostMat: THREE.MeshLambertMaterial;
  private readonly frameMat = new THREE.MeshBasicMaterial({
    color: COLORS.crown,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly fillMat = new THREE.MeshBasicMaterial({
    color: COLORS.crown,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  private readonly frameGeo: THREE.BufferGeometry;
  private readonly fillGeo = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2);
  private time = 0;

  constructor(private readonly space: GridSpace) {
    // Hollow square outline around a tile.
    const shape = new THREE.Shape();
    const o = SIZE / 2;
    const i = o - 0.12;
    shape.moveTo(-o, -o).lineTo(o, -o).lineTo(o, o).lineTo(-o, o).lineTo(-o, -o);
    const hole = new THREE.Path();
    hole.moveTo(-i, -i).lineTo(-i, i).lineTo(i, i).lineTo(i, -i).lineTo(-i, -i);
    shape.holes.push(hole);
    this.frameGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);

    this.ghostMat = new THREE.MeshLambertMaterial({
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.ghost = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.25, 1).translate(0, 0.125, 0),
      this.ghostMat,
      SIZE * SIZE,
    );
    this.ghost.frustumCulled = false;
    this.ghost.visible = false;
    this.group.add(this.frames, this.ghost);
    this.group.visible = false;
  }

  private placementsKey = '';

  /** Like {@link setPlacements}, but only rebuilds when the set of slots changed. */
  setPlacementsOnce(placements: readonly OfferPlacement[] | null): void {
    const key = placements
      ? placements.map((p) => `${p.exit.slot.tx},${p.exit.slot.tz}`).join('|') || 'empty'
      : '';
    if (key === this.placementsKey) return;
    this.placementsKey = key;
    this.setPlacements(placements);
  }

  /** Shows the frames for these placements (or hides everything with null). */
  setPlacements(placements: readonly OfferPlacement[] | null): void {
    for (const child of [...this.frames.children]) this.frames.remove(child);
    this.group.visible = placements !== null;
    this.ghost.visible = false;
    if (!placements) return;
    const y = this.space.topY(0) + 0.04;
    for (const p of placements) {
      const c = this.slotCenter(p.exit.slot);
      const frame = new THREE.Mesh(this.frameGeo, this.frameMat);
      const fill = new THREE.Mesh(this.fillGeo, this.fillMat);
      frame.position.set(c.x, y, c.z);
      fill.position.set(c.x, y - 0.01, c.z);
      frame.renderOrder = fill.renderOrder = 12;
      this.frames.add(frame, fill);
    }
  }

  /** Ghost of the tile on a slot; a Mystery tile shows as a uniform purple block. */
  showGhost(slot: TileSlot | null, layout: TileLayout | null, offer: TileOffer | null): void {
    if (!slot || !layout || !offer) {
      this.ghost.visible = false;
      return;
    }
    this.ghost.visible = true;
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    const y = this.space.topY(0) + 0.02;
    layout.cells.forEach((cell, i) => {
      const gx = slot.tx * SIZE + cell.x;
      const gz = slot.tz * SIZE + cell.z;
      m.makeTranslation(this.space.toWorldX(gx), y, this.space.toWorldZ(gz));
      this.ghost.setMatrixAt(i, m);
      if (offer.mystery) color.setHex(cell.kind === 'terrain' ? 0x5a2f8a : 0x8a5ac0);
      else color.setHex(cell.kind === 'terrain' ? COLORS.grass : COLORS.path);
      if (offer.cursed && !offer.mystery) color.lerp(new THREE.Color(0x9a3fd0), 0.35);
      this.ghost.setColorAt(i, color);
    });
    this.ghost.count = layout.cells.length;
    this.ghost.instanceMatrix.needsUpdate = true;
    if (this.ghost.instanceColor) this.ghost.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    this.frameMat.opacity = 0.55 + 0.35 * Math.sin(this.time * 4);
    this.ghostMat.opacity = 0.5 + 0.15 * Math.sin(this.time * 3);
  }

  dispose(): void {
    this.ghost.geometry.dispose();
    this.ghost.dispose();
    this.ghostMat.dispose();
    this.frameMat.dispose();
    this.fillMat.dispose();
    this.frameGeo.dispose();
    this.fillGeo.dispose();
    this.group.removeFromParent();
  }

  private slotCenter(slot: TileSlot): { x: number; z: number } {
    const half = (SIZE - 1) / 2;
    return {
      x: this.space.toWorldX(slot.tx * SIZE + half),
      z: this.space.toWorldZ(slot.tz * SIZE + half),
    };
  }
}
