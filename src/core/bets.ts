import { BET_RULES, BETS, type BetId, type BetRequirement } from '../data/bets';
import type { EnemyId } from '../data/enemies';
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
  /** Builds, upgrades, forges, mines done during the wave. */
  buildActions: number;
  kills: number;
  cannonKills: number;
  /** Times (wave seconds) of the last kills, for Massacre. */
  killTimes: number[];
  /** Most kills seen inside the Massacre window. */
  bestBurst: number;
  /** A Troll or the boss was finished by a Wizard tower. */
  heavyKilledByWizard: boolean;
  treasurerSpawned: boolean;
  treasurerKilled: boolean;
}

export function newWaveTracker(): WaveTracker {
  return {
    leaks: 0,
    buildActions: 0,
    kills: 0,
    cannonKills: 0,
    killTimes: [],
    bestBurst: 0,
    heavyKilledByWizard: false,
    treasurerSpawned: false,
    treasurerKilled: false,
  };
}

/** Records a kill (towerType = the tower that got the kill, if any). */
export function trackKill(
  t: WaveTracker,
  enemy: EnemyId,
  towerType: TowerId | undefined,
  time: number,
): void {
  t.kills++;
  if (towerType === 'cannon') t.cannonKills++;
  if (towerType === 'wizard' && (enemy === 'troll' || enemy === 'warlord')) {
    t.heavyKilledByWizard = true;
  }
  t.killTimes.push(time);
  const from = time - BET_RULES.massacreWindow;
  while (t.killTimes.length > 0 && (t.killTimes[0] as number) < from) t.killTimes.shift();
  t.bestBurst = Math.max(t.bestBurst, t.killTimes.length);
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
      if (t.leaks > 0) return 'lost';
      return final ? 'won' : 'pending';
    case 'blitz':
      if (waveTime > (bet.blitzSeconds ?? 0)) return 'lost';
      return final ? 'won' : 'pending';
    case 'lazyBuilder':
      if (t.buildActions > 0) return 'lost';
      return final ? 'won' : 'pending';
    case 'artillery':
      if (!final) return 'pending';
      return t.kills > 0 && t.cannonKills / t.kills > BET_RULES.artilleryShare ? 'won' : 'lost';
    case 'massacre':
      if (t.bestBurst >= BET_RULES.massacreKills) return 'won';
      return final ? 'lost' : 'pending';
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
    case 'lazyBuilder':
      return {
        ratio: t.buildActions > 0 ? 0 : 1,
        text: t.buildActions > 0 ? 'Vous avez construit…' : 'Ne touchez à rien !',
      };
    case 'artillery': {
      const share = t.kills > 0 ? t.cannonKills / t.kills : 0;
      return { ratio: share, text: `Canons : ${Math.round(share * 100)} % des kills` };
    }
    case 'massacre':
      return {
        ratio: Math.min(1, t.bestBurst / BET_RULES.massacreKills),
        text: `Record : ${t.bestBurst} / ${BET_RULES.massacreKills} en 3 s`,
      };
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
