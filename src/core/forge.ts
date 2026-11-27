import { FORGE } from '../data/forge';
import type { RandomStream } from './rng';

export type ForgeOutcome = 'success' | 'crit' | 'fail' | 'protected';

/** One line of the success-chance breakdown shown to the player. */
export interface ChancePart {
  readonly label: string;
  readonly value: number;
}

export interface ForgeChance {
  /** Final chance (0..1), capped. */
  readonly total: number;
  readonly parts: readonly ChancePart[];
}

/** Everything that modifies a forge attempt. Relics will add their own lines later. */
export interface ForgeContext {
  /** Level being forged (1..3). */
  readonly level: number;
  /** Failures in a row on this tower. */
  readonly pityStacks: number;
  /** Tower within reach of a forge altar. */
  readonly nearAltar: boolean;
}

export function forgeChance(ctx: ForgeContext): ForgeChance {
  const base = FORGE.successByLevel[ctx.level - 1] ?? 0;
  const parts: ChancePart[] = [{ label: `Base (niveau ${ctx.level})`, value: base }];
  if (ctx.pityStacks > 0) {
    parts.push({
      label: `Pitié (${ctx.pityStacks} échec${ctx.pityStacks > 1 ? 's' : ''})`,
      value: ctx.pityStacks * FORGE.pityPerFail,
    });
  }
  if (ctx.nearAltar) parts.push({ label: 'Autel de forge', value: FORGE.altarBonus });
  const sum = parts.reduce((s, p) => s + p.value, 0);
  return { total: Math.min(FORGE.maxChance, Math.max(0, sum)), parts };
}

/**
 * Rolls a forge attempt. A roll below the crit chance is a critical success (it is part of
 * the success chance, so it never makes forging easier). `canCrit` is false once a tower is
 * already "Forgée ★": its crits count as normal successes.
 */
export function rollForge(
  chance: number,
  rng: RandomStream,
  canCrit: boolean,
  protectedByStone: boolean,
): ForgeOutcome {
  const roll = rng.next();
  if (roll < chance) {
    return canCrit && roll < Math.min(FORGE.critChance, chance) ? 'crit' : 'success';
  }
  return protectedByStone ? 'protected' : 'fail';
}
