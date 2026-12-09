// Category leaders: the best players in each of the league's categories (per game), and the
// fantasy teams in front in each category over the season.
//
// Who counts: players with at least half the games of the busiest player in the period. Ratio
// categories (FG%, FT%) also need the median attempts per game of those players, and categories
// where less is better (TO) the median minutes, so a player who barely plays does not lead them.
// Season averages cover the league's player list (free agents too); the shorter periods only
// players on a roster.

import type { LeadersReport, LeaderRow, ManagerLeaders, StatLine } from "../types";
import { categoryValues, headToHead } from "./core";
import type { LeagueData } from "./data";
import { Context, standings } from "./rankings";

export type LeaderPeriod = "season" | "last30" | "last14" | "last7";
export type LeaderScope = "all" | "rostered";
const PERIODS: LeaderPeriod[] = ["season", "last30", "last14", "last7"];
const TOP = 10;

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Periods with averages for some player. */
export function leaderPeriods(data: LeagueData): LeaderPeriod[] {
  return PERIODS.filter((p) => Object.values(data.base.averages[p] ?? {}).some((v) => (v?.GP ?? 0) > 0));
}

export function leaders(data: LeagueData, period: LeaderPeriod = "season", scope: LeaderScope = "all"): LeadersReport {
  const periods = leaderPeriods(data);
  if (!periods.includes(period)) return { available: false } as LeadersReport;
  const rostered = new Set(Object.values(data.rosters()).flat());
  // free agents only have season averages
  const all = scope === "all" && period === "season";
  const keys = [...new Set([...rostered, ...(all ? Object.keys(data.store.pool ?? {}) : [])])];
  const avg = data.averages(keys, period);
  const played = keys.filter((k) => (avg[k]?.GP ?? 0) > 0);
  if (!played.length) return { available: false } as LeadersReport;
  const maxGp = Math.max(...played.map((k) => avg[k].GP));
  const minGp = Math.max(1, Math.ceil(maxGp / 2));
  const pool = played.filter((k) => avg[k].GP >= minGp);
  const minMin = median(pool.map((k) => avg[k].MIN ?? 0));
  const info = data.playerInfo(pool);
  const team = standings(data);

  const cats = data.categories.map((c) => {
    let eligible = pool;
    let rule = `en az ${minGp} maç`;
    let value = (a: StatLine) => a[c.key] ?? 0;
    if (c.ratio) {
      const [made, att] = c.ratio;
      const minAtt = median(pool.map((k) => avg[k][att] ?? 0));
      eligible = pool.filter((k) => (avg[k][att] ?? 0) >= minAtt && (avg[k][att] ?? 0) > 0);
      value = (a) => (a[made] ?? 0) / (a[att] || 1);
      rule += `, maç başı en az ${minAtt.toFixed(1)} ${att === "FTA" ? "serbest atış" : att === "3PTA" ? "üçlük denemesi" : "atış"}`;
    } else if (!c.higher && minMin > 0) {
      eligible = pool.filter((k) => (avg[k].MIN ?? 0) >= minMin);
      rule += `, maç başı en az ${Math.round(minMin)} dakika`;
    }
    const rows: LeaderRow[] = eligible
      .map((k) => ({ k, v: value(avg[k]) }))
      .sort((a, b) => (c.higher ? b.v - a.v : a.v - b.v) || avg[b.k].GP - avg[a.k].GP)
      .slice(0, TOP)
      .map(({ k, v }, i) => ({
        rank: i + 1, key: k, owner: info[k]?.owner ?? null, gp: avg[k].GP, value: v,
        ...(c.ratio ? { made: avg[k][c.ratio[0]] ?? 0, att: avg[k][c.ratio[1]] ?? 0 } : {}),
      }));
    const teams = team.available
      ? team.teams.map((t) => ({ team: t.team, value: t.roto.cats[c.key]?.value ?? null, rank: t.roto.cats[c.key]?.rank ?? 0 }))
          .filter((t) => t.rank > 0).sort((a, b) => a.rank - b.rank).slice(0, 3)
      : [];
    return { key: c.key, label: c.label, higher: c.higher, ratio: !!c.ratio, rule, eligible: eligible.length, rows, teams };
  });

  return {
    available: true, period, periods, scope: all ? "all" : "rostered", min_gp: minGp, max_gp: maxGp, pool: pool.length,
    cats, info: data.playerInfo(cats.flatMap((c) => c.rows.map((r) => r.key))),
    team_weeks: team.available ? team.weeks_done.length : 0,
    managers: managerLeaders(data, team),
  };
}

/** The fantasy teams category by category: season totals and their place (as in rotisserie),
 *  each category's record in the weekly matchups, and the best single week in each category.
 *  Season-long whatever the players' period is. Null for a points league. */
export function managerLeaders(data: LeagueData, st = standings(data), today?: string): ManagerLeaders | null {
  if (!st.available) return null;
  const ctx = new Context(data, today);
  const lg = ctx.league;
  if (lg.scoring === "points" || !lg.categories.length) return null;
  const done = st.weeks_done;
  const rec: Record<string, Record<string, [number, number, number]>> = {};
  for (const t of ctx.teams) rec[t] = Object.fromEntries(lg.categories.map((c) => [c.key, [0, 0, 0] as [number, number, number]]));
  const best: Record<string, { team: string; week: number; value: number } | null> = Object.fromEntries(lg.categories.map((c) => [c.key, null]));
  for (const w of done) {
    const totals = ctx.weekTotals(w);
    for (const [a, b] of data.store.weeks[String(w)]?.pairs ?? []) {
      if (!totals[a] || !totals[b]) continue;
      for (const r of headToHead(totals[a], totals[b], lg).categories ?? []) {
        const i = r.result === "W" ? 0 : r.result === "L" ? 1 : 2;
        rec[a][r.key][i] += 1;
        rec[b][r.key][i === 2 ? 2 : 1 - i] += 1;
      }
    }
    for (const t of ctx.teams) {
      if (!totals[t]) continue;
      const v = categoryValues(totals[t], lg);
      for (const c of lg.categories) {
        const x = v[c.key];
        if (x === undefined || x === null || !Number.isFinite(x)) continue;
        // a ratio needs some attempts that week, so a team with no shots does not "lead"
        if (c.ratio && !(totals[t][c.ratio[1]] > 0)) continue;
        const cur = best[c.key];
        if (!cur || (c.higher ? x > cur.value : x < cur.value)) best[c.key] = { team: t, week: w, value: x };
      }
    }
  }
  const teams = st.teams.map((t) => {
    const cats = Object.fromEntries(lg.categories.map((c) => {
      const r = t.roto.cats[c.key];
      return [c.key, { value: r?.value ?? null, rank: r?.rank ?? 0, rec: rec[t.team]?.[c.key] ?? [0, 0, 0] }];
    }));
    const ranks = lg.categories.map((c) => cats[c.key].rank).filter((r) => r > 0);
    return {
      team: t.team, cats,
      firsts: ranks.filter((r) => r === 1).length,
      avg_rank: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0,
    };
  }).sort((a, b) => a.avg_rank - b.avg_rank || b.firsts - a.firsts);
  return {
    weeks: done.length, total_weeks: st.weeks_total?.length ?? done.length, teams,
    best_weeks: lg.categories.flatMap((c) => (best[c.key] ? [{ key: c.key, ...best[c.key]! }] : [])),
  };
}
