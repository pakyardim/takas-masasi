// Fixture luck: the same season, the same weekly stats, another schedule.
//
// Another schedule = the real one with the teams dealt to its places anew: "place 3" keeps its
// opponents' places week by week, but another team sits there. So every alternative is a schedule
// the league could really have had (nobody plays twice in a week, rematches stay balanced).
// Leagues of up to 7 teams try every deal; larger ones a fixed random sample, the same every time.
// It looks back only: finished regular-season weeks, no forecast.

import type { Res, Score } from "../types";
import { headToHead } from "./core";
import type { LeagueData } from "./data";
import { Context, rankOf, type TotalsInput } from "./rankings";

type Rec = [number, number, number];

/** How an opponent's place is read: today's standings, the standings at the end of that week,
 *  or the place of his stats among the league that week (category share against everyone). */
export type RankMode = "now" | "then" | "form";
export const RANK_MODES: RankMode[] = ["now", "then", "form"];

export interface FixtureGame { week: number; opp: string; result: Res; score: Score; rank: Record<RankMode, number> }
/** avg: the opponents' average place; expected: what it would be had every other team been met
 *  equally often; harder: expected - avg (above 0: stronger opponents than an even schedule). */
export interface OppStrength { avg: number; expected: number; harder: number }
export interface FixtureRow {
  team: string; name: string;
  /** what really happened: place, category record, categories won (a tie counts half) */
  rank: number; record: Rec; won: number;
  /** over the alternative schedules */
  avg_rank: number; best_rank: number; worst_rank: number; avg_won: number;
  /** the places nine schedules in ten fall between (the 5% at either end left out) */
  usual: [number, number];
  /** real categories won minus the average: below 0 = the fixture cost them */
  luck: number;
  /** share of the schedules that end in a better / the same / a worse place than the real one */
  better: number; same: number; worse: number;
  /** share of the schedules that end 1st, 2nd, … */
  dist: number[];
  games: FixtureGame[];
  opp: Record<RankMode, OppStrength>;
}
export interface SwapCell { rank: number; record: Rec }
export interface FixtureReport {
  available: boolean; weeks: number[]; n: number;
  /** how many schedules were tried, and whether those are all of them */
  runs: number; exact: boolean;
  /** unluckiest first */
  teams: FixtureRow[];
  /** swap[a][b]: a's season had a and b traded schedules (a === b: the real one) */
  swap: Record<string, Record<string, SwapCell>>;
}

const RUNS = 10000, EXACT_UP_TO = 7;
const FLIP = { W: "L", L: "W", T: "T" } as const;
const EPS = 1e-9;

export function fixture(data: LeagueData, today?: string): FixtureReport {
  const ctx = new Context(data, today);
  return fixtureFromTotals({
    teams: ctx.teams, names: ctx.names, league: ctx.league, weeks: ctx.completedWeeks(),
    totals: (w) => ctx.weekTotals(w), pairs: (w) => data.store.weeks[String(w)].pairs,
  });
}

/** Small seeded generator (mulberry32): the page shows the same numbers on every visit. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls `visit` with every deal (small leagues) or a random sample; returns how many. */
function deals(n: number, visit: (seat: number[]) => void): number {
  const p = Array.from({ length: n }, (_, i) => i);
  const swap = (i: number, j: number) => { const x = p[i]; p[i] = p[j]; p[j] = x; };
  if (n <= EXACT_UP_TO) {
    let count = 0;
    const go = (i: number) => {
      if (i === n) { visit(p); count += 1; return; }
      for (let j = i; j < n; j++) { swap(i, j); go(i + 1); swap(i, j); }
    };
    go(0);
    return count;
  }
  const rnd = random(20261);
  for (let r = 0; r < RUNS; r++) {
    for (let i = n - 1; i > 0; i--) swap(i, Math.floor(rnd() * (i + 1)));
    visit(p);
  }
  return RUNS;
}

/** The place where the running total of the shares reaches q. */
function quantile(dist: number[], q: number): number {
  let sum = 0;
  for (let i = 0; i < dist.length; i++) { sum += dist[i]; if (sum >= q - EPS) return i + 1; }
  return dist.length;
}

/** `fixture` on given week totals (every week in `weeks` is a finished week). */
export function fixtureFromTotals(x: TotalsInput): FixtureReport {
  const { teams, weeks, league } = x;
  const n = teams.length, at = new Map(teams.map((t, i) => [t, i]));
  const pairs = weeks.map((w) => x.pairs(w).map(([a, b]) => [at.get(a), at.get(b)]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined));
  if (n < 2 || !pairs.some((p) => p.length)) return { available: false, weeks: [], n, runs: 0, exact: false, teams: [], swap: {} };

  // every possible matchup of every week: [week][a][b]
  const score = weeks.map((w) => {
    const totals = x.totals(w);
    const grid: Score[][] = teams.map(() => []);
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const s = headToHead(totals[teams[a]], totals[teams[b]], league).score!;
        grid[a][b] = s;
        grid[b][a] = { W: s.L, L: s.W, T: s.T };
      }
    }
    return grid;
  });
  const cats = league.categories.length;
  const won = score.map((g) => g.map((row) => row.map((s) => s.W + 0.5 * s.T)));

  // ---- one schedule: seat[place] = the team in that place. Fills pts and games.
  const pts = new Float64Array(n), games = new Float64Array(n);
  const play = (seat: number[]) => {
    pts.fill(0); games.fill(0);
    for (let w = 0; w < pairs.length; w++) {
      for (const [p, q] of pairs[w]) {
        const a = seat[p], b = seat[q];
        pts[a] += won[w][a][b]; pts[b] += won[w][b][a];
        games[a] += cats; games[b] += cats;
      }
    }
  };
  const share = (i: number) => (games[i] ? pts[i] / games[i] : 0);
  const place = (i: number) => {                    // equal shares share the better place
    let r = 1;
    const mine = share(i) + EPS;
    for (let j = 0; j < n; j++) if (j !== i && share(j) > mine) r += 1;
    return r;
  };

  const real = teams.map((_, i) => i);
  play(real);
  const realRank = real.map(place), realWon = real.map((i) => pts[i]);

  const count = teams.map(() => new Array<number>(n).fill(0)), wonSum = new Float64Array(n);
  const runs = deals(n, (seat) => {
    play(seat);
    for (let i = 0; i < n; i++) { count[i][place(i) - 1] += 1; wonSum[i] += pts[i]; }
  });

  // ---- the real matchups and the opponents' places
  const rec: Rec[] = teams.map(() => [0, 0, 0]);
  const pctOf = (r: Rec) => { const g = r[0] + r[1] + r[2]; return g ? (r[0] + 0.5 * r[2]) / g : 0; };
  const asRanks = (v: (i: number) => number) => {
    const r = rankOf(Object.fromEntries(teams.map((t, i) => [t, v(i)])));
    return teams.map((t) => r[t]);
  };
  const ranks = weeks.map((_, w) => {
    for (const [a, b] of pairs[w]) {
      const s = score[w][a][b];
      rec[a][0] += s.W; rec[a][1] += s.L; rec[a][2] += s.T;
      rec[b][0] += s.L; rec[b][1] += s.W; rec[b][2] += s.T;
    }
    return { now: realRank, then: asRanks((i) => pctOf(rec[i])), form: asRanks((i) => won[w][i].reduce((s, v) => s + (v ?? 0), 0)) };
  });
  const log: FixtureGame[][] = teams.map(() => []);
  weeks.forEach((week, w) => {
    for (const [a, b] of pairs[w]) {
      const s = score[w][a][b], result: Res = s.W > s.L ? "W" : s.W < s.L ? "L" : "T";
      const rankAt = (i: number) => ({ now: ranks[w].now[i], then: ranks[w].then[i], form: ranks[w].form[i] });
      log[a].push({ week, opp: teams[b], result, score: s, rank: rankAt(b) });
      log[b].push({ week, opp: teams[a], result: FLIP[result], score: score[w][b][a], rank: rankAt(a) });
    }
  });
  const strength = (i: number, mode: RankMode): OppStrength => {
    let avg = 0, expected = 0;
    for (const g of log[i]) {
      const all = ranks[weeks.indexOf(g.week)][mode];
      avg += g.rank[mode];
      expected += (all.reduce((a, b) => a + b, 0) - all[i]) / (n - 1);
    }
    const k = log[i].length || 1;
    return { avg: avg / k, expected: expected / k, harder: (expected - avg) / k };
  };

  // ---- two teams trade schedules: what the row team's season would have been
  const swap: FixtureReport["swap"] = {};
  for (let a = 0; a < n; a++) {
    swap[teams[a]] = {};
    for (let b = 0; b < n; b++) {
      const seat = [...real];
      seat[a] = b; seat[b] = a;
      play(seat);
      const r: Rec = [0, 0, 0];
      pairs.forEach((ps, w) => {
        for (const [p, q] of ps) {
          const opp = seat[p] === a ? seat[q] : seat[q] === a ? seat[p] : -1;
          if (opp < 0) continue;
          const s = score[w][a][opp];
          r[0] += s.W; r[1] += s.L; r[2] += s.T;
        }
      });
      swap[teams[a]][teams[b]] = { rank: place(a), record: r };
    }
  }

  const rows = teams.map((t, i): FixtureRow => {
    const dist = count[i].map((c) => c / runs), k = realRank[i] - 1;
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    return {
      team: t, name: x.names[t], rank: realRank[i], record: rec[i], won: realWon[i],
      avg_rank: sum(dist.map((d, r) => d * (r + 1))),
      best_rank: dist.findIndex((d) => d > 0) + 1, worst_rank: n - [...dist].reverse().findIndex((d) => d > 0),
      usual: [quantile(dist, 0.05), quantile(dist, 0.95)],
      avg_won: wonSum[i] / runs, luck: realWon[i] - wonSum[i] / runs,
      better: sum(dist.slice(0, k)), same: dist[k], worse: sum(dist.slice(k + 1)),
      dist, games: log[i],
      opp: { now: strength(i, "now"), then: strength(i, "then"), form: strength(i, "form") },
    };
  }).sort((a, b) => a.luck - b.luck);
  return { available: true, weeks, n, runs, exact: n <= EXACT_UP_TO, teams: rows, swap };
}
