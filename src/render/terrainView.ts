import { FLOWER_LOOK } from '../data/castleLook';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellKey, type CellKind, type GridCell } from '../core/map/grid';
import type { DecorId } from '../data/map';
import type { FeatureId } from '../data/tiles';
import { BIOME_LOOK, COLORS, TILE_ANIM, WORLD, JUICE, type BiomeLook } from '../data/render';
import {
  DIRT_COLORS,
  GROUND_DETAIL,
  LIQUID_SCROLL,
  PIXEL_TEX,
  TREE_SHAPE,
} from '../data/terrainLook';
import { MANA_LOOK } from '../data/manaLook';
import type { GridSpace } from './coords';
import { pixelTexture, SIDE_FRINGE_ROWS, type TextureId } from './textures';

const CELL_KINDS: readonly CellKind[] = ['grass', 'path', 'rock', 'castle'];

/** Block colour of each cell kind in a biome. */
function kindColor(look: BiomeLook, kind: CellKind): number {
  if (kind === 'grass') return look.grass;
  if (kind === 'rock') return look.rock;
  return look.path;
}

/** Cheap deterministic hash of a cell, used only for visual variation. */
function hash(x: number, z: number, salt = 0): number {
  const s = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return s - Math.floor(s); // [0, 1)
}

/**
 * Small random offset, rotation and size of the decor on a cell, so decor doesn't look
 * gridded. Deterministic per cell (shared with the tree-felling effect).
 */
export function decorPlacement(
  x: number,
  z: number,
): { ox: number; oz: number; rot: number; scale: number } {
  return {
    ox: (hash(x, z, 1) - 0.5) * 0.3,
    oz: (hash(x, z, 2) - 0.5) * 0.3,
    rot: hash(x, z, 3) * Math.PI * 2,
    scale: 0.8 + hash(x, z, 4) * 0.45,
  };
}

/** Leaf colour of the tree on a cell (shared with the tree-felling effect). */
export function treeLeafColor(x: number, z: number, base: number = COLORS.treeLeaves): THREE.Color {
  return new THREE.Color(base).multiplyScalar(0.85 + hash(x, z, 5) * 0.3);
}

/** Trunk of a tree (shared with the tree-felling effect). */
export function createTreeTrunkGeometry(): THREE.BufferGeometry {
  const t = TREE_SHAPE.trunk;
  return new THREE.CylinderGeometry(t.radiusTop, t.radiusBottom, t.height, 6).translate(
    0,
    t.height / 2,
    0,
  );
}

/** Foliage of a tree: stacked cones merged into one geometry (shared with the felling effect). */
export function createTreeLeavesGeometry(): THREE.BufferGeometry {
  const cones = TREE_SHAPE.cones.map(([radius, height, y], i) =>
    new THREE.ConeGeometry(radius, height, TREE_SHAPE.segments)
      .rotateY(i * 0.45)
      .translate(0, y, 0),
  );
  const merged = mergeGeometries(cones);
  for (const c of cones) c.dispose();
  return merged;
}

/** A grass tuft: three thin blades, slightly splayed, merged into one geometry. */
function createTuftGeometry(): THREE.BufferGeometry {
  const blades = (
    [
      [0, 0, 0, 0.12],
      [0.035, 0.015, -0.35, 0.09],
      [-0.03, 0.025, 0.4, 0.1],
    ] as const
  ).map(([x, z, tilt, h]) =>
    new THREE.ConeGeometry(0.022, h, 3)
      .translate(0, h / 2, 0)
      .rotateZ(tilt)
      .rotateX(tilt * 0.5)
      .translate(x, 0, z),
  );
  const merged = mergeGeometries(blades);
  for (const b of blades) b.dispose();
  return merged;
}

/**
 * Lambert material with a pixel-art texture, brightness-compensated so the surface keeps the
 * average colour it had before texturing. The texture is shared: never dispose it.
 */
export function texturedMaterial(
  id: TextureId,
  color: THREE.ColorRepresentation,
  params: THREE.MeshLambertMaterialParameters = {},
): THREE.MeshLambertMaterial {
  const { texture, gain } = pixelTexture(id);
  return new THREE.MeshLambertMaterial({
    ...params,
    map: texture,
    color: new THREE.Color(color).multiplyScalar(gain),
  });
}

/** Dirt colour of the biome (sides of grass and path blocks). */
function dirtColor(look: BiomeLook): THREE.Color {
  for (const biome of Object.keys(BIOME_LOOK) as (keyof typeof BIOME_LOOK)[]) {
    if (BIOME_LOOK[biome] === look) return new THREE.Color(DIRT_COLORS[biome]);
  }
  return new THREE.Color(look.path).multiplyScalar(0.55);
}

/**
 * Per-cell texture offset (vertex shader): every block shows a different part of the tileable
 * texture so the ground doesn't look stamped. Cells sit on integer world coordinates and the
 * factors are multiples of 1/16, so the offset stays pixel-aligned.
 */
const CELL_UV_VERTEX = /* glsl */ `#include <uv_vertex>
#ifdef USE_INSTANCING
  vec3 tdcCell = instanceMatrix[3].xyz;
  float tdcScaleY = length(instanceMatrix[1].xyz);
#else
  vec3 tdcCell = vec3(0.0);
  float tdcScaleY = 1.0;
#endif
#ifdef USE_MAP
  vMapUv += fract(vec2(
    tdcCell.x * 0.4375 + tdcCell.z * 0.1875,
    tdcCell.z * 0.3125 + tdcCell.x * 0.5625
  ));
#endif`;

/** Top face of the blocks: the texture times the instance colour, offset per cell. */
function blockTopMaterial(id: TextureId): THREE.MeshLambertMaterial {
  const material = texturedMaterial(id, 0xffffff);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', CELL_UV_VERTEX);
  };
  material.customProgramCacheKey = () => 'tdc-block-top';
  return material;
}

/**
 * Side faces of the blocks. The boxes are scaled in Y by their height, so a plain UV would
 * stretch the texture. Instead the vertex shader passes the world depth below the block top
 * (in texture heights, one texture = one cell) and the fragment shader picks the texture row
 * from it: the top `fringe` band (grass overhang, path lip) always sits right under the top
 * edge at its true pixel size, and taller columns repeat only the dirt / stone part below it.
 * The texture's red channel is the luminance, green the tint mask: 1 = instance colour
 * (biome grass / path / rock, with its jitter), 0 = the biome dirt colour.
 */
function blockSideMaterial(
  id: TextureId,
  dirt: THREE.Color,
  fringeRows: number,
): THREE.MeshLambertMaterial {
  const material = texturedMaterial(id, 0xffffff);
  const uniforms = {
    uDirt: { value: dirt },
    uFringe: { value: fringeRows / PIXEL_TEX.size },
    uTexWorld: { value: WORLD.cellSize },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTexWorld;
        varying float vSideDepth;`,
      )
      .replace(
        '#include <uv_vertex>',
        `${CELL_UV_VERTEX}
        vSideDepth = (1.0 - position.y) * tdcScaleY / uTexWorld;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uDirt;
        uniform float uFringe;
        varying float vSideDepth;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          float tdcD = max(vSideDepth, 0.0);
          float tdcV = tdcD < 1.0
            ? 1.0 - tdcD
            : 1.0 - (uFringe + mod(tdcD - 1.0, 1.0 - uFringe));
          vec4 tdcTexel = texture2D(map, vec2(vMapUv.x, tdcV));
          #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
            vec3 tdcTint = vColor.rgb;
          #else
            vec3 tdcTint = vec3(1.0);
          #endif
          diffuseColor.rgb *= tdcTexel.r * mix(uDirt, tdcTint, tdcTexel.g);
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#ifndef USE_MAP
          #include <color_fragment>
        #endif`,
      );
  };
  material.customProgramCacheKey = () => 'tdc-block-side';
  return material;
}

/**
 * Materials of a block kind, in BoxGeometry face order (+x, -x, +y, -y, +z, -z):
 * the top face (+y) gets the top texture, the others the side texture.
 */
function blockMaterials(kind: CellKind, dirt: THREE.Color): THREE.Material[] {
  const texKind = kind === 'castle' ? 'path' : kind;
  const top = blockTopMaterial(`${texKind}Top`);
  const side = blockSideMaterial(`${texKind}Side`, dirt, SIDE_FRINGE_ROWS[texKind]);
  return [side, side, top, side, side, side];
}

function easeOutBack(t: number): number {
  const c1 = TILE_ANIM.overshoot;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** One instance: which cell it belongs to and its resting transform. */
interface Instance {
  readonly key: string;
  readonly base: THREE.Matrix4;
}

/** A batch of identical shapes drawn with one InstancedMesh. */
interface Batch {
  readonly name: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material | THREE.Material[];
  readonly castShadow: boolean;
  instances: Instance[];
  colors: THREE.Color[];
  mesh: THREE.InstancedMesh | null;
}

/** Height of a flower head above the ground (before the per-flower scale). */
const FLOWER_HEAD_Y = 0.14;

/** A thin stem with one small leaf. */
function createFlowerStemGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.008, 0.01, FLOWER_HEAD_Y, 4).translate(
    0,
    FLOWER_HEAD_Y / 2,
    0,
  );
  const leaf = new THREE.BoxGeometry(0.05, 0.008, 0.022)
    .rotateZ(0.5)
    .translate(0.025, FLOWER_HEAD_Y * 0.45, 0);
  const merged = mergeGeometries([stem.toNonIndexed(), leaf.toNonIndexed()]);
  stem.dispose();
  leaf.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/** Five round petals around the centre, slightly cupped. */
function createFlowerHeadGeometry(): THREE.BufferGeometry {
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.028, 6, 4)
      .scale(1, 0.35, 0.7)
      .rotateZ(0.25)
      .translate(0.03, 0, 0)
      .rotateY(a)
      .translate(0, FLOWER_HEAD_Y, 0);
    petals.push(petal.toNonIndexed());
    petal.dispose();
  }
  const merged = mergeGeometries(petals);
  for (const p of petals) p.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/** Shared clock of the swaying trees (one uniform for every leaves material). */
const swayTime = { value: 0 };

/** Makes the tops of the trees sway gently in the wind (vertex shader, no per-frame CPU). */
function swayingMaterial(material: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = swayTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSwayTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 swayBase = instanceMatrix[3].xyz;
        #else
          vec3 swayBase = vec3(0.0);
        #endif
        float swayK = max(0.0, position.y - 0.3);
        float swayPhase = uSwayTime * ${JUICE.swaySpeed.toFixed(2)} + swayBase.x * 1.3 + swayBase.z * 0.7;
        transformed.x += sin(swayPhase) * ${JUICE.swayAmplitude.toFixed(3)} * swayK * 2.0;
        transformed.z += cos(swayPhase * 0.8) * ${JUICE.swayAmplitude.toFixed(3)} * swayK;`,
      );
  };
  return material;
}

/**
 * Terrain and decor, one InstancedMesh per block kind / decor part (never one mesh per cube).
 * Blocks and decor carry small procedural pixel-art textures (render/textures.ts).
 * The map only grows: {@link addCells} rebuilds the batches and animates the new cells
 * rising from the ground.
 */
export class TerrainView {
  readonly group = new THREE.Group();
  private readonly batches = new Map<string, Batch>();
  private readonly cellsByMesh = new Map<THREE.InstancedMesh, GridCell[]>();
  private readonly blockGeometry: THREE.BufferGeometry;
  /** Cell key -> animation start time (seconds, may be in the future for the wave effect). */
  private readonly anim = new Map<string, number>();
  private time = 0;
  private readonly lavaMaterial = new THREE.MeshLambertMaterial({
    color: COLORS.lava,
    emissive: COLORS.lava,
    map: pixelTexture('lava').texture,
    emissiveMap: pixelTexture('lava').texture,
  });
  private readonly forgeGlowMaterial = new THREE.MeshLambertMaterial({
    color: COLORS.forgeGlow,
    emissive: COLORS.forgeGlow,
  });
  private readonly cells: GridCell[] = [];
  private readonly tmp = new THREE.Matrix4();

  constructor(
    cells: readonly GridCell[],
    private readonly space: GridSpace,
    private readonly look: BiomeLook = BIOME_LOOK.plains,
  ) {
    this.blockGeometry = new THREE.BoxGeometry(WORLD.cellSize, 1, WORLD.cellSize).translate(
      0,
      0.5,
      0,
    );
    const dirt = dirtColor(look);
    for (const kind of CELL_KINDS) {
      this.addBatch(`block:${kind}`, this.blockGeometry, blockMaterials(kind, dirt), true);
    }
    this.createDecorBatches();
    this.addCells(cells, false);
  }

  /** Meshes to raycast against (terrain blocks only, not decor). */
  get pickables(): THREE.Object3D[] {
    return [...this.cellsByMesh.keys()];
  }

  /** True while new cells are still rising. */
  get animating(): boolean {
    return this.anim.size > 0;
  }

  /** Resolves a raycast hit back to the grid cell. */
  cellFromHit(object: THREE.Object3D, instanceId: number | undefined): GridCell | undefined {
    if (instanceId === undefined) return undefined;
    return this.cellsByMesh.get(object as THREE.InstancedMesh)?.[instanceId];
  }

  /**
   * Adds cells (a new tile). With `animate`, they rise from the ground in a wave starting
   * from the tile centre.
   */
  addCells(cells: readonly GridCell[], animate = true): void {
    if (cells.length === 0) return;
    let cx = 0;
    let cz = 0;
    for (const c of cells) {
      cx += c.x;
      cz += c.z;
    }
    cx /= cells.length;
    cz /= cells.length;
    for (const c of cells) {
      this.cells.push(c);
      if (animate) {
        const d = Math.hypot(c.x - cx, c.z - cz);
        this.anim.set(cellKey(c.x, c.z), this.time + d * TILE_ANIM.delayPerCell);
      }
    }
    this.rebuild();
  }

  /** Replaces a cell that changed (e.g. a tree was cut) and redraws. */
  replaceCell(cell: GridCell): void {
    const i = this.cells.findIndex((c) => c.x === cell.x && c.z === cell.z);
    if (i < 0) return;
    this.cells[i] = cell;
    this.rebuild();
  }

  /** Advances the rising animation. */
  update(dt: number): void {
    this.time += dt;
    swayTime.value = this.time;
    // Lava and orc forges glow and pulse.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    this.lavaMaterial.emissiveIntensity = 0.7 + 0.4 * pulse;
    this.forgeGlowMaterial.emissiveIntensity = 0.6 + 0.6 * pulse;
    // Lava and bog water drift slowly (shared textures, wrapped to keep float precision).
    pixelTexture('lava').texture.offset.set(
      (this.time * LIQUID_SCROLL.lavaU) % 1,
      (this.time * LIQUID_SCROLL.lavaV) % 1,
    );
    pixelTexture('water').texture.offset.x = (this.time * LIQUID_SCROLL.bogU) % 1;
    if (this.anim.size === 0) return;
    for (const batch of this.batches.values()) {
      const mesh = batch.mesh;
      if (!mesh) continue;
      let dirty = false;
      batch.instances.forEach((inst, i) => {
        const start = this.anim.get(inst.key);
        if (start === undefined) return;
        mesh.setMatrixAt(i, this.animatedMatrix(inst, start));
        dirty = true;
      });
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [key, start] of this.anim) {
      if (this.time - start >= TILE_ANIM.duration) this.anim.delete(key);
    }
  }

  dispose(): void {
    // Textures are shared and cached (render/textures.ts): the materials don't own them.
    const materials = new Set<THREE.Material>();
    for (const b of this.batches.values()) {
      b.mesh?.dispose();
      for (const m of Array.isArray(b.material) ? b.material : [b.material]) materials.add(m);
      if (b.geometry !== this.blockGeometry) b.geometry.dispose();
    }
    for (const m of materials) m.dispose();
    this.blockGeometry.dispose();
    this.group.removeFromParent();
  }

  // --- internals -------------------------------------------------------------

  private addBatch(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    castShadow: boolean,
  ): void {
    this.batches.set(name, {
      name,
      geometry,
      material,
      castShadow,
      instances: [],
      colors: [],
      mesh: null,
    });
  }

  private createDecorBatches(): void {
    const glow = (color: number, emissive: number, tex?: TextureId) =>
      tex
        ? texturedMaterial(tex, color, { emissive })
        : new THREE.MeshLambertMaterial({ color, emissive });
    this.addBatch(
      'feature:vein',
      new THREE.DodecahedronGeometry(0.22).translate(0, 0.12, 0),
      glow(COLORS.boulder, 0x000000, 'stone'),
      true,
    );
    this.addBatch(
      'feature:nugget',
      new THREE.OctahedronGeometry(0.07),
      glow(COLORS.crown, 0x5a4000),
      false,
    );
    this.addBatch(
      'feature:altar',
      new THREE.BoxGeometry(0.5, 0.45, 0.4).translate(0, 0.225, 0),
      glow(0x3a3640, 0x000000, 'stone'),
      true,
    );
    this.addBatch(
      'feature:altarFire',
      new THREE.OctahedronGeometry(0.13),
      glow(0xff8a2a, 0xff5a00),
      false,
    );
    this.addBatch(
      'feature:column',
      new THREE.CylinderGeometry(0.1, 0.12, 0.8, 8).translate(0, 0.4, 0),
      glow(0xd8d2c0, 0x000000, 'stone'),
      true,
    );
    this.addBatch(
      'feature:columnBroken',
      new THREE.CylinderGeometry(0.1, 0.12, 0.35, 8).translate(0, 0.175, 0),
      glow(0xd8d2c0, 0x000000, 'stone'),
      true,
    );
    this.addBatch(
      'feature:chest',
      new THREE.BoxGeometry(0.32, 0.22, 0.22).translate(0, 0.11, 0),
      glow(0x8a5a2b, 0x2a1500, 'planks'),
      true,
    );
    this.addBatch(
      'feature:pole',
      new THREE.CylinderGeometry(0.025, 0.025, 0.8, 5).translate(0, 0.4, 0),
      glow(COLORS.treeTrunk, 0x000000, 'bark'),
      true,
    );
    this.addBatch(
      'feature:flag',
      new THREE.BoxGeometry(0.02, 0.18, 0.28).translate(0, 0, 0.14),
      glow(0xd23c3c, 0x300000),
      true,
    );
    this.addBatch(
      'feature:manaBasin',
      new THREE.TorusGeometry(0.26, 0.08, 6, 14)
        .rotateX(Math.PI / 2)
        .scale(1, 0.8, 1)
        .translate(0, 0.07, 0),
      glow(MANA_LOOK.rock, 0x000000, 'stone'),
      true,
    );
    this.addBatch(
      'feature:manaLiquid',
      new THREE.CylinderGeometry(0.25, 0.25, 0.05, 16).translate(0, 0.08, 0),
      glow(MANA_LOOK.liquid, MANA_LOOK.liquidGlow),
      false,
    );
    this.addBatch(
      'feature:manaDrop',
      new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1.35, 1),
      glow(MANA_LOOK.liquid, MANA_LOOK.liquidGlow),
      false,
    );
    const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
    this.addBatch(
      'tree:trunk',
      createTreeTrunkGeometry(),
      texturedMaterial('bark', COLORS.treeTrunk),
      true,
    );
    this.addBatch(
      'tree:leaves',
      createTreeLeavesGeometry(),
      swayingMaterial(texturedMaterial('leaves', 0xffffff)),
      true,
    );
    this.addBatch(
      'boulder',
      new THREE.DodecahedronGeometry(0.26).translate(0, 0.14, 0),
      texturedMaterial('stone', 0xffffff),
      true,
    );
    this.addBatch(
      'grave',
      new THREE.BoxGeometry(0.26, 0.38, 0.08).translate(0, 0.19, 0),
      texturedMaterial('stone', COLORS.grave),
      true,
    );
    this.addBatch('flowers:stem', createFlowerStemGeometry(), lambert(FLOWER_LOOK.stem), false);
    this.addBatch('flowers', createFlowerHeadGeometry(), lambert(0xffffff), false);
    this.addBatch(
      'flowers:heart',
      new THREE.SphereGeometry(0.018, 6, 4).translate(0, FLOWER_HEAD_Y + 0.012, 0),
      lambert(FLOWER_LOOK.heart),
      false,
    );
    // Ground details: grass tufts and pebbles (instance colour = biome colour).
    this.addBatch('tuft', createTuftGeometry(), lambert(0xffffff), false);
    this.addBatch(
      'pebble',
      new THREE.DodecahedronGeometry(0.045).scale(1, 0.55, 1).translate(0, 0.012, 0),
      lambert(0xffffff),
      false,
    );
    // Fortress decor (ROADMAP 3.13).
    this.addBatch(
      'lava',
      new THREE.BoxGeometry(0.94, 0.05, 0.94).translate(0, 0.01, 0),
      this.lavaMaterial,
      false,
    );
    this.addBatch(
      'lava:crust',
      new THREE.BoxGeometry(0.2, 0.06, 0.16).translate(0, 0.03, 0),
      texturedMaterial('stone', COLORS.lavaCrust),
      false,
    );
    this.addBatch(
      'rampart:wall',
      new THREE.BoxGeometry(0.92, 0.22, 0.06).translate(0, 0.11, 0.43),
      texturedMaterial('planks', COLORS.rampartWood),
      true,
    );
    this.addBatch(
      'rampart:stake',
      new THREE.ConeGeometry(0.04, 0.16, 4).translate(0, 0.3, 0.43),
      texturedMaterial('bark', COLORS.rampartWood),
      true,
    );
    this.addBatch(
      'orcForge',
      new THREE.BoxGeometry(0.5, 0.16, 0.5).translate(0, 0.08, 0),
      texturedMaterial('stone', COLORS.orcForge),
      true,
    );
    this.addBatch(
      'orcForge:glow',
      new THREE.BoxGeometry(0.3, 0.04, 0.3).translate(0, 0.17, 0),
      this.forgeGlowMaterial,
      false,
    );
    // Swamp decor (ROADMAP 3.13).
    this.addBatch(
      'bog',
      new THREE.BoxGeometry(0.92, 0.05, 0.92).translate(0, 0.01, 0),
      texturedMaterial('water', COLORS.bog, { emissive: 0x0a0f05 }),
      false,
    );
    this.addBatch(
      'bog:bubble',
      new THREE.SphereGeometry(0.05, 6, 4).translate(0, 0.04, 0),
      lambert(0x6a6a44),
      false,
    );
    this.addBatch(
      'islet',
      new THREE.CylinderGeometry(0.4, 0.46, 0.08, 8).translate(0, 0.04, 0),
      texturedMaterial('speckle', COLORS.islet),
      false,
    );
    this.addBatch(
      'mist',
      new THREE.SphereGeometry(0.45, 10, 6).scale(1, 0.35, 1).translate(0, 0.25, 0),
      new THREE.MeshLambertMaterial({
        color: COLORS.mist,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
      false,
    );
    this.addBatch(
      'reeds',
      new THREE.CylinderGeometry(0.015, 0.02, 0.4, 4).translate(0, 0.2, 0),
      lambert(COLORS.reeds),
      false,
    );
    this.addBatch(
      'reeds:tip',
      new THREE.CylinderGeometry(0.03, 0.03, 0.09, 5).translate(0, 0.38, 0),
      lambert(COLORS.reedTip),
      false,
    );
  }

  private rebuild(): void {
    for (const b of this.batches.values()) {
      b.instances = [];
      b.colors = [];
    }
    this.cellsByMesh.clear();
    const blockCells = new Map<CellKind, GridCell[]>();

    for (const c of this.cells) {
      const key = cellKey(c.x, c.z);
      const wx = this.space.toWorldX(c.x);
      const wz = this.space.toWorldZ(c.z);
      const top = this.space.topY(c.h);
      const block = this.batches.get(`block:${c.kind}`) as Batch;
      block.instances.push({
        key,
        base: new THREE.Matrix4().makeScale(1, top, 1).setPosition(wx, 0, wz),
      });
      const jitter = 1 + (hash(c.x, c.z) * 2 - 1) * COLORS.tintJitter;
      block.colors.push(new THREE.Color(kindColor(this.look, c.kind)).multiplyScalar(jitter));
      const list = blockCells.get(c.kind) ?? [];
      list.push(c);
      blockCells.set(c.kind, list);
      if (c.decor) this.addDecor(c.decor, c, key, wx, top, wz);
      if (c.feature) this.addFeature(c.feature, c, key, wx, top, wz);
      if (!c.decor && !c.feature) this.addGroundDetail(c, key, wx, top, wz);
    }

    for (const b of this.batches.values()) {
      if (b.mesh) {
        this.group.remove(b.mesh);
        b.mesh.dispose();
        b.mesh = null;
      }
      if (b.instances.length === 0) continue;
      const mesh = new THREE.InstancedMesh(b.geometry, b.material, b.instances.length);
      mesh.name = b.name;
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = true;
      b.instances.forEach((inst, i) => {
        const start = this.anim.get(inst.key);
        mesh.setMatrixAt(i, start === undefined ? inst.base : this.animatedMatrix(inst, start));
        const color = b.colors[i];
        if (color) mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      b.mesh = mesh;
      this.group.add(mesh);
      if (b.name.startsWith('block:')) {
        const kind = b.name.slice('block:'.length) as CellKind;
        this.cellsByMesh.set(mesh, blockCells.get(kind) ?? []);
      }
    }
  }

  private addDecor(
    decor: DecorId,
    c: GridCell,
    key: string,
    wx: number,
    top: number,
    wz: number,
  ): void {
    const { ox, oz, rot, scale } = decorPlacement(c.x, c.z);
    const place = (name: string, color?: THREE.Color, dx = 0, dz = 0, s = scale) => {
      const b = this.batches.get(name) as Batch;
      const m = new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(s, s, s));
      m.setPosition(wx + ox + dx, top, wz + oz + dz);
      b.instances.push({ key, base: m });
      b.colors.push(color ?? new THREE.Color(0xffffff));
    };
    const tint = (hex: number, salt: number) =>
      new THREE.Color(hex).multiplyScalar(0.85 + hash(c.x, c.z, salt) * 0.3);
    switch (decor) {
      case 'tree':
        place('tree:trunk');
        place('tree:leaves', treeLeafColor(c.x, c.z, this.look.treeLeaves));
        break;
      case 'boulder':
        place('boulder', tint(COLORS.boulder, 6));
        break;
      case 'grave':
        place('grave');
        break;
      case 'bog':
        // Centered and unrotated so the water covers the cell.
        this.placeRaw('bog', key, wx, top, wz);
        for (let i = 0; i < 2; i++) {
          place(
            'bog:bubble',
            undefined,
            (hash(c.x, c.z, 40 + i) - 0.5) * 0.5,
            (hash(c.x, c.z, 50 + i) - 0.5) * 0.5,
            1,
          );
        }
        break;
      case 'islet':
        this.placeRaw('islet', key, wx, top, wz);
        break;
      case 'lava':
        this.placeRaw('lava', key, wx, top, wz);
        for (let i = 0; i < 3; i++) {
          place(
            'lava:crust',
            undefined,
            (hash(c.x, c.z, 90 + i) - 0.5) * 0.6,
            (hash(c.x, c.z, 95 + i) - 0.5) * 0.6,
            1,
          );
        }
        break;
      case 'rampart':
        // A low palisade on the 4 edges of the cell: the tower stands inside.
        for (let side = 0; side < 4; side++) {
          this.placeRaw('rampart:wall', key, wx, top, wz, (side * Math.PI) / 2);
          for (const dx of [-0.32, 0, 0.32]) {
            this.placeRaw('rampart:stake', key, wx, top, wz, (side * Math.PI) / 2, dx);
          }
        }
        break;
      case 'orcForge':
        this.placeRaw('orcForge', key, wx, top, wz);
        this.placeRaw('orcForge:glow', key, wx, top, wz);
        break;
      case 'mist':
        place('mist', undefined, 0, 0, 1.2);
        break;
      case 'reeds':
        for (let i = 0; i < 5; i++) {
          const dx = (hash(c.x, c.z, 60 + i) - 0.5) * 0.6;
          const dz = (hash(c.x, c.z, 70 + i) - 0.5) * 0.6;
          const s = 0.8 + hash(c.x, c.z, 80 + i) * 0.5;
          place('reeds', undefined, dx, dz, s);
          place('reeds:tip', undefined, dx, dz, s);
        }
        break;
      case 'flowers':
        for (let i = 0; i < FLOWER_LOOK.count; i++) {
          const pickIndex = Math.floor(hash(c.x, c.z, 10 + i) * COLORS.flowerColors.length);
          const dx = (hash(c.x, c.z, 20 + i) - 0.5) * 0.62;
          const dz = (hash(c.x, c.z, 30 + i) - 0.5) * 0.62;
          const s = 0.8 + hash(c.x, c.z, 40 + i) * 0.45;
          place('flowers:stem', undefined, dx, dz, s);
          place('flowers', new THREE.Color(COLORS.flowerColors[pickIndex] ?? 0xffffff), dx, dz, s);
          place('flowers:heart', undefined, dx, dz, s);
        }
        break;
    }
  }

  /**
   * Cheap ground details on some empty cells, deterministic per cell: grass tufts near the
   * edges of grass cells (away from where towers stand), a few pebbles on paths and rocks.
   */
  private addGroundDetail(c: GridCell, key: string, wx: number, top: number, wz: number): void {
    const put = (
      name: string,
      dx: number,
      dz: number,
      rot: number,
      s: number,
      color: THREE.Color,
    ) => {
      const b = this.batches.get(name) as Batch;
      const m = new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(s, s, s));
      m.setPosition(wx + dx, top, wz + dz);
      b.instances.push({ key, base: m });
      b.colors.push(color);
    };
    const g = GROUND_DETAIL;
    if (c.kind === 'grass' && hash(c.x, c.z, 100) < g.tuftChance) {
      const n = 1 + Math.floor(hash(c.x, c.z, 101) * g.tuftMax);
      for (let i = 0; i < n; i++) {
        const a = (hash(c.x, c.z, 102 + i) + i / n) * Math.PI * 2;
        const shade = g.tuftShade * (0.9 + hash(c.x, c.z, 106 + i) * 0.2);
        put(
          'tuft',
          Math.cos(a) * g.tuftRadius,
          Math.sin(a) * g.tuftRadius,
          hash(c.x, c.z, 110 + i) * Math.PI * 2,
          0.8 + hash(c.x, c.z, 114 + i) * 0.5,
          new THREE.Color(this.look.grass).multiplyScalar(shade),
        );
      }
    } else if ((c.kind === 'path' || c.kind === 'rock') && hash(c.x, c.z, 120) < g.pebbleChance) {
      const n = 1 + Math.floor(hash(c.x, c.z, 121) * g.pebbleMax);
      const base = new THREE.Color(kindColor(this.look, c.kind))
        .lerp(new THREE.Color(this.look.rock), g.pebbleRockMix)
        .multiplyScalar(g.pebbleShade);
      for (let i = 0; i < n; i++) {
        put(
          'pebble',
          (hash(c.x, c.z, 122 + i) - 0.5) * g.pebbleSpread,
          (hash(c.x, c.z, 126 + i) - 0.5) * g.pebbleSpread,
          hash(c.x, c.z, 130 + i) * Math.PI * 2,
          0.7 + hash(c.x, c.z, 134 + i) * 0.6,
          base.clone().multiplyScalar(0.9 + hash(c.x, c.z, 138 + i) * 0.2),
        );
      }
    }
  }

  /** One decor instance centered on the cell, without the random offset / rotation. */
  private placeRaw(
    name: string,
    key: string,
    wx: number,
    top: number,
    wz: number,
    rotY = 0,
    localX = 0,
  ): void {
    const b = this.batches.get(name) as Batch;
    // Rotated around the cell centre, then shifted sideways along the rotated X axis.
    const m = new THREE.Matrix4().makeRotationY(rotY);
    m.setPosition(wx + Math.cos(rotY) * localX, top, wz - Math.sin(rotY) * localX);
    b.instances.push({ key, base: m });
    b.colors.push(new THREE.Color(0xffffff));
  }

  /** Special features of rare tiles, built from primitives (instanced like the decor). */
  private addFeature(
    feature: FeatureId,
    c: GridCell,
    key: string,
    wx: number,
    top: number,
    wz: number,
  ): void {
    const put = (name: string, dx = 0, dy = 0, dz = 0, rotY = 0, color?: THREE.Color) => {
      const b = this.batches.get(name) as Batch;
      const m = new THREE.Matrix4().makeRotationY(rotY);
      m.setPosition(wx + dx, top + dy, wz + dz);
      b.instances.push({ key, base: m });
      b.colors.push(color ?? new THREE.Color(0xffffff));
    };
    switch (feature) {
      case 'goldVein':
        put('feature:vein', 0, 0, 0, hash(c.x, c.z, 7) * 3);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + hash(c.x, c.z, 8 + i);
          put('feature:nugget', Math.cos(a) * 0.22, 0.04, Math.sin(a) * 0.22, a);
        }
        break;
      case 'forgeAltar':
        put('feature:altar');
        put('feature:altarFire', 0, 0.5, 0, Math.PI / 4);
        break;
      case 'ruins':
        put('feature:column', -0.25, 0, -0.2);
        put('feature:columnBroken', 0.25, 0, -0.25);
        put('feature:chest', 0.05, 0, 0.18, 0.3);
        break;
      case 'promontory':
        put('feature:pole', 0.3, 0, 0.3);
        put('feature:flag', 0.3, 0.55, 0.3);
        break;
      case 'manaSource':
        put('feature:manaBasin', 0, 0, 0, hash(c.x, c.z, 7) * 3);
        put('feature:manaLiquid', 0, 0, 0);
        for (const [i, drop] of MANA_LOOK.drops.entries()) {
          const a = drop.angle + hash(c.x, c.z, 11 + i) * 0.4;
          put('feature:manaDrop', Math.cos(a) * drop.dist, drop.y, Math.sin(a) * drop.dist);
        }
        break;
    }
  }

  /** Resting matrix shifted down according to the rising animation. */
  private animatedMatrix(inst: Instance, start: number): THREE.Matrix4 {
    const t = THREE.MathUtils.clamp((this.time - start) / TILE_ANIM.duration, 0, 1);
    const offset = -(1 - easeOutBack(t)) * TILE_ANIM.depth;
    this.tmp.copy(inst.base);
    this.tmp.elements[13] = (inst.base.elements[13] ?? 0) + offset;
    return this.tmp;
  }
}
