import type { Run } from '../core/runState';
import { ALL_TOWERS } from '../data/towers';
import { casinoNet } from '../core/casino';
import { CASINO_GAMES } from '../data/casino';

/**
 * One row of playtest statistics: everything useful to balance the game, nothing personal.
 * Flat keys and simple values so it maps 1:1 to spreadsheet columns.
 */
export type RunReport = Record<string, string | number | boolean>;

export interface ReportContext {
  /** 'victory' | 'defeat' | 'abandon' (left to the menu or closed the page mid-run). */
  readonly result: string;
  /** Real seconds played (pauses included). */
  readonly realSeconds: number;
  /** Seconds spent at ×2 / ×4 speed. */
  readonly fastSeconds: number;
  readonly skullsEarned: number;
  readonly campPerks: string;
  readonly playerId: string;
  readonly sessionId: string;
  readonly version: string;
}

export function buildRunReport(run: Run, ctx: ReportContext): RunReport {
  const st = run.stats;
  const bets = run.betHistory;
  const betsWon = bets.filter((b) => b.status === 'won');
  const betStakes = bets.reduce((s, b) => s + b.stake, 0);
  const betPayouts = bets.reduce((s, b) => s + b.payout, 0);
  const towersByType = Object.fromEntries(
    ALL_TOWERS.map((t) => [`towers_${t}`, run.towers.filter((x) => x.type === t).length]),
  );
  const killsByType = Object.fromEntries(
    ALL_TOWERS.map((t) => [`kills_${t}`, st.killsByTower[t] ?? 0]),
  );
  return {
    date: new Date().toISOString(),
    version: ctx.version,
    player: ctx.playerId,
    session: ctx.sessionId,
    biome: run.biome,
    threat: run.threat.level,
    seed: run.seed,
    result: ctx.result,
    wave: run.wave,
    total_waves: run.totalWaves,
    castle_hp: run.castleHp,
    castle_hp_max: run.maxCastleHp,
    minutes: Math.round((ctx.realSeconds / 60) * 10) / 10,
    fast_share: ctx.realSeconds > 0 ? Math.round((ctx.fastSeconds / ctx.realSeconds) * 100) : 0,
    gold_earned: Math.round(st.goldEarned),
    gold_left: Math.round(run.gold),
    leaks: st.leaked,
    towers: run.towers.length,
    starting_towers: run.startingTowers.join(' '),
    towers_bought: run.unlocksBought,
    ...towersByType,
    ...killsByType,
    upgrades: run.towers.reduce((s, t) => s + t.levels[0] + t.levels[1], 0),
    tiles: st.tilesPlaced,
    cards: st.cards.join(' '),
    relics: run.relics.join(' '),
    bosses_killed: st.bossesKilled,
    forge_rolls: st.forges.rolls,
    forge_kept: st.forges.kept,
    forge_legendaries: st.forges.legendaries,
    bets: bets.length,
    bets_won: betsWon.length,
    bets_net: Math.round(betPayouts - betStakes),
    slot_spins: st.slots.spins,
    slot_net: Math.round(st.slots.goldWon - st.slots.goldSpent),
    casino_games: CASINO_GAMES.reduce((n, g) => n + st.casino.games[g].games, 0),
    casino_net: Math.round(casinoNet(st.casino)),
    roulette_games: st.casino.games.roulette.games,
    roulette_wagered: st.casino.games.roulette.wagered,
    roulette_won: st.casino.games.roulette.won,
    blackjack_games: st.casino.games.blackjack.games,
    blackjack_wagered: st.casino.games.blackjack.wagered,
    blackjack_won: st.casino.games.blackjack.won,
    free_chips_used: st.casino.freeChips.used,
    treasurers_seen: st.treasurers.spawned,
    treasurers_killed: st.treasurers.killed,
    chests: st.chestsOpened,
    mines: run.mines.length,
    mine_levels: run.mines.reduce((s, m) => s + m.level, 0),
    mines_collapsed: st.minesCollapsed,
    extractors: run.extractors.length,
    mana_efficiency:
      st.mana.magicSeconds > 0
        ? Math.round((100 * st.mana.efficientSeconds) / st.mana.magicSeconds)
        : 100,
    skulls: ctx.skullsEarned,
    camp_perks: ctx.campPerks,
  };
}
