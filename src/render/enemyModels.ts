import * as THREE from 'three';
import type { EnemyId } from '../data/enemies';
import { ENEMY_ANIM, ENEMY_COLORS, ENEMY_GLOW, GAITS, type Gait } from '../data/enemyLook';
import { COLORS } from '../data/render';
import { SOLDIER_LOOK } from '../data/soldierLook';

/**
 * Low-poly articulated enemy models made of primitives. Each model faces +Z and stands on
 * y = 0. Limbs hang from pivot Groups placed at the joints (hip, shoulder, neck), so a
 * `rotation.x` on the pivot swings the limb forward / backward.
 *
 * `skin` is the material tinted for status effects (burn, stun, enrage); it is a fresh
 * material per model, everything else (materials and geometries) is shared and cached.
 */
export interface EnemyModel {
  readonly body: THREE.Group;
  readonly skin: THREE.MeshLambertMaterial;
  /** Poses the rig for this frame. */
  animate(pose: EnemyPose): void;
}

/** Everything a model needs to pose itself for one frame (computed by the view). */
export interface EnemyPose {
  /** Walk cycle angle (radians), advances with the distance travelled. */
  readonly phase: number;
  /** 0 = standing still (idle), 1 = walking; smoothed between the two. */
  readonly move: number;
  /** Distance travelled this frame, in model units (after the per-type scale). */
  readonly travel: number;
  /** Render time (seconds) and frame duration. */
  readonly time: number;
  readonly dt: number;
  /** Per-enemy random offset so idle animations are not in sync. */
  readonly seed: number;
  /** Leap progress 0..1 while leaping (toad), otherwise -1. */
  readonly leap: number;
  /** 0..1 crouch just before a leap (toad). */
  readonly crouch: number;
}

type Builder = (skin: THREE.MeshLambertMaterial) => {
  group: THREE.Group;
  animate: (p: EnemyPose) => void;
};

// ---------------------------------------------------------------------------
// Cached materials and geometries
// ---------------------------------------------------------------------------

const shared = new Map<string, THREE.MeshLambertMaterial>();
function mat(color: number, emissive = 0x000000): THREE.MeshLambertMaterial {
  const key = `${color}:${emissive}`;
  let m = shared.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, emissive });
    shared.set(key, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
const box = (w: number, h: number, d: number) =>
  cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cone = (r: number, h: number, seg = 4) =>
  cached(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const cyl = (r: number, h: number, seg = 6) =>
  cached(`y${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg));
const taper = (top: number, bottom: number, h: number, seg = 7) =>
  cached(`t${top},${bottom},${h},${seg}`, () => new THREE.CylinderGeometry(top, bottom, h, seg));
const sphere = (r: number, w = 8, h = 6) =>
  cached(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
/** Capsule along Y: `len` is the straight part, total height is len + 2r. */
const capsule = (r: number, len: number, seg = 6) =>
  cached(`k${r},${len},${seg}`, () => new THREE.CapsuleGeometry(r, len, 2, seg));

function part(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** An empty Group placed at a joint. */
function pivot(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const SIDES = [-1, 1] as const;

/** Two round eyes with pupils looking forward (+Z), centred at depth z. */
function eyes(
  g: THREE.Object3D,
  y: number,
  z: number,
  spread: number,
  r: number,
  white: number = COLORS.eyeWhite,
): void {
  for (const side of SIDES) {
    part(g, sphere(r, 6, 5), mat(white), side * spread, y, z);
    part(g, sphere(r * 0.5, 5, 4), mat(COLORS.eyePupil), side * spread, y, z + r * 0.75);
  }
}

function breath(p: EnemyPose): number {
  return Math.sin(p.time * Math.PI * 2 * ENEMY_ANIM.breathHz + p.seed) * ENEMY_ANIM.breathAmount;
}

// ---------------------------------------------------------------------------
// Biped rig (goblins, orcs, trolls)
// ---------------------------------------------------------------------------

interface Biped {
  /** Root of the body: bobs and rolls with the steps. */
  readonly hips: THREE.Group;
  /** Upper body above the waist: leans forward and breathes. */
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  /** [left, right] hip pivots. */
  readonly legs: THREE.Group[];
  /** [left, right] shoulder pivots. */
  readonly arms: THREE.Group[];
  readonly gait: Gait;
  /** Rest angle of each arm (negative = raised forward). */
  readonly armRest: [number, number];
  /** Swing multiplier of each arm (0 = arm does not swing). */
  readonly armSwing: [number, number];
}

function animateBiped(r: Biped, p: EnemyPose): void {
  const s = Math.sin(p.phase);
  const m = p.move;
  const g = r.gait;
  const b = breath(p) * (1 - 0.7 * m);
  r.legs.forEach((leg, i) => {
    leg.rotation.x = (i === 0 ? 1 : -1) * s * g.legSwing * m;
  });
  r.arms.forEach((arm, i) => {
    const sign = i === 0 ? -1 : 1;
    arm.rotation.x = r.armRest[i]! + sign * s * g.armSwing * r.armSwing[i]! * m - b;
  });
  r.hips.position.y = Math.abs(Math.cos(p.phase)) * g.bob * m;
  r.hips.rotation.z = s * g.sway * m;
  r.torso.rotation.x = g.lean * m;
  r.torso.scale.set(1 + b * 0.5, 1 + b, 1 + b * 0.5);
  r.head.rotation.x = -b * 1.5;
  r.head.rotation.y = Math.sin(p.time * 0.7 + p.seed) * 0.3 * (1 - m);
}

function biped(
  hips: THREE.Group,
  torso: THREE.Group,
  head: THREE.Group,
  legs: THREE.Group[],
  arms: THREE.Group[],
  gait: Gait,
): Biped {
  return { hips, torso, head, legs, arms, gait, armRest: [0, 0], armSwing: [1, 1] };
}

/** A one-handed axe held forward in a fist at local y `y`. */
function axe(arm: THREE.Group, y: number, scale = 1, double = false): void {
  const handle = part(arm, cyl(0.018 * scale, 0.42 * scale), mat(COLORS.staff), 0, y, 0.1 * scale);
  handle.rotation.x = Math.PI / 2;
  const bladeZ = 0.27 * scale;
  part(
    arm,
    box(0.025, 0.18 * scale, 0.1 * scale),
    mat(ENEMY_COLORS.blade),
    0,
    y + 0.06 * scale,
    bladeZ,
  );
  if (double) {
    part(
      arm,
      box(0.025, 0.18 * scale, 0.1 * scale),
      mat(ENEMY_COLORS.blade),
      0,
      y - 0.06 * scale,
      bladeZ,
    );
  }
}

// ---------------------------------------------------------------------------
// Goblins
// ---------------------------------------------------------------------------

interface GoblinOpts {
  readonly tunic: number;
  readonly dagger: boolean;
  readonly gait: Gait;
}

function goblinRig(skin: THREE.MeshLambertMaterial, o: GoblinOpts) {
  const group = new THREE.Group();
  const hips = pivot(group);
  const legs = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.07, 0.2, 0);
    part(leg, capsule(0.038, 0.08), mat(ENEMY_COLORS.goblinPants), 0, -0.08, 0);
    part(leg, box(0.075, 0.04, 0.11), skin, 0, -0.18, 0.02);
    return leg;
  });
  const torso = pivot(hips, 0, 0.2, 0);
  part(torso, taper(0.1, 0.135, 0.2), mat(o.tunic), 0, 0.09, 0);
  part(torso, taper(0.14, 0.14, 0.04), mat(ENEMY_COLORS.leather), 0, 0.01, 0);
  part(torso, box(0.05, 0.04, 0.02), mat(ENEMY_COLORS.buckle), 0, 0.01, 0.14);

  const head = pivot(torso, 0, 0.19, 0.01);
  part(head, sphere(0.13), skin, 0, 0.11, 0).scale.set(1, 0.88, 0.92);
  const nose = part(head, cone(0.035, 0.1, 5), skin, 0, 0.09, 0.13);
  nose.rotation.x = Math.PI / 2;
  part(head, box(0.08, 0.012, 0.01), mat(ENEMY_COLORS.mouth), 0, 0.04, 0.1);
  eyes(head, 0.14, 0.1, 0.055, 0.028);
  for (const side of SIDES) {
    const ear = part(head, cone(0.045, 0.2), skin, side * 0.15, 0.13, -0.01);
    ear.rotation.z = -side * (Math.PI / 2 - 0.35);
  }
  part(head, cone(0.04, 0.08), mat(ENEMY_COLORS.hair), 0, 0.23, -0.02);

  const arms = SIDES.map((side) => {
    const arm = pivot(torso, side * 0.135, 0.16, 0);
    arm.rotation.z = side * 0.12;
    part(arm, capsule(0.03, 0.09), skin, 0, -0.08, 0);
    part(arm, sphere(0.04, 6, 5), skin, 0, -0.16, 0);
    return arm;
  });
  if (o.dagger) {
    const hand = arms[0]!;
    part(hand, box(0.07, 0.015, 0.015), mat(ENEMY_COLORS.leather), 0, -0.17, 0.04);
    part(hand, box(0.025, 0.012, 0.12), mat(ENEMY_COLORS.blade), 0, -0.17, 0.1);
  }
  return { group, rig: biped(hips, torso, head, legs, arms, o.gait) };
}

const goblin: Builder = (skin) => {
  const { group, rig } = goblinRig(skin, {
    tunic: ENEMY_COLORS.goblinTunic,
    dagger: true,
    gait: GAITS.light,
  });
  return { group, animate: (p) => animateBiped(rig, p) };
};

/** Goblin Treasurer: a golden goblin carrying a big sack of coins, with a crown of coins. */
const treasurer: Builder = (skin) => {
  const { group, rig } = goblinRig(skin, {
    tunic: ENEMY_COLORS.sash,
    dagger: false,
    gait: GAITS.run,
  });
  const sack = part(rig.torso, sphere(0.2, 9, 7), mat(COLORS.sack), 0, 0.14, -0.24);
  sack.scale.set(1, 1.15, 0.9);
  part(rig.torso, cyl(0.06, 0.06), mat(ENEMY_COLORS.rope), 0, 0.37, -0.24);
  const coinMat = mat(ENEMY_COLORS.coin, ENEMY_GLOW.coin);
  part(rig.torso, cyl(0.045, 0.015, 8), coinMat, 0.03, 0.41, -0.24).rotation.x = 0.4;
  // Crown of coins standing around the head.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const coin = part(
      rig.head,
      cyl(0.045, 0.015, 8),
      coinMat,
      Math.cos(a) * 0.08,
      0.22,
      Math.sin(a) * 0.08,
    );
    // Disc facing outward: tip it up (X), then turn it around the head (Y).
    coin.rotation.set(Math.PI / 2, Math.PI / 2 - a, 0, 'YXZ');
  }
  // A coin in the hand.
  part(rig.arms[0]!, cyl(0.04, 0.015, 8), coinMat, 0, -0.2, 0.02).rotation.x = Math.PI / 2;
  // The left hand holds the sack strap: it swings less.
  rig.armSwing[1] = 0.6;
  return { group, animate: (p) => animateBiped(rig, p) };
};

// ---------------------------------------------------------------------------
// Wolf
// ---------------------------------------------------------------------------

const wolf: Builder = (skin) => {
  const group = new THREE.Group();
  const hips = pivot(group);
  const torso = pivot(hips, 0, 0.32, 0);
  part(torso, capsule(0.12, 0.3, 7), skin, 0, 0, 0).rotation.x = Math.PI / 2;
  part(torso, sphere(0.14), mat(ENEMY_COLORS.wolfBelly), 0, -0.01, 0.15).scale.set(1, 1.05, 0.9);
  part(torso, box(0.1, 0.03, 0.4), mat(ENEMY_COLORS.wolfDark), 0, 0.115, -0.02);
  // Small goblin saddle.
  part(torso, box(0.2, 0.04, 0.16), mat(ENEMY_COLORS.leather), 0, 0.12, -0.04);

  const head = pivot(torso, 0, 0.1, 0.25);
  part(head, sphere(0.11), skin, 0, 0.03, 0.06).scale.set(1, 0.9, 1.05);
  part(head, box(0.09, 0.07, 0.14), skin, 0, -0.01, 0.17);
  part(head, box(0.08, 0.03, 0.12), mat(ENEMY_COLORS.wolfBelly), 0, -0.05, 0.16);
  part(head, sphere(0.025, 6, 4), mat(ENEMY_COLORS.wolfNose), 0, 0.015, 0.24);
  eyes(head, 0.06, 0.13, 0.05, 0.022, ENEMY_COLORS.coin);
  for (const side of SIDES) part(head, cone(0.04, 0.1), skin, side * 0.06, 0.13, 0.03);

  // Legs: front-left, front-right, back-left, back-right; diagonal pairs move together.
  const legs = (
    [
      [-0.08, 0.17],
      [0.08, 0.17],
      [-0.08, -0.17],
      [0.08, -0.17],
    ] as const
  ).map(([x, z]) => {
    const leg = pivot(hips, x, 0.28, z);
    part(leg, capsule(0.035, 0.17), skin, 0, -0.12, 0);
    part(leg, box(0.06, 0.04, 0.08), mat(ENEMY_COLORS.wolfDark), 0, -0.26, 0.015);
    return leg;
  });
  const legSign = [1, -1, -1, 1];

  const tailYaw = pivot(torso, 0, 0.06, -0.26);
  const tail = pivot(tailYaw);
  part(tail, capsule(0.04, 0.16), skin, 0, 0.12, 0);
  part(tail, sphere(0.042, 6, 5), mat(ENEMY_COLORS.wolfBelly), 0, 0.23, 0);

  const gait = GAITS.quad;
  return {
    group,
    animate: (p) => {
      const s = Math.sin(p.phase);
      const m = p.move;
      legs.forEach((leg, i) => {
        leg.rotation.x = legSign[i]! * s * gait.legSwing * m;
      });
      const b = breath(p) * (1 - 0.7 * m);
      hips.position.y = Math.abs(Math.cos(p.phase)) * gait.bob * m;
      torso.rotation.x = Math.sin(p.phase * 2) * 0.04 * m;
      torso.scale.set(1 + b, 1 + b, 1);
      head.rotation.x = Math.cos(p.phase * 2) * 0.08 * m - b * 2;
      head.rotation.y = Math.sin(p.time * 0.8 + p.seed) * 0.3 * (1 - m);
      tailYaw.rotation.y =
        Math.sin(p.time * Math.PI * 2 * ENEMY_ANIM.tailWagHz + p.seed) * ENEMY_ANIM.tailWag;
      tail.rotation.x = -1.05 - 0.35 * m;
    },
  };
};

// ---------------------------------------------------------------------------
// Orcs
// ---------------------------------------------------------------------------

interface OrcOpts {
  readonly armor: number;
  readonly pants: number;
  readonly hair: boolean;
  readonly gait: Gait;
}

function orcRig(skin: THREE.MeshLambertMaterial, o: OrcOpts) {
  const group = new THREE.Group();
  const hips = pivot(group);
  const legs = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.12, 0.3, 0);
    part(leg, capsule(0.065, 0.12), mat(o.pants), 0, -0.12, 0);
    part(leg, box(0.13, 0.09, 0.18), mat(ENEMY_COLORS.boot), 0, -0.255, 0.02);
    return leg;
  });
  const torso = pivot(hips, 0, 0.3, 0);
  part(torso, taper(0.22, 0.19, 0.32, 8), skin, 0, 0.17, 0);
  part(torso, box(0.36, 0.2, 0.08), mat(o.armor), 0, 0.22, 0.17);
  part(torso, taper(0.205, 0.205, 0.06, 8), mat(ENEMY_COLORS.leather), 0, 0.03, 0);
  part(torso, box(0.07, 0.06, 0.02), mat(ENEMY_COLORS.buckle), 0, 0.03, 0.205);
  part(torso, box(0.16, 0.14, 0.02), mat(o.pants), 0, -0.06, 0.19);

  const head = pivot(torso, 0, 0.33, 0.03);
  part(head, sphere(0.16), skin, 0, 0.12, 0).scale.set(1, 0.92, 0.95);
  part(head, box(0.22, 0.08, 0.14), skin, 0, 0.03, 0.07);
  for (const side of SIDES) {
    part(head, cone(0.022, 0.08), mat(COLORS.tusk), side * 0.07, 0.1, 0.14);
    const ear = part(head, cone(0.035, 0.1), skin, side * 0.16, 0.13, 0);
    ear.rotation.z = -side * 1.2;
  }
  eyes(head, 0.15, 0.125, 0.06, 0.026);
  part(head, box(0.22, 0.035, 0.05), skin, 0, 0.185, 0.12);
  if (o.hair) part(head, cone(0.05, 0.08, 5), mat(ENEMY_COLORS.hair), 0, 0.27, -0.04);

  const arms = SIDES.map((side) => {
    const arm = pivot(torso, side * 0.27, 0.27, 0);
    arm.rotation.z = side * 0.1;
    part(arm, sphere(0.09, 8, 5), mat(o.armor), 0, 0.01, 0).scale.set(1.1, 0.8, 1.1);
    part(arm, capsule(0.058, 0.14), skin, 0, -0.12, 0);
    part(arm, taper(0.068, 0.068, 0.06), mat(ENEMY_COLORS.leather), 0, -0.18, 0);
    part(arm, sphere(0.07, 7, 5), skin, 0, -0.26, 0);
    return arm;
  });
  return { group, rig: biped(hips, torso, head, legs, arms, o.gait) };
}

const orc: Builder = (skin) => {
  const { group, rig } = orcRig(skin, {
    armor: COLORS.orcArmor,
    pants: ENEMY_COLORS.orcPants,
    hair: true,
    gait: GAITS.medium,
  });
  axe(rig.arms[0]!, -0.26);
  return { group, animate: (p) => animateBiped(rig, p) };
};

/** Shield orc: an orc in a helmet hiding behind a big metal shield. */
const shieldOrc: Builder = (skin) => {
  const { group, rig } = orcRig(skin, {
    armor: COLORS.orcArmor,
    pants: ENEMY_COLORS.orcPants,
    hair: false,
    gait: GAITS.medium,
  });
  part(rig.head, cone(0.19, 0.12, 6), mat(COLORS.orcArmor), 0, 0.25, 0);
  part(rig.head, taper(0.17, 0.17, 0.04, 8), mat(COLORS.orcArmor), 0, 0.2, 0);
  // Short sword in the right hand.
  part(rig.arms[0]!, box(0.03, 0.015, 0.22), mat(ENEMY_COLORS.blade), 0, -0.26, 0.14);
  part(rig.arms[0]!, box(0.1, 0.02, 0.02), mat(ENEMY_COLORS.bladeDark), 0, -0.26, 0.04);
  // The shield is strapped to the body, the left arm holds it.
  part(rig.torso, box(0.52, 0.6, 0.06), mat(COLORS.shield), 0.03, 0.1, 0.3);
  part(rig.torso, box(0.52, 0.05, 0.07), mat(COLORS.shieldBoss), 0.03, 0.3, 0.3);
  part(rig.torso, sphere(0.07, 7, 5), mat(COLORS.shieldBoss), 0.03, 0.1, 0.33).scale.z = 0.6;
  rig.armRest[1] = -0.9;
  rig.armSwing[1] = 0.1;
  return { group, animate: (p) => animateBiped(rig, p) };
};

/** War drummer: an orc with a big drum on its belly, beating it with two sticks. */
const drummer: Builder = (skin) => {
  const { group, rig } = orcRig(skin, {
    armor: COLORS.orcArmor,
    pants: ENEMY_COLORS.orcPants,
    hair: true,
    gait: GAITS.medium,
  });
  part(rig.head, taper(0.165, 0.165, 0.04, 8), mat(ENEMY_COLORS.sash), 0, 0.2, 0);
  part(rig.torso, cyl(0.19, 0.2, 10), mat(COLORS.drum), 0, 0.04, 0.3);
  part(rig.torso, cyl(0.185, 0.01, 10), mat(COLORS.drumSkin), 0, 0.145, 0.3);
  const strap = part(rig.torso, box(0.05, 0.42, 0.02), mat(ENEMY_COLORS.rope), 0, 0.18, 0.2);
  strap.rotation.z = 0.6;
  for (const [i, side] of SIDES.entries()) {
    const stick = pivot(rig.arms[i]!, 0, -0.26, 0);
    stick.rotation.z = -side * 0.45;
    part(stick, cyl(0.015, 0.26), mat(COLORS.staff), 0, -0.13, 0);
    part(stick, sphere(0.03, 6, 4), mat(COLORS.drumSkin), 0, -0.26, 0);
  }
  const rest = -1.25;
  return {
    group,
    animate: (p) => {
      animateBiped(rig, p);
      // Alternate stick hits, all the time (walking or not).
      const beat = Math.sin(p.time * Math.PI * ENEMY_ANIM.drumBeatHz + p.seed);
      rig.arms[0]!.rotation.x = rest - ENEMY_ANIM.drumLift * Math.max(0, beat) ** 2;
      rig.arms[1]!.rotation.x = rest - ENEMY_ANIM.drumLift * Math.max(0, -beat) ** 2;
    },
  };
};

function warlordRig(skin: THREE.MeshLambertMaterial) {
  const r = orcRig(skin, {
    armor: COLORS.warlordArmor,
    pants: COLORS.warlordArmor,
    hair: false,
    gait: GAITS.boss,
  });
  r.rig.hips.scale.setScalar(1.15);
  const { head, arms } = r.rig;
  part(head, sphere(0.17, 8, 5), mat(COLORS.warlordArmor), 0, 0.21, -0.01).scale.set(1, 0.6, 1);
  for (const side of SIDES) {
    const horn = part(head, cone(0.05, 0.26, 5), mat(COLORS.horn), side * 0.15, 0.24, 0);
    horn.rotation.z = -side * 0.6;
  }
  const crown = mat(COLORS.crown, ENEMY_GLOW.crown);
  part(head, cyl(0.11, 0.06, 8), crown, 0, 0.3, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    part(head, cone(0.025, 0.07), crown, Math.cos(a) * 0.09, 0.36, Math.sin(a) * 0.09);
  }
  axe(arms[0]!, -0.26, 1.3, true);
  return r;
}

const warlord: Builder = (skin) => {
  const { group, rig } = warlordRig(skin);
  return { group, animate: (p) => animateBiped(rig, p) };
};

/** Orc Overlord: a huge armored orc with spikes, a red cape and a crown. */
const overlord: Builder = (skin) => {
  const { group, rig } = warlordRig(skin);
  const spike = mat(COLORS.shieldBoss);
  for (const arm of rig.arms) {
    for (let i = 0; i < 3; i++) part(arm, cone(0.03, 0.12), spike, 0, 0.09, -0.06 + i * 0.06);
  }
  const capePivot = pivot(rig.torso, 0, 0.3, -0.23);
  part(capePivot, box(0.5, 0.55, 0.03), mat(COLORS.cape), 0, -0.275, 0);
  return {
    group,
    animate: (p) => {
      animateBiped(rig, p);
      capePivot.rotation.x =
        0.08 + 0.2 * p.move + Math.sin(p.phase * 2) * ENEMY_ANIM.capeFlutter * p.move;
    },
  };
};

// ---------------------------------------------------------------------------
// Robed casters (shaman, witch)
// ---------------------------------------------------------------------------

interface RobeOpts {
  readonly robe: number;
  readonly trim: number;
  /** Arm holding the staff (0 = right / -X, 1 = left / +X). */
  readonly staffArm: 0 | 1;
  readonly orb: number;
  readonly orbGlow: number;
}

const FOOT_Z = 0.22;

function robedRig(skin: THREE.MeshLambertMaterial, o: RobeOpts) {
  const group = new THREE.Group();
  const hips = pivot(group);
  const robeMat = mat(o.robe);
  const feet = SIDES.map((side) => {
    // Feet peek out from under the robe hem.
    const foot = pivot(hips, side * 0.08, 0.025, FOOT_Z);
    part(foot, box(0.08, 0.05, 0.13), mat(ENEMY_COLORS.boot), 0, 0, 0);
    return foot;
  });
  const robe = pivot(hips, 0, 0.6, 0);
  part(robe, taper(0.13, 0.3, 0.56, 8), robeMat, 0, -0.3, 0);
  part(robe, taper(0.305, 0.305, 0.04, 8), mat(o.trim), 0, -0.56, 0);

  const torso = pivot(hips, 0, 0.55, 0);
  part(torso, taper(0.12, 0.15, 0.18, 8), robeMat, 0, 0.07, 0);
  part(torso, taper(0.155, 0.155, 0.04, 8), mat(o.trim), 0, 0, 0);

  const head = pivot(torso, 0, 0.16, 0.01);
  part(head, sphere(0.13), skin, 0, 0.1, 0).scale.set(1, 0.95, 0.95);
  eyes(head, 0.12, 0.1, 0.05, 0.025);

  const arms = SIDES.map((side) => {
    const arm = pivot(torso, side * 0.16, 0.13, 0);
    arm.rotation.z = side * 0.15;
    part(arm, taper(0.045, 0.065, 0.18, 6), robeMat, 0, -0.1, 0);
    part(arm, sphere(0.042, 6, 5), skin, 0, -0.22, 0);
    return arm;
  });
  const staffArm = arms[o.staffArm]!;
  part(staffArm, cyl(0.022, 0.95), mat(COLORS.staff), 0, -0.12, 0.07);
  part(staffArm, sphere(0.075, 7, 5), mat(o.orb, o.orbGlow), 0, 0.4, 0.07);
  staffArm.rotation.z = 0;

  const rig = biped(hips, torso, head, [], arms, GAITS.robe);
  rig.armRest[o.staffArm] = -0.25;
  rig.armSwing[o.staffArm] = 0.5;
  const animate = (p: EnemyPose) => {
    animateBiped(rig, p);
    const s = Math.sin(p.phase);
    robe.rotation.z = s * ENEMY_ANIM.robeSway * p.move;
    robe.rotation.x = -0.05 * p.move;
    feet.forEach((foot, i) => {
      const k = (i === 0 ? 1 : -1) * s * p.move;
      foot.position.z = FOOT_Z + k * 0.07;
      foot.position.y = 0.025 + Math.max(0, k) * 0.03;
    });
  };
  return { group, rig, animate };
}

const shaman: Builder = (skin) => {
  const r = robedRig(skin, {
    robe: COLORS.shamanRobe,
    trim: ENEMY_COLORS.leather,
    staffArm: 0,
    orb: COLORS.shamanOrb,
    orbGlow: ENEMY_GLOW.shamanOrb,
  });
  const { head, torso, arms } = r.rig;
  // Orc-like face under a pointed hood.
  part(head, box(0.16, 0.05, 0.08), skin, 0, 0.03, 0.08);
  for (const side of SIDES)
    part(head, cone(0.015, 0.05), mat(COLORS.tusk), side * 0.05, 0.07, 0.12);
  part(head, cone(0.17, 0.22, 6), mat(COLORS.shamanRobe), 0, 0.28, -0.02);
  // Bone necklace.
  for (const x of [-0.06, 0, 0.06]) {
    const bone = part(torso, cone(0.015, 0.06), mat(ENEMY_COLORS.bone), x, 0.08, 0.13);
    bone.rotation.x = Math.PI;
  }
  // Feathers tied below the orb.
  for (const side of SIDES) {
    const f = part(arms[0]!, cone(0.02, 0.12), mat(ENEMY_COLORS.sash), side * 0.04, 0.27, 0.07);
    f.rotation.z = side * 2.6;
  }
  return { group: r.group, animate: r.animate };
};

/** Swamp witch: a tall dark robe, long hair, pointy hat and a staff with a purple orb. */
const witch: Builder = (skin) => {
  const r = robedRig(skin, {
    robe: COLORS.witchRobe,
    trim: COLORS.witchOrb,
    staffArm: 1,
    orb: COLORS.witchOrb,
    orbGlow: ENEMY_GLOW.witchOrb,
  });
  const { head } = r.rig;
  const nose = part(head, cone(0.03, 0.12, 5), skin, 0, 0.08, 0.15);
  nose.rotation.x = Math.PI / 2 + 0.3;
  part(head, box(0.26, 0.3, 0.06), mat(ENEMY_COLORS.witchHair), 0, 0.02, -0.1);
  for (const side of SIDES) {
    part(head, box(0.05, 0.22, 0.12), mat(ENEMY_COLORS.witchHair), side * 0.12, 0.03, -0.03);
  }
  part(head, cyl(0.24, 0.025, 10), mat(COLORS.witchRobe), 0, 0.19, 0);
  part(head, taper(0.08, 0.14, 0.22, 7), mat(COLORS.witchRobe), 0, 0.31, 0);
  part(head, taper(0.142, 0.142, 0.03, 7), mat(COLORS.witchOrb), 0, 0.215, 0);
  const tip = pivot(head, 0, 0.42, 0);
  part(tip, cone(0.08, 0.2, 7), mat(COLORS.witchRobe), 0, 0.09, 0);
  return {
    group: r.group,
    animate: (p) => {
      r.animate(p);
      tip.rotation.x = -0.5 + Math.sin(p.phase * 2) * 0.12 * p.move;
      tip.rotation.z = Math.sin(p.time * 1.3 + p.seed) * 0.08;
    },
  };
};

// ---------------------------------------------------------------------------
// Trolls
// ---------------------------------------------------------------------------

interface TrollOpts {
  readonly moss: boolean;
  readonly crown: boolean;
  readonly gait: Gait;
}

function trollRig(skin: THREE.MeshLambertMaterial, o: TrollOpts) {
  const group = new THREE.Group();
  const hips = pivot(group);
  const legs = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.19, 0.34, 0);
    part(leg, capsule(0.11, 0.1), skin, 0, -0.12, 0);
    part(leg, box(0.2, 0.1, 0.26), skin, 0, -0.29, 0.04);
    return leg;
  });
  const torso = pivot(hips, 0, 0.34, 0);
  part(torso, taper(0.3, 0.32, 0.14, 8), mat(ENEMY_COLORS.trollLoin), 0, 0.04, 0);
  part(torso, sphere(0.36, 9, 7), skin, 0, 0.3, 0).scale.set(1.05, 0.95, 0.85);
  part(torso, sphere(0.26), mat(ENEMY_COLORS.trollBelly), 0, 0.24, 0.12).scale.set(1, 0.9, 0.7);

  const head = pivot(torso, 0, 0.58, 0.2);
  part(head, sphere(0.2), skin, 0, 0.08, 0).scale.set(1, 0.85, 0.95);
  part(head, sphere(0.07, 6, 5), skin, 0, 0.07, 0.2).scale.set(1, 0.8, 1.3);
  part(head, box(0.3, 0.09, 0.18), skin, 0, -0.04, 0.08);
  for (const side of SIDES) {
    part(head, cone(0.025, 0.07), mat(COLORS.tusk), side * 0.1, 0.03, 0.16);
    const ear = part(head, cone(0.05, 0.12), skin, side * 0.2, 0.1, 0);
    ear.rotation.z = -side * 1.3;
  }
  eyes(head, 0.13, 0.17, 0.08, 0.028);
  if (!o.crown) part(head, cone(0.06, 0.14), mat(ENEMY_COLORS.hair), 0, 0.25, -0.03);

  const arms = SIDES.map((side) => {
    const arm = pivot(torso, side * 0.4, 0.46, 0.02);
    arm.rotation.z = side * 0.15;
    part(arm, sphere(0.13), skin, 0, 0, 0);
    part(arm, capsule(0.1, 0.28), skin, 0, -0.22, 0);
    part(arm, sphere(0.13), skin, 0, -0.48, 0);
    return arm;
  });
  const club = pivot(arms[0]!, 0, -0.48, 0);
  club.rotation.x = -1.2;
  part(club, taper(0.035, 0.09, 0.6), mat(COLORS.staff), 0, -0.3, 0);

  if (o.moss) {
    const moss = mat(COLORS.moss);
    part(head, sphere(0.15, 7, 4), moss, 0, 0.17, -0.02).scale.set(1.1, 0.45, 1.1);
    for (const arm of arms)
      part(arm, sphere(0.12, 7, 4), moss, 0, 0.07, 0).scale.set(1.1, 0.5, 1.1);
    part(torso, sphere(0.2, 7, 4), moss, 0.08, 0.42, -0.2).scale.set(1.2, 0.6, 0.6);
    part(torso, box(0.18, 0.14, 0.06), moss, -0.2, 0.15, 0.27);
  }
  if (o.crown) {
    part(head, cyl(0.15, 0.06, 8), mat(COLORS.crown, ENEMY_GLOW.crown), 0, 0.22, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      part(head, cone(0.035, 0.16), mat(COLORS.horn), Math.cos(a) * 0.13, 0.32, Math.sin(a) * 0.13);
    }
    // Bone necklace.
    for (const x of [-0.16, -0.08, 0, 0.08, 0.16]) {
      const bone = part(torso, cone(0.025, 0.09), mat(ENEMY_COLORS.bone), x, 0.52, 0.27);
      bone.rotation.x = Math.PI;
    }
  }
  return { group, rig: biped(hips, torso, head, legs, arms, o.gait) };
}

function trollBuilder(o: TrollOpts): Builder {
  return (skin) => {
    const { group, rig } = trollRig(skin, o);
    return { group, animate: (p) => animateBiped(rig, p) };
  };
}

const troll = trollBuilder({ moss: false, crown: false, gait: GAITS.heavy });
/** Swamp troll: a troll covered in moss. */
const swampTroll = trollBuilder({ moss: true, crown: false, gait: GAITS.heavy });
/** Troll King: a huge mossy troll with a crown of bones. */
const trollKing = trollBuilder({ moss: true, crown: true, gait: GAITS.boss });

// ---------------------------------------------------------------------------
// Toad
// ---------------------------------------------------------------------------

/** Swamp toad: a squat body, bulging eyes, folded hind legs; stretches out when it leaps. */
const toad: Builder = (skin) => {
  const group = new THREE.Group();
  const hips = pivot(group);
  const body = pivot(hips, 0, 0.14, 0);
  part(body, sphere(0.22, 10, 7), skin, 0, 0.04, 0).scale.set(1.05, 0.62, 1);
  part(body, sphere(0.2), mat(COLORS.toadBelly), 0, -0.02, 0.04).scale.set(0.95, 0.5, 0.95);
  part(body, sphere(0.17), skin, 0, 0.06, 0.12).scale.set(1.1, 0.6, 0.9);
  const spots = mat(ENEMY_COLORS.toadSpots);
  for (const [x, z] of [
    [-0.08, -0.05],
    [0.1, -0.1],
    [0.02, 0.04],
  ] as const) {
    part(body, sphere(0.04, 6, 3), spots, x, 0.17, z).scale.y = 0.4;
  }
  for (const side of SIDES) {
    part(body, sphere(0.065, 7, 5), skin, side * 0.1, 0.14, 0.14);
    part(body, sphere(0.045, 6, 5), mat(ENEMY_COLORS.coin), side * 0.1, 0.16, 0.18);
    part(body, box(0.05, 0.015, 0.02), mat(COLORS.eyePupil), side * 0.1, 0.16, 0.22);
  }
  part(body, box(0.24, 0.012, 0.02), mat(ENEMY_COLORS.toadMouth), 0, 0.03, 0.255);
  const throat = part(body, sphere(0.09, 7, 5), mat(COLORS.toadBelly), 0, -0.03, 0.19);

  const front = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.14, 0.12, 0.13);
    leg.rotation.z = side * 0.2;
    part(leg, capsule(0.025, 0.06), skin, 0, -0.05, 0);
    part(leg, box(0.07, 0.02, 0.07), skin, 0, -0.11, 0.02);
    return leg;
  });
  const hind = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.18, 0.12, -0.1);
    part(leg, sphere(0.09, 7, 5), skin, 0, -0.02, 0.02).scale.set(0.7, 0.7, 1.4);
    part(leg, box(0.1, 0.02, 0.14), skin, 0, -0.11, 0.04);
    return leg;
  });

  const gait = GAITS.toad;
  return {
    group,
    animate: (p) => {
      const s = Math.sin(p.phase);
      const m = p.move;
      const c = p.crouch;
      throat.scale.setScalar(
        1 + 0.3 * Math.max(0, Math.sin(p.time * Math.PI * 2 * ENEMY_ANIM.toadThroatHz + p.seed)),
      );
      if (p.leap >= 0) {
        const t = p.leap;
        const ext = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
        for (const leg of hind) leg.rotation.x = 1.3 * ext;
        for (const leg of front) leg.rotation.x = -1.0 * Math.min(1, t / 0.4);
        body.rotation.x = -0.35 * (1 - 2 * t);
        body.position.y = 0.14;
        body.scale.set(0.95, 1, 1.12);
        hips.position.y = 0;
        return;
      }
      front.forEach((leg, i) => {
        leg.rotation.x = (i === 0 ? 1 : -1) * s * gait.armSwing * m;
      });
      hind.forEach((leg, i) => {
        leg.rotation.x = (i === 0 ? -1 : 1) * s * gait.legSwing * m - 0.3 * c;
      });
      const b = breath(p);
      body.rotation.x = 0.12 * c;
      body.rotation.z = s * gait.sway * m;
      body.position.y = 0.14 - 0.04 * c;
      body.scale.set(1 + b, 1 + b - 0.15 * c, 1);
      hips.position.y = Math.abs(Math.cos(p.phase)) * gait.bob * m;
    },
  };
};

// ---------------------------------------------------------------------------
// Battering ram
// ---------------------------------------------------------------------------

const WHEEL_RADIUS = 0.14;

/** Battering ram: a heavy log with an iron head hanging under a roof on a wheeled frame. */
const ram: Builder = (skin) => {
  const group = new THREE.Group();
  const frame = pivot(group);
  const iron = mat(ENEMY_COLORS.iron);
  for (const side of SIDES) {
    part(frame, box(0.06, 0.06, 0.9), skin, side * 0.2, 0.18, 0);
    for (const z of [-0.3, 0.3]) part(frame, box(0.05, 0.46, 0.05), skin, side * 0.2, 0.43, z);
  }
  for (const z of [-0.3, 0.3]) part(frame, box(0.46, 0.05, 0.06), skin, 0, 0.18, z);
  part(frame, box(0.06, 0.06, 0.7), skin, 0, 0.66, 0);
  // Square hide roof, stretched along the log.
  const roof = pivot(frame, 0, 0.79, 0);
  roof.scale.set(1, 1, 1.5);
  part(roof, cone(0.4, 0.2, 4), mat(ENEMY_COLORS.leather), 0, 0, 0).rotation.y = Math.PI / 4;

  const wheels: THREE.Group[] = [];
  for (const z of [-0.28, 0.28]) {
    part(frame, cyl(0.025, 0.62), iron, 0, WHEEL_RADIUS, z).rotation.z = Math.PI / 2;
    for (const side of SIDES) {
      const wheel = pivot(group, side * 0.29, WHEEL_RADIUS, z);
      part(wheel, cyl(WHEEL_RADIUS, 0.05, 10), mat(ENEMY_COLORS.leather), 0, 0, 0).rotation.z =
        Math.PI / 2;
      part(wheel, box(0.07, 0.24, 0.035), iron, 0, 0, 0);
      part(wheel, box(0.07, 0.035, 0.24), iron, 0, 0, 0);
      wheels.push(wheel);
    }
  }

  const log = pivot(frame, 0, 0.62, 0);
  for (const z of [-0.25, 0.25]) part(log, cyl(0.012, 0.2), mat(ENEMY_COLORS.rope), 0, -0.1, z);
  part(log, cyl(0.14, 1.0, 8), skin, 0, -0.24, 0).rotation.x = Math.PI / 2;
  part(log, cone(0.19, 0.24, 6), mat(COLORS.ramHead), 0, -0.24, 0.6).rotation.x = Math.PI / 2;
  for (const z of [-0.3, 0.3]) {
    part(log, cyl(0.15, 0.05, 8), iron, 0, -0.24, z).rotation.x = Math.PI / 2;
  }

  return {
    group,
    animate: (p) => {
      for (const w of wheels) w.rotation.x += p.travel / WHEEL_RADIUS;
      log.rotation.x = Math.sin(p.phase) * ENEMY_ANIM.ramSwing * p.move;
      frame.position.y = Math.abs(Math.sin(p.phase * 3)) * 0.008 * p.move;
    },
  };
};

// ---------------------------------------------------------------------------

const BUILDERS: Record<EnemyId, Builder> = {
  shieldOrc,
  drummer,
  ram,
  overlord,
  toad,
  witch,
  swampTroll,
  trollKing,
  treasurer,
  goblin,
  wolf,
  orc,
  shaman,
  troll,
  warlord,
};

const SKIN_COLORS: Record<EnemyId, number> = {
  goblin: COLORS.goblin,
  wolf: COLORS.wolf,
  orc: COLORS.orc,
  shaman: COLORS.shamanSkin,
  troll: COLORS.troll,
  warlord: COLORS.warlord,
  treasurer: COLORS.treasurer,
  toad: COLORS.toad,
  witch: COLORS.witchSkin,
  swampTroll: COLORS.swampTroll,
  trollKing: COLORS.trollKing,
  shieldOrc: COLORS.shieldOrc,
  drummer: COLORS.orc,
  ram: COLORS.ramWood,
  overlord: COLORS.overlord,
};

export function createEnemyModel(type: EnemyId): EnemyModel {
  const skin = new THREE.MeshLambertMaterial({ color: SKIN_COLORS[type] });
  const { group, animate } = BUILDERS[type](skin);
  return { body: group, skin, animate };
}

// ---------------------------------------------------------------------------
// Barracks soldier (Phase 14): a human in a blue tabard, steel helmet, sword and shield.
// Same biped rig as the enemies; the sword arm plays a swing on top of the walk.
// ---------------------------------------------------------------------------

export interface SoldierModel {
  readonly body: THREE.Group;
  /** Tinted when hurt / dying. */
  readonly skin: THREE.MeshLambertMaterial;
  /** `swing` = 1 at the start of a sword blow, falling to 0 at its end (0 = no blow). */
  animate(pose: EnemyPose, swing: number): void;
}

export function createSoldierModel(): SoldierModel {
  const c = SOLDIER_LOOK.colors;
  const skin = new THREE.MeshLambertMaterial({ color: c.skin });
  const group = new THREE.Group();
  const hips = pivot(group);
  const legs = SIDES.map((side) => {
    const leg = pivot(hips, side * 0.08, 0.24, 0);
    part(leg, capsule(0.045, 0.1), mat(c.pants), 0, -0.1, 0);
    part(leg, box(0.09, 0.07, 0.14), mat(c.boot), 0, -0.21, 0.02);
    return leg;
  });
  const torso = pivot(hips, 0, 0.24, 0);
  part(torso, taper(0.13, 0.15, 0.26, 8), mat(c.mail), 0, 0.13, 0);
  // Tabard front and back with a golden cross.
  part(torso, box(0.2, 0.3, 0.03), mat(c.tabard), 0, 0.1, 0.14);
  part(torso, box(0.2, 0.3, 0.03), mat(c.tabard), 0, 0.1, -0.14);
  part(torso, box(0.04, 0.16, 0.012), mat(c.trim), 0, 0.15, 0.158);
  part(torso, box(0.12, 0.035, 0.012), mat(c.trim), 0, 0.18, 0.158);
  part(torso, taper(0.155, 0.155, 0.04, 8), mat(c.leather), 0, 0.0, 0);

  const head = pivot(torso, 0, 0.27, 0.01);
  part(head, sphere(0.1), skin, 0, 0.09, 0);
  eyes(head, 0.1, 0.085, 0.04, 0.018);
  // Helmet: steel dome, rim, nose guard and a red plume.
  part(head, sphere(0.112, 8, 5), mat(c.steel), 0, 0.13, -0.005).scale.set(1, 0.85, 1);
  part(head, taper(0.12, 0.12, 0.03, 8), mat(c.steelDark), 0, 0.12, 0);
  part(head, box(0.02, 0.07, 0.02), mat(c.steelDark), 0, 0.09, 0.105);
  part(head, box(0.025, 0.06, 0.12), mat(c.plume), 0, 0.235, -0.01);

  const arms = SIDES.map((side) => {
    const arm = pivot(torso, side * 0.17, 0.22, 0);
    arm.rotation.z = side * 0.08;
    part(arm, sphere(0.06, 7, 5), mat(c.steel), 0, 0.005, 0).scale.set(1.1, 0.8, 1.1);
    part(arm, capsule(0.038, 0.1), mat(c.mail), 0, -0.09, 0);
    part(arm, sphere(0.045, 6, 5), mat(c.leather), 0, -0.18, 0);
    return arm;
  });
  // Sword in the right hand (pointing forward when the arm hangs down).
  const sword = arms[0]!;
  part(sword, box(0.03, 0.025, 0.08), mat(c.leather), 0, -0.19, 0.03);
  part(sword, box(0.12, 0.02, 0.025), mat(c.trim), 0, -0.19, 0.075);
  part(sword, box(0.035, 0.012, 0.3), mat(c.steel), 0, -0.19, 0.235);
  // Round shield on the left forearm, facing forward.
  const shield = arms[1]!;
  const disc = part(shield, cyl(0.15, 0.03, 10), mat(c.shield), 0.02, -0.14, 0.09);
  disc.rotation.x = Math.PI / 2;
  const rim = part(shield, taper(0.155, 0.155, 0.02, 10), mat(c.shieldRim), 0.02, -0.14, 0.085);
  rim.rotation.x = Math.PI / 2;
  part(shield, sphere(0.04, 6, 4), mat(c.trim), 0.02, -0.14, 0.11).scale.z = 0.6;

  const rig = biped(hips, torso, head, legs, arms, GAITS.medium);
  rig.armRest[0] = SOLDIER_LOOK.guardSword;
  rig.armRest[1] = SOLDIER_LOOK.guardShield;
  rig.armSwing[1] = 0.2;
  return {
    body: group,
    skin,
    animate: (p, swing) => {
      animateBiped(rig, p);
      if (swing <= 0) return;
      // Raise fast (first 30 %), then strike down.
      const t = 1 - swing;
      const raised = SOLDIER_LOOK.swingRaised;
      const struck = SOLDIER_LOOK.swingStruck;
      rig.arms[0]!.rotation.x =
        t < 0.3
          ? SOLDIER_LOOK.guardSword + (raised - SOLDIER_LOOK.guardSword) * (t / 0.3)
          : raised + (struck - raised) * ((t - 0.3) / 0.7);
      rig.torso.rotation.y = Math.sin(t * Math.PI) * 0.25;
    },
  };
}
