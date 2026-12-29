// "Hamle Etkisi": every week replayed with the rosters the teams started it with.
//
// The roster is frozen at the first tip-off of the week's first day: whoever is on the team then
// stays all week, whoever comes later (add or trade) does not count for that week.
//
//   - The roster at the cut-off is the roster page of the first day with the moves made after the
//     cut-off undone. Transaction times are US Eastern, as Yahoo prints them: Yahoo's day turns at
//     3 am (midnight Pacific) and the first game of a day usually tips off at 7 pm.
//   - Day by day the manager's own choices stay: who he started, who he benched, who he left on
//     the injured list. The games of the players who came later are taken out. A bench player who
//     played that day steps in for each of them (the bench was only full because of them), then
//     the players who were dropped, on the days they played, as far as the lineup has room (slot
//     count and positions).
//   - A dropped player's box score comes from the roster page of whoever picked him up, else from
//     his game log (store.gamelogs, read by the sync app). When neither has it the game is not
//     counted and is reported as missing.
//
// Totals are the real ones (what the other pages show) minus the games taken out plus the games
// put in, so a week without moves scores exactly as it really did.

import type { Matchup, Players, Res, Score, StatLine } from "../types";
import { addLines, categoryValues, headToHead, INACTIVE_SLOTS, type CatValues, type EngineLeague } from "./core";
import type { DayRow, LeagueData } from "./data";
import { Context, rankOf } from "./rankings";

/** minutes of the day in US Eastern time: Yahoo's day turns, and the first game usually tips off */
export const DAY_TURNS = 3 * 60, CUT_OFF = 19 * 60;

type Rec = [number, number, number];
const DAY = 86400000;
const shift = (iso: string, days: number) => new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
const has = (l: StatLine | null | undefined): l is StatLine => !!l && Object.keys(l).length > 0;
const pts = (s: Score) => s.W + s.T / 2;
const resPts = (r: Res) => (r === "W" ? 1 : r === "T" ? 0.5 : 0);
const pct = (r: Rec) => { const n = r[0] + r[1] + r[2]; return n ? (r[0] + 0.5 * r[2]) / n : 0; };
const IDX = { W: 0, L: 1, T: 2 } as const;

function minus(a: StatLine, b: StatLine): StatLine {
  const out: StatLine = { ...a };
  for (const k in b) if (typeof b[k] === "number") out[k] = (out[k] ?? 0) - b[k];
  return out;
}

// ---------------------------------------------------------------- can these players all start?

const FLEX: Record<string, string[]> = { G: ["PG", "SG"], F: ["SF", "PF"] };
const eligible = (slot: string, positions: string[]) => {
  const s = slot.toUpperCase();
  if (s === "UTIL" || !positions.length) return true;       // unknown positions (old seasons): anywhere
  return positions.includes(s) || (FLEX[s] ?? []).some((p) => positions.includes(p));
};

/** Whether every player gets a slot of his own he may play at (bipartite matching). */
export function canField(players: string[][], slots: string[]): boolean {
  if (players.length > slots.length) return false;
  const taken: number[] = slots.map(() => -1);
  const place = (p: number, seen: boolean[]): boolean => {
    for (let s = 0; s < slots.length; s++) {
      if (seen[s] || !eligible(slots[s], players[p])) continue;
      seen[s] = true;
      if (taken[s] < 0 || place(taken[s], seen)) { taken[s] = p; return true; }
    }
    return false;
  };
  return players.every((_, p) => place(p, slots.map(() => false)));
}

// ---------------------------------------------------------------- report shapes

/** One player's part in a team's week: his games that were taken out or put in, summed. */
export interface NmPlayer {
  player: string; games: number; line: StatLine;
  /** dropped players only: games he played with no lineup spot left, and days his box score is not known */
  sat?: number; unknown?: number;
}
export interface NmTeamWeek {
  team: string; opponent: string | null;
  /** the week's totals as they were, and with the roster the week started with */
  real: StatLine; frozen: StatLine;
  /** players added after the cut-off (free agents and waivers) */
  adds: number;
  /** came after the cut-off: their games are taken out */
  came: NmPlayer[];
  /** were dropped (or traded away) after the cut-off: their games are put in */
  left: NmPlayer[];
  /** bench players who start in place of the ones who came */
  stepped: NmPlayer[];
  /** dropped players' days with no box score */
  missing: number;
  /** the team's own moves against the opponent as he really was: the score without them and
   *  what they were worth in categories (a tie is half) */
  own: { without: Matchup; net: number; cats: Record<string, number> } | null;
  /** the same against every other team's real week, per opponent */
  allplay: number;
}
export interface NmGame { a: string; b: string; real: Matchup; frozen: Matchup; flipped: boolean }
export interface NoMovesWeek {
  week: number; start: string; end: string;
  /** the week is over and counts in the season tables */
  complete: boolean;
  teams: Record<string, NmTeamWeek>; games: NmGame[]; missing: number;
}
export interface NmSide { record: Rec; weeks: Rec; pct: number; rank: number }
export interface NoMovesTeam {
  team: string; name: string; adds: number;
  /** the real season, and the season with every team on its week-start roster */
  real: NmSide; frozen: NmSide;
  /** own moves against the real opponents: the record without them, the categories won and lost
   *  by them (a tie is half; `cats`: per category) and the weeks whose result they turned */
  own: { record: Rec; net: number; won: number; lost: number; weeks_won: number; weeks_lost: number; cats: Record<string, number> };
  /** own moves against everyone's real week: categories per week */
  allplay: number;
  /** season totals: real and with the week-start rosters */
  stat: Record<string, { real: number | null; frozen: number | null }>;
  byWeek: Record<number, number>;
  missing: number;
}
export interface NoMovesReport {
  available: boolean;
  weeks: NoMovesWeek[];
  /** finished weeks, behind the season tables */
  done: number[];
  /** best own-move gain first */
  teams: NoMovesTeam[];
  missing: number;
  /** transactions carry a time of day (else the first day's roster page is taken as it is) */
  timed: boolean;
  /** the players named in the weeks */
  info: Players;
}

// ---------------------------------------------------------------- transactions on the clock

interface Move { team: string; day: string; late: boolean; order: number; ts: string; moves: { player: string; action: string }[] }

/** A transaction on Yahoo's calendar: the fantasy day it belongs to and whether it came after that
 *  day's first tip-off. null when no time of day is printed. */
export function txClock(tx: { date: string; ts: string }): { day: string; late: boolean; order: number } | null {
  const m = tx.ts.match(/, (\d{1,2}):(\d{2}) (am|pm)$/);
  if (!m) return null;
  const min = ((+m[1] % 12) + (m[3] === "pm" ? 12 : 0)) * 60 + +m[2];
  return min < DAY_TURNS ? { day: shift(tx.date, -1), late: true, order: min + 1440 } : { day: tx.date, late: min >= CUT_OFF, order: min };
}

// ---------------------------------------------------------------- the report

class Tally {
  private bag = new Map<string, NmPlayer & { lines: StatLine[] }>();
  private at(p: string) {
    let x = this.bag.get(p);
    if (!x) { x = { player: p, games: 0, line: {}, lines: [] }; this.bag.set(p, x); }
    return x;
  }
  game(p: string, line: StatLine) { const x = this.at(p); x.games += 1; x.lines.push(line); }
  sat(p: string) { const x = this.at(p); x.sat = (x.sat ?? 0) + 1; }
  unknown(p: string) { const x = this.at(p); x.unknown = (x.unknown ?? 0) + 1; }
  total(): StatLine { return addLines([...this.bag.values()].flatMap((x) => x.lines)); }
  list(): NmPlayer[] {
    return [...this.bag.values()].map(({ lines, ...x }) => ({ ...x, line: addLines(lines) }))
      .sort((a, b) => b.games - a.games || (b.line.PTS ?? 0) - (a.line.PTS ?? 0));
  }
}

export function noMoves(data: LeagueData, today?: string): NoMovesReport {
  const ctx = new Context(data, today);
  const store = data.store, lg: EngineLeague = ctx.league, teams = ctx.teams;
  const done = new Set(ctx.completedWeeks());
  const playoffs = data.playoffStart();
  const weekNos = Object.entries(store.weeks)
    .filter(([w, v]) => v.dates?.length && v.dates[0] in store.days && (playoffs === null || +w < playoffs))
    .map(([w]) => +w).filter((w) => !data.archived || done.has(w)).sort((a, b) => a - b);
  const empty: NoMovesReport = { available: false, weeks: [], done: [], teams: [], missing: 0, timed: true, info: {} };
  if (!weekNos.length || teams.length < 2) return empty;

  // lineup slots a player can start in
  const slots = (data.base.roster_positions ?? []).filter((x) => !INACTIVE_SLOTS.has(x.toUpperCase()));
  const lineupSlots = slots.length ? slots : Array.from({ length: data.activeSlots() }, () => "Util");
  const positions = (p: string) => store.players[p]?.positions ?? [];

  let timed = true;
  const moves: Move[] = [];
  for (const tx of Object.values(store.transactions ?? {})) {
    const c = txClock(tx);
    if (!c) timed = false;
    moves.push({ team: tx.team, ts: tx.ts, moves: tx.moves, ...(c ?? { day: tx.date, late: false, order: 0 }) });
  }

  /** what every stored page says about a day: each player's line, and the NBA teams that played */
  const dayIndex = new Map<string, { lines: Map<string, StatLine | null>; nba: Set<string> }>();
  const indexOf = (d: string) => {
    let x = dayIndex.get(d);
    if (!x) {
      x = { lines: new Map(), nba: new Set() };
      for (const rows of Object.values(store.days[d] ?? {})) {
        for (const r of rows) {
          x.lines.set(r.player, has(r.line) ? r.line : null);
          const nba = r.nba ?? store.players[r.player]?.nba_team;
          if (has(r.line) && nba) x.nba.add(nba);
        }
      }
      dayIndex.set(d, x);
    }
    return x;
  };
  /** A player's line on a day he is not on the team: a line, null (no game), undefined (not known). */
  const lineOf = (p: string, d: string): StatLine | null | undefined => {
    const ix = indexOf(d);
    if (ix.lines.has(p)) return ix.lines.get(p)!;
    const log = store.gamelogs?.[p]?.days;
    if (log && d in log) return has(log[d]) ? log[d] : null;
    const nba = store.players[p]?.nba_team;
    return nba && ix.nba.size && !ix.nba.has(nba) ? null : undefined;
  };

  const weeks: NoMovesWeek[] = [];
  for (const w of weekNos) {
    const info = store.weeks[String(w)], dates = info.dates, first = dates[0];
    const stored = dates.filter((d) => d in store.days);
    const inWeek = new Set(dates);
    const real = ctx.weekTotals(w);

    // rosters at the cut-off: the first day's page with the later moves of that day undone, newest first
    const roster: Record<string, string[]> = Object.fromEntries(teams.map((t) => [t, (store.days[first][t] ?? []).map((r) => r.player)]));
    const put = (t: string, p: string) => { if (roster[t] && !roster[t].includes(p)) roster[t].push(p); };
    const pull = (t: string, p: string) => { if (roster[t]) roster[t] = roster[t].filter((x) => x !== p); };
    const late = moves.filter((m) => m.day === first && m.late).sort((a, b) => b.order - a.order);
    for (const m of late) {
      for (const x of m.moves) {
        if (x.action === "drop") { put(m.team, x.player); continue; }
        pull(m.team, x.player);
        // a trade: he goes back to the team he came from (the other side of the same trade)
        if (x.action === "trade") for (const o of late) if (o.ts === m.ts && o.team !== m.team && o.moves.some((y) => y.action === "trade")) put(o.team, x.player);
      }
    }

    const tw: Record<string, NmTeamWeek> = {};
    for (const t of teams) {
      const mine = roster[t], keep = new Set(mine);
      const came = new Tally(), left = new Tally(), stepped = new Tally();
      let missing = 0;
      // a team with no page on the first day cannot be frozen: its week stays as it was
      for (const d of mine.length ? stored : []) {
        const rows: DayRow[] = store.days[d][t] ?? [];
        const here = new Set(rows.map((r) => r.player));
        const lineup: string[] = [], bench: DayRow[] = [];
        let freed = 0;
        for (const r of rows) {
          const active = !INACTIVE_SLOTS.has(r.slot), played = has(r.line);
          if (!keep.has(r.player)) { if (active && played) { freed += 1; came.game(r.player, r.line!); } continue; }
          if (active && played) lineup.push(r.player);
          else if (r.slot === "BN" && played) bench.push(r);
        }
        // positions as they are stored today; if even the real starters do not fit them, count slots only
        const strict = canField(lineup.map(positions), lineupSlots);
        const room = (p: string) => (strict ? canField([...lineup, p].map(positions), lineupSlots) : lineup.length < lineupSlots.length);
        for (const r of bench) {
          if (!freed) break;
          if (room(r.player)) { lineup.push(r.player); freed -= 1; stepped.game(r.player, r.line!); }
        }
        for (const p of mine) {
          if (here.has(p)) continue;
          const line = lineOf(p, d);
          if (line === undefined) { missing += 1; left.unknown(p); }
          else if (line && room(p)) { lineup.push(p); left.game(p, line); }
          else if (line) left.sat(p);
        }
      }
      const frozen = addLines([minus(real[t] ?? {}, came.total()), stepped.total(), left.total()]);
      const adds = moves.filter((m) => m.team === t && inWeek.has(m.day) && !(m.day === first && !m.late))
        .reduce((n, m) => n + m.moves.filter((x) => x.action === "add").length, 0);
      tw[t] = { team: t, opponent: null, real: real[t] ?? {}, frozen, adds, came: came.list(), left: left.list(), stepped: stepped.list(), missing, own: null, allplay: 0 };
    }

    const games: NmGame[] = [];
    for (const [a, b] of info.pairs ?? []) {
      if (!tw[a] || !tw[b]) continue;
      const r = headToHead(tw[a].real, tw[b].real, lg), f = headToHead(tw[a].frozen, tw[b].frozen, lg);
      f.categories!.forEach((c, i) => { c.changed = r.categories![i].result !== c.result; });
      games.push({ a, b, real: r, frozen: f, flipped: r.result !== f.result });
      for (const [me, opp] of [[a, b], [b, a]] as const) {
        const withMoves = headToHead(tw[me].real, tw[opp].real, lg), without = headToHead(tw[me].frozen, tw[opp].real, lg);
        const cats: Record<string, number> = {};
        withMoves.categories!.forEach((c, i) => { cats[c.key] = resPts(c.result) - resPts(without.categories![i].result); });
        tw[me].opponent = opp;
        tw[me].own = { without, net: pts(withMoves.score!) - pts(without.score!), cats };
      }
    }
    for (const t of teams) {
      let net = 0;
      for (const o of teams) if (o !== t) net += pts(headToHead(tw[t].real, tw[o].real, lg).score!) - pts(headToHead(tw[t].frozen, tw[o].real, lg).score!);
      tw[t].allplay = net / (teams.length - 1);
    }
    weeks.push({
      week: w, start: first, end: dates[dates.length - 1], complete: done.has(w), teams: tw, games,
      missing: teams.reduce((n, t) => n + tw[t].missing, 0),
    });
  }

  // ---- the season: finished weeks only
  const counted = weeks.filter((x) => x.complete);
  const side = (): { record: Rec; weeks: Rec } => ({ record: [0, 0, 0], weeks: [0, 0, 0] });
  const acc = Object.fromEntries(teams.map((t) => [t, {
    real: side(), frozen: side(), without: [0, 0, 0] as Rec, adds: 0, net: 0, won: 0, lost: 0, weeks_won: 0, weeks_lost: 0, allplay: 0, missing: 0,
    cats: Object.fromEntries(lg.categories.map((c) => [c.key, 0])) as Record<string, number>,
    realLines: [] as StatLine[], frozenLines: [] as StatLine[], byWeek: {} as Record<number, number>,
  }]));
  const tally = (s: { record: Rec; weeks: Rec }, m: Matchup, flip: boolean) => {
    const sc = m.score!;
    s.record[0] += flip ? sc.L : sc.W; s.record[1] += flip ? sc.W : sc.L; s.record[2] += sc.T;
    s.weeks[IDX[flip ? (m.result === "W" ? "L" : m.result === "L" ? "W" : "T") : m.result]] += 1;
  };
  for (const wk of counted) {
    for (const g of wk.games) {
      tally(acc[g.a].real, g.real, false); tally(acc[g.b].real, g.real, true);
      tally(acc[g.a].frozen, g.frozen, false); tally(acc[g.b].frozen, g.frozen, true);
    }
    for (const t of teams) {
      const x = wk.teams[t], a = acc[t];
      a.adds += x.adds; a.missing += x.missing; a.allplay += x.allplay;
      a.realLines.push(x.real); a.frozenLines.push(x.frozen);
      if (!x.own) continue;
      a.net += x.own.net; a.byWeek[wk.week] = x.own.net;
      const ws = x.own.without.score!;
      a.without[0] += ws.W; a.without[1] += ws.L; a.without[2] += ws.T;
      for (const [k, v] of Object.entries(x.own.cats)) { a.cats[k] += v; if (v > 0) a.won += v; else a.lost -= v; }
      const game = wk.games.find((g) => g.a === t || g.b === t)!;
      const realRes = resPts(game.a === t ? game.real.result : game.real.result === "W" ? "L" : game.real.result === "L" ? "W" : "T");
      const d = realRes - resPts(x.own.without.result);
      if (d > 0) a.weeks_won += 1; else if (d < 0) a.weeks_lost += 1;
    }
  }
  const rank = (which: "real" | "frozen") => rankOf(Object.fromEntries(teams.map((t) => [t, pct(acc[t][which].record)])));
  const rReal = rank("real"), rFrozen = rank("frozen");
  const values = (lines: StatLine[]): CatValues => categoryValues(addLines(lines), lg);
  const rows: NoMovesTeam[] = teams.map((t) => {
    const a = acc[t], sr = values(a.realLines), sf = values(a.frozenLines);
    return {
      team: t, name: ctx.names[t], adds: a.adds,
      real: { ...a.real, pct: pct(a.real.record), rank: rReal[t] },
      frozen: { ...a.frozen, pct: pct(a.frozen.record), rank: rFrozen[t] },
      own: { record: a.without, net: a.net, won: a.won, lost: a.lost, weeks_won: a.weeks_won, weeks_lost: a.weeks_lost, cats: a.cats },
      allplay: counted.length ? a.allplay / counted.length : 0,
      stat: Object.fromEntries(lg.categories.map((c) => [c.key, { real: sr[c.key], frozen: sf[c.key] }])),
      byWeek: a.byWeek, missing: a.missing,
    };
  }).sort((x, y) => y.own.net - x.own.net || y.allplay - x.allplay);

  const named = new Set<string>();
  for (const wk of weeks) for (const x of Object.values(wk.teams)) for (const p of [...x.came, ...x.left, ...x.stepped]) named.add(p.player);
  return {
    available: true, weeks, done: counted.map((x) => x.week), teams: rows,
    missing: weeks.reduce((n, x) => n + x.missing, 0), timed, info: data.playerInfo([...named].sort()),
  };
}
