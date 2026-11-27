import { MAX_THREAT, THREAT_LEVELS } from '../data/threat';

/** Everything a Threat level changes, all levels up to it combined. */
export interface ThreatModifiers {
  readonly level: number;
  readonly enemyHpMult: number;
  readonly priceMult: number;
  readonly enemySpeedMult: number;
  readonly castleHpDelta: number;
  readonly bossHpMult: number;
  readonly lastWaveBudgetMult: number;
  readonly skullMult: number;
}

export function clampThreat(level: number): number {
  return Math.min(MAX_THREAT, Math.max(0, Math.floor(level)));
}

/** Combines levels 1..`level` (multipliers multiply, deltas add). */
export function threatModifiers(level: number): ThreatModifiers {
  const n = clampThreat(level);
  const mods = {
    level: n,
    enemyHpMult: 1,
    priceMult: 1,
    enemySpeedMult: 1,
    castleHpDelta: 0,
    bossHpMult: 1,
    lastWaveBudgetMult: 1,
    skullMult: THREAT_LEVELS[n]?.skullMult ?? 1,
  };
  for (let i = 1; i <= n; i++) {
    const t = THREAT_LEVELS[i];
    if (!t) continue;
    mods.enemyHpMult *= t.enemyHpMult ?? 1;
    mods.priceMult *= t.priceMult ?? 1;
    mods.enemySpeedMult *= t.enemySpeedMult ?? 1;
    mods.castleHpDelta += t.castleHpDelta ?? 0;
    mods.bossHpMult *= t.bossHpMult ?? 1;
    mods.lastWaveBudgetMult *= t.lastWaveBudgetMult ?? 1;
  }
  return mods;
}
