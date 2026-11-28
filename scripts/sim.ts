/**
 * Headless simulator (ROADMAP Phase 9): plays N runs with AI players, using src/core only.
 *
 *   npm run sim -- --runs 40 --biome all --threat 0-5 --strategy greedy,gambler
 *
 * Options (all optional):
 *   --runs N            runs per biome x Threat x strategy (default 20)
 *   --biome LIST        plains,swamp,fortress or "all" (default all)
 *   --threat LIST       e.g. 0 | 0,2 | 0-5 | all (default 0)
 *   --strategy LIST     greedy,cautious,gambler or "all" (default all)
 *   --trio LIST         starting towers, e.g. crossbow,ice,fire ; several separated by "/",
 *                       or "all" for every trio of SIM_AI.trios (default SIM_AI.defaultTrio)
 *   --seed-start N      first seed (default 1); run i uses seed N + i
 *   --workers N         parallel processes (default: CPU count - 1)
 *   --out DIR           output folder (default sim-results)
 *
 * Writes <out>/<timestamp>.csv (one line per run) and <out>/<timestamp>-bets.csv (every bet
 * that was available at every wave, judged at the end of the wave), then prints a summary.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Run } from '../src/core/runState';
import { BETS, type BetId } from '../src/data/bets';
import { CASINO } from '../src/data/casino';
import { BIOME_ORDER, type BiomeId } from '../src/data/biomes';
import { MAX_THREAT } from '../src/data/threat';
import { SIM_AI } from '../src/data/sim';
import { ALL_TOWERS, type TowerId } from '../src/data/towers';
import { playRun, STRATEGIES, type Strategy } from '../src/sim/ai';

interface Job {
  index: number;
  seed: number;
  biome: BiomeId;
  threat: number;
  strategy: Strategy;
  /** Starting towers, comma separated. */
  trio: string;
}

interface BetRow {
  wave: number;
  id: BetId;
  offered: boolean;
  confidence: number;
  status: string;
  metric: number;
}

interface Row {
  index: number;
  seed: number;
  biome: BiomeId;
  threat: number;
  strategy: Strategy;
  trio: string;
  result: string;
  wave: number;
  castleHp: number;
  goldEarned: number;
  goldLeft: number;
  towersBuilt: number;
  forgeRolls: number;
  forgeKept: number;
  forgeLegendaries: number;
  betsPlaced: number;
  betsWon: number;
  betsLost: number;
  betsRefunded: number;
  betsStaked: number;
  betsNet: number;
  slotSpins: number;
  slotSpent: number;
  slotNet: number;
  rouletteGames: number;
  rouletteWagered: number;
  rouletteWon: number;
  blackjackGames: number;
  blackjackWagered: number;
  blackjackWon: number;
  freeChipsUsed: number;
  treasurersSpawned: number;
  treasurersKilled: number;
  chests: number;
  relics: number;
  seconds: number;
  /** Towers bought during the run. */
  unlocked: string;
  /** Kills per tower type, e.g. "crossbow:120 ice:4". */
  kills: string;
  /** Share of the damage dealt per tower type, e.g. "crossbow:62 ice:5" (percent). */
  damage: string;
  /** Damage dealt per gold invested, per tower type still standing at the end. */
  efficiency: string;
  /** Mines built, sum of their levels at the end, collapses (unstable vein). */
  mines: number;
  mineLevels: number;
  minesCollapsed: number;
  extractors: number;
  /** Average efficiency of the magic towers during the waves (1 = never short of mana). */
  manaEfficiency: number;
  bets: BetRow[];
}

const CSV_COLUMNS: readonly (keyof Row)[] = [
  'seed',
  'biome',
  'threat',
  'strategy',
  'trio',
  'result',
  'wave',
  'castleHp',
  'goldEarned',
  'goldLeft',
  'towersBuilt',
  'forgeRolls',
  'forgeKept',
  'forgeLegendaries',
  'betsPlaced',
  'betsWon',
  'betsLost',
  'betsRefunded',
  'betsStaked',
  'betsNet',
  'slotSpins',
  'slotSpent',
  'slotNet',
  'rouletteGames',
  'rouletteWagered',
  'rouletteWon',
  'blackjackGames',
  'blackjackWagered',
  'blackjackWon',
  'freeChipsUsed',
  'treasurersSpawned',
  'treasurersKilled',
  'chests',
  'relics',
  'seconds',
  'unlocked',
  'kills',
  'damage',
  'efficiency',
  'mines',
  'mineLevels',
  'minesCollapsed',
  'extractors',
  'manaEfficiency',
];

function simulate(job: Job): Row {
  const run = new Run(job.seed, { biome: job.biome, threat: job.threat, towers: 'choice' });
  const trio = job.trio.split(',') as TowerId[];
  const report = playRun(run, job.strategy, { trio });
  const bets = run.betHistory;
  const s = run.stats;
  return {
    ...job,
    result: run.phase === 'victory' ? 'victory' : run.phase === 'defeat' ? 'defeat' : 'timeout',
    wave: run.wave,
    castleHp: run.castleHp,
    goldEarned: Math.round(s.goldEarned),
    goldLeft: Math.round(run.gold),
    towersBuilt: report.towersBuilt,
    forgeRolls: s.forges.rolls,
    forgeKept: s.forges.kept,
    forgeLegendaries: s.forges.legendaries,
    betsPlaced: bets.length,
    betsWon: bets.filter((b) => b.status === 'won').length,
    betsLost: bets.filter((b) => b.status === 'lost').length,
    betsRefunded: bets.filter((b) => b.status === 'refunded').length,
    betsStaked: bets.reduce((sum, b) => sum + b.stake, 0),
    betsNet: bets.reduce((sum, b) => sum + b.payout - b.stake, 0),
    slotSpins: s.slots.spins,
    slotSpent: s.slots.goldSpent,
    slotNet: s.slots.goldWon - s.slots.goldSpent,
    rouletteGames: s.casino.games.roulette.games,
    rouletteWagered: s.casino.games.roulette.wagered,
    rouletteWon: s.casino.games.roulette.won,
    blackjackGames: s.casino.games.blackjack.games,
    blackjackWagered: s.casino.games.blackjack.wagered,
    blackjackWon: s.casino.games.blackjack.won,
    freeChipsUsed: s.casino.freeChips.used,
    treasurersSpawned: s.treasurers.spawned,
    treasurersKilled: s.treasurers.killed,
    chests: s.chestsOpened,
    relics: run.relics.length,
    seconds: Math.round(report.seconds),
    unlocked: [...run.unlockedTowers].filter((t) => !trio.includes(t)).join(' '),
    kills: ALL_TOWERS.filter((t) => s.killsByTower[t] > 0)
      .map((t) => `${t}:${s.killsByTower[t]}`)
      .join(' '),
    damage: damageShares(s.damageByTower)
      .map(([t, v]) => `${t}:${v}`)
      .join(' '),
    efficiency: ALL_TOWERS.map((t) => {
      const invested = run.towers.filter((x) => x.type === t).reduce((a, x) => a + x.invested, 0);
      return invested > 0 ? `${t}:${(s.damageByTower[t] / invested).toFixed(1)}` : '';
    })
      .filter(Boolean)
      .join(' '),
    mines: run.mines.length,
    mineLevels: run.mines.reduce((sum, m) => sum + m.level, 0),
    minesCollapsed: s.minesCollapsed,
    extractors: run.extractors.length,
    manaEfficiency:
      s.mana.magicSeconds > 0
        ? Math.round((100 * s.mana.efficientSeconds) / s.mana.magicSeconds) / 100
        : 1,
    bets: report.virtualBets.map((b) => ({ ...b })),
  };
}

/** Percent of the total damage dealt by each tower type that dealt any. */
function damageShares(damage: Record<TowerId, number>): [TowerId, number][] {
  const total = ALL_TOWERS.reduce((sum, t) => sum + damage[t], 0) || 1;
  return ALL_TOWERS.filter((t) => damage[t] > 0).map((t) => [
    t,
    Math.round((100 * damage[t]) / total),
  ]);
}

// --- command line ---------------------------------------------------------------------

function parseArgs(argv: readonly string[]): Map<string, string> {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) args.set(a.slice(2, eq), a.slice(eq + 1));
    else if (argv[i + 1] !== undefined && !(argv[i + 1] as string).startsWith('--'))
      args.set(a.slice(2), argv[++i] as string);
    else args.set(a.slice(2), 'true');
  }
  return args;
}

function list<T extends string>(value: string | undefined, all: readonly T[], def: T[]): T[] {
  if (!value) return def;
  if (value === 'all') return [...all];
  const out = value.split(',').map((v) => v.trim()) as T[];
  for (const v of out) if (!all.includes(v)) throw new Error(`Unknown value "${v}"`);
  return out;
}

function threats(value: string | undefined): number[] {
  if (!value) return [0];
  if (value === 'all') return Array.from({ length: MAX_THREAT + 1 }, (_, i) => i);
  const out: number[] = [];
  for (const part of value.split(',')) {
    const [a, b] = part.split('-').map(Number) as [number, number | undefined];
    for (let t = a; t <= (b ?? a); t++) {
      if (!(t >= 0 && t <= MAX_THREAT)) throw new Error(`Bad threat "${part}"`);
      out.push(t);
    }
  }
  return out;
}

function buildJobs(args: Map<string, string>): Job[] {
  const runs = Number(args.get('runs') ?? 20);
  const seedStart = Number(args.get('seed-start') ?? 1);
  const biomes = list(args.get('biome'), BIOME_ORDER, [...BIOME_ORDER]);
  const strategies = list(args.get('strategy'), STRATEGIES, [...STRATEGIES]);
  const trios = parseTrios(args.get('trio'));
  const jobs: Job[] = [];
  for (const biome of biomes)
    for (const threat of threats(args.get('threat')))
      for (const strategy of strategies)
        for (const trio of trios)
          for (let i = 0; i < runs; i++)
            jobs.push({ index: jobs.length, seed: seedStart + i, biome, threat, strategy, trio });
  return jobs;
}

function parseTrios(value: string | undefined): string[] {
  if (!value) return [SIM_AI.defaultTrio.join(',')];
  if (value === 'all') return SIM_AI.trios.map((t) => t.join(','));
  return value.split('/').map((trio) => {
    const towers = trio.split(',').map((t) => t.trim());
    for (const t of towers)
      if (!ALL_TOWERS.includes(t as TowerId)) throw new Error(`Unknown tower "${t}"`);
    return towers.join(',');
  });
}

// --- parallel workers (child processes running this same file) --------------------------

function runWorkers(jobs: Job[], workers: number): Promise<Row[]> {
  const self = fileURLToPath(import.meta.url);
  const chunks: Job[][] = Array.from({ length: workers }, () => []);
  jobs.forEach((job, i) => chunks[i % workers]!.push(job));
  let done = 0;
  const all = chunks.map(
    (chunk) =>
      new Promise<Row[]>((resolve, reject) => {
        if (chunk.length === 0) return resolve([]);
        const child = spawn(process.execPath, [...process.execArgv, self, '--worker'], {
          stdio: ['pipe', 'pipe', 'inherit'],
        });
        const rows: Row[] = [];
        let buffer = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (data: string) => {
          buffer += data;
          let nl: number;
          while ((nl = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line.startsWith('{')) continue;
            rows.push(JSON.parse(line) as Row);
            done++;
            if (done % 20 === 0 || done === jobs.length)
              process.stderr.write(`\r${done} / ${jobs.length} runs`);
          }
        });
        child.on('error', reject);
        child.on('exit', (code) =>
          code === 0 ? resolve(rows) : reject(new Error(`worker exited with ${code}`)),
        );
        child.stdin.end(JSON.stringify(chunk));
      }),
  );
  return Promise.all(all).then((parts) => parts.flat().sort((a, b) => a.index - b.index));
}

async function workerMain(): Promise<void> {
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input += chunk as string;
  for (const job of JSON.parse(input) as Job[]) {
    process.stdout.write(JSON.stringify(simulate(job)) + '\n');
  }
}

// --- output -----------------------------------------------------------------------------

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const avg = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : '-');

function writeCsv(dir: string, stamp: string, rows: Row[]): string[] {
  mkdirSync(dir, { recursive: true });
  const runsFile = join(dir, `${stamp}.csv`);
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => String(r[c])).join(','));
  writeFileSync(runsFile, lines.join('\n') + '\n');

  const betsFile = join(dir, `${stamp}-bets.csv`);
  const betLines = ['seed,biome,threat,strategy,wave,bet,odds,offered,confidence,status,metric'];
  for (const r of rows)
    for (const b of r.bets)
      betLines.push(
        [
          r.seed,
          r.biome,
          r.threat,
          r.strategy,
          b.wave,
          b.id,
          BETS[b.id].odds,
          b.offered,
          b.confidence,
          b.status,
          Math.round(b.metric * 100) / 100,
        ].join(','),
      );
  writeFileSync(betsFile, betLines.join('\n') + '\n');
  return [runsFile, betsFile];
}

/** Average damage share per tower type over a group of runs, e.g. "cr 55 · ic 8". */
function averageShares(rows: Row[]): string {
  const sums = new Map<string, number>();
  for (const r of rows)
    for (const part of r.damage.split(' ').filter(Boolean)) {
      const [t, v] = part.split(':') as [string, string];
      sums.set(t, (sums.get(t) ?? 0) + Number(v));
    }
  return [...sums].map(([t, v]) => `${t.slice(0, 2)} ${Math.round(v / rows.length)}`).join(' · ');
}

function printSummary(rows: Row[]): void {
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = `${r.biome}|${r.threat}|${r.strategy}|${r.trio}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const table = [...groups.values()].map((g) => {
    const r0 = g[0] as Row;
    const wins = g.filter((r) => r.result === 'victory');
    return {
      biome: r0.biome,
      threat: r0.threat,
      strategy: r0.strategy,
      trio: r0.trio,
      runs: g.length,
      wins: `${wins.length} (${pct(wins.length, g.length)})`,
      'median wave': median(g.map((r) => r.wave)),
      'avg wave': avg(g.map((r) => r.wave)).toFixed(1),
      'hp (wins)': wins.length ? avg(wins.map((r) => r.castleHp)).toFixed(1) : '-',
      forges: avg(g.map((r) => r.forgeRolls)).toFixed(1),
      'bets net': Math.round(avg(g.map((r) => r.betsNet))),
      'slots net': Math.round(avg(g.map((r) => r.slotNet))),
      'casino net': Math.round(
        avg(
          g.map(
            (r) =>
              r.rouletteWon - r.rouletteWagered + r.blackjackWon - r.blackjackWagered + r.slotNet,
          ),
        ) +
          avg(g.map((r) => r.freeChipsUsed)) * CASINO.freeChipValue,
      ),
      unlocks: avg(g.map((r) => (r.unlocked ? r.unlocked.split(' ').length : 0))).toFixed(1),
      mines: avg(g.map((r) => r.mines)).toFixed(1),
      extr: avg(g.map((r) => r.extractors)).toFixed(1),
      mana: `${Math.round(100 * avg(g.map((r) => r.manaEfficiency)))} %`,
      'damage %': averageShares(g),
    };
  });
  console.log('\nRuns per biome x Threat x strategy');
  console.table(table);

  // Towers: damage per gold invested (towers standing at the end), and damage share.
  const towerTable = ALL_TOWERS.map((t) => {
    const pick = (field: string) =>
      rows.flatMap((r) =>
        field
          .split('|')
          .flatMap((f) => (f === 'e' ? r.efficiency : r.damage).split(' '))
          .filter((p) => p.startsWith(`${t}:`))
          .map((p) => Number(p.split(':')[1])),
      );
    const effs = pick('e');
    return {
      tower: t,
      runs: effs.length,
      'damage / gold': avg(effs).toFixed(2),
      'damage share %': avg(pick('d')).toFixed(0),
    };
  });
  console.log('\nTowers (runs where the tower was built)');
  console.table(towerTable);

  // Bet study: every bet available at every wave, payout per unit of stake.
  const value = (b: BetRow) =>
    b.status === 'won' ? BETS[b.id].odds : b.status === 'refunded' ? 1 : 0;
  const betTable = (Object.keys(BETS) as BetId[]).map((id) => {
    const all = rows.flatMap((r) => r.bets.filter((b) => b.id === id));
    const offered = all.filter((b) => b.offered);
    const picked = all.filter((b) => b.confidence >= SIM_AI.confidence.likely);
    return {
      bet: id,
      odds: BETS[id].odds,
      'offered n': offered.length,
      'blind win': pct(offered.filter((b) => b.status === 'won').length, offered.length),
      'blind EV': avg(offered.map(value)).toFixed(2),
      'skilled n': picked.length,
      'skilled win': pct(picked.filter((b) => b.status === 'won').length, picked.length),
      'skilled EV': avg(picked.map(value)).toFixed(2),
    };
  });
  console.log(
    '\nBets (EV = payout per 1 gold staked; blind = any offered bet, skilled = AI confident)',
  );
  console.table(betTable);

  const gamblers = rows.filter((r) => r.betsPlaced > 0);
  if (gamblers.length) {
    const staked = gamblers.reduce((s, r) => s + r.betsStaked, 0);
    const net = gamblers.reduce((s, r) => s + r.betsNet, 0);
    const placed = gamblers.reduce((s, r) => s + r.betsPlaced, 0);
    const won = gamblers.reduce((s, r) => s + r.betsWon, 0);
    console.log(
      `Bets really placed: ${placed}, won ${pct(won, placed)}, staked ${staked}, net ${net} (${pct(net, staked)} of the stakes)`,
    );
  }
  const spins = rows.reduce((s, r) => s + r.slotSpins, 0);
  if (spins) {
    const spent = rows.reduce((s, r) => s + r.slotSpent, 0);
    const net = rows.reduce((s, r) => s + r.slotNet, 0);
    console.log(
      `Slot spins: ${spins}, gold spent ${spent}, net gold ${net} (${pct(net, spent)}; tokens, buffs and relics not counted)`,
    );
  }
  const game = (name: string, games: number, wagered: number, won: number) => {
    if (games > 0) {
      console.log(
        `Casino ${name}: ${games} games, wagered ${wagered}, returned ${won} (EV ${(won / wagered).toFixed(3)} per gold staked)`,
      );
    }
  };
  const sum = (f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);
  game(
    'roulette',
    sum((r) => r.rouletteGames),
    sum((r) => r.rouletteWagered),
    sum((r) => r.rouletteWon),
  );
  game(
    'blackjack',
    sum((r) => r.blackjackGames),
    sum((r) => r.blackjackWagered),
    sum((r) => r.blackjackWon),
  );
  const chips = sum((r) => r.freeChipsUsed);
  if (chips)
    console.log(
      `Casino free chips wagered: ${chips} (${(chips / rows.length).toFixed(1)} per run)`,
    );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has('worker')) return workerMain();
  const jobs = buildJobs(args);
  const workers = Math.max(
    1,
    Math.min(jobs.length, Number(args.get('workers') ?? Math.max(1, cpus().length - 1))),
  );
  console.log(`Simulating ${jobs.length} runs on ${workers} process(es)...`);
  const started = Date.now();
  const rows = workers === 1 ? jobs.map(simulate) : await runWorkers(jobs, workers);
  process.stderr.write('\n');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const files = writeCsv(args.get('out') ?? 'sim-results', stamp, rows);
  printSummary(rows);
  console.log(`\n${rows.length} runs in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log(`CSV: ${files.join(' , ')}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
