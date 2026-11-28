import {
  BET_RULES,
  BETS,
  type BetId,
  type BetRequirement,
  type BetWaveModifier,
} from '../data/bets';
import { ENEMIES, type EnemyId } from '../data/enemies';
import type { TowerId } from '../data/towers';
import type { RandomStream } from './rng';

/** A bet proposed during the preparation. */
export interface BetOffer {
  readonly id: BetId;
  readonly odds: number;
  /** Blitz only: the wave must end before this many seconds. */
  readonly blitzSeconds?: number;
}

export type BetStatus = 'pending' | 'won' | 'lost' | 'refunded';

export interface ActiveBet extends BetOffer {
  readonly stake: number;
  status: BetStatus;
}

/** Everything the bets need to know about the wave being played. */
export interface WaveTracker {
  leaks: number;
  kills: number;
  cannonKills: number;
  /** A Troll or the boss was finished by a Wizard tower. */
  heavyKilledByWizard: boolean;
  treasurerSpawned: boolean;
  treasurerKilled: boolean;
}

export function newWaveTracker(): WaveTracker {
  return {
    leaks: 0,
    kills: 0,
    cannonKills: 0,
    heavyKilledByWizard: false,
    treasurerSpawned: false,
    treasurerKilled: false,
  };
}

/** Records a kill (towerType = the tower that got the kill, if any). */
export function trackKill(t: WaveTracker, enemy: EnemyId, towerType: TowerId | undefined): void {
  t.kills++;
  if (towerType === 'cannon') t.cannonKills++;
  if (towerType === 'wizard' && ENEMIES[enemy].heavy) {
    t.heavyKilledByWizard = true;
  }
}

/** Combined wave modifier of the challenge bets placed (all 1 when none). */
export function betWaveModifier(bets: readonly BetOffer[]): Required<BetWaveModifier> {
  const out = { enemyMult: 1, hpMult: 1, speedMult: 1 };
  for (const b of bets) {
    const m = BETS[b.id].waveModifier;
    if (!m) continue;
    out.enemyMult *= m.enemyMult ?? 1;
    out.hpMult *= m.hpMult ?? 1;
    out.speedMult *= m.speedMult ?? 1;
  }
  return out;
}

/** The bet id still exists (a save from an older version may hold removed bets). */
export function isKnownBet(id: string): id is BetId {
  return Object.hasOwn(BETS, id);
}

/** What the game knows when drawing bets. */
export interface BetContext {
  readonly unlocked: ReadonlySet<TowerId>;
  /** The next wave contains a Troll or the boss. */
  readonly heavyEnemy: boolean;
  /** The Goblin Treasurer exists in the game (Phase 6). */
  readonly treasurer: boolean;
  readonly blitzSeconds: number;
  /** Added to every odd (relics, Phase 6). */
  readonly oddsBonus: number;
}

function meets(req: BetRequirement, ctx: BetContext): boolean {
  switch (req) {
    case 'cannon':
      return ctx.unlocked.has('cannon');
    case 'wizard':
      return ctx.unlocked.has('wizard');
    case 'heavyEnemy':
      return ctx.heavyEnemy;
    case 'treasurer':
      return ctx.treasurer;
  }
}

export function availableBets(ctx: BetContext): BetId[] {
  return (Object.keys(BETS) as BetId[]).filter((id) =>
    (BETS[id].requires ?? []).every((r) => meets(r, ctx)),
  );
}

/** Draws distinct bets for a preparation. */
export function drawBets(ctx: BetContext, rng: RandomStream): BetOffer[] {
  return rng
    .shuffle(availableBets(ctx))
    .slice(0, BET_RULES.offers)
    .map((id) => ({
      id,
      odds: BETS[id].odds + ctx.oddsBonus,
      ...(id === 'blitz' ? { blitzSeconds: ctx.blitzSeconds } : {}),
    }));
}

/**
 * Status of a bet. With `final` (the wave is over) a pending bet is decided; otherwise it
 * is only decided early when the outcome can no longer change (e.g. a leak for Sans fuite).
 */
export function evaluateBet(
  bet: BetOffer,
  t: WaveTracker,
  waveTime: number,
  final: boolean,
): BetStatus {
  switch (bet.id) {
    case 'noLeak':
    case 'horde':
    case 'tough':
    case 'swift':
      if (t.leaks > 0) return 'lost';
      return final ? 'won' : 'pending';
    case 'blitz':
      if (waveTime > (bet.blitzSeconds ?? 0)) return 'lost';
      return final ? 'won' : 'pending';
    case 'artillery':
      if (!final) return 'pending';
      return t.kills > 0 && t.cannonKills / t.kills > BET_RULES.artilleryShare ? 'won' : 'lost';
    case 'coupDeGrace':
      if (t.heavyKilledByWizard) return 'won';
      return final ? 'lost' : 'pending';
    case 'bounty':
      if (t.treasurerKilled) return 'won';
      if (!final) return 'pending';
      return t.treasurerSpawned ? 'lost' : 'refunded';
  }
}

/** Progress shown in the in-wave gauge: a 0..1 bar and a short text. */
export function betProgress(
  bet: BetOffer,
  t: WaveTracker,
  waveTime: number,
): { ratio: number; text: string } {
  switch (bet.id) {
    case 'noLeak':
    case 'horde':
    case 'tough':
    case 'swift':
      return {
        ratio: t.leaks > 0 ? 0 : 1,
        text: t.leaks > 0 ? `${t.leaks} fuite(s)` : 'Aucune fuite',
      };
    case 'blitz': {
      const limit = bet.blitzSeconds ?? 1;
      return {
        ratio: Math.min(1, waveTime / limit),
        text: `${Math.floor(waveTime)} s / ${limit} s`,
      };
    }
    case 'artillery': {
      const share = t.kills > 0 ? t.cannonKills / t.kills : 0;
      return { ratio: share, text: `Canons : ${Math.round(share * 100)} % des kills` };
    }
    case 'coupDeGrace':
      return {
        ratio: t.heavyKilledByWizard ? 1 : 0,
        text: t.heavyKilledByWizard ? 'Achevé par un Sorcier !' : 'En attente…',
      };
    case 'bounty':
      return {
        ratio: t.treasurerKilled ? 1 : 0,
        text: t.treasurerSpawned ? 'Le Trésorier est là !' : 'Pas encore de Trésorier',
      };
  }
}

/** Blitz limit for a wave: last spawn + part of the walk on the shortest route. */
export function blitzSeconds(lastSpawn: number, shortestRoute: number, avgSpeed: number): number {
  const walk = avgSpeed > 0 ? shortestRoute / avgSpeed : 0;
  return Math.ceil(lastSpawn + walk * BET_RULES.blitzWalkFraction);
}
