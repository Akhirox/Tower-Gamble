import * as THREE from 'three';
import { isStarred, type Tower } from '../core/towers';
import { COLORS, ENTITY_VIEW } from '../data/render';
import { TOWER_LOOK } from '../data/towerLook';
import { TOWERS, type TowerId } from '../data/towers';
import type { GridSpace } from './coords';

const C = TOWER_LOOK.colors;
const HEIGHT = TOWER_LOOK.heights;
const ANIM = TOWER_LOOK.anim;
const PI = Math.PI;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Geometries and materials shared by every tower of one owner (the live towers, or the ghost).
 * Disposed all at once with the owner.
 */
export class TowerKit {
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly mats = new Map<string, THREE.MeshLambertMaterial>();
  private readonly starredMats = new Map<THREE.Material, THREE.MeshLambertMaterial>();

  /** `ghost`: materials are semi-transparent (placement preview). */
  constructor(private readonly ghost = false) {}

  private geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      g = make();
      this.geos.set(key, g);
    }
    return g;
  }

  box(w: number, h: number, d: number): THREE.BufferGeometry {
    return this.geo(`box${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
  }

  cyl(rTop: number, rBottom: number, h: number, seg: number): THREE.BufferGeometry {
    return this.geo(
      `cyl${rTop}:${rBottom}:${h}:${seg}`,
      () => new THREE.CylinderGeometry(rTop, rBottom, h, seg),
    );
  }

  cone(r: number, h: number, seg: number): THREE.BufferGeometry {
    return this.geo(`cone${r}:${h}:${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  }

  sphere(r: number, w: number, h: number): THREE.BufferGeometry {
    return this.geo(`sph${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
  }

  octa(r: number): THREE.BufferGeometry {
    return this.geo(`oct${r}`, () => new THREE.OctahedronGeometry(r));
  }

  torus(r: number, tube: number, radial: number, tubular: number): THREE.BufferGeometry {
    return this.geo(
      `tor${r}:${tube}:${radial}:${tubular}`,
      () => new THREE.TorusGeometry(r, tube, radial, tubular),
    );
  }

  /** Flat-shaded solid colour material (faceted low-poly look). */
  mat(color: number, emissive = 0x000000): THREE.MeshLambertMaterial {
    const key = `${color}:${emissive}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });
      if (this.ghost) {
        m.transparent = true;
        m.opacity = ENTITY_VIEW.ghostOpacity;
        m.depthWrite = false;
      }
      this.mats.set(key, m);
    }
    return m;
  }

  /** Warm golden variant of a material, for "Forgée ★" towers. */
  starred(source: THREE.Material): THREE.Material {
    if (!(source instanceof THREE.MeshLambertMaterial)) return source;
    let m = this.starredMats.get(source);
    if (!m) {
      m = new THREE.MeshLambertMaterial({
        color: source.color,
        emissive: source.emissive.clone().add(new THREE.Color(C.starTint)),
        flatShading: true,
      });
      this.starredMats.set(source, m);
    }
    return m;
  }

  /** Every base material (the ghost tints them green / red). */
  materials(): Iterable<THREE.MeshLambertMaterial> {
    return this.mats.values();
  }

  dispose(): void {
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.mats.values()) m.dispose();
    for (const m of this.starredMats.values()) m.dispose();
    this.geos.clear();
    this.mats.clear();
    this.starredMats.clear();
  }
}

/** A part shown once its upgrade path reaches `level`. */
interface UpgradePart {
  readonly path: 0 | 1;
  readonly level: number;
  readonly object: THREE.Object3D;
}

export interface TowerMesh {
  readonly root: THREE.Group;
  /** Part that turns toward the target. */
  readonly head: THREE.Group;
  /** Part pushed back along its local -Z on each shot. */
  readonly recoil?: THREE.Object3D | undefined;
  readonly recoilDistance: number;
  /** Loaded bolt, hidden right after a shot. */
  readonly ammo?: THREE.Object3D | undefined;
  /** Upgrade pips: [path A pips, path B pips]. */
  readonly pips: [THREE.Mesh[], THREE.Mesh[]];
  /** Extra parts revealed by the upgrade levels. */
  readonly upgrades: readonly UpgradePart[];
  /** Optional glowing part animated over time (wizard orb). */
  readonly orb?: THREE.Mesh | undefined;
  /** Groups spinning around Y (floating crystals). */
  readonly spinners: readonly THREE.Object3D[];
  /** Banner cloths swaying around their pole. */
  readonly flags: readonly THREE.Object3D[];
  /** Flickering flames. */
  readonly flames: readonly THREE.Object3D[];
  /** Bubbles rising and popping in a loop (poison cauldron). */
  readonly bubbles: readonly THREE.Object3D[];
  /** Golden star shown once the tower is "Forgée ★". */
  star?: THREE.Mesh;
  /** Recoil amount, 1 right after a shot and decaying to 0. */
  kick: number;
  lastCooldown: number;
}

/** Collects the parts of one tower while it is being built. */
class Build {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  readonly upgrades: UpgradePart[] = [];
  readonly spinners: THREE.Object3D[] = [];
  readonly flags: THREE.Object3D[] = [];
  readonly flames: THREE.Object3D[] = [];
  readonly bubbles: THREE.Object3D[] = [];
  pips: [THREE.Mesh[], THREE.Mesh[]] = [[], []];

  constructor(readonly kit: TowerKit) {
    this.root.add(this.head);
  }

  mesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  /** Octagonal prism centred on the Y axis, flat faces toward ±X / ±Z. */
  oct(
    parent: THREE.Object3D,
    rTop: number,
    rBottom: number,
    h: number,
    y: number,
    mat: THREE.Material,
  ): THREE.Mesh {
    const m = this.mesh(parent, this.kit.cyl(rTop, rBottom, h, 8), mat, 0, y, 0);
    m.rotation.y = PI / 8;
    return m;
  }

  /** Mesh placed `dist` from the axis in direction `angle` (0 = +Z), facing outward. */
  onFace(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    angle: number,
    dist: number,
    y: number,
  ): THREE.Mesh {
    const m = this.mesh(parent, geo, mat, Math.sin(angle) * dist, y, Math.cos(angle) * dist);
    m.rotation.order = 'YXZ';
    m.rotation.y = angle;
    return m;
  }

  /** Square beam stretched between two points. */
  beam(
    parent: THREE.Object3D,
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    thickness: number,
    mat: THREE.Material,
  ): THREE.Mesh {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const len = dir.length();
    const m = this.mesh(
      parent,
      this.kit.box(thickness, thickness, 1),
      mat,
      from.x + dir.x / 2,
      from.y + dir.y / 2,
      from.z + dir.z / 2,
    );
    m.scale.z = len;
    m.quaternion.setFromUnitVectors(Z_AXIS, dir.normalize());
    return m;
  }

  /** Hidden group revealed when `path` reaches `level`. */
  part(path: 0 | 1, level: number, parent: THREE.Object3D = this.root): THREE.Group {
    const g = new THREE.Group();
    g.visible = false;
    parent.add(g);
    this.upgrades.push({ path, level, object: g });
    return g;
  }

  /** Banner on a pole standing at (x, baseY, z); the cloth points toward `yaw`. */
  poleBanner(
    parent: THREE.Object3D,
    x: number,
    baseY: number,
    z: number,
    height: number,
    color: number,
    yaw: number,
  ): void {
    const k = this.kit;
    this.mesh(parent, k.cyl(0.016, 0.02, height, 6), k.mat(C.woodDark), x, baseY + height / 2, z);
    this.mesh(parent, k.sphere(0.03, 6, 4), k.mat(C.gold), x, baseY + height + 0.02, z);
    const flag = new THREE.Group();
    flag.position.set(x, baseY + height - 0.03, z);
    flag.rotation.y = yaw;
    flag.userData.baseYaw = yaw;
    parent.add(flag);
    const cloth = k.mat(color);
    this.mesh(flag, k.box(0.2, 0.14, 0.012), cloth, 0.11, -0.07, 0);
    // Swallowtail: two short tongues past the cloth end.
    this.mesh(flag, k.box(0.06, 0.04, 0.012), cloth, 0.24, -0.02, 0);
    this.mesh(flag, k.box(0.06, 0.04, 0.012), cloth, 0.24, -0.12, 0);
    this.flags.push(flag);
  }

  /** Banner hanging flat against a wall face at `angle`, centred at height y. */
  wallBanner(parent: THREE.Object3D, angle: number, dist: number, y: number, color: number): void {
    const k = this.kit;
    const g = new THREE.Group();
    g.position.set(Math.sin(angle) * dist, y, Math.cos(angle) * dist);
    g.rotation.y = angle;
    parent.add(g);
    const cloth = k.mat(color);
    this.mesh(g, k.box(0.13, 0.24, 0.012), cloth, 0, 0, 0);
    this.mesh(g, k.box(0.05, 0.05, 0.012), cloth, -0.04, -0.14, 0);
    this.mesh(g, k.box(0.05, 0.05, 0.012), cloth, 0.04, -0.14, 0);
    this.mesh(g, k.box(0.05, 0.05, 0.016), k.mat(C.gold), 0, 0.02, 0).rotation.z = PI / 4;
    const rod = this.mesh(g, k.cyl(0.012, 0.012, 0.18, 6), k.mat(C.gold), 0, 0.125, 0);
    rod.rotation.z = PI / 2;
  }

  /** Three pips per path: path A on the front (+Z), path B on the back. */
  addPips(y: number, dist: number): void {
    const k = this.kit;
    const a = k.mat(C.pathA, C.pathAEmissive);
    const b = k.mat(C.pathB, C.pathBEmissive);
    const geo = k.box(0.06, 0.06, 0.06);
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 0.11;
      const pa = this.mesh(this.root, geo, a, off, y, dist);
      const pb = this.mesh(this.root, geo, b, off, y, -dist);
      pa.rotation.z = PI / 4;
      pb.rotation.z = PI / 4;
      pa.visible = false;
      pb.visible = false;
      this.pips[0].push(pa);
      this.pips[1].push(pb);
    }
  }

  finish(extra: {
    recoil?: THREE.Object3D;
    recoilDistance?: number;
    ammo?: THREE.Object3D;
    orb?: THREE.Mesh;
  }): TowerMesh {
    return {
      root: this.root,
      head: this.head,
      recoil: extra.recoil,
      recoilDistance: extra.recoilDistance ?? 0,
      ammo: extra.ammo,
      pips: this.pips,
      upgrades: this.upgrades,
      orb: extra.orb,
      spinners: this.spinners,
      flags: this.flags,
      flames: this.flames,
      bubbles: this.bubbles,
      kick: 0,
      lastCooldown: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Crossbow: tapered stone tower, plank platform with railing, swivelling crossbow.
// ---------------------------------------------------------------------------

function crossbowMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root, head } = b;
  const stone = kit.mat(C.stone);
  const stoneDark = kit.mat(C.stoneDark);
  const wood = kit.mat(C.wood);
  const woodDark = kit.mat(C.woodDark);
  const woodLight = kit.mat(C.woodLight);
  const bowWood = kit.mat(C.crossbow);
  const iron = kit.mat(C.iron);
  const string = kit.mat(C.bowString);
  const slit = kit.mat(C.bore);

  // Plinth, tapered shaft (0.12 → 0.64) and two darker stone courses.
  b.oct(root, 0.4, 0.43, 0.12, 0.06, stoneDark);
  b.oct(root, 0.3, 0.36, 0.52, 0.38, stone);
  b.oct(root, 0.35, 0.355, 0.04, 0.26, stoneDark);
  b.oct(root, 0.325, 0.33, 0.04, 0.5, stoneDark);
  // Arrow slits on the four sides.
  for (let i = 0; i < 4; i++) {
    b.onFace(root, kit.box(0.045, 0.15, 0.03), slit, (i * PI) / 2, 0.3, 0.38);
  }

  // Platform: two joists, five planks, four diagonal braces.
  for (const z of [-0.2, 0.2]) b.mesh(root, kit.box(0.8, 0.05, 0.06), woodDark, 0, 0.615, z);
  for (let i = 0; i < 5; i++) {
    b.mesh(root, kit.box(0.78, 0.05, 0.145), i % 2 ? woodLight : wood, 0, 0.665, -0.31 + i * 0.155);
  }
  const diag = Math.SQRT1_2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.beam(
        root,
        [sx * 0.29 * diag, 0.44, sz * 0.29 * diag],
        [sx * 0.5 * diag, 0.63, sz * 0.5 * diag],
        0.045,
        woodDark,
      );
      // Railing posts.
      b.mesh(root, kit.box(0.05, 0.16, 0.05), woodDark, sx * 0.35, 0.77, sz * 0.35);
    }
    // Railings.
    b.mesh(root, kit.box(0.7, 0.035, 0.035), wood, 0, 0.8, sx * 0.35);
    b.mesh(root, kit.box(0.035, 0.035, 0.7), wood, sx * 0.35, 0.8, 0);
  }
  b.addPips(0.06, 0.405);

  // Head: swivel post and the crossbow itself (in `bow`, which recoils).
  head.position.y = HEIGHT.crossbowHead;
  b.mesh(head, kit.cyl(0.045, 0.06, 0.21, 8), woodDark, 0, -0.105, 0);
  b.mesh(head, kit.cyl(0.075, 0.075, 0.03, 8), iron, 0, -0.035, 0);
  const bow = new THREE.Group();
  head.add(bow);
  b.mesh(bow, kit.box(0.08, 0.07, 0.56), bowWood, 0, 0, -0.03);
  b.mesh(bow, kit.box(0.11, 0.12, 0.13), bowWood, 0, -0.025, -0.29);
  b.mesh(bow, kit.box(0.03, 0.012, 0.4), iron, 0, 0.041, 0.05);
  b.mesh(bow, kit.box(0.1, 0.08, 0.07), iron, 0, 0, 0.22);
  b.mesh(bow, kit.box(0.05, 0.03, 0.04), iron, 0, 0.035, -0.02);
  const limbAngle = 0.25;
  const tips: [number, number, number][] = [];
  for (const s of [-1, 1]) {
    const limb = b.mesh(
      bow,
      kit.box(0.3, 0.045, 0.04),
      bowWood,
      s * 0.15 * Math.cos(limbAngle),
      0,
      0.22 - 0.15 * Math.sin(limbAngle),
    );
    limb.rotation.y = s * limbAngle;
    const tip: [number, number, number] = [
      s * 0.3 * Math.cos(limbAngle),
      0,
      0.22 - 0.3 * Math.sin(limbAngle),
    ];
    tips.push(tip);
    b.beam(bow, tip, [0, 0.02, -0.02], 0.012, string);
  }
  // Crank wheel and handle on the right side.
  const crank = (side: number) => {
    b.mesh(bow, kit.cyl(0.055, 0.055, 0.025, 8), iron, side * 0.065, -0.01, -0.2).rotation.z =
      PI / 2;
    b.mesh(bow, kit.box(0.02, 0.09, 0.02), iron, side * 0.085, 0.02, -0.2);
  };
  crank(1);
  // Loaded bolt.
  const ammo = new THREE.Group();
  ammo.position.y = 0.055;
  bow.add(ammo);
  b.mesh(ammo, kit.box(0.022, 0.022, 0.36), woodLight, 0, 0, 0.1);
  b.mesh(ammo, kit.cone(0.024, 0.06, 6), iron, 0, 0, 0.31).rotation.x = PI / 2;
  b.mesh(ammo, kit.box(0.06, 0.006, 0.05), string, 0, 0, -0.06);

  // Path A "Carreaux lourds": steel limb caps, iron-banded shaft, red banner and shield.
  const a1 = b.part(0, 1, bow);
  for (const tip of tips) b.mesh(a1, kit.box(0.06, 0.06, 0.055), iron, ...tip);
  b.mesh(a1, kit.box(0.12, 0.03, 0.09), iron, 0, 0.05, 0.22);
  const a2 = b.part(0, 2);
  b.oct(a2, 0.37, 0.375, 0.05, 0.16, iron);
  b.oct(a2, 0.315, 0.32, 0.05, 0.58, iron);
  for (let i = 0; i < 8; i++) {
    b.onFace(a2, kit.box(0.03, 0.03, 0.03), kit.mat(C.ironDark), (i * PI) / 4, 0.345, 0.16);
  }
  const a3 = b.part(0, 3);
  b.poleBanner(a3, -0.35, 0.69, -0.35, 0.55, C.pathA, 0);
  b.mesh(a3, kit.box(0.15, 0.14, 0.02), kit.mat(C.pathA), 0, 0.79, 0.375);
  b.mesh(a3, kit.sphere(0.03, 6, 4), iron, 0, 0.79, 0.39);

  // Path B "Tir en rafale": bolt crate, magazine + second crank, twin side crossbows.
  const b1 = b.part(1, 1);
  b.mesh(b1, kit.box(0.12, 0.1, 0.12), woodDark, 0.29, 0.74, -0.29);
  b.mesh(b1, kit.box(0.13, 0.02, 0.13), iron, 0.29, 0.775, -0.29);
  for (const [dx, dz] of [
    [0, 0],
    [0.035, 0],
    [0, 0.035],
    [0.035, 0.035],
  ] as const) {
    // Bolts lean outward so the swinging crossbow butt clears them.
    b.mesh(b1, kit.box(0.015, 0.1, 0.015), woodLight, 0.28 + dx, 0.79, -0.28 - dz);
    b.mesh(b1, kit.box(0.035, 0.025, 0.006), string, 0.28 + dx, 0.835, -0.28 - dz);
  }
  const b2 = b.part(1, 2, bow);
  b.mesh(b2, kit.box(0.07, 0.07, 0.15), woodDark, 0, 0.085, -0.1);
  b.mesh(b2, kit.box(0.075, 0.015, 0.155), iron, 0, 0.12, -0.1);
  const b2crank = b.part(1, 2, bow);
  b.mesh(b2crank, kit.cyl(0.055, 0.055, 0.025, 8), iron, -0.065, -0.01, -0.2).rotation.z = PI / 2;
  b.mesh(b2crank, kit.box(0.02, 0.09, 0.02), iron, -0.085, 0.02, -0.2);
  const b3 = b.part(1, 3, bow);
  for (const s of [-1, 1]) {
    const mini = new THREE.Group();
    mini.position.set(s * 0.14, -0.035, 0.02);
    mini.rotation.y = s * 0.35;
    b3.add(mini);
    b.mesh(mini, kit.box(0.05, 0.04, 0.3), bowWood, 0, 0, 0);
    b.mesh(mini, kit.box(0.26, 0.03, 0.03), bowWood, 0, 0, 0.12);
    b.mesh(mini, kit.box(0.24, 0.008, 0.008), string, 0, 0, 0.09);
  }
  const b3flag = b.part(1, 3);
  b.poleBanner(b3flag, 0.35, 0.69, 0.35, 0.55, C.pathB, PI);

  return b.finish({ recoil: bow, recoilDistance: ANIM.crossbowRecoil, ammo });
}

// ---------------------------------------------------------------------------
// Cannon: squat tapered stone fort with merlons, turntable and a wheeled cannon.
// ---------------------------------------------------------------------------

function cannonMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root, head } = b;
  const stone = kit.mat(C.stone);
  const stoneDark = kit.mat(C.stoneDark);
  const stoneLight = kit.mat(C.stoneLight);
  const wood = kit.mat(C.wood);
  const woodDark = kit.mat(C.woodDark);
  const iron = kit.mat(C.iron);
  const barrelIron = kit.mat(C.ironDark);
  const bore = kit.mat(C.bore);
  const ember = kit.mat(C.ember, C.emberEmissive);

  // Plinth and walls: a square frustum (4-sided cylinder turned 45°), 0.08 → 0.42.
  b.mesh(root, kit.box(0.86, 0.08, 0.86), stoneDark, 0, 0.04, 0);
  b.mesh(root, kit.cyl(0.509, 0.566, 0.34, 4), stone, 0, 0.25, 0).rotation.y = PI / 4;
  b.mesh(root, kit.box(0.79, 0.035, 0.79), stoneDark, 0, 0.33, 0);
  // Corner quoins, alternating.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.mesh(root, kit.box(0.11, 0.08, 0.09), stoneLight, sx * 0.36, 0.14, sz * 0.365);
      b.mesh(root, kit.box(0.09, 0.08, 0.11), stoneLight, sx * 0.355, 0.34, sz * 0.35);
    }
  }
  // Iron-strapped door on the front.
  b.mesh(root, kit.box(0.15, 0.15, 0.03), woodDark, 0, 0.155, 0.39);
  b.mesh(root, kit.cyl(0.075, 0.075, 0.03, 8), woodDark, 0, 0.23, 0.385).rotation.x = PI / 2;
  for (const y of [0.12, 0.19]) b.mesh(root, kit.box(0.16, 0.015, 0.035), iron, 0, y, 0.393);
  // Ledge, merlons (4 corners + 4 middles), turntable.
  b.mesh(root, kit.box(0.82, 0.05, 0.82), stoneDark, 0, 0.445, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.mesh(root, kit.box(0.12, 0.13, 0.12), stone, sx * 0.35, 0.535, sz * 0.35);
    }
  }
  for (let i = 0; i < 4; i++)
    b.onFace(root, kit.box(0.14, 0.13, 0.08), stone, (i * PI) / 2, 0.37, 0.535);
  b.mesh(root, kit.cyl(0.27, 0.28, 0.05, 12), wood, 0, 0.495, 0);
  b.mesh(root, kit.cyl(0.285, 0.285, 0.02, 12), iron, 0, 0.5, 0);
  b.addPips(0.04, 0.435);

  // Head: carriage with wheels; the barrel tilts up and slides back on recoil.
  head.position.y = HEIGHT.cannonHead;
  for (const s of [-1, 1]) {
    b.mesh(head, kit.box(0.05, 0.16, 0.36), wood, s * 0.12, -0.065, -0.02);
    const wheel = (z: number, y: number, r: number) => {
      b.mesh(head, kit.cyl(r, r, 0.04, 10), woodDark, s * 0.17, y, z).rotation.z = PI / 2;
      b.mesh(head, kit.cyl(0.03, 0.03, 0.06, 6), iron, s * 0.17, y, z).rotation.z = PI / 2;
    };
    wheel(0.08, -0.055, 0.085);
    wheel(-0.15, -0.08, 0.06);
  }
  b.mesh(head, kit.box(0.2, 0.04, 0.3), woodDark, 0, -0.12, -0.02);
  b.mesh(head, kit.cyl(0.02, 0.02, 0.38, 6), iron, 0, -0.055, 0.08).rotation.z = PI / 2;
  const elevation = new THREE.Group();
  elevation.position.set(0, 0.02, 0);
  elevation.rotation.x = -0.25;
  head.add(elevation);
  b.mesh(elevation, kit.cyl(0.03, 0.03, 0.3, 6), iron, 0, 0, 0).rotation.z = PI / 2;
  const slide = new THREE.Group();
  elevation.add(slide);
  const alongZ = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number, parent = slide) => {
    b.mesh(parent, geo, mat, 0, 0, z).rotation.x = PI / 2;
  };
  alongZ(kit.cyl(0.085, 0.11, 0.56, 12), barrelIron, 0.12);
  b.mesh(slide, kit.sphere(0.1, 12, 8), barrelIron, 0, 0, -0.16);
  b.mesh(slide, kit.sphere(0.04, 8, 6), barrelIron, 0, 0, -0.27);
  alongZ(kit.cyl(0.12, 0.12, 0.035, 12), iron, -0.08);
  alongZ(kit.cyl(0.108, 0.108, 0.035, 12), iron, 0.1);
  alongZ(kit.cyl(0.1, 0.095, 0.07, 12), barrelIron, 0.39);
  alongZ(kit.cyl(0.055, 0.055, 0.01, 10), bore, 0.426);

  // Path A "Mortier": longer barrel, corner buttresses, red banner and iron spikes.
  const a1 = b.part(0, 1, slide);
  alongZ(kit.cyl(0.09, 0.092, 0.12, 12), barrelIron, 0.47, a1);
  alongZ(kit.cyl(0.106, 0.106, 0.03, 12), iron, 0.52, a1);
  alongZ(kit.cyl(0.055, 0.055, 0.01, 10), bore, 0.536, a1);
  const a2 = b.part(0, 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const m = b.mesh(a2, kit.cyl(0.06, 0.1, 0.38, 4), stoneLight, sx * 0.39, 0.27, sz * 0.39);
      m.rotation.y = PI / 4;
    }
  }
  const a3 = b.part(0, 3);
  b.poleBanner(a3, -0.35, 0.6, -0.35, 0.5, C.pathA, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    b.mesh(a3, kit.cone(0.03, 0.09, 6), iron, Math.sin(a) * 0.37, 0.645, Math.cos(a) * 0.37);
  }

  // Path B "Boulets incendiaires": pitch bucket, braziers, blue banner.
  const b1 = b.part(1, 1, head);
  b.mesh(b1, kit.cyl(0.06, 0.05, 0.08, 8), woodDark, 0, -0.1, -0.24);
  b.mesh(b1, kit.cyl(0.062, 0.062, 0.015, 8), iron, 0, -0.08, -0.24);
  b.mesh(b1, kit.cyl(0.054, 0.054, 0.01, 8), kit.mat(C.pitch), 0, -0.058, -0.24);
  const brazier = (parent: THREE.Object3D, x: number, z: number) => {
    b.mesh(parent, kit.cyl(0.07, 0.04, 0.05, 8), iron, x, 0.625, z);
    b.mesh(parent, kit.sphere(0.05, 6, 4), ember, x, 0.65, z);
    const flame = b.mesh(parent, kit.cone(0.045, 0.12, 6), ember, x, 0.71, z);
    b.flames.push(flame);
  };
  brazier(b.part(1, 2), 0.35, 0.35);
  const b3 = b.part(1, 3);
  brazier(b3, -0.35, 0.35);
  b.poleBanner(b3, 0.35, 0.6, -0.35, 0.5, C.pathB, PI);

  return b.finish({ recoil: slide, recoilDistance: ANIM.cannonRecoil });
}

// ---------------------------------------------------------------------------
// Wizard: slender purple tower, corbelled balcony, upper room, pointed roof, floating orb.
// ---------------------------------------------------------------------------

function wizardMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root, head } = b;
  const stone = kit.mat(C.wizardStone);
  const stoneDark = kit.mat(C.wizardStoneDark);
  const stoneLight = kit.mat(C.wizardStoneLight);
  const roof = kit.mat(C.wizardRoof);
  const gold = kit.mat(C.gold);
  const glow = kit.mat(C.windowGlow, C.windowEmissive);
  const crystal = kit.mat(C.crystal, C.crystalEmissive);

  // Plinth, tapered shaft (0.1 → 0.9) and stone courses.
  b.oct(root, 0.37, 0.41, 0.1, 0.05, stoneDark);
  b.oct(root, 0.24, 0.31, 0.8, 0.5, stone);
  b.oct(root, 0.296, 0.298, 0.035, 0.38, stoneDark);
  b.oct(root, 0.272, 0.274, 0.035, 0.66, stoneDark);
  // Door (front) and glowing windows with sills (right, back, left).
  b.mesh(root, kit.box(0.12, 0.18, 0.03), kit.mat(C.woodDark), 0, 0.19, 0.282);
  b.mesh(root, kit.cyl(0.06, 0.06, 0.03, 8), kit.mat(C.woodDark), 0, 0.28, 0.28).rotation.x =
    PI / 2;
  for (const [angle, y, dist] of [
    [PI / 2, 0.52, 0.252],
    [PI, 0.45, 0.258],
    [-PI / 2, 0.8, 0.23],
  ] as const) {
    b.onFace(root, kit.box(0.055, 0.11, 0.03), glow, angle, dist, y);
    b.onFace(root, kit.cyl(0.0275, 0.0275, 0.03, 6), glow, angle, dist, y + 0.055).rotation.x =
      PI / 2;
    b.onFace(root, kit.box(0.09, 0.02, 0.05), stoneLight, angle, dist + 0.005, y - 0.065);
  }
  // Corbelled balcony with small merlons, upper room with windows, roof.
  b.oct(root, 0.31, 0.245, 0.07, 0.935, stoneDark);
  b.oct(root, 0.33, 0.33, 0.03, 0.985, stone);
  for (let i = 0; i < 8; i++) {
    b.onFace(root, kit.box(0.08, 0.06, 0.05), stone, (i * PI) / 4, 0.29, 1.03);
  }
  b.oct(root, 0.22, 0.22, 0.12, 1.06, stoneLight);
  for (let i = 0; i < 4; i++) {
    b.onFace(root, kit.box(0.04, 0.06, 0.02), glow, (i * PI) / 2 + PI / 4, 0.2, 1.06);
  }
  b.oct(root, 0.375, 0.375, 0.025, 1.105, gold);
  const cone = b.mesh(root, kit.cone(0.37, 0.36, 8), roof, 0, 1.28, 0);
  cone.rotation.y = PI / 8;
  b.mesh(root, kit.sphere(0.025, 6, 4), gold, 0, 1.465, 0);
  b.addPips(0.05, 0.37);

  // Head: the floating orb (bobbing is animated in sync).
  head.position.y = HEIGHT.wizardOrb;
  const orb = b.mesh(head, kit.octa(0.12), kit.mat(C.wizardOrb, C.wizardOrbEmissive), 0, 0, 0);

  // Path A "Tempête": copper coils, orbiting storm crystals, red banner and lightning rods.
  const a1 = b.part(0, 1);
  for (const [y, r] of [
    [0.24, 0.31],
    [0.54, 0.29],
  ] as const) {
    b.mesh(a1, kit.torus(r, 0.015, 4, 16), gold, 0, y, 0).rotation.x = PI / 2;
  }
  const a2 = b.part(0, 2);
  const storm = new THREE.Group();
  storm.position.y = HEIGHT.wizardOrb;
  a2.add(storm);
  b.spinners.push(storm);
  for (const s of [-1, 1]) b.mesh(storm, kit.octa(0.04), crystal, s * 0.22, 0, 0).scale.y = 1.6;
  const a3 = b.part(0, 3);
  b.wallBanner(a3, -PI / 4, 0.262, 0.74, C.pathA);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    b.mesh(a3, kit.cone(0.02, 0.12, 4), gold, Math.sin(a) * 0.33, 1.15, Math.cos(a) * 0.33);
  }

  // Path B "Foudre paralysante": rune stones, frost crystal ring, blue banner and orb halo.
  const b1 = b.part(1, 1);
  const rune = kit.mat(C.rune, C.runeEmissive);
  for (let i = 0; i < 4; i++) {
    b.onFace(b1, kit.box(0.07, 0.09, 0.07), rune, (i * PI) / 2 + PI / 4, 0.32, 0.145);
  }
  const b2 = b.part(1, 2);
  const frost = new THREE.Group();
  frost.position.y = 0.8;
  b2.add(frost);
  b.spinners.push(frost);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3;
    b.mesh(frost, kit.octa(0.05), crystal, Math.sin(a) * 0.36, 0, Math.cos(a) * 0.36).scale.y = 1.8;
  }
  const b3 = b.part(1, 3);
  b.wallBanner(b3, PI / 4, 0.262, 0.74, C.pathB);
  const halo = b.part(1, 3, head);
  b.mesh(halo, kit.torus(0.19, 0.012, 4, 20), crystal, 0, 0, 0).rotation.x = PI / 2;

  return b.finish({ orb });
}

// ---------------------------------------------------------------------------
// Ice: frosted pale stone tower, snowy ledge with icicles, a floating crystal that aims.
// ---------------------------------------------------------------------------

function iceMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root, head } = b;
  const stone = kit.mat(C.iceStone);
  const stoneDark = kit.mat(C.iceStoneDark);
  const stoneLight = kit.mat(C.iceStoneLight);
  const snow = kit.mat(C.snow);
  const crystal = kit.mat(C.iceCrystal, C.iceCrystalEmissive);
  const deep = kit.mat(C.iceDeep, C.iceDeepEmissive);

  // Plinth, tapered shaft (0.1 → 0.78), courses and a snowy ledge with icicles.
  b.oct(root, 0.38, 0.42, 0.1, 0.05, stoneDark);
  b.oct(root, 0.25, 0.32, 0.68, 0.44, stone);
  b.oct(root, 0.305, 0.31, 0.035, 0.3, stoneDark);
  b.oct(root, 0.28, 0.285, 0.035, 0.6, stoneDark);
  // Frosted windows (light blue glow) on three faces.
  for (const angle of [PI / 2, PI, -PI / 2]) {
    b.onFace(root, kit.box(0.06, 0.12, 0.03), crystal, angle, 0.275, 0.45);
  }
  b.mesh(root, kit.box(0.12, 0.17, 0.03), kit.mat(C.woodDark), 0, 0.185, 0.3);
  b.oct(root, 0.34, 0.26, 0.08, 0.82, stoneLight);
  b.oct(root, 0.35, 0.35, 0.04, 0.88, snow);
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4 + PI / 8;
    const len = i % 2 ? 0.1 : 0.15;
    const icicle = b.mesh(
      root,
      kit.cone(0.025, len, 4),
      crystal,
      Math.sin(a) * 0.31,
      0.78 - len / 2,
      Math.cos(a) * 0.31,
    );
    icicle.rotation.x = PI;
  }
  // Crystal cradle: four frosty claws holding the crystal up.
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    b.beam(
      root,
      [Math.sin(a) * 0.24, 0.9, Math.cos(a) * 0.24],
      [Math.sin(a) * 0.13, 1.08, Math.cos(a) * 0.13],
      0.04,
      stoneLight,
    );
  }
  b.mesh(root, kit.cyl(0.12, 0.16, 0.05, 8), stoneDark, 0, 0.92, 0);
  b.addPips(0.05, 0.395);

  // Head: the floating crystal, pointing at its target (kicks on each frost wave).
  head.position.y = HEIGHT.iceCrystal;
  const gem = new THREE.Group();
  head.add(gem);
  b.mesh(gem, kit.octa(0.13), crystal, 0, 0, 0).scale.set(0.8, 0.8, 1.9);
  b.mesh(gem, kit.octa(0.06), deep, 0, 0, 0.2).scale.set(0.7, 0.7, 1.4);

  // Path A "Givre": frost ring at the base, orbiting snow crystals, red banner and snow cap.
  const a1 = b.part(0, 1);
  b.mesh(a1, kit.torus(0.36, 0.035, 4, 16), snow, 0, 0.11, 0).rotation.x = PI / 2;
  const a2 = b.part(0, 2);
  const flurry = new THREE.Group();
  flurry.position.y = HEIGHT.iceCrystal;
  a2.add(flurry);
  b.spinners.push(flurry);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3;
    b.mesh(flurry, kit.octa(0.04), snow, Math.sin(a) * 0.26, 0, Math.cos(a) * 0.26).scale.y = 1.6;
  }
  const a3 = b.part(0, 3);
  b.poleBanner(a3, -0.33, 0.9, -0.33, 0.5, C.pathA, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    b.mesh(a3, kit.cone(0.04, 0.16, 4), crystal, Math.sin(a) * 0.3, 0.98, Math.cos(a) * 0.3);
  }

  // Path B "Gel": deep-ice rune stones, a spiky ice cluster, blue banner and a halo.
  const b1 = b.part(1, 1);
  for (let i = 0; i < 4; i++) {
    b.onFace(b1, kit.box(0.07, 0.09, 0.07), deep, (i * PI) / 2 + PI / 4, 0.33, 0.15);
  }
  const b2 = b.part(1, 2);
  for (const [x, z, h, tilt] of [
    [0.22, 0.2, 0.22, 0.3],
    [-0.2, 0.22, 0.17, -0.35],
    [0.18, -0.22, 0.18, 0.25],
  ] as const) {
    const spike = b.mesh(b2, kit.cone(0.05, h, 5), deep, x, 0.9 + h / 2, z);
    spike.rotation.z = tilt;
  }
  const b3 = b.part(1, 3);
  b.poleBanner(b3, 0.33, 0.9, 0.33, 0.5, C.pathB, PI);
  const halo = b.part(1, 3, head);
  b.mesh(halo, kit.torus(0.2, 0.014, 4, 20), crystal, 0, 0, 0);

  return b.finish({ recoil: gem, recoilDistance: ANIM.iceRecoil });
}

// ---------------------------------------------------------------------------
// Fire: squat basalt tower with lava cracks, an iron brazier and a flame-spitting spout.
// ---------------------------------------------------------------------------

function fireMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root, head } = b;
  const basalt = kit.mat(C.basalt);
  const basaltDark = kit.mat(C.basaltDark);
  const basaltLight = kit.mat(C.basaltLight);
  const iron = kit.mat(C.iron);
  const ironDark = kit.mat(C.ironDark);
  const lava = kit.mat(C.lava, C.lavaEmissive);
  const flame = kit.mat(C.flame, C.flameEmissive);
  const ember = kit.mat(C.ember, C.emberEmissive);

  // Plinth and a square, slightly tapered basalt body (0.08 → 0.7) with glowing cracks.
  b.mesh(root, kit.box(0.84, 0.08, 0.84), basaltDark, 0, 0.04, 0);
  b.mesh(root, kit.cyl(0.42, 0.52, 0.62, 4), basalt, 0, 0.39, 0).rotation.y = PI / 4;
  b.mesh(root, kit.box(0.66, 0.04, 0.66), basaltDark, 0, 0.28, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    const crack = b.onFace(root, kit.box(0.04, 0.2, 0.02), lava, a, 0.335, 0.47);
    crack.rotation.z = i % 2 ? 0.4 : -0.3;
  }
  // Furnace mouth on the front.
  b.mesh(root, kit.box(0.18, 0.13, 0.03), ironDark, 0, 0.16, 0.39);
  b.mesh(root, kit.box(0.13, 0.08, 0.035), ember, 0, 0.15, 0.39);
  // Corner pillars and the iron brazier bowl on top (its flames flicker).
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.mesh(root, kit.box(0.1, 0.12, 0.1), basaltLight, sx * 0.31, 0.76, sz * 0.31);
    }
  }
  b.mesh(root, kit.box(0.74, 0.05, 0.74), basaltDark, 0, 0.72, 0);
  b.mesh(root, kit.cyl(0.25, 0.15, 0.12, 10), iron, 0, 0.8, 0);
  b.mesh(root, kit.cyl(0.235, 0.235, 0.02, 10), lava, 0, 0.86, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3;
    const f = b.mesh(
      root,
      kit.cone(0.06, 0.16, 5),
      flame,
      Math.sin(a) * 0.13,
      0.94,
      Math.cos(a) * 0.13,
    );
    b.flames.push(f);
  }
  b.addPips(0.04, 0.43);

  // Head: a spout on a swivel, pointing at its target (kicks back on each fire bolt).
  head.position.y = HEIGHT.fireSpout;
  b.mesh(head, kit.cyl(0.05, 0.05, 0.1, 8), ironDark, 0, -0.05, 0);
  const spout = new THREE.Group();
  head.add(spout);
  const alongZ = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number, parent = spout) => {
    b.mesh(parent, geo, mat, 0, 0, z).rotation.x = PI / 2;
  };
  alongZ(kit.cyl(0.06, 0.09, 0.34, 8), iron, 0.06);
  alongZ(kit.cyl(0.085, 0.07, 0.06, 8), ironDark, 0.24);
  alongZ(kit.cyl(0.045, 0.045, 0.01, 8), ember, 0.275);
  b.mesh(spout, kit.sphere(0.08, 8, 6), ironDark, 0, 0, -0.12);

  // Path A "Brasier": hotter coals, a big flame and a red banner with iron horns.
  const a1 = b.part(0, 1);
  b.mesh(a1, kit.torus(0.25, 0.025, 4, 14), lava, 0, 0.865, 0).rotation.x = PI / 2;
  const a2 = b.part(0, 2);
  const big = b.mesh(a2, kit.cone(0.1, 0.26, 6), flame, 0, 0.99, 0);
  b.flames.push(big);
  const a3 = b.part(0, 3);
  b.poleBanner(a3, -0.33, 0.82, 0.33, 0.45, C.pathA, 0);
  for (const sx of [-1, 1]) {
    const horn = b.mesh(a3, kit.cone(0.035, 0.16, 5), iron, sx * 0.31, 0.89, -0.31);
    horn.rotation.z = -sx * 0.4;
  }

  // Path B "Gerbe de feu": side bellows, a fat nozzle, blue banner and twin side spouts.
  const b1 = b.part(1, 1);
  b.mesh(b1, kit.box(0.08, 0.14, 0.2), kit.mat(C.woodDark), 0.4, 0.42, 0);
  b.mesh(b1, kit.box(0.09, 0.02, 0.21), iron, 0.4, 0.5, 0);
  const b2 = b.part(1, 2, spout);
  alongZ(kit.cyl(0.11, 0.11, 0.05, 8), ironDark, 0.2, b2);
  const b3 = b.part(1, 3);
  b.poleBanner(b3, 0.33, 0.82, -0.33, 0.45, C.pathB, PI);
  const twins = b.part(1, 3, head);
  for (const sx of [-1, 1]) {
    const m = b.mesh(twins, kit.cyl(0.035, 0.05, 0.22, 6), iron, sx * 0.12, -0.02, 0.04);
    m.rotation.x = PI / 2;
  }

  return b.finish({ recoil: spout, recoilDistance: ANIM.fireRecoil });
}

// ---------------------------------------------------------------------------
// Poison: low mossy stone base, a black bubbling cauldron of venom, a cloud on the ground.
// No aiming part: the cloud hurts everything around the tower.
// ---------------------------------------------------------------------------

function poisonMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root } = b;
  const moss = kit.mat(C.moss);
  const mossDark = kit.mat(C.mossDark);
  const mossLight = kit.mat(C.mossLight);
  const pot = kit.mat(C.cauldron);
  const venom = kit.mat(C.venom, C.venomEmissive);
  const wood = kit.mat(C.woodDark);
  const bone = kit.mat(C.bone);

  // Round stepped stone base (0 → 0.36) with moss patches.
  b.oct(root, 0.42, 0.44, 0.1, 0.05, mossDark);
  b.oct(root, 0.36, 0.4, 0.2, 0.2, moss);
  b.oct(root, 0.38, 0.38, 0.04, 0.32, mossDark);
  for (let i = 0; i < 4; i++) {
    b.onFace(root, kit.box(0.14, 0.06, 0.02), mossLight, (i * PI) / 2 + PI / 4, 0.37, 0.16);
  }
  // Fire logs under the cauldron, the cauldron, its rim and the glowing venom.
  for (let i = 0; i < 3; i++) {
    const log = b.mesh(root, kit.cyl(0.03, 0.03, 0.4, 6), wood, 0, 0.37, 0);
    log.rotation.set(PI / 2, (i * PI) / 3, 0, 'YXZ');
  }
  b.mesh(root, kit.sphere(0.3, 12, 8), pot, 0, 0.6, 0).scale.y = 0.75;
  b.mesh(root, kit.torus(0.25, 0.04, 6, 16), pot, 0, HEIGHT.venom, 0).rotation.x = PI / 2;
  b.mesh(root, kit.cyl(0.235, 0.235, 0.02, 14), venom, 0, HEIGHT.venom - 0.01, 0);
  for (const sx of [-1, 1]) {
    b.mesh(root, kit.torus(0.05, 0.015, 4, 8), pot, sx * 0.3, 0.68, 0).rotation.y = PI / 2;
  }
  b.addPips(0.05, 0.44);

  // Bubbles rising from the venom (animated), on a slowly spinning group.
  const bubbles = new THREE.Group();
  bubbles.position.y = HEIGHT.venom;
  root.add(bubbles);
  b.spinners.push(bubbles);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    const bubble = b.mesh(
      bubbles,
      kit.sphere(0.035, 6, 4),
      venom,
      Math.sin(a) * 0.12,
      0,
      Math.cos(a) * 0.12,
    );
    bubble.userData.phase = i / 4;
    b.bubbles.push(bubble);
  }

  // Path A "Nuage toxique": chimney vents, a puffing cloud crown, red banner.
  const a1 = b.part(0, 1);
  for (const sx of [-1, 1]) {
    b.mesh(a1, kit.cyl(0.04, 0.05, 0.3, 6), mossDark, sx * 0.33, 0.47, -0.2);
    b.mesh(a1, kit.sphere(0.05, 6, 4), venom, sx * 0.33, 0.64, -0.2);
  }
  const a2 = b.part(0, 2);
  const crown = new THREE.Group();
  crown.position.y = 1.0;
  a2.add(crown);
  b.spinners.push(crown);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3;
    b.mesh(crown, kit.sphere(0.07, 6, 5), venom, Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12);
  }
  const a3 = b.part(0, 3);
  b.poleBanner(a3, -0.34, 0.34, 0.3, 0.6, C.pathA, 0);

  // Path B "Venin": a skull on the cauldron, a rack of vials, blue banner and green flames.
  const b1 = b.part(1, 1);
  b.mesh(b1, kit.box(0.1, 0.09, 0.08), bone, 0, 0.62, 0.27);
  for (const sx of [-1, 1]) b.mesh(b1, kit.box(0.025, 0.025, 0.01), pot, sx * 0.025, 0.63, 0.312);
  const b2 = b.part(1, 2);
  b.mesh(b2, kit.box(0.24, 0.03, 0.08), wood, 0.22, 0.4, 0.3).rotation.y = -PI / 4;
  for (let i = 0; i < 3; i++) {
    b.mesh(
      b2,
      kit.cyl(0.025, 0.025, 0.09, 6),
      kit.mat(C.glass, C.venomEmissive),
      0.15 + i * 0.05,
      0.46,
      0.37 - i * 0.05,
    );
  }
  const b3 = b.part(1, 3);
  b.poleBanner(b3, 0.34, 0.34, -0.3, 0.6, C.pathB, PI);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3 + PI / 6;
    const f = b.mesh(
      b3,
      kit.cone(0.04, 0.12, 5),
      venom,
      Math.sin(a) * 0.36,
      0.43,
      Math.cos(a) * 0.36,
    );
    b.flames.push(f);
  }

  return b.finish({});
}

// ---------------------------------------------------------------------------
// Barracks: a small wooden fort (stone footing, palisade with a gate) around a striped
// canvas tent with a blue flag. Its soldiers live on the path (render/soldierViews.ts).
// ---------------------------------------------------------------------------

function barracksMesh(kit: TowerKit): TowerMesh {
  const b = new Build(kit);
  const { root } = b;
  const stoneDark = kit.mat(C.stoneDark);
  const wood = kit.mat(C.wood);
  const woodDark = kit.mat(C.woodDark);
  const woodLight = kit.mat(C.woodLight);
  const canvas = kit.mat(C.canvas);
  const blue = kit.mat(C.barracksBlue);
  const gold = kit.mat(C.gold);
  const iron = kit.mat(C.iron);
  const steel = kit.mat(C.steel);

  // Stone footing and a packed-earth yard.
  b.mesh(root, kit.box(0.86, 0.08, 0.86), stoneDark, 0, 0.04, 0);
  b.mesh(root, kit.box(0.8, 0.03, 0.8), kit.mat(C.yard), 0, 0.095, 0);

  // Palisade: pointed logs on the four sides, a gate gap on the front (+Z).
  const logs = 6;
  const half = 0.38;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < logs; i++) {
      const t = -half + ((i + 0.5) * (2 * half)) / logs;
      if (side === 0 && Math.abs(t) < 0.15) continue; // gate
      const angle = (side * PI) / 2;
      const x = Math.sin(angle) * half + Math.cos(angle) * t;
      const z = Math.cos(angle) * half - Math.sin(angle) * t;
      const h = 0.3 + ((i * 7 + side * 3) % 3) * 0.025;
      b.mesh(root, kit.cyl(0.035, 0.04, h, 6), i % 2 ? wood : woodDark, x, 0.1 + h / 2, z);
      b.mesh(root, kit.cone(0.035, 0.07, 6), woodLight, x, 0.1 + h + 0.035, z);
    }
  }
  // Gate posts and lintel.
  for (const sx of [-1, 1]) {
    b.mesh(root, kit.box(0.06, 0.44, 0.06), woodDark, sx * 0.15, 0.32, half);
  }
  b.mesh(root, kit.box(0.38, 0.06, 0.07), woodDark, 0, 0.52, half);

  // Striped canvas tent (square pyramid) with a blue band, flag pole on top.
  const tent = b.mesh(root, kit.cone(0.32, 0.5, 4), canvas, 0, 0.37, -0.04);
  tent.rotation.y = PI / 4;
  const band = b.mesh(root, kit.cyl(0.235, 0.27, 0.07, 4), blue, 0, 0.2, -0.04);
  band.rotation.y = PI / 4;
  b.mesh(root, kit.box(0.12, 0.16, 0.02), kit.mat(C.bore), 0, 0.19, 0.17);
  b.poleBanner(root, 0, 0.6, -0.04, 0.32, C.barracksBlue, PI / 2);

  // Spear rack beside the tent.
  b.mesh(root, kit.box(0.04, 0.04, 0.26), woodDark, 0.26, 0.22, -0.02);
  for (let i = 0; i < 3; i++) {
    const spear = b.mesh(
      root,
      kit.cyl(0.01, 0.01, 0.36, 4),
      woodLight,
      0.26,
      0.28,
      -0.12 + i * 0.1,
    );
    spear.rotation.x = 0.15;
    b.mesh(root, kit.cone(0.02, 0.06, 4), steel, 0.26, 0.47, -0.09 + i * 0.1);
  }
  b.addPips(0.05, 0.44);

  // Path A "Garnison": a second tent, a corner watchtower, a red banner.
  const a1 = b.part(0, 1);
  const tent2 = b.mesh(a1, kit.cone(0.17, 0.3, 4), canvas, -0.22, 0.26, 0.16);
  tent2.rotation.y = PI / 4;
  b.mesh(a1, kit.cyl(0.125, 0.145, 0.05, 4), blue, -0.22, 0.14, 0.16).rotation.y = PI / 4;
  const a2 = b.part(0, 2);
  for (const [x, z] of [
    [-0.3, -0.3],
    [-0.14, -0.3],
    [-0.3, -0.14],
    [-0.14, -0.14],
  ] as const) {
    b.mesh(a2, kit.box(0.035, 0.7, 0.035), woodDark, x, 0.45, z);
  }
  b.mesh(a2, kit.box(0.24, 0.04, 0.24), woodLight, -0.22, 0.8, -0.22);
  b.mesh(a2, kit.cone(0.2, 0.18, 4), woodDark, -0.22, 0.91, -0.22).rotation.y = PI / 4;
  const a3 = b.part(0, 3);
  b.poleBanner(a3, 0.34, 0.1, 0.34, 0.75, C.pathA, 0);

  // Path B "Vétérans": a shield on the gate, an armor stand, a blue banner and a golden crest.
  const b1 = b.part(1, 1);
  b.mesh(b1, kit.cyl(0.09, 0.09, 0.025, 8), blue, 0, 0.52, half + 0.05).rotation.x = PI / 2;
  b.mesh(b1, kit.sphere(0.03, 6, 4), gold, 0, 0.52, half + 0.07);
  const b2 = b.part(1, 2);
  b.mesh(b2, kit.box(0.03, 0.3, 0.03), woodDark, -0.26, 0.25, -0.24);
  b.mesh(b2, kit.box(0.14, 0.12, 0.08), steel, -0.26, 0.34, -0.24);
  b.mesh(b2, kit.sphere(0.055, 7, 5), steel, -0.26, 0.45, -0.24);
  b.mesh(b2, kit.box(0.12, 0.06, 0.08), iron, 0.22, 0.13, 0.24);
  const b3 = b.part(1, 3);
  b.poleBanner(b3, -0.34, 0.1, 0.34, 0.75, C.pathB, PI);
  b.mesh(b3, kit.octa(0.07), gold, 0, 0.98, -0.04).scale.set(1, 1.3, 0.5);

  return b.finish({});
}

const BUILDERS: Record<TowerId, (kit: TowerKit) => TowerMesh> = {
  crossbow: crossbowMesh,
  cannon: cannonMesh,
  wizard: wizardMesh,
  ice: iceMesh,
  fire: fireMesh,
  poison: poisonMesh,
  barracks: barracksMesh,
};

export function createTowerMesh(type: TowerId, kit: TowerKit): TowerMesh {
  const mesh = BUILDERS[type](kit);
  mesh.root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return mesh;
}

/** Shows the pips and upgrade parts matching the tower levels. */
function applyLevels(mesh: TowerMesh, levels: readonly [number, number]): void {
  levels.forEach((level, path) => {
    mesh.pips[path as 0 | 1].forEach((pip, i) => (pip.visible = i < level));
  });
  for (const u of mesh.upgrades) u.object.visible = levels[u.path] >= u.level;
}

/** Shortest-path angle interpolation. */
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Translucent green cloud on the ground around a poison tower (radius = its range). */
class PoisonCloud {
  readonly group = new THREE.Group();
  private readonly disc: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly puffs: THREE.Mesh[] = [];

  constructor(geo: CloudGeometry, mats: CloudMaterials) {
    this.disc = new THREE.Mesh(geo.disc, mats.disc);
    this.ring = new THREE.Mesh(geo.ring, mats.ring);
    this.disc.renderOrder = 4;
    this.ring.renderOrder = 4;
    this.group.add(this.disc, this.ring);
    for (let i = 0; i < CLOUD.puffs; i++) {
      const puff = new THREE.Mesh(geo.puff, mats.puff);
      puff.renderOrder = 4;
      this.puffs.push(puff);
      this.group.add(puff);
    }
  }

  /** `radius` in world units. */
  update(radius: number, time: number, seed: number): void {
    this.disc.scale.set(radius, 1, radius);
    this.ring.scale.set(radius, 1, radius);
    this.group.rotation.y = time * CLOUD.spin + seed;
    this.puffs.forEach((p, i) => {
      const a = (i / this.puffs.length) * PI * 2;
      const r = radius * (0.55 + 0.3 * ((i * 0.37) % 1));
      p.position.set(
        Math.sin(a) * r,
        0.08 + Math.sin(time * 2 + i) * CLOUD.puffBob,
        Math.cos(a) * r,
      );
      p.scale.setScalar(0.18 + 0.06 * Math.sin(time * 1.5 + i * 1.3));
    });
  }
}

interface CloudGeometry {
  disc: THREE.BufferGeometry;
  ring: THREE.BufferGeometry;
  puff: THREE.BufferGeometry;
}
interface CloudMaterials {
  disc: THREE.Material;
  ring: THREE.Material;
  puff: THREE.Material;
}

const CLOUD = TOWER_LOOK.cloud;

export class TowerViews {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<number, TowerMesh>();
  private readonly clouds = new Map<number, PoisonCloud>();
  private readonly kit = new TowerKit();
  private time = 0;
  private readonly cloudGeo: CloudGeometry = {
    disc: new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    ring: new THREE.RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2),
    puff: new THREE.SphereGeometry(1, 8, 6),
  };
  private readonly cloudMats: CloudMaterials = {
    disc: new THREE.MeshBasicMaterial({
      color: COLORS.poisonCloud,
      transparent: true,
      opacity: CLOUD.opacity,
      depthWrite: false,
    }),
    ring: new THREE.MeshBasicMaterial({
      color: COLORS.poisonCloud,
      transparent: true,
      opacity: CLOUD.ringOpacity,
      depthWrite: false,
    }),
    puff: new THREE.MeshBasicMaterial({
      color: COLORS.poisonCloud,
      transparent: true,
      opacity: CLOUD.puffOpacity,
      depthWrite: false,
    }),
  };

  constructor(
    private readonly space: GridSpace,
    private readonly heightAt: (x: number, z: number) => number,
    /** Range of a tower in cells (the poison cloud follows it). */
    private readonly rangeOf: (t: Tower) => number = () => 0,
  ) {}

  sync(towers: readonly Tower[], dt: number): void {
    this.time += dt;
    const seen = new Set<number>();
    for (const t of towers) {
      seen.add(t.id);
      let mesh = this.meshes.get(t.id);
      if (!mesh) {
        mesh = createTowerMesh(t.type, this.kit);
        mesh.root.position.set(
          this.space.toWorldX(t.x),
          this.space.topY(this.heightAt(t.x, t.z)),
          this.space.toWorldZ(t.z),
        );
        mesh.head.rotation.y = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
        mesh.lastCooldown = t.cooldown;
        this.group.add(mesh.root);
        this.meshes.set(t.id, mesh);
      }
      const goal = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
      mesh.head.rotation.y = lerpAngle(
        mesh.head.rotation.y,
        goal,
        1 - Math.exp(-ANIM.aimSharpness * dt),
      );
      this.animateShot(mesh, t.cooldown, dt);
      applyLevels(mesh, t.levels);
      if (isStarred(t) && !mesh.star) this.addStar(mesh);
      this.animate(mesh, t.id);
      if (TOWERS[t.type].attack === 'aura') this.syncCloud(t);
    }
    for (const [id, mesh] of this.meshes) {
      if (seen.has(id)) continue;
      mesh.root.removeFromParent();
      this.meshes.delete(id);
    }
    for (const [id, cloud] of this.clouds) {
      if (seen.has(id)) continue;
      cloud.group.removeFromParent();
      this.clouds.delete(id);
    }
  }

  private syncCloud(t: Tower): void {
    let cloud = this.clouds.get(t.id);
    if (!cloud) {
      cloud = new PoisonCloud(this.cloudGeo, this.cloudMats);
      // A haze layer at the height of the tower's cell, a little above the ground.
      cloud.group.position.set(
        this.space.toWorldX(t.x),
        this.space.topY(this.heightAt(t.x, t.z)) + CLOUD.height,
        this.space.toWorldZ(t.z),
      );
      this.group.add(cloud.group);
      this.clouds.set(t.id, cloud);
    }
    cloud.update(this.space.toWorldLength(this.rangeOf(t)), this.time, t.id);
  }

  /** A jump of the cooldown means the tower just fired: kick the recoil. */
  private animateShot(mesh: TowerMesh, cooldown: number, dt: number): void {
    if (cooldown > mesh.lastCooldown + 1e-6) mesh.kick = 1;
    mesh.lastCooldown = cooldown;
    mesh.kick *= Math.exp(-ANIM.recoilDecay * dt);
    if (mesh.recoil) mesh.recoil.position.z = -mesh.kick * mesh.recoilDistance;
    if (mesh.ammo) mesh.ammo.visible = mesh.kick < ANIM.reloadShow;
  }

  private animate(mesh: TowerMesh, id: number): void {
    const time = this.time;
    if (mesh.star) {
      mesh.star.rotation.y = time * ANIM.starSpin;
      mesh.star.position.y = HEIGHT.star + Math.sin(time * ANIM.starBobSpeed + id) * ANIM.starBob;
    }
    if (mesh.orb) {
      mesh.orb.position.y = Math.sin(time * ANIM.orbBobSpeed + id) * ANIM.orbBob;
      mesh.orb.rotation.y = time * ANIM.orbSpin;
    }
    mesh.spinners.forEach((s, i) => {
      s.rotation.y = (i % 2 ? -1 : 1) * time * ANIM.spinnerSpeed + id;
    });
    mesh.flags.forEach((f, i) => {
      const base = (f.userData.baseYaw as number | undefined) ?? 0;
      f.rotation.y = base + Math.sin(time * ANIM.flagWaveSpeed + id + i * 1.7) * ANIM.flagWave;
    });
    mesh.flames.forEach((f, i) => {
      f.scale.y = 1 + Math.sin(time * ANIM.flameSpeed + id * 3 + i * 2.1) * ANIM.flameFlicker;
    });
    for (const bubble of mesh.bubbles) {
      const t = (time * ANIM.bubbleSpeed + (bubble.userData.phase as number) + id * 0.37) % 1;
      bubble.position.y = t * ANIM.bubbleRise;
      bubble.scale.setScalar(Math.sin(t * PI) + 0.05);
    }
  }

  /** Golden star above the tower and a warm golden tint on its materials. */
  private addStar(mesh: TowerMesh): void {
    mesh.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = this.kit.starred(o.material as THREE.Material);
    });
    const star = new THREE.Mesh(this.kit.octa(0.13), this.kit.mat(C.star, C.starEmissive));
    star.scale.set(1, 1.4, 0.45);
    star.position.y = HEIGHT.star;
    star.castShadow = true;
    mesh.root.add(star);
    mesh.star = star;
  }

  dispose(): void {
    for (const m of this.meshes.values()) m.root.removeFromParent();
    this.meshes.clear();
    for (const c of this.clouds.values()) c.group.removeFromParent();
    this.clouds.clear();
    for (const g of Object.values(this.cloudGeo)) g.dispose();
    for (const m of Object.values(this.cloudMats)) m.dispose();
    this.kit.dispose();
    this.group.removeFromParent();
  }
}

/** Flat range circle drawn on the ground. */
export class RangeIndicator {
  readonly object = new THREE.Group();
  private readonly disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false }),
    );
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.disc.renderOrder = 5;
    this.ring.renderOrder = 6;
    this.object.add(this.disc, this.ring);
    this.object.visible = false;
  }

  show(x: number, y: number, z: number, radius: number, color: number): void {
    this.object.visible = true;
    this.object.position.set(x, y, z);
    this.object.scale.set(radius, 1, radius);
    this.disc.material.color.setHex(color);
    this.ring.material.color.setHex(color);
  }

  hide(): void {
    this.object.visible = false;
  }

  dispose(): void {
    this.disc.geometry.dispose();
    this.disc.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.object.removeFromParent();
  }
}

/**
 * Semi-transparent tower shown under the mouse while building: the base model (no upgrade
 * parts), with its own transparent materials, tinted red when the cell is invalid.
 */
export class TowerGhost {
  readonly object = new THREE.Group();
  private readonly meshes = new Map<TowerId, TowerMesh>();
  private readonly kit = new TowerKit(true);

  private meshFor(type: TowerId): TowerMesh {
    let mesh = this.meshes.get(type);
    if (!mesh) {
      mesh = createTowerMesh(type, this.kit);
      // Upgrade parts stay hidden forever: drop them so the ghost stays light.
      for (const u of mesh.upgrades) u.object.removeFromParent();
      for (const list of mesh.pips) for (const p of list) p.removeFromParent();
      mesh.root.traverse((o) => (o.castShadow = false));
      this.object.add(mesh.root);
      this.meshes.set(type, mesh);
    }
    return mesh;
  }

  show(type: TowerId, x: number, y: number, z: number, valid: boolean): void {
    this.object.visible = true;
    for (const [t, m] of this.meshes) m.root.visible = t === type;
    const mesh = this.meshFor(type);
    mesh.root.visible = true;
    this.object.position.set(x, y, z);
    for (const m of this.kit.materials()) {
      m.emissive.setHex(valid ? 0x000000 : COLORS.invalid).multiplyScalar(0.5);
    }
  }

  hide(): void {
    this.object.visible = false;
  }

  dispose(): void {
    this.meshes.clear();
    this.kit.dispose();
    this.object.removeFromParent();
  }
}
