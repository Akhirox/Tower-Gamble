/** Economy (ROADMAP 3.5). */
export const ECONOMY = {
  startingGold: 300,
  /**
   * Starting help for a slow start (Phase 14): the run starts with at least enough gold to
   * build `copies` of the cheapest picked tower with strong direct damage (or, without any,
   * of the cheapest picked tower). E.g. Wizard, Ice, Fire: 2 Wizards = 500 gold, so +200.
   * A trio with the Crossbow (2 x 100 < 300): +0.
   */
  startBonus: { copies: 2 },
  castleHp: 20,
  /** End-of-wave bonus: base + perWave * wave number. */
  waveBonusBase: 80,
  waveBonusPerWave: 15,
} as const;
