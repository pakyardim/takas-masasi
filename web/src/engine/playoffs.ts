// Playoffs: the bracket, every playoff game's category score and the final places.
//
// Read from the playoff weeks' pairings and each team's week totals (Yahoo's official totals;
// old seasons store only those for playoff weeks, the running season also has the days).
// Seeds are the regular-season standings (H2H category win rate, as on Puan Durumu).
//
// How many teams make the playoffs comes from the league settings when read. Otherwise from the
// games: once the bracket is over, every playoff team is linked to the top seed through games
// (playoff and non-playoff teams never meet); before that, the top seeds that sit out the first
// round have a bye, and a bracket of k rounds has 2^k places.
//
// Places: every game splits a group of teams that play for the same places. Winners and idle
// teams keep the top places, losers take the bottom ones. A 6-team first round sends its two
// losers to places 5-6 (they may meet for 5th), the semi-final losers play for 3rd.

import type { BracketNode, PlayoffGame, PlayoffKind, PlayoffReport, PlayoffRound, PlayoffTeam, StatLine } from "../types";
import { addLines, headToHead, teamWeekTotals } from "./core";
import type { LeagueData } from "./data";
import { standings, todayET } from "./rankings";

type Rec = [number, number, number];

const pow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/** Turkish suffix after a place number: 1.lik, 3.lük, 6.lık, 9.luk, 10.luk, 20.lik. */
export function placeWord(n: number): string {
  const LAST = ["", "lik", "lik", "lük", "lük", "lik", "lık", "lik", "lik", "luk"];
  const TENS = ["", "luk", "lik", "luk", "lık", "lik", "lık", "lik", "lik", "lık"];
  return `${n}.${n % 10 ? LAST[n % 10] : TENS[Math.floor(n / 10) % 10] || "lük"}`;
}

/** What a game is played for, from the places at stake. */
export function gameLabel([lo, hi]: [number, number]): string {
  const size = hi - lo + 1;
  if (lo === 1) {
    const slots = pow2(size);
    return slots <= 2 ? "Final" : slots === 4 ? "Yarı final" : slots === 8 ? "Çeyrek final" : `Son ${slots}`;
  }
  return size === 2 ? `${placeWord(lo)} maçı` : `${lo}.–${hi}. sıra maçı`;
}

/** Name of round i (1-based) of k: Final, Yarı final, Çeyrek final, else "1. tur". */
export function roundLabel(i: number, k: number): string {
  return ["Final", "Yarı final", "Çeyrek final"][k - i] ?? `${i}. tur`;
}

/** Playoff weeks: the ones the settings name (and any stored after them). An old season whose
 *  settings were not read: the weeks after the regular season. */
function playoffWeeks(data: LeagueData): number[] {
  const start = data.playoffStart();
  const stored = Object.entries(data.store.weeks).filter(([, v]) => v.pairs?.length).map(([w]) => +w);
  if (start !== null) {
    const named = (data.base.playoff_weeks ?? []).filter((w) => w >= start);
    return [...new Set([...named, ...stored.filter((w) => w >= start)])].sort((a, b) => a - b);
  }
  if (!data.archived) return [];
  const last = Math.max(0, ...data.regularWeeks());
  return stored.filter((w) => w > last).sort((a, b) => a - b);
}

export function playoffs(data: LeagueData, today = todayET()): PlayoffReport {
  const none = { available: false } as PlayoffReport;
  const st = standings(data, today);
  const weeks = playoffWeeks(data);
  if (!st.available || !weeks.length) return none;
  const lg = data.engineLeague();
  const n = data.teamKeys().length;
  const names = Object.fromEntries(data.base.teams.map((t) => [t.id, t.name]));
  // seeds: the regular-season table (H2H win rate; equal rates in rotisserie order). Yahoo's own
  // order can differ a little (its tie-breakers), so who is in is read from the games below.
  let order = st.teams.map((t) => t.team);
  let seed: Record<string, number> = Object.fromEntries(order.map((t, i) => [t, i + 1]));
  const record: Record<string, Rec> = Object.fromEntries(st.teams.map((t) => [t.team, t.h2h.record]));
  const bySeed = (x: string, y: string) => seed[x] - seed[y];

  // ---- rounds: one per week, or two weeks with the very same games (a two-week round)
  const pairsOf = (w: number) => data.matchups(w).filter(([x, y]) => x in seed && y in seed && x !== y);
  const sig = (w: number) => pairsOf(w).map((p) => [...p].sort().join("-")).sort().join(",");
  const groupsOfWeeks: number[][] = [];
  for (const w of weeks) {
    const prev = groupsOfWeeks[groupsOfWeeks.length - 1];
    if (prev && sig(w) && sig(prev[prev.length - 1]) === sig(w)) prev.push(w);
    else groupsOfWeeks.push([w]);
  }
  const k = groupsOfWeeks.length;
  const weekDone = (w: number) => {
    const v = data.store.weeks[String(w)];
    if (!v?.dates?.length || !v.pairs?.length) return false;
    return data.archived || !!v.final || v.dates[v.dates.length - 1] < today;
  };
  const rounds: PlayoffRound[] = groupsOfWeeks.map((ws, i) => {
    const dates = ws.flatMap((w) => data.store.weeks[String(w)]?.dates ?? []).sort();
    return {
      round: i + 1, weeks: ws, start: dates[0] ?? null, end: dates[dates.length - 1] ?? null, label: roundLabel(i + 1, k),
      started: pairsOf(ws[0]).length > 0, done: ws.every(weekDone),
    };
  });
  const status: PlayoffReport["status"] = !rounds.some((r) => r.started) ? "upcoming"
    : rounds.every((r) => r.started && r.done) ? "done" : "running";
  // a finished season whose playoff weeks were not read (yet)
  if (data.archived && status === "upcoming") return none;

  // ---- week totals: Yahoo's official ones, else rebuilt from the stored days
  const totalsCache = new Map<number, Record<string, StatLine | null>>();
  const weekTotals = (w: number) => {
    let out = totalsCache.get(w);
    if (!out) {
      const off = data.official(w), v = data.store.weeks[String(w)];
      const hasDays = !!v?.dates?.some((d) => d in data.store.days);
      out = {};
      for (const t of order) {
        if (typeof off[t]?.PTS === "number") out[t] = off[t];
        else out[t] = hasDays ? teamWeekTotals(data.week(w, [t]), t, [], {})[0] : null;
      }
      totalsCache.set(w, out);
    }
    return out;
  };
  const roundTotals = (r: PlayoffRound, t: string): StatLine | null => {
    const lines = r.weeks.map((w) => weekTotals(w)[t]);
    return lines.every(Boolean) ? addLines(lines as StatLine[]) : null;
  };

  // ---- who is in
  let size: number | null = null, sizeFrom: PlayoffReport["size_from"] = null;
  let members: string[] | null = null;
  const set = data.base.playoff_teams;
  if (typeof set === "number" && set >= 2 && set <= n) { size = set; sizeFrom = "settings"; }
  const firstPairs = rounds[0]?.started ? pairsOf(rounds[0].weeks[0]) : [];
  if (status === "done") {
    // every playoff team is linked to the top seed through games
    const all = rounds.flatMap((r) => pairsOf(r.weeks[0]));
    const linked = new Set([order[0]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [x, y] of all) {
        if (linked.has(x) !== linked.has(y)) { linked.add(x); linked.add(y); grew = true; }
      }
    }
    if (linked.size >= 2 && (size === null || size === linked.size)) {
      size = linked.size; sizeFrom ??= "games";
      members = order.filter((t) => linked.has(t));
    }
  }
  if (firstPairs.length && size === null) {
    // the top seeds that sit out the first round have a bye (byes are fewer than half the bracket)
    const first = new Set(firstPairs.flat());
    const byes = order.slice(0, 2 ** (k - 1)).filter((t) => !first.has(t)).length;
    size = Math.min(n, 2 ** k - byes); sizeFrom = "games";
  }
  if (size && !members && firstPairs.length) {
    // the byes and the first-round games of the bracket: in each of those, the better team is
    // clearly in (seeds near the line may be ordered differently by Yahoo)
    const b = pow2(size) - size, cut = b + (size - b) / 2;
    const first = new Set(firstPairs.flat());
    const ins = new Set([...order.filter((t) => !first.has(t)).slice(0, b), ...firstPairs.filter(([x, y]) => Math.min(seed[x], seed[y]) <= cut).flat()]);
    if (ins.size === size) members = order.filter((t) => ins.has(t));
  }
  if (members) {
    // playoff teams take the first seeds, teams with a first-round bye the very first
    const first = new Set(firstPairs.flat());
    const idle = firstPairs.length ? members.filter((t) => !first.has(t)) : [];
    order = [...idle, ...members.filter((t) => !idle.includes(t)), ...order.filter((t) => !members!.includes(t))];
    seed = Object.fromEntries(order.map((t, i) => [t, i + 1]));
  }
  const byes = size ? pow2(size) - size : 0;

  // ---- play the rounds: each game splits its group of teams into winners and losers
  interface Group { lo: number; hi: number; members: string[] }
  let groups: Group[] = size
    ? [{ lo: 1, hi: size, members: order.slice(0, size) }, ...(size < n ? [{ lo: size + 1, hi: n, members: order.slice(size) }] : [])]
    : [{ lo: 1, hi: n, members: [...order] }];
  const kindOf = (lo: number): PlayoffKind => (lo === 1 ? "winners" : size !== null && lo <= size ? "place" : "consolation");
  const games: PlayoffGame[] = [];
  const bye = new Set<string>();

  const play = (r: PlayoffRound, x: string, y: string, places: [number, number], kind: PlayoffKind, label: string): PlayoffGame => {
    const [a, b] = seed[x] <= seed[y] ? [x, y] : [y, x];
    const ta = roundTotals(r, a), tb = roundTotals(r, b);
    const h = ta && tb ? headToHead(ta, tb, lg) : null;
    const tie = !!h && h.result === "T";
    const winner = !h || !r.done ? null : h.result === "L" ? b : a;
    return {
      id: `${r.round}:${a}-${b}`, round: r.round, weeks: r.weeks, a, b,
      score: h?.score ?? null, categories: h?.categories ?? null, winner, done: r.done && !!h, tie: tie && r.done,
      kind, places, label,
    };
  };

  for (const r of rounds) {
    const pairs = pairsOf(r.weeks[0]);
    if (!pairs.length) continue;
    const used = new Set<string>();
    const next: Group[] = [];
    for (const g of groups) {
      const inG = new Set(g.members);
      const mine = pairs.filter(([x, y]) => inG.has(x) && inG.has(y));
      if (r.round === 1 && g.lo === 1 && size) for (const t of g.members) if (!mine.some((p) => p.includes(t))) bye.add(t);
      const played = mine.map(([x, y]) => play(r, x, y, [g.lo, g.hi], kindOf(g.lo), gameLabel([g.lo, g.hi])));
      games.push(...played);
      for (const [x, y] of mine) { used.add(x); used.add(y); }
      if (!played.length || !played.every((m) => m.winner)) { next.push(g); continue; }
      const losers = played.map((m) => (m.winner === m.a ? m.b : m.a)).sort(bySeed);
      const out = new Set(losers);
      const cut = g.hi - losers.length;
      next.push({ lo: g.lo, hi: cut, members: g.members.filter((t) => !out.has(t)) }, { lo: cut + 1, hi: g.hi, members: losers });
    }
    // two teams of different groups (unexpected): shown, but they do not move anyone
    for (const [x, y] of pairs) {
      if (used.has(x) || used.has(y)) continue;
      const lo = Math.min(seed[x], seed[y]), hi = Math.max(seed[x], seed[y]);
      games.push(play(r, x, y, [lo, hi], "consolation", "Eşleşme"));
    }
    groups = next;
  }

  // ---- places
  const place: Record<string, { place: number | null; places: [number, number]; by_seed: boolean }> = {};
  for (const g of groups) {
    const ms = [...g.members].sort(bySeed);
    ms.forEach((t, i) => {
      place[t] = ms.length === 1 ? { place: g.lo, places: [g.lo, g.hi], by_seed: false }
        : status === "done" ? { place: g.lo + i, places: [g.lo + i, g.lo + i], by_seed: true }
        : { place: null, places: [g.lo, g.hi], by_seed: false };
    });
  }

  // ---- playoff records, and the distance to the playoff line (regular season)
  const games_: Record<string, Rec> = Object.fromEntries(order.map((t) => [t, [0, 0, 0] as Rec]));
  const cats: Record<string, Rec> = Object.fromEntries(order.map((t) => [t, [0, 0, 0] as Rec]));
  for (const g of games) {
    if (!g.done || !g.score) continue;
    const s = g.score;
    cats[g.a][0] += s.W; cats[g.a][1] += s.L; cats[g.a][2] += s.T;
    cats[g.b][0] += s.L; cats[g.b][1] += s.W; cats[g.b][2] += s.T;
    const i = s.W > s.L ? 0 : s.W < s.L ? 1 : 2;
    games_[g.a][i] += 1;
    games_[g.b][i === 2 ? 2 : 1 - i] += 1;
  }
  const gap = (t: string): number | null => {
    if (!size || size >= n) return null;
    const s = seed[t], other = order[s <= size ? size : size - 1];
    const [w1, l1] = record[t], [w2, l2] = record[other];
    return (w1 - w2 + (l2 - l1)) / 2;
  };

  const teams: PlayoffTeam[] = order.map((t) => ({
    team: t, name: names[t] ?? t, seed: seed[t], record: record[t],
    playoff: size !== null && seed[t] <= size, bye: bye.has(t),
    ...place[t], games: games_[t], cats: cats[t], line_gap: gap(t),
  }));
  teams.sort((x, y) => (x.place ?? x.places[0]) - (y.place ?? y.places[0]) || x.seed - y.seed);
  const at = (p: number) => teams.find((t) => t.place === p)?.team ?? null;

  const regularWeeks = (data.playoffStart() ?? weeks[0]) - 1;
  return {
    available: true, status, rounds, size, size_from: sizeFrom, byes, teams, games,
    bracket: bracket(games, bye, seed),
    champion: at(1), runner_up: at(2), third: at(3),
    regular: { weeks: data.archived ? st.weeks_done.length : regularWeeks, done: st.weeks_done.length },
  };
}

/** The bracket as columns, one per round, each listing its games (and byes) top to bottom, so a
 *  box sits between the two it comes from. A round not paired yet gets empty slots (null). */
export function bracketColumns(r: PlayoffReport): { round: PlayoffRound; nodes: (BracketNode | null)[] }[] {
  const per = new Map<number, BracketNode[]>();
  const walk = (x: BracketNode) => {
    if (!per.has(x.round)) per.set(x.round, []);
    per.get(x.round)!.push(x);
    x.children.forEach(walk);
  };
  r.bracket.forEach(walk);
  let prev = 0;
  return r.rounds.map((round) => {
    const nodes = per.get(round.round) ?? [];
    const out: (BracketNode | null)[] = nodes.length ? nodes : Array(Math.max(1, Math.ceil(prev / 2))).fill(null);
    prev = out.length;
    return { round, nodes: out };
  });
}

/** The championship bracket as trees: each game's children are the games its two teams came
 *  from, or a bye. Roots: the latest round's games (and teams still waiting on a bye). */
function bracket(games: PlayoffGame[], bye: Set<string>, seed: Record<string, number>): BracketNode[] {
  const winners = games.filter((g) => g.kind === "winners");
  if (!winners.length) return [];
  const first = Math.min(...winners.map((g) => g.round)), last = Math.max(...winners.map((g) => g.round));
  const gameOf = (t: string, r: number) => winners.find((g) => g.round === r && (g.a === t || g.b === t));
  const byId = new Map(winners.map((g) => [g.id, g]));
  /** the best seed in a subtree: the top seed's half goes first */
  const best = (x: BracketNode): number => {
    const g = x.game ? byId.get(x.game) : undefined;
    return Math.min(x.bye ? seed[x.bye] : Infinity, g ? seed[g.a] : Infinity, ...x.children.map(best));
  };
  const node = (g: PlayoffGame): BracketNode => ({
    round: g.round, game: g.id,
    children: g.round === first ? [] : [g.a, g.b].map((t): BracketNode => {
      const prev = gameOf(t, g.round - 1);
      return prev ? node(prev) : { round: g.round - 1, bye: t, children: [] };
    }).sort((x, y) => best(x) - best(y)),
  });
  const roots: BracketNode[] = winners.filter((g) => g.round === last).map(node);
  // the first round is the latest one: its byes wait for the next round
  if (last === first) for (const t of bye) roots.push({ round: first, bye: t, children: [] });
  return roots.sort((x, y) => best(x) - best(y));
}
