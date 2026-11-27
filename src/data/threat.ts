/** Threat levels (ROADMAP 3.13): optional difficulty inside each biome, cumulative. */
export interface ThreatLevelDef {
  /** What this level adds (shown before the run). */
  readonly label: string;
  /** What this level adds on top of the previous ones (the run combines them all). */
  readonly enemyHpMult?: number;
  readonly priceMult?: number;
  readonly enemySpeedMult?: number;
  readonly castleHpDelta?: number;
  readonly bossHpMult?: number;
  /** Budget multiplier of the last wave (an elite wave). */
  readonly lastWaveBudgetMult?: number;
  /** Crânes d'or multiplier when playing at this level (the value of the level, not a product). */
  readonly skullMult: number;
}

export const THREAT_LEVELS: readonly ThreatLevelDef[] = [
  { label: 'Normal', skullMult: 1 },
  { label: 'Ennemis +5 % de PV', enemyHpMult: 1.05, skullMult: 1.25 },
  { label: 'Ennemis +5 % de vitesse', enemySpeedMult: 1.05, skullMult: 1.5 },
  { label: 'Château à 16 PV au lieu de 20', castleHpDelta: -4, skullMult: 1.75 },
  { label: 'Tours et améliorations +5 % plus chères', priceMult: 1.05, skullMult: 2 },
  {
    label: 'Ennemis encore +5 % de PV, boss +25 % de PV, dernière vague d’élite (+50 % d’ennemis)',
    enemyHpMult: 1.05,
    bossHpMult: 1.25,
    lastWaveBudgetMult: 1.5,
    skullMult: 2.5,
  },
];

export const MAX_THREAT = THREAT_LEVELS.length - 1;
