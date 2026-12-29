// "2026 Paketlenmiş": one manager's calendar year, told in stories. A year spans two seasons
// (the second half of one, the first half of the next), so this reads both. Facts about what
// happened only: no forecasts, no advice.
//
// What counts for the year:
//   matchups  every finished matchup whose last day falls in it, regular season and playoffs
//             (a week from 29 December to 4 January belongs to the new year)
//   players   the stored days of those matchups. Old seasons store no days for their playoff
//             weeks, so there players are counted through the regular season only.
//   moves     transactions dated in the year
//   awards    the league's "… of the year": every team of the year measured on one number each
//             (how badly it loses its categories, what the schedule gave it, what its moves won ...)
// A team is followed from season to season by its manager (matchTeams). Player values use the
// yardstick of the Draft and Transfers pages: z-score above replacement, each season its own.

import type { Res, Score, StatLine } from "../types";
import { cmpKey, movesReport, tsKey, Valuer } from "./analysis";
import { addLines, headToHead, INACTIVE_SLOTS, teamWeekTotals } from "./core";
import { cleanManager, seasonLabel, type LeagueData, type RawTx } from "./data";
import { noMoves } from "./nomoves";
import { playoffs } from "./playoffs";
import { Context, luck, positionHistory, todayET } from "./rankings";

export type Rec = [number, number, number];

/** A manager across seasons. key: "p:<team>" for a team of the newest season (and the same
 *  manager's older teams), "o:<league>:<team>" for an older team nobody took over. */
export interface WPerson { key: string; name: string; manager: string; logo: string | null; season: string }
export interface WCat { key: string; label: string; mine: number | null; theirs: number | null; result: Res }
export interface WMatch {
  season: string; weeks: number[];
  /** "12. hafta", or the playoff game's name ("Yarı final") */
  round: string;
  kind: "regular" | "winners" | "place" | "consolation";
  start: string; end: string;
  /** the opponent (a person key) */
  opp: string;
  score: Score; result: Res; cats: WCat[];
  /** my team's week totals */
  totals: StatLine;
}
export interface WGame {
  player: string; date: string; season: string; line: StatLine; value: number;
  /** the matchup it was played in (index into matches) */
  match: number | null;
}
export interface WPlayer {
  key: string; name: string; nba_team: string; positions: string[];
  /** games in an active slot, their minutes and value; days on the roster */
  games: number; minutes: number; value: number; totals: StatLine; days: number;
  bench_games: number; bench_pts: number;
}
/** A player who came to the team in the year, and what he gave it until the year ended. */
export interface WArrival { player: string; date: string; kind: "add" | "trade"; source: string; season: string; games: number; value: number; pts: number }
export interface WRival { opp: string; games: number; rec: Rec; cats: Rec }
export interface WFinish {
  season: string; n: number;
  /** final: after the playoffs; regular: a finished season whose playoffs were not read (the
   *  regular-season place); now: a running season, its place after its last week in the year */
  kind: "final" | "regular" | "now";
  place: number | null; seed: number | null; playoff: boolean; champion: boolean;
  /** regular-season category record */
  record: Rec;
  path: { round: string; opp: string; score: Score; result: Res }[];
}
export interface WrappedReport {
  available: boolean; year: number; team: string; me: WPerson;
  /** the seasons the year touches, oldest first, with this manager's team in each */
  seasons: { season: string; team: string; name: string; matches: number }[];
  /** first and last day of the matchups */
  first: string | null; last: string | null;
  /** some matchups (an old season's playoffs) have no stored days: their players are not counted */
  days_missing: number;
  matches: WMatch[]; record: Rec; cats: Rec;
  /** longest run of wins (at least 2), as indexes into matches */
  streak: { n: number; from: number; to: number } | null;
  /** my week totals added up over every matchup */
  totals: StatLine;
  /** the active roster over the counted days */
  active: { games: number; players: number; minutes: number; pts: number };
  /** best value first */
  players: WPlayer[];
  most_used: string | null; mvp: string | null; best_game: WGame | null;
  bench: { games: number; pts: number; best: WGame | null; most: { player: string; games: number } | null };
  /** indexes into matches; same_margin: wins by the very same score */
  biggest_win: number | null; same_margin: number;
  heartbreak: number | null;
  /** the heartbreak's category lost by the smallest margin */
  closest: WCat | null;
  /** best win share first */
  categories: { key: string; label: string; rec: Rec; pct: number }[];
  rivals: WRival[]; nemesis: WRival | null; favorite: WRival | null;
  /** rank: place among this season's managers by players added in the year (1: the most);
   *  top: the arrivals that gave the most, best first */
  moves: {
    adds: number; drops: number; trades: number; rank: number | null; of: number; best: WArrival | null; top: WArrival[];
    /** the date with the most adds and drops (the earliest on a tie) */
    busiest: { date: string; adds: number; drops: number } | null;
    /** the weekday with the most adds and drops: 0 = Monday … 6 = Sunday */
    weekday: { day: number; moves: number; of: number; all: number[] } | null;
  };
  finishes: WFinish[];
  /** matchup luck over the year's regular-season weeks; sweeps: weeks that beat every team */
  luck: { value: number; weeks: number; sweeps: number } | null;
  persons: Record<string, WPerson>;
  /** every team of the year, this one included, cut short to compare with */
  /** every trade of the year in the league, oldest first; this team's trade of the year and the
   *  league's (the widest gap between the sides), as indexes into it */
  trades: WTrade[]; my_trade: number | null; league_trade: number | null;
  league: WPeer[];
  /** the seasons the year touches (a team that played fewer joined or left in between) */
  league_seasons: string[];
  /** the league's "… of the year" (the same for every team of the league) */
  awards: WAward[];
  /** where this team stands among them */
  ranks: {
    /** by the MVP's value, the most used player's games, the best game's value, the best arrival's value */
    mvp: WRank | null; most_used: WRank | null; best_game: WRank | null; best_arrival: WRank | null;
    /** by the five best players' value added up, and by the points scored on the bench */
    top5: WRank | null; bench_pts: WRank | null;
    /** the team's counting categories, by the average per matchup (teams played different numbers of them) */
    totals: Record<string, WRank | null>;
  };
}

/** The league's "… of the year", each measured on one number:
 *    dolsuz   loses its categories by the widest margin (mean relative gap of the categories lost)
 *    kasap    wins its categories by the widest margin
 *    aglak    loses its categories by the narrowest margin
 *    balli    the schedule gave it the most wins (matchup luck); bahtsiz: took the most away
 *    essek    leaves the most points on its bench per matchup (the dumb one)
 *    amele    plays the most games per matchup in active slots (the workhorse)
 *    hoca     its moves during the week won the most categories (the "Hamle Etkisi" page's
 *             number, over the year's regular-season weeks)
 *    tursucu  adds the fewest players per matchup
 *    kazikci  came out of its trades the furthest ahead (value got minus value given) */
export type WAwardId = "dolsuz" | "kasap" | "aglak" | "balli" | "bahtsiz" | "essek" | "amele" | "hoca" | "tursucu" | "kazikci";
/** A category of one matchup, as the example behind an award. */
export interface WAwardCat extends WCat { opp: string; season: string; round: string }
/** value: the award's number; n: what it rests on (categories lost or won, weeks, games, adds, trades) */
export interface WAwardRow { person: string; value: number; n: number; cat?: WAwardCat }
/** rows: every team in the running, the winner first */
export interface WAward { id: WAwardId; rows: WAwardRow[] }

/** One player of a team, cut short. */
export interface WPeerPlayer { player: string; name: string; games: number; minutes: number; value: number; pts: number }
/** One team of the year (a person), with the numbers the stories compare. */
export interface WPeer {
  person: string;
  /** the seasons of the year it played in */
  seasons: string[];
  matches: number;
  mvp: WPeerPlayer | null; most_used: WPeerPlayer | null;
  best_game: (WGame & { name: string }) | null;
  best_arrival: (WArrival & { name: string }) | null;
  /** its five best players' value, added up */
  top5: number;
  bench_pts: number;
  /** the team's numbers over its matchups of the year */
  totals: StatLine;
}
/** Where a team stands among the year's teams on one number, bigger first (ties share a place).
 *  ahead / behind / tied: other teams it beats / trails / equals; other: the best of the other
 *  teams; gap: its number minus that team's (above 0: it leads them all). */
/** A trade of the year: each side is a team and the players it got, with what they produced for
 *  it from the trade until they left (active games only, the moves page's numbers). */
export interface WTradePlayer { player: string; name: string; games: number; value: number }
export interface WTrade { date: string; season: string; sides: { person: string; value: number; players: WTradePlayer[] }[] }
export interface WRank { rank: number; of: number; ahead: number; behind: number; tied: number; other: string; gap: number }

/** what one team's players did in the year */
interface Squad {
  players: Record<string, WPlayer>; seasons: string[]; matches: number; totals: StatLine;
  active: { games: number; minutes: number; pts: number };
  bench: { games: number; pts: number; best: WGame | null };
  best: WGame | null; arrivals: WArrival[];
}

const IL_SLOTS = new Set(["IL", "IL+", "IR", "NA"]);
const FLIP = { W: "L", L: "W", T: "T" } as const;
const IDX = { W: 0, L: 1, T: 2 } as const;
const DAY = 86400000;
const shift = (iso: string, days: number) => new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
const played = (l: StatLine | null | undefined): l is StatLine => !!l && Object.keys(l).length > 0;
/** the counting numbers the big-numbers story compares */
export const COUNTING = ["PTS", "REB", "AST", "3PTM", "ST", "BLK"];
const norm = (s: string | undefined) => cleanManager(s).toLocaleLowerCase("tr");
const flipScore = (s: Score): Score => ({ W: s.L, L: s.W, T: s.T });
const pct = (r: Rec) => { const n = r[0] + r[1] + r[2]; return n ? (r[0] + 0.5 * r[2]) / n : 0; };
const margin = (m: WMatch) => m.score.W - m.score.L;
/** how far apart a category was, relative to its size (0: dead even) */
const gap = (c: WCat) => (c.mine == null || c.theirs == null ? Infinity
  : Math.abs(c.mine - c.theirs) / Math.max(Math.abs(c.mine), Math.abs(c.theirs), 1e-9));
const first = <T>(xs: T[], cmp: (a: T, b: T) => number): T | null => [...xs].sort(cmp)[0] ?? null;
const resultOf = (s: Score): Res => (s.W > s.L ? "W" : s.L > s.W ? "L" : "T");

type TeamLike = { id: string; name: string; manager?: string };

/** Old season team -> the newer season's team with the same manager, one to one: first the same
 *  manager on the same team id (Yahoo keeps ids when a league is renewed), then a manager name
 *  found once among the teams left on each side, then the same team name (when no manager name
 *  says otherwise). Two managers with one name are told apart by the id; a new manager matches
 *  nobody. */
export function matchTeams(older: TeamLike[], newer: TeamLike[]): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  const tie = (o: string, n: string) => { out[o] = n; taken.add(n); };
  const openOld = () => older.filter((t) => !(t.id in out));
  const openNew = () => newer.filter((t) => !taken.has(t.id));
  for (const o of older) {
    const m = norm(o.manager);
    const n = m ? newer.find((t) => t.id === o.id && norm(t.manager) === m) : undefined;
    if (n) tie(o.id, n.id);
  }
  for (const o of openOld()) {
    const m = norm(o.manager);
    if (!m || o.id in out) continue;
    const olds = openOld().filter((t) => norm(t.manager) === m), news = openNew().filter((t) => norm(t.manager) === m);
    if (olds.length === 1 && news.length === 1) tie(o.id, news[0].id);
  }
  // the same team name, unless both sides name different managers
  const sameName = (a: TeamLike, b: TeamLike) => a.name.trim().toLocaleLowerCase("tr") === b.name.trim().toLocaleLowerCase("tr")
    && (!norm(a.manager) || !norm(b.manager) || norm(a.manager) === norm(b.manager));
  for (const o of openOld()) {
    const news = openNew().filter((t) => sameName(o, t));
    if (o.name.trim() && news.length === 1) tie(o.id, news[0].id);
  }
  return out;
}

/** The year of `team` (a team of the newest season), over every season in `seasons` that reaches
 *  into it. */
export function wrapped(seasons: LeagueData[], team: string, year: number, today = todayET()): WrappedReport {
  const inYear = (d: string | undefined) => !!d && d.slice(0, 4) === String(year);
  const parts = [...seasons].sort((a, b) => (a.season ?? 0) - (b.season ?? 0));
  const newest = parts[parts.length - 1];
  if (!newest?.base.teams.some((t) => t.id === team)) throw new Error("Takım bulunamadı.");
  const label = (d: LeagueData) => seasonLabel(d.season);

  // ---- people: the newest season's teams, followed back season by season by manager
  const persons: Record<string, WPerson> = {};
  const personOf = new Map<LeagueData, Record<string, string>>();
  for (const d of [...parts].reverse()) {
    const link = d === newest ? null : matchTeams(d.base.teams, newest.base.teams);
    const map: Record<string, string> = {};
    for (const t of d.base.teams) {
      const key = !link ? `p:${t.id}` : link[t.id] ? `p:${link[t.id]}` : `o:${d.base.league_id}:${t.id}`;
      map[t.id] = key;
      persons[key] ??= { key, name: t.name, manager: cleanManager(t.manager), logo: d.logoUrl(t.id), season: label(d) };
    }
    personOf.set(d, map);
  }
  const me = `p:${team}`;

  // adds in the year by everyone, for the league rank; this team's adds and drops by day
  const addsBy: Record<string, number> = {};
  const myDays: Record<string, { adds: number; drops: number }> = {};
  for (const d of parts) {
    const map = personOf.get(d)!;
    for (const tx of Object.values(d.store.transactions ?? {})) {
      if (!inYear(tx.date)) continue;
      const who = map[tx.team];
      if (who) addsBy[who] = (addsBy[who] ?? 0) + tx.moves.filter((m) => m.action === "add").length;
      if (who !== me) continue;
      const day = (myDays[tx.date] ??= { adds: 0, drops: 0 });
      for (const m of tx.moves) if (m.action === "add") day.adds += 1; else if (m.action === "drop") day.drops += 1;
    }
  }
  let busiest: WrappedReport["moves"]["busiest"] = null;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const [date, x] of Object.entries(myDays).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const n = x.adds + x.drops;
    if (!n) continue;
    if (!busiest || n > busiest.adds + busiest.drops) busiest = { date, ...x };
    byWeekday[(new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7] += n;
  }
  const allMoves = byWeekday.reduce((a, b) => a + b, 0), topDay = byWeekday.indexOf(Math.max(...byWeekday));
  const weekday = allMoves ? { day: topDay, moves: byWeekday[topDay], of: allMoves, all: byWeekday } : null;

  const matches: WMatch[] = [];
  const finishes: WFinish[] = [];
  const seasonRows: WrappedReport["seasons"] = [];
  let drops = 0, trades = 0, daysMissing = 0;
  let luckSum = 0, luckWeeks = 0, sweeps = 0;
  // every team's players, for the comparisons; this team's are the report's
  const squads: Record<string, Squad> = {};
  const squadOf = (who: string): Squad => (squads[who] ??= {
    players: {}, seasons: [], matches: 0, totals: {}, active: { games: 0, minutes: 0, pts: 0 }, bench: { games: 0, pts: 0, best: null }, best: null, arrivals: [],
  });

  // what the awards add up, team by team
  interface Tally {
    lost: number; lostGap: number; won: number; wonGap: number;
    closest: WAwardCat | null; widestLoss: WAwardCat | null; widestWin: WAwardCat | null;
    luck: number; luckWeeks: number; moves: number; moveWeeks: number; dayMatches: number;
  }
  const tallies: Record<string, Tally> = {};
  const tallyOf = (who: string): Tally => (tallies[who] ??= {
    lost: 0, lostGap: 0, won: 0, wonGap: 0, closest: null, widestLoss: null, widestWin: null, luck: 0, luckWeeks: 0, moves: 0, moveWeeks: 0, dayMatches: 0,
  });

  for (const d of parts) {
    const map = personOf.get(d)!;
    const season = label(d), lg = d.engineLeague(), ctx = new Context(d, today), v = new Valuer(d);
    const lk = luck(d, today);
    // what each team's own moves won it, week by week (the "Hamle Etkisi" page)
    let movesWon: Record<string, Record<number, number>> = {};
    try {
      const nm = noMoves(d, today);
      if (nm.available) movesWon = Object.fromEntries(nm.teams.map((x) => [x.team, x.byWeek]));
    } catch { movesWon = {}; }
    const catLabel = Object.fromEntries(d.categories.map((c) => [c.key, c.label]));
    const datesOf = (w: number) => d.store.weeks[String(w)]?.dates ?? [];
    const lastOf = (ws: number[]) => ws.flatMap(datesOf).sort().pop();
    const weeks = ctx.completedWeeks().filter((w) => inYear(lastOf([w])));
    let po: ReturnType<typeof playoffs> | null = null;
    try { po = playoffs(d, today); } catch { po = null; }
    // playoff games (and the games of the teams that missed them) that ended in the year
    const poGames = (po?.available ? po.games : []).filter((g) => g.done && g.score && g.categories && inYear(lastOf(g.weeks)));
    const weekCache = new Map<number, Record<string, StatLine>>();
    const weekTotalsOf = (w: number) => { if (!weekCache.has(w)) weekCache.set(w, ctx.weekTotals(w)); return weekCache.get(w)!; };
    /** a playoff game's totals for one side: Yahoo's own when it has them, else added up from the days */
    const totalsOf = (g: (typeof poGames)[number], t: string) => {
      const off = g.weeks.map((w) => d.official(w)[t]);
      return off.every((x) => typeof x?.PTS === "number") ? addLines(off)
        : addLines(g.weeks.map((w) => teamWeekTotals(d.week(w, [t]), t, [], {})[0]));
    };
    const txsOf: Record<string, RawTx[]> = {};
    for (const tx of Object.values(d.store.transactions ?? {})) (txsOf[tx.team] ??= []).push(tx);

    /** a team's players over the days of its matchups; returns the active games */
    const playDays = (t: string, dayWeeks: number[], sq: Squad): WGame[] => {
      const out: WGame[] = [];
      for (const w of dayWeeks) for (const date of datesOf(w)) {
        for (const r of d.store.days[date]?.[t] ?? []) {
          const info = d.store.players[r.player];
          const p = (sq.players[r.player] ??= {
            key: r.player, name: r.player, nba_team: "", positions: [],
            games: 0, minutes: 0, value: 0, totals: {}, days: 0, bench_games: 0, bench_pts: 0,
          });
          if (info?.name) p.name = info.name;  // newest season wins
          p.days += 1;
          if (!played(r.line)) continue;
          const value = v.gameValue(r.line);
          const game: WGame = { player: r.player, date, season, line: r.line, value, match: null };
          if (!INACTIVE_SLOTS.has(r.slot)) {
            p.games += 1; p.minutes += r.line.MIN ?? 0; p.value += value; p.totals = addLines([p.totals, r.line]);
            sq.active.games += 1; sq.active.minutes += r.line.MIN ?? 0; sq.active.pts += r.line.PTS ?? 0;
            out.push(game);
            if (!sq.best || value > sq.best.value) sq.best = game;
          } else if (!IL_SLOTS.has(r.slot)) {
            p.bench_games += 1; p.bench_pts += r.line.PTS ?? 0;
            sq.bench.games += 1; sq.bench.pts += r.line.PTS ?? 0;
            if (!sq.bench.best || value > sq.bench.best.value) sq.bench.best = game;
          }
        }
      }
      return out;
    };

    /** a team's arrivals: each active game goes to the player's latest arrival before it */
    const arrive = (t: string, games: WGame[], sq: Squad) => {
      const txs = (txsOf[t] ?? []).sort((a, b) => cmpKey(tsKey(a), tsKey(b)));
      const came: (WArrival & { from: string })[] = [];
      const tradeTimes = new Set<string>();
      let dropped = 0;
      for (const tx of txs) {
        for (const m of tx.moves) {
          if (m.action === "drop") { if (inYear(tx.date)) dropped += 1; continue; }
          if (m.action === "trade" && inYear(tx.date)) tradeTimes.add(`${tx.date}|${tx.ts}`);
          // game dates are US Eastern: a move can land the evening before its date there
          came.push({ player: m.player, date: tx.date, kind: m.action, source: m.source ?? "", season, games: 0, value: 0, pts: 0, from: shift(tx.date, -1) });
        }
      }
      for (const g of games) {
        const a = came.filter((x) => x.player === g.player && x.from <= g.date).pop();
        if (a) { a.games += 1; a.value += g.value; a.pts += g.line.PTS ?? 0; }
      }
      for (const { from: _, ...a } of came) if (inYear(a.date)) sq.arrivals.push(a);
      return { drops: dropped, trades: tradeTimes.size };
    };

    for (const { id: t } of d.base.teams) {
      const who = map[t], isMe = who === me;
      const regular = weeks.filter((w) => d.matchups(w).some((p) => p.includes(t)));
      const games = poGames.filter((g) => g.a === t || g.b === t);
      const plays = regular.length + games.length > 0;
      // other teams count only with matchups; this one also for its moves before any
      if (!plays && !isMe) continue;
      const sq = squadOf(who);
      if (plays) { sq.seasons.push(season); sq.matches += regular.length + games.length; }
      const gameTotals = new Map(games.map((g) => [g, totalsOf(g, t)]));
      sq.totals = addLines([sq.totals, ...regular.map((w) => weekTotalsOf(w)[t] ?? {}), ...gameTotals.values()]);
      const withDays = games.filter((g) => g.weeks.flatMap(datesOf).some((x) => x in d.store.days));
      const moves = arrive(t, playDays(t, [...regular, ...withDays.flatMap((g) => g.weeks)], sq), sq);

      // ---- the team's matchups, category by category (every team's: the awards compare them)
      const own: WMatch[] = [];
      for (const w of regular) {
        const dates = datesOf(w);
        const pair = d.matchups(w).find((p) => p.includes(t))!;
        const opp = pair[0] === t ? pair[1] : pair[0];
        const totals = weekTotalsOf(w);
        const h = headToHead(totals[t] ?? {}, totals[opp] ?? {}, lg);
        own.push({
          season, weeks: [w], round: `${w}. hafta`, kind: "regular", start: dates[0], end: dates[dates.length - 1], opp: map[opp],
          score: h.score!, result: h.result, totals: totals[t] ?? {},
          cats: h.categories!.map((c) => ({ key: c.key, label: catLabel[c.key] ?? c.key, mine: c.a, theirs: c.b, result: c.result })),
        });
      }
      for (const g of games) {
        const dates = g.weeks.flatMap(datesOf).sort();
        const flip = g.b === t, sc = flip ? flipScore(g.score!) : g.score!;
        const totals = gameTotals.get(g)!;
        own.push({
          season, weeks: g.weeks, round: g.label, kind: g.kind, start: dates[0], end: dates[dates.length - 1], opp: map[flip ? g.a : g.b],
          score: sc, result: resultOf(sc), totals,
          cats: g.categories!.map((c) => ({ key: c.key, label: catLabel[c.key] ?? c.key, mine: flip ? c.b : c.a, theirs: flip ? c.a : c.b, result: flip ? FLIP[c.result] : c.result })),
        });
      }
      // ---- what the awards add up
      const ty = tallyOf(who);
      ty.dayMatches += regular.length + withDays.length;
      for (const m of own) for (const c of m.cats) {
        const g = gap(c);
        if (!Number.isFinite(g) || c.result === "T") continue;
        const ex: WAwardCat = { ...c, opp: m.opp, season: m.season, round: m.round };
        if (c.result === "L") {
          ty.lost += 1; ty.lostGap += g;
          if (!ty.closest || g < gap(ty.closest)) ty.closest = ex;
          if (!ty.widestLoss || g > gap(ty.widestLoss)) ty.widestLoss = ex;
        } else {
          ty.won += 1; ty.wonGap += g;
          if (!ty.widestWin || g > gap(ty.widestWin)) ty.widestWin = ex;
        }
      }
      for (const w of regular) {
        const row = lk.byWeek[w]?.find((r) => r.team === t);
        if (row) { ty.luck += row.luck; ty.luckWeeks += 1; }
        const net = movesWon[t]?.[w];
        if (net != null) { ty.moves += net; ty.moveWeeks += 1; }
      }
      if (!isMe) continue;
      drops += moves.drops; trades += moves.trades;
      daysMissing += games.length - withDays.length;

      if (own.length) {
        matches.push(...own);
        seasonRows.push({ season, team: t, name: d.base.teams.find((x) => x.id === t)?.name ?? t, matches: own.length });
      }

      // ---- where the season ended (or stood when the year did)
      const n = d.teamKeys().length;
      const lastDay = (po?.available ? po.rounds : []).flatMap((r) => (r.end ? [r.end] : [])).sort().pop();
      if (po?.available && po.status === "done" && inYear(lastDay)) {
        const pt = po.teams.find((x) => x.team === t);
        finishes.push({
          season, n, kind: "final", place: pt?.place ?? null, seed: pt?.seed ?? null, playoff: !!pt?.playoff, champion: po.champion === t,
          record: pt?.record ?? [0, 0, 0],
          path: po.games.filter((g) => g.done && g.score && (g.a === t || g.b === t)).map((g) => {
            const sc = g.a === t ? g.score! : flipScore(g.score!);
            return { round: g.label, opp: map[g.a === t ? g.b : g.a], score: sc, result: resultOf(sc) };
          }),
        });
      } else if (own.length) {
        // the place after the season's last regular week in the year
        const rows = (positionHistory(d, today).teams[t] ?? []).filter((r) => regular.includes(r.week));
        const row = rows[rows.length - 1];
        const kind = d.archived && !po?.available ? "regular" : "now";
        if (row) finishes.push({ season, n, kind, place: row.rank, seed: null, playoff: false, champion: false, record: row.record, path: [] });
      }

      // ---- luck over the regular-season weeks of the year
      for (const w of regular) {
        const row = lk.byWeek[w]?.find((r) => r.team === t);
        if (!row) continue;
        luckSum += row.luck; luckWeeks += 1;
        if (row.beaten === row.of) sweeps += 1;
      }
    }
  }

  const mine = squadOf(me);
  const { players, active, bench, best, arrivals } = mine;

  // NBA team and positions as of the newest season that knows them (old season files keep
  // them for few players)
  for (const p of Object.values(players)) {
    const info = [...parts].reverse().map((d) => d.store.players[p.key]).find((x) => x?.nba_team);
    if (info) { p.nba_team = info.nba_team ?? ""; p.positions = info.positions ?? []; }
  }

  // ---- the year, matchup by matchup
  const order = matches.map((m, i) => ({ m, i })).sort((a, b) => (a.m.end < b.m.end ? -1 : a.m.end > b.m.end ? 1 : a.i - b.i)).map((x) => x.m);
  matches.splice(0, matches.length, ...order);
  const record: Rec = [0, 0, 0], cats: Rec = [0, 0, 0];
  for (const m of matches) { record[IDX[m.result]] += 1; cats[0] += m.score.W; cats[1] += m.score.L; cats[2] += m.score.T; }

  let streak: WrappedReport["streak"] = null, run = 0, from = 0;
  matches.forEach((m, i) => {
    if (m.result !== "W") { run = 0; return; }
    if (!run) from = i;
    run += 1;
    if (run >= 2 && (!streak || run >= streak.n)) streak = { n: run, from, to: i };
  });

  const idx = matches.map((m, i) => ({ m, i }));
  const won = (m: WMatch) => m.cats.filter((c) => c.result === "W").reduce((a, c) => a + (Number.isFinite(gap(c)) ? gap(c) : 0), 0);
  const closestOf = (m: WMatch) => first(m.cats.filter((c) => c.result === "L"), (a, b) => gap(a) - gap(b));
  const closeness = (m: WMatch) => { const c = closestOf(m); return c ? gap(c) : Infinity; };
  const wins = idx.filter((x) => x.m.result === "W");
  const bw = first(wins, (a, b) => margin(b.m) - margin(a.m) || b.m.score.W - a.m.score.W || won(b.m) - won(a.m));
  // the closest loss; between equal scores, the one whose lost category was the tightest
  const hb = first(idx.filter((x) => x.m.result === "L"), (a, b) => margin(b.m) - margin(a.m) || closeness(a.m) - closeness(b.m));

  const byCat = new Map<string, { key: string; label: string; rec: Rec }>();
  for (const m of matches) for (const c of m.cats) {
    const row = byCat.get(c.key) ?? { key: c.key, label: c.label, rec: [0, 0, 0] as Rec };
    row.rec[IDX[c.result]] += 1;
    byCat.set(c.key, row);
  }
  const categories = [...byCat.values()].map((c) => ({ ...c, pct: pct(c.rec) })).sort((a, b) => b.pct - a.pct || b.rec[0] - a.rec[0]);

  const byOpp = new Map<string, WRival>();
  for (const m of matches) {
    const r = byOpp.get(m.opp) ?? { opp: m.opp, games: 0, rec: [0, 0, 0] as Rec, cats: [0, 0, 0] as Rec };
    r.games += 1; r.rec[IDX[m.result]] += 1;
    r.cats[0] += m.score.W; r.cats[1] += m.score.L; r.cats[2] += m.score.T;
    byOpp.set(m.opp, r);
  }
  const rivals = [...byOpp.values()].sort((a, b) => b.games - a.games || pct(a.rec) - pct(b.rec));
  const catDiff = (r: WRival) => r.cats[0] - r.cats[1];
  const nemesis = first(rivals.filter((r) => r.rec[1] > r.rec[0]),
    (a, b) => (b.rec[1] - b.rec[0]) - (a.rec[1] - a.rec[0]) || b.rec[1] - a.rec[1] || catDiff(a) - catDiff(b));
  const favorite = first(rivals.filter((r) => r.rec[0] > r.rec[1]),
    (a, b) => (b.rec[0] - b.rec[1]) - (a.rec[0] - a.rec[1]) || b.rec[0] - a.rec[0] || catDiff(b) - catDiff(a));

  const list = Object.values(players).sort((a, b) => b.value - a.value || (b.totals.PTS ?? 0) - (a.totals.PTS ?? 0));
  const used = list.filter((p) => p.games > 0);
  const mostUsed = first(used, (a, b) => b.games - a.games || b.minutes - a.minutes || b.value - a.value);
  const benchMost = first(list.filter((p) => p.bench_games > 0), (a, b) => b.bench_games - a.bench_games || b.bench_pts - a.bench_pts);
  const matchOf = (g: WGame | null): WGame | null => {
    if (!g) return null;
    const i = matches.findIndex((m) => m.season === g.season && m.start <= g.date && g.date <= m.end);
    return { ...g, match: i >= 0 ? i : null };
  };

  // ---- the year's teams side by side
  const byValue = (a: WPlayer, b: WPlayer) => b.value - a.value || (b.totals.PTS ?? 0) - (a.totals.PTS ?? 0);
  const byGames = (a: WPlayer, b: WPlayer) => b.games - a.games || b.minutes - a.minutes || b.value - a.value;
  const cut = (p: WPlayer): WPeerPlayer => ({ player: p.key, name: p.name, games: p.games, minutes: p.minutes, value: p.value, pts: p.totals.PTS ?? 0 });
  const league: WPeer[] = Object.entries(squads).filter(([, q]) => q.matches > 0).map(([who, q]) => {
    const on = Object.values(q.players).filter((p) => p.games > 0).sort(byValue);
    const mu = first(on, byGames);
    const arrival = first(q.arrivals.filter((a) => a.games > 0), (a, b) => b.value - a.value || b.games - a.games);
    const named = <T extends { player: string }>(x: T | null) => (x ? { ...x, name: q.players[x.player]?.name ?? x.player } : null);
    return {
      person: who, seasons: q.seasons, matches: q.matches,
      mvp: on[0] ? cut(on[0]) : null, most_used: mu ? cut(mu) : null,
      best_game: named(q.best), best_arrival: named(arrival),
      top5: on.slice(0, 5).reduce((a, p) => a + p.value, 0), bench_pts: q.bench.pts, totals: q.totals,
    };
  });
  const rankBy = (pick: (p: WPeer) => number | null | undefined): WRank | null => {
    const rows = league.flatMap((p) => { const x = pick(p); return x == null ? [] : [{ who: p.person, x }]; });
    const mineRow = rows.find((r) => r.who === me);
    const others = rows.filter((r) => r.who !== me).sort((a, b) => b.x - a.x);
    if (!mineRow || !others.length) return null;
    const eps = 1e-9, behind = others.filter((r) => r.x > mineRow.x + eps).length, ahead = others.filter((r) => r.x < mineRow.x - eps).length;
    return { rank: behind + 1, of: rows.length, ahead, behind, tied: others.length - ahead - behind, other: others[0].who, gap: mineRow.x - others[0].x };
  };
  const ranks: WrappedReport["ranks"] = {
    mvp: rankBy((p) => p.mvp?.value), most_used: rankBy((p) => p.most_used?.games),
    best_game: rankBy((p) => p.best_game?.value), best_arrival: rankBy((p) => p.best_arrival?.value),
    top5: rankBy((p) => (p.mvp ? p.top5 : null)), bench_pts: rankBy((p) => (p.mvp ? p.bench_pts : null)),
    totals: Object.fromEntries(COUNTING.map((k) => [k, rankBy((p) => (typeof p.totals[k] === "number" && p.matches ? p.totals[k] / p.matches : null))])),
  };

  // ---- the year's trades, the whole league's
  const yearTrades: WTrade[] = [];
  for (const d of parts) {
    const mr = movesReport(d), map = personOf.get(d)!;
    if (!mr.available) continue;
    for (const tr of mr.trades) {
      if (!inYear(tr.date)) continue;
      const sides = tr.sides.flatMap((x) => (map[x.team] ? [{
        person: map[x.team], value: x.value,
        players: x.players.map((q) => ({ player: q.player.key, name: q.player.name, games: q.active_games, value: q.value })),
      }] : []));
      if (sides.length) yearTrades.push({ date: tr.date, season: label(d), sides });
    }
  }
  yearTrades.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const sideOf = (t: WTrade, k: string) => t.sides.find((x) => x.person === k);
  const spread = (t: WTrade) => (t.sides.length < 2 ? 0 : Math.max(...t.sides.map((x) => x.value)) - Math.min(...t.sides.map((x) => x.value)));
  // this team's trade of the year: the widest gap between the sides, as for the league (the newest on a tie)
  const myTrades = yearTrades.map((t, i) => ({ t, i })).filter(({ t }) => sideOf(t, me));
  const myTrade = first(myTrades, (a, b) => spread(b.t) - spread(a.t) || b.i - a.i)?.i ?? null;
  // the league's: the widest gap between what the two sides got
  const leagueTrade = first(yearTrades.map((t, i) => ({ t, i })).filter(({ t }) => t.sides.length > 1), (a, b) => spread(b.t) - spread(a.t) || a.i - b.i)?.i ?? null;

  // ---- the league's "… of the year": teams with at least a third of the busiest team's matchups
  // (a team that played only one of the year's two half seasons is in, a few stray weeks are not)
  const most = Math.max(0, ...league.map((p) => p.matches));
  const running = league.filter((p) => p.matches >= Math.max(2, most / 3));
  const award = (id: WAwardId, row: (p: WPeer, ty: Tally) => WAwardRow | null, bigFirst = true): WAward | null => {
    const rows = running.flatMap((p) => { const x = row(p, tallyOf(p.person)); return x ? [x] : []; })
      .sort((a, b) => (bigFirst ? b.value - a.value : a.value - b.value) || (a.person < b.person ? -1 : 1));
    return rows.length >= 2 ? { id, rows } : null;
  };
  const tradeGain: Record<string, { value: number; n: number }> = {};
  for (const t of yearTrades) {
    if (t.sides.length < 2) continue;
    for (const x of t.sides) {
      const others = t.sides.filter((y) => y !== x);
      const g = (tradeGain[x.person] ??= { value: 0, n: 0 });
      g.value += x.value - others.reduce((a, y) => a + y.value, 0) / others.length;
      g.n += 1;
    }
  }
  const awards = [
    award("dolsuz", (p, ty) => (ty.lost >= 5 ? { person: p.person, value: ty.lostGap / ty.lost, n: ty.lost, cat: ty.widestLoss ?? undefined } : null)),
    award("kasap", (p, ty) => (ty.won >= 5 ? { person: p.person, value: ty.wonGap / ty.won, n: ty.won, cat: ty.widestWin ?? undefined } : null)),
    award("aglak", (p, ty) => (ty.lost >= 5 ? { person: p.person, value: ty.lostGap / ty.lost, n: ty.lost, cat: ty.closest ?? undefined } : null), false),
    award("balli", (p, ty) => (ty.luckWeeks ? { person: p.person, value: ty.luck, n: ty.luckWeeks } : null)),
    award("bahtsiz", (p, ty) => (ty.luckWeeks ? { person: p.person, value: ty.luck, n: ty.luckWeeks } : null), false),
    award("essek", (p, ty) => (ty.dayMatches ? { person: p.person, value: squadOf(p.person).bench.pts / ty.dayMatches, n: squadOf(p.person).bench.pts } : null)),
    award("amele", (p, ty) => (ty.dayMatches ? { person: p.person, value: squadOf(p.person).active.games / ty.dayMatches, n: squadOf(p.person).active.games } : null)),
    award("hoca", (p, ty) => (ty.moveWeeks ? { person: p.person, value: ty.moves, n: addsBy[p.person] ?? 0 } : null)),
    award("tursucu", (p) => ({ person: p.person, value: (addsBy[p.person] ?? 0) / p.matches, n: addsBy[p.person] ?? 0 }), false),
    award("kazikci", (p) => (tradeGain[p.person] ? { person: p.person, value: tradeGain[p.person].value, n: tradeGain[p.person].n } : null)),
  ].filter((a): a is WAward => !!a)
    // an award nobody stands out for is not given: the luckiest has to be lucky, the best mover has to have won something
    .filter((a) => !(a.id === "balli" && a.rows[0].value <= 0) && !(a.id === "bahtsiz" && a.rows[0].value >= 0)
      && !(a.id === "essek" && a.rows[0].value <= 0) && !(a.id === "hoca" && a.rows[0].value <= 0) && !(a.id === "kazikci" && a.rows[0].value <= 0.05));

  const current = Object.values(persons).filter((p) => p.key.startsWith("p:"));
  const mineAdds = addsBy[me] ?? 0;
  const topArrivals = arrivals.filter((a) => a.games > 0).sort((a, b) => b.value - a.value || b.games - a.games);

  return {
    available: matches.length > 0, year, team, me: persons[me],
    seasons: seasonRows,
    first: matches[0]?.start ?? null, last: matches[matches.length - 1]?.end ?? null,
    days_missing: daysMissing,
    matches, record, cats, streak,
    totals: addLines(matches.map((m) => m.totals)),
    active: { ...active, players: used.length },
    players: list,
    most_used: mostUsed?.key ?? null, mvp: used[0]?.key ?? null, best_game: matchOf(best),
    bench: { games: bench.games, pts: bench.pts, best: matchOf(bench.best), most: benchMost ? { player: benchMost.key, games: benchMost.bench_games } : null },
    biggest_win: bw?.i ?? null, same_margin: bw ? wins.filter((x) => x.m.score.W === bw.m.score.W && x.m.score.L === bw.m.score.L).length : 0,
    heartbreak: hb?.i ?? null, closest: hb ? closestOf(hb.m) : null,
    categories, rivals, nemesis, favorite,
    moves: {
      adds: arrivals.filter((a) => a.kind === "add").length, drops, trades,
      rank: mineAdds ? 1 + current.filter((p) => (addsBy[p.key] ?? 0) > mineAdds).length : null, of: current.length,
      best: topArrivals[0] ?? null, top: topArrivals.slice(0, 5), busiest, weekday,
    },
    finishes,
    luck: luckWeeks ? { value: luckSum, weeks: luckWeeks, sweeps } : null,
    persons,
    trades: yearTrades, my_trade: myTrade, league_trade: leagueTrade,
    awards,
    league, league_seasons: parts.map(label).filter((x) => league.some((p) => p.seasons.includes(x))), ranks,
  };
}
