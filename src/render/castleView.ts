import * as THREE from 'three';
import { CASTLE_LOOK as L } from '../data/castleLook';
import { COLORS } from '../data/render';
import { texturedMaterial } from './terrainView';

/**
 * The player's castle: a stone keep with a pyramid roof and windows, a crenellated curtain
 * wall with four round corner towers, a gatehouse with a wooden door facing +Z, and
 * banners on the towers. Built at "castle units" then scaled by COLORS.castleScale.
 * The flags wave: call {@link animateCastle} every frame.
 */
export function createCastleMesh(): THREE.Group {
  const group = new THREE.Group();
  const flat = { flatShading: true };
  const stone = texturedMaterial('stone', L.stone, flat);
  const stoneDark = texturedMaterial('stone', L.stoneDark, flat);
  const roof = new THREE.MeshLambertMaterial({ color: L.roof, ...flat });
  const roofDark = new THREE.MeshLambertMaterial({ color: L.roofDark, ...flat });
  const wood = texturedMaterial('planks', L.wood, flat);
  const iron = new THREE.MeshLambertMaterial({ color: L.iron, ...flat });
  const gold = new THREE.MeshLambertMaterial({ color: L.gold, emissive: 0x3a2800, ...flat });
  const glass = new THREE.MeshLambertMaterial({ color: L.window, emissive: 0x8a5a10 });
  const banner = new THREE.MeshLambertMaterial({
    color: L.banner,
    side: THREE.DoubleSide,
    ...flat,
  });
  const trim = new THREE.MeshLambertMaterial({ color: L.bannerTrim, ...flat });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  // Plinth.
  add(new THREE.BoxGeometry(0.96, 0.06, 0.96), stoneDark, 0, 0.03, 0);

  // Curtain walls with merlons on the 4 sides.
  const h = L.wallHalf;
  const merlon = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const wall = add(new THREE.BoxGeometry(h * 2, L.wallHeight, 0.08), stone, 0, 0, 0);
    wall.position.set(Math.sin(a) * h, 0.06 + L.wallHeight / 2, Math.cos(a) * h);
    wall.rotation.y = a;
    for (let i = -2; i <= 2; i++) {
      const m = add(merlon, stone, 0, 0, 0);
      const along = i * 0.12;
      m.position.set(
        Math.sin(a) * h + Math.cos(a) * along,
        0.06 + L.wallHeight + 0.035,
        Math.cos(a) * h - Math.sin(a) * along,
      );
    }
  }

  // Gatehouse on +Z: two buttresses, an arch, a wooden door with iron straps.
  for (const sx of [-1, 1]) {
    add(
      new THREE.BoxGeometry(0.08, L.wallHeight + 0.1, 0.14),
      stoneDark,
      sx * 0.12,
      0.06 + (L.wallHeight + 0.1) / 2,
      h + 0.02,
    );
  }
  add(new THREE.BoxGeometry(0.32, 0.08, 0.14), stoneDark, 0, 0.06 + L.wallHeight + 0.04, h + 0.02);
  add(new THREE.BoxGeometry(0.16, 0.22, 0.02), wood, 0, 0.06 + 0.11, h + 0.05);
  for (const y of [0.1, 0.22]) add(new THREE.BoxGeometry(0.17, 0.02, 0.025), iron, 0, y, h + 0.055);
  add(
    new THREE.CylinderGeometry(0.08, 0.08, 0.025, 10, 1, false, 0, Math.PI),
    wood,
    0,
    0.28,
    h + 0.05,
  ).rotation.set(Math.PI / 2, 0, Math.PI / 2);

  // Four round corner towers with roofs, finials and banners.
  const flags: THREE.Object3D[] = [];
  const towerGeo = new THREE.CylinderGeometry(
    L.towerRadius,
    L.towerRadius * 1.12,
    L.towerHeight,
    10,
  );
  const bandGeo = new THREE.CylinderGeometry(L.towerRadius * 1.15, L.towerRadius * 1.15, 0.04, 10);
  const capGeo = new THREE.ConeGeometry(L.towerRadius * 1.45, 0.3, 10);
  const slitGeo = new THREE.BoxGeometry(0.025, 0.08, 0.02);
  [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ].forEach(([x, z], i) => {
    const tx = x ?? 0;
    const tz = z ?? 0;
    add(towerGeo, stone, tx, 0.06 + L.towerHeight / 2, tz);
    add(bandGeo, stoneDark, tx, 0.06 + L.towerHeight - 0.02, tz);
    add(capGeo, i % 2 === 0 ? roof : roofDark, tx, 0.06 + L.towerHeight + 0.15, tz);
    add(new THREE.SphereGeometry(0.025, 6, 4), gold, tx, 0.06 + L.towerHeight + 0.33, tz);
    // Arrow slit facing outward.
    const out = Math.atan2(tx, tz);
    const slit = add(
      slitGeo,
      iron,
      tx + Math.sin(out) * L.towerRadius,
      0.06 + L.towerHeight * 0.6,
      tz + Math.cos(out) * L.towerRadius,
    );
    slit.rotation.y = out;
    // Banners on the two front towers.
    if (tz > 0) {
      const pole = add(
        new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4),
        iron,
        tx,
        0.06 + L.towerHeight + 0.42,
        tz,
      );
      const flagPivot = new THREE.Group();
      flagPivot.position.set(tx, pole.position.y + 0.07, tz);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, 0.09).translate(0.08, 0, 0),
        banner,
      );
      flagPivot.add(flag);
      group.add(flagPivot);
      flags.push(flagPivot);
    }
  });

  // Keep: tall block, windows, crenellated top, pyramid roof, great banner.
  const k = L.keepSize;
  add(new THREE.BoxGeometry(k, L.keepHeight, k), stone, 0, 0.06 + L.keepHeight / 2, -0.04);
  add(
    new THREE.BoxGeometry(k + 0.04, 0.05, k + 0.04),
    stoneDark,
    0,
    0.06 + L.keepHeight * 0.55,
    -0.04,
  );
  const winGeo = new THREE.BoxGeometry(0.06, 0.1, 0.02);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (const y of [0.32, 0.62]) {
      const w = add(
        winGeo,
        glass,
        Math.sin(a) * (k / 2 + 0.005),
        0.06 + y,
        -0.04 + Math.cos(a) * (k / 2 + 0.005),
      );
      w.rotation.y = a;
    }
  }
  for (let i = 0; i < 4; i++) {
    for (const t of [-1, 0, 1]) {
      const a = (i * Math.PI) / 2;
      const m = add(merlon, stoneDark, 0, 0, 0);
      m.position.set(
        Math.sin(a) * (k / 2) + Math.cos(a) * t * 0.13,
        0.06 + L.keepHeight + 0.035,
        -0.04 + Math.cos(a) * (k / 2) - Math.sin(a) * t * 0.13,
      );
    }
  }
  const keepRoof = add(
    new THREE.ConeGeometry(k * 0.62, 0.34, 4),
    roof,
    0,
    0.06 + L.keepHeight + 0.2,
    -0.04,
  );
  keepRoof.rotation.y = Math.PI / 4;
  add(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 4), iron, 0, 0.06 + L.keepHeight + 0.5, -0.04);
  const bigPivot = new THREE.Group();
  bigPivot.position.set(0, 0.06 + L.keepHeight + 0.6, -0.04);
  const bigFlag = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.13).translate(0.12, 0, 0), banner);
  const bigTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.02, 0.012).translate(0.12, -0.065, 0),
    trim,
  );
  bigPivot.add(bigFlag, bigTrim);
  group.add(bigPivot);
  flags.push(bigPivot);

  group.userData.flags = flags;
  group.scale.setScalar(COLORS.castleScale);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}

/** Waves the castle banners (render time in seconds). */
export function animateCastle(castle: THREE.Group, time: number): void {
  const flags = castle.userData.flags as THREE.Object3D[] | undefined;
  flags?.forEach((f, i) => {
    f.rotation.y = Math.sin(time * L.flagSpeed + i * 1.3) * L.flagSwing;
  });
}
