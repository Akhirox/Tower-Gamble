import * as THREE from 'three';
import type { EnemyId } from '../data/enemies';
import { COLORS } from '../data/render';

/**
 * Low-poly enemy models made of primitives. Each model faces +Z and stands on y = 0.
 * `skin` is the material tinted for status effects (burn, stun, enrage); it is a fresh
 * material per model, everything else is shared.
 */
export interface EnemyModel {
  readonly body: THREE.Group;
  readonly skin: THREE.MeshLambertMaterial;
}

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
function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `b${w},${h},${d}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}
function cone(r: number, h: number, seg = 4): THREE.BufferGeometry {
  const key = `c${r},${h},${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.ConeGeometry(r, h, seg);
    geoCache.set(key, g);
  }
  return g;
}
function cyl(r: number, h: number, seg = 6): THREE.BufferGeometry {
  const key = `y${r},${h},${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(r, r, h, seg);
    geoCache.set(key, g);
  }
  return g;
}

function part(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  group.add(m);
  return m;
}

/** Two white eyes with pupils on a face at depth z. */
function eyes(g: THREE.Group, y: number, z: number, spread: number, size: number): void {
  for (const side of [-1, 1]) {
    part(g, box(size, size, 0.02), mat(COLORS.eyeWhite), side * spread, y, z);
    part(
      g,
      box(size * 0.45, size * 0.55, 0.02),
      mat(COLORS.eyePupil),
      side * spread,
      y - 0.01,
      z + 0.012,
    );
  }
}

function goblin(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  const s = 0.42;
  part(g, box(s, s, s), skin, 0, s / 2, 0);
  eyes(g, s * 0.68, s / 2 + 0.011, s * 0.2, s * 0.22);
  for (const side of [-1, 1]) {
    const ear = part(g, cone(0.05, 0.15), skin, side * (s / 2 + 0.06), s * 0.75, 0);
    ear.rotation.z = (-side * Math.PI) / 2;
  }
  return g;
}

function wolf(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, box(0.3, 0.26, 0.58), skin, 0, 0.3, 0);
  for (const [x, z] of [
    [-0.1, 0.2],
    [0.1, 0.2],
    [-0.1, -0.2],
    [0.1, -0.2],
  ] as const) {
    part(g, box(0.07, 0.18, 0.07), skin, x, 0.09, z);
  }
  part(g, box(0.26, 0.24, 0.24), skin, 0, 0.46, 0.34);
  part(g, box(0.14, 0.1, 0.12), skin, 0, 0.4, 0.5);
  eyes(g, 0.5, 0.461, 0.07, 0.06);
  for (const side of [-1, 1]) part(g, cone(0.04, 0.12), skin, side * 0.08, 0.63, 0.3);
  const tail = part(g, box(0.06, 0.06, 0.24), skin, 0, 0.38, -0.36);
  tail.rotation.x = 0.6;
  return g;
}

function orc(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, box(0.52, 0.56, 0.42), skin, 0, 0.28, 0);
  part(g, box(0.58, 0.24, 0.48), mat(COLORS.orcArmor), 0, 0.34, 0);
  part(g, box(0.36, 0.3, 0.34), skin, 0, 0.72, 0.02);
  eyes(g, 0.78, 0.191, 0.08, 0.07);
  for (const side of [-1, 1]) part(g, cone(0.025, 0.1), mat(COLORS.tusk), side * 0.09, 0.66, 0.2);
  for (const side of [-1, 1]) part(g, box(0.14, 0.42, 0.14), skin, side * 0.34, 0.34, 0.02);
  return g;
}

function shaman(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, cone(0.3, 0.62, 6), mat(COLORS.shamanRobe), 0, 0.31, 0);
  part(g, box(0.3, 0.28, 0.28), skin, 0, 0.74, 0);
  eyes(g, 0.78, 0.141, 0.07, 0.06);
  part(g, cone(0.2, 0.26, 6), mat(COLORS.shamanRobe), 0, 1.0, 0);
  part(g, cyl(0.025, 0.9), mat(COLORS.staff), 0.3, 0.45, 0.1);
  part(g, box(0.1, 0.1, 0.1), mat(COLORS.shamanOrb, 0x2a7a20), 0.3, 0.94, 0.1);
  return g;
}

function troll(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, box(0.72, 0.8, 0.56), skin, 0, 0.46, 0);
  part(g, box(0.38, 0.34, 0.36), skin, 0, 1.0, 0.1);
  eyes(g, 1.04, 0.281, 0.09, 0.07);
  part(g, box(0.16, 0.08, 0.08), skin, 0, 0.96, 0.31);
  for (const side of [-1, 1]) {
    part(g, box(0.2, 0.7, 0.22), skin, side * 0.48, 0.44, 0.04);
    part(g, box(0.22, 0.24, 0.24), skin, side * 0.2, 0.1, 0);
  }
  return g;
}

function warlord(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, box(0.62, 0.62, 0.46), skin, 0, 0.36, 0);
  part(g, box(0.7, 0.34, 0.52), mat(COLORS.warlordArmor), 0, 0.5, 0);
  part(g, box(0.4, 0.34, 0.36), skin, 0, 0.86, 0.02);
  eyes(g, 0.9, 0.201, 0.09, 0.07);
  for (const side of [-1, 1]) {
    part(g, cone(0.03, 0.12), mat(COLORS.tusk), side * 0.1, 0.78, 0.2);
    const horn = part(g, cone(0.06, 0.3), mat(COLORS.horn), side * 0.24, 1.08, 0);
    horn.rotation.z = -side * 0.5;
    part(g, box(0.18, 0.18, 0.2), mat(COLORS.warlordArmor), side * 0.44, 0.66, 0);
    part(g, box(0.15, 0.46, 0.15), skin, side * 0.42, 0.36, 0.02);
  }
  part(g, cyl(0.16, 0.1, 6), mat(COLORS.crown, 0x4a3500), 0, 1.07, 0.02);
  return g;
}

/** Goblin Treasurer: a golden goblin carrying a big sack of coins, with a crown of coins. */
function treasurer(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = goblin(skin);
  const sack = part(g, new THREE.SphereGeometry(0.2, 8, 6), mat(COLORS.sack), 0, 0.36, -0.28);
  sack.scale.set(1, 1.15, 0.9);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    part(
      g,
      cyl(0.05, 0.02, 8),
      mat(COLORS.crown, 0x6a4a00),
      Math.cos(a) * 0.12,
      0.47,
      Math.sin(a) * 0.12 - 0.02,
    );
  }
  return g;
}

/** Swamp toad: a squat body with big eyes on top and folded hind legs. */
function toad(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, box(0.44, 0.24, 0.42), skin, 0, 0.16, 0);
  part(g, box(0.36, 0.06, 0.34), mat(COLORS.toadBelly), 0, 0.05, 0.02);
  for (const side of [-1, 1]) {
    part(g, box(0.12, 0.12, 0.12), skin, side * 0.12, 0.32, 0.12);
    part(g, box(0.06, 0.07, 0.02), mat(COLORS.eyePupil), side * 0.12, 0.33, 0.19);
    part(g, box(0.12, 0.12, 0.24), skin, side * 0.25, 0.08, -0.08);
  }
  return g;
}

/** Swamp witch: a tall dark robe, pointy hat and a glowing purple orb. */
function witch(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  part(g, cone(0.28, 0.7, 6), mat(COLORS.witchRobe), 0, 0.35, 0);
  part(g, box(0.26, 0.26, 0.26), skin, 0, 0.8, 0);
  eyes(g, 0.83, 0.131, 0.06, 0.05);
  part(g, cyl(0.24, 0.03, 8), mat(COLORS.witchRobe), 0, 0.95, 0);
  const hat = part(g, cone(0.15, 0.42, 6), mat(COLORS.witchRobe), 0, 1.17, -0.02);
  hat.rotation.x = -0.2;
  part(g, cyl(0.02, 0.85), mat(COLORS.staff), -0.28, 0.43, 0.08);
  part(g, new THREE.SphereGeometry(0.08, 8, 6), mat(COLORS.witchOrb, 0x5a1a9a), -0.28, 0.9, 0.08);
  return g;
}

/** Swamp troll: a troll covered in moss. */
function swampTroll(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = troll(skin);
  part(g, box(0.5, 0.12, 0.4), mat(COLORS.moss), 0, 1.2, 0.05);
  for (const [x, y, z] of [
    [-0.22, 0.7, 0.28],
    [0.26, 0.4, 0.28],
    [0.1, 0.85, -0.28],
  ] as const) {
    part(g, box(0.18, 0.14, 0.06), mat(COLORS.moss), x, y, z);
  }
  return g;
}

/** Troll King: a huge mossy troll with a crown of bones. */
function trollKing(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = swampTroll(skin);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    part(g, cone(0.04, 0.2), mat(COLORS.horn), Math.cos(a) * 0.15, 1.36, Math.sin(a) * 0.15 + 0.1);
  }
  part(g, cyl(0.2, 0.08, 8), mat(COLORS.crown, 0x4a3500), 0, 1.24, 0.1);
  return g;
}

/** Shield orc: an orc hiding behind a big metal shield. */
function shieldOrc(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = orc(skin);
  part(g, box(0.56, 0.62, 0.06), mat(COLORS.shield), 0, 0.4, 0.3);
  part(g, box(0.12, 0.12, 0.04), mat(COLORS.shieldBoss), 0, 0.42, 0.34);
  part(g, cone(0.2, 0.18, 4), mat(COLORS.orcArmor), 0, 0.96, 0.02);
  return g;
}

/** War drummer: an orc with a big drum on its belly. */
function drummer(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = orc(skin);
  const drum = part(g, cyl(0.2, 0.22, 10), mat(COLORS.drum), 0, 0.36, 0.3);
  drum.rotation.x = Math.PI / 2;
  const top = part(g, cyl(0.19, 0.01, 10), mat(COLORS.drumSkin), 0, 0.36, 0.42);
  top.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    const stick = part(g, cyl(0.015, 0.3), mat(COLORS.staff), side * 0.18, 0.58, 0.36);
    stick.rotation.x = 0.8;
  }
  return g;
}

/** Battering ram: a heavy log with an iron head on a wheeled frame. */
function ram(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = new THREE.Group();
  const log = part(g, cyl(0.16, 1.0, 8), skin, 0, 0.38, 0);
  log.rotation.x = Math.PI / 2;
  const head = part(g, cone(0.2, 0.26, 6), mat(COLORS.ramHead), 0, 0.38, 0.6);
  head.rotation.x = Math.PI / 2;
  part(g, box(0.46, 0.08, 0.8), mat(COLORS.ramWood), 0, 0.18, 0);
  part(g, cone(0.36, 0.3, 4), mat(COLORS.ramWood), 0, 0.72, -0.05);
  for (const side of [-1, 1]) {
    for (const z of [-0.28, 0.28]) {
      const wheel = part(g, cyl(0.13, 0.06, 8), mat(COLORS.ramHead), side * 0.26, 0.13, z);
      wheel.rotation.z = Math.PI / 2;
    }
  }
  return g;
}

/** Orc Overlord: a huge armored orc with spikes, a red cape and a crown. */
function overlord(skin: THREE.MeshLambertMaterial): THREE.Group {
  const g = warlord(skin);
  part(g, box(0.62, 0.7, 0.04), mat(COLORS.cape), 0, 0.5, -0.27);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      part(g, cone(0.035, 0.14), mat(COLORS.shieldBoss), side * 0.44, 0.78, -0.08 + i * 0.08);
    }
  }
  return g;
}

const BUILDERS: Record<EnemyId, (skin: THREE.MeshLambertMaterial) => THREE.Group> = {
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
  return { body: BUILDERS[type](skin), skin };
}
