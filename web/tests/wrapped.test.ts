// "2026 Paketlenmiş" on a made-up 4-team league over two seasons.
//
// 2025-26 (old, archived): week 1 ends in 2025 (left out), weeks 2 and 3 end in 2026, then a
// 4-team playoff in March 2026 stored as week totals only (no days). 2026-27 (running): weeks 1
// and 2 end in 2026, week 3 ends on 3 January 2027 (left out).
//
// Managers: Ali (team 1 in both seasons, the team followed), Bora (team 2 in both), Can and
// Deniz (old season only), a second "Ali" on team 3 and Eren on team 4 (new season only).
// Team 1's year, matchup by matchup:
//   2025-26  week 2   vs Bora   5-0 W
//            week 3   vs Can    2-3 L   (rebounds 50-51)
//            semi     vs Deniz  4-1 W
//            final    vs Bora   1-4 L   (2nd place)
//   2026-27  week 1   vs Bora   0-5 L
//            week 2   vs Eren   5-0 W
import { describe, expect, it } from "vitest";
import { LeagueData, type RawStore } from "../src/engine/data";
import { matchTeams, wrapped } from "../src/engine/wrapped";
import type { StatLine } from "../src/types";
import { catValue, dayInOf, dayOf, gapText, listOf, span, wonAwards, yearIn } from "../src/wrapped/text";

const CATS = ["FG%", "PTS", "REB", "AST", "TO"];
const line = (PTS: number, REB: number, AST: number, TO: number, FGM: number, FGA: number, MIN = 30): StatLine => ({ PTS, REB, AST, TO, FGM, FGA, MIN });
const X1 = line(60, 20, 15, 2, 24, 45, 36);
const X2 = line(20, 8, 5, 2, 8, 18, 20);
const X2_BIG = line(90, 30, 20, 1, 35, 50, 44);
const X3 = line(5, 2, 1, 1, 2, 5, 10);
const X3_BIG = line(40, 12, 9, 1, 15, 25, 38);
/** a plain team of strength s: loses every category to team 1's usual week, higher s beats lower */
const G = (s: number) => line(40 + 5 * s, 10 + 2 * s, 5 + s, 10 - s, 15 + s, 50);
const HEART = line(140, 51, 50, 2, 40, 95);          // beats team 1's big week by one rebound
const STRONG = line(200, 60, 50, 1, 60, 80);

type Lines = Record<string, StatLine>;
interface WeekSpec { dates: [string, string]; pairs: [string, string][]; lines: Lines; x2?: StatLine; x3?: StatLine; official?: Lines }

function store(o: {
  lid: string; season: number; archived: boolean; teams: [string, string, string][]; weeks: WeekSpec[];
  playoffWeeks: number[]; current: number; tx: { ts: string; date: string; team: string; moves: [string, "add" | "drop" | "trade"][] }[];
}): RawStore {
  const weeks: RawStore["weeks"] = {}, days: RawStore["days"] = {};
  o.weeks.forEach((w, i) => {
    weeks[String(i + 1)] = { pairs: w.pairs, dates: [...w.dates], final: true, ...(w.official ? { official: w.official, days_skipped: true } : {}) };
    if (w.official) return;
    // games on the first day; the last day has everyone on the roster without a game
    for (const [k, date] of w.dates.entries()) {
      days[date] = Object.fromEntries(o.teams.map(([t]) => [t, t === "1"
        ? [{ player: "x1", slot: "UTIL", line: k ? null : X1 }, { player: "x2", slot: "UTIL", line: k ? null : w.x2 ?? X2 },
           { player: "x3", slot: "BN", line: k ? null : w.x3 ?? X3 }]
        : [{ player: `o${t}`, slot: "UTIL", line: k ? null : w.lines[t] }]]));
    }
  });
  const avg = (PTS: number, FGM: number, FGA: number): StatLine => ({ GP: 50, PTS, REB: PTS / 3, AST: PTS / 4, TO: 2, FGM, FGA });
  const others = o.teams.map(([t]) => t).filter((t) => t !== "1");
  return {
    base: {
      league_id: o.lid, name: "Uydurma Lig", scoring_type: "Head-to-Head - Categories", categories: CATS,
      teams: o.teams.map(([id, name, manager]) => ({ id, name, manager })),
      my_team: "1", current_week: o.current, season: o.season, playoff_weeks: o.playoffWeeks, playoff_teams: 4,
      rosters: { 1: ["x1", "x2", "x3", "x4"], ...Object.fromEntries(others.map((t) => [t, [`o${t}`]])) },
      averages: { season: { x1: avg(28, 11, 21), x2: avg(12, 4.5, 10), x3: avg(6, 2.5, 6), x4: avg(8, 3, 7), ...Object.fromEntries(others.map((t) => [`o${t}`, avg(15 + +t, 6, 13)])) } },
    },
    weeks, days,
    players: Object.fromEntries(["x1", "x2", "x3", "x4", "x5", "x6", ...others.map((t) => `o${t}`)].map((k) => [k, { id: k, name: `Oyuncu ${k}`, nba_team: "AAA", positions: ["PG"] }])),
    transactions: Object.fromEntries(o.tx.map((x, i) => [String(i), { key: String(i), ts: x.ts, date: x.date, team: x.team, moves: x.moves.map(([player, action]) => ({ player, action, source: action === "add" ? "Free Agent" : "" })) }])),
  };
}

const OLD = store({
  lid: "700", season: 2025, archived: true, current: 5, playoffWeeks: [4, 5],
  teams: [["1", "Kartallar", "Ali"], ["2", "Boğalar", "Bora"], ["3", "Canavarlar", "Can"], ["4", "Dalgalar", "Deniz"]],
  weeks: [
    { dates: ["2025-12-22", "2025-12-28"], pairs: [["1", "4"], ["2", "3"]], lines: { 2: G(4), 3: G(3), 4: G(2) } },
    { dates: ["2025-12-29", "2026-01-04"], pairs: [["1", "2"], ["3", "4"]], lines: { 2: G(4), 3: G(3), 4: G(2) } },
    { dates: ["2026-01-05", "2026-01-11"], pairs: [["1", "3"], ["2", "4"]], lines: { 2: G(4), 3: HEART, 4: G(2) }, x2: X2_BIG },
    { dates: ["2026-03-16", "2026-03-22"], pairs: [["1", "4"], ["2", "3"]], lines: {},
      official: { 1: line(90, 30, 20, 5, 35, 70), 4: line(80, 35, 10, 8, 20, 60), 2: G(4), 3: G(3) } },
    { dates: ["2026-03-23", "2026-03-29"], pairs: [["1", "2"], ["3", "4"]], lines: {},
      official: { 1: line(70, 20, 10, 9, 30, 60), 2: line(90, 30, 20, 5, 25, 60), 3: G(3), 4: G(2) } },
  ],
  tx: [
    { ts: "Dec 20, 9:00 am", date: "2025-12-20", team: "1", moves: [["x2", "add"]] },
    { ts: "Jan 6, 9:00 am", date: "2026-01-06", team: "1", moves: [["x4", "add"], ["x5", "drop"]] },
    { ts: "Jan 7, 9:00 am", date: "2026-01-07", team: "2", moves: [["o2", "add"]] },
  ],
});
const NEW = store({
  lid: "800", season: 2026, archived: false, current: 3, playoffWeeks: [10, 11],
  teams: [["1", "Kartallar 2.0", "Ali"], ["2", "Boğalar", "Bora"], ["3", "Aslanlar", "Ali"], ["4", "Ejderler", "Eren"]],
  weeks: [
    { dates: ["2026-10-20", "2026-10-26"], pairs: [["1", "2"], ["3", "4"]], lines: { 2: STRONG, 3: G(3), 4: G(2) } },
    { dates: ["2026-10-27", "2026-11-02"], pairs: [["1", "4"], ["2", "3"]], lines: { 2: G(4), 3: G(3), 4: G(2) }, x3: X3_BIG },
    { dates: ["2026-12-28", "2027-01-03"], pairs: [["1", "3"], ["2", "4"]], lines: { 2: G(4), 3: G(3), 4: G(2) } },
  ],
  tx: [
    { ts: "Oct 18, 9:00 am", date: "2026-10-18", team: "1", moves: [["x2", "add"]] },
    { ts: "Oct 28, 9:00 am", date: "2026-10-28", team: "1", moves: [["x6", "trade"]] },
    { ts: "Oct 28, 9:00 am", date: "2026-10-28", team: "3", moves: [["o3", "trade"]] },
    { ts: "Nov 1, 9:00 am", date: "2026-11-01", team: "4", moves: [["e1", "add"], ["e2", "add"], ["e3", "add"]] },
  ],
});
const TODAY = "2027-01-10";
const seasons = () => [new LeagueData(OLD, "./data", { archived: true }), new LeagueData(NEW)];
const r = wrapped(seasons(), "1", 2026, TODAY);

describe("following a manager from season to season", () => {
  it("links the same manager on the same team id, and tells two managers with one name apart", () => {
    expect(matchTeams(OLD.base!.teams, NEW.base!.teams)).toEqual({ 1: "1", 2: "2" });
  });
  it("links a renumbered team by a manager name found once, else by team name", () => {
    const older = [{ id: "1", name: "A", manager: "Ali" }, { id: "2", name: "B", manager: "Bora (you)" }, { id: "3", name: "C", manager: "Can" }];
    const newer = [{ id: "7", name: "B2", manager: "bora" }, { id: "8", name: "A", manager: "Ali" }, { id: "9", name: "C", manager: "Ali" }];
    // Bora: one on each side; Ali: two in the new season, so team 1 goes by its name ("A")
    expect(matchTeams(older, newer)).toEqual({ 2: "7", 1: "8" });
  });
  it("names opponents by their newest team, and keeps managers who left under their old team", () => {
    expect(r.me).toMatchObject({ key: "p:1", name: "Kartallar 2.0", manager: "Ali", season: "2026-27" });
    expect(r.persons["p:2"].name).toBe("Boğalar");
    expect(r.persons["o:700:3"]).toMatchObject({ name: "Canavarlar", season: "2025-26" });
    expect(r.seasons).toEqual([
      { season: "2025-26", team: "1", name: "Kartallar", matches: 4 },
      { season: "2026-27", team: "1", name: "Kartallar 2.0", matches: 2 },
    ]);
  });
});

describe("the year's matchups", () => {
  it("counts the finished matchups that end in the year, playoffs included", () => {
    expect(r.available).toBe(true);
    expect(r.matches.map((m) => `${m.season} ${m.round} ${m.score.W}-${m.score.L} ${m.opp}`)).toEqual([
      "2025-26 2. hafta 5-0 p:2", "2025-26 3. hafta 2-3 o:700:3", "2025-26 Yarı final 4-1 o:700:4", "2025-26 Final 1-4 p:2",
      "2026-27 1. hafta 0-5 p:2", "2026-27 2. hafta 5-0 p:4",
    ]);
    expect(r.first).toBe("2025-12-29");
    expect(r.last).toBe("2026-11-02");
    expect(r.record).toEqual([3, 3, 0]);
    expect(r.cats).toEqual([17, 13, 0]);
    expect(r.streak).toBeNull();
    expect(r.days_missing).toBe(2);
    expect(r.totals.PTS).toBe(80 + 150 + 90 + 70 + 80 + 80);
  });
  it("finds the biggest win (the more lopsided of two 5-0s) and the closest loss", () => {
    expect(r.biggest_win).toBe(5);
    expect(r.same_margin).toBe(2);
    expect(r.heartbreak).toBe(1);
    expect(r.closest).toMatchObject({ key: "REB", mine: 50, theirs: 51, result: "L" });
  });
  it("records every category, best first", () => {
    expect(r.categories.map((c) => `${c.key} ${c.rec.join("-")}`)).toEqual(["FG% 5-1-0", "PTS 4-2-0", "AST 3-3-0", "TO 3-3-0", "REB 2-4-0"]);
  });
  it("finds the rival who beat the team most and the one it beat most", () => {
    expect(r.nemesis).toEqual({ opp: "p:2", games: 3, rec: [1, 2, 0], cats: [6, 9, 0] });
    expect(r.favorite).toEqual({ opp: "p:4", games: 1, rec: [1, 0, 0], cats: [5, 0, 0] });
  });
});

describe("the year's players", () => {
  it("counts active games, minutes and the active roster's points from the stored days", () => {
    const x1 = r.players.find((p) => p.key === "x1")!, x2 = r.players.find((p) => p.key === "x2")!;
    expect([x1.games, x1.minutes, x1.days]).toEqual([4, 4 * 36, 8]);
    expect([x2.games, x2.minutes]).toEqual([4, 20 + 44 + 20 + 20]);
    expect(r.active).toEqual({ games: 8, players: 2, minutes: 4 * 36 + 104, pts: 80 + 150 + 80 + 80 });
  });
  it("names the most used player (more minutes in equal games) and the best contributor", () => {
    expect(r.most_used).toBe("x1");
    expect(r.mvp).toBe("x1");
    expect(r.players[0].key).toBe("x1");
  });
  it("takes NBA team and positions from the newest season that knows them", () => {
    // old season files keep them for few players
    const old = structuredClone(OLD), now = structuredClone(NEW);
    for (const p of Object.values(old.players!)) Object.assign(p, { nba_team: "", positions: [] });
    Object.assign(now.players!.x1, { nba_team: "BBB", positions: ["SF", "PF"] });
    delete now.players!.x3;
    const y = wrapped([new LeagueData(old, "./data", { archived: true }), new LeagueData(now)], "1", 2026, TODAY);
    const info = (k: string) => { const p = y.players.find((x) => x.key === k)!; return [p.name, p.nba_team, p.positions]; };
    expect(info("x1")).toEqual(["Oyuncu x1", "BBB", ["SF", "PF"]]);
    expect(info("x2")).toEqual(["Oyuncu x2", "AAA", ["PG"]]);
    expect(info("x3")).toEqual(["Oyuncu x3", "", []]);
  });
  it("finds the best game and puts it in its matchup", () => {
    expect(r.best_game).toMatchObject({ player: "x2", date: "2026-01-05", match: 1 });
    expect(r.best_game!.line.PTS).toBe(90);
  });
  it("adds up the bench, injured-list slots left out", () => {
    expect(r.bench.games).toBe(4);
    expect(r.bench.pts).toBe(5 + 5 + 5 + 40);
    expect(r.bench.best).toMatchObject({ player: "x3", date: "2026-10-27", match: 5 });
    expect(r.bench.most).toEqual({ player: "x3", games: 4 });
  });
});

describe("moves and season finishes", () => {
  it("counts the year's moves and credits a player's games to his latest arrival", () => {
    expect(r.moves).toMatchObject({ adds: 2, drops: 1, trades: 1, rank: 2, of: 4 });
    // 6 Jan (a Tuesday): one add, one drop; 18 Oct (a Sunday): one add; trades are not adds or drops
    expect(r.moves.busiest).toEqual({ date: "2026-01-06", adds: 1, drops: 1 });
    expect(r.moves.weekday).toEqual({ day: 1, moves: 2, of: 3, all: [0, 2, 0, 0, 0, 0, 1] });
    expect(r.moves.best).toMatchObject({ player: "x2", date: "2026-10-18", kind: "add", season: "2026-27", games: 2, pts: 40 });
  });
  it("lists the year's trades with both sides and what each side's players did for it", () => {
    // 28 Oct: Ali got x6 (no games after), Can got o3 (2 games); one trade, so it is both the team's and the league's
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ date: "2026-10-28", season: "2026-27" });
    expect(r.trades[0].sides.map((x) => [x.person, x.players.map((q) => [q.player, q.games])])).toEqual([["p:1", [["x6", 0]]], ["p:3", [["o3", 2]]]]);
    expect(r.trades[0].sides[1].value).toBeCloseTo(r.trades[0].sides[1].players[0].value);
    expect([r.my_trade, r.league_trade]).toEqual([0, 0]);
    // a team that made no trade has none of its own, but sees the league's
    const eren = wrapped(seasons(), "4", 2026, TODAY);
    expect([eren.my_trade, eren.league_trade]).toEqual([null, 0]);
  });
  it("adds up every team's numbers over its matchups and ranks them by the average per matchup", () => {
    const me = r.league.find((p) => p.person === "p:1")!;
    expect(me.totals.PTS).toBe(r.totals.PTS);
    const avg = r.league.map((p) => (p.totals.PTS ?? 0) / p.matches);
    const mine = (r.totals.PTS ?? 0) / r.matches.length;
    expect(r.ranks.totals.PTS).toMatchObject({ of: r.league.length, rank: 1 + avg.filter((x) => x > mine + 1e-9).length });
    expect(Object.keys(r.ranks.totals)).toEqual(["PTS", "REB", "AST", "3PTM", "ST", "BLK"]);
  });
  it("picks the team's trade with the widest gap between the sides, not the newest", () => {
    // a later trade with Eren where nobody has played yet: a gap of 0
    const now = structuredClone(NEW);
    now.transactions!["late1"] = { key: "late1", ts: "Dec 1, 9:00 am", date: "2026-12-01", team: "1", moves: [{ player: "e2", action: "trade", source: "" }] };
    now.transactions!["late4"] = { key: "late4", ts: "Dec 1, 9:00 am", date: "2026-12-01", team: "4", moves: [{ player: "x1", action: "trade", source: "" }] };
    const y = wrapped([new LeagueData(OLD, "./data", { archived: true }), new LeagueData(now)], "1", 2026, TODAY);
    expect(y.trades.map((t) => t.date)).toEqual(["2026-10-28", "2026-12-01"]);
    expect([y.my_trade, y.league_trade]).toEqual([0, 0]);
  });
  it("tells where each season ended, or stood when the year did", () => {
    expect(r.finishes).toEqual([
      { season: "2025-26", n: 4, kind: "final", place: 2, seed: 1, playoff: true, champion: false, record: [12, 3, 0],
        path: [{ round: "Yarı final", opp: "o:700:4", score: { W: 4, L: 1, T: 0 }, result: "W" },
               { round: "Final", opp: "p:2", score: { W: 1, L: 4, T: 0 }, result: "L" }] },
      { season: "2026-27", n: 4, kind: "now", place: 2, seed: null, playoff: false, champion: false, record: [5, 5, 0], path: [] },
    ]);
  });
  it("adds up the matchup luck of the year's regular weeks", () => {
    expect(r.luck!.weeks).toBe(4);
    expect(r.luck!.sweeps).toBe(2);
    expect(r.luck!.value).toBeCloseTo(-4 / 3, 9);
  });
});

describe("other teams and years", () => {
  it("covers only the new season for a manager who joined in it", () => {
    const eren = wrapped(seasons(), "4", 2026, TODAY);
    expect(eren.seasons.map((s) => s.season)).toEqual(["2026-27"]);
    expect(eren.matches.map((m) => `${m.round} ${m.result}`)).toEqual(["1. hafta L", "2. hafta L"]);
    expect(eren.moves).toMatchObject({ adds: 3, rank: 1 });
    // the second "Ali" is not the first one's old team
    expect(wrapped(seasons(), "3", 2026, TODAY).seasons.map((s) => s.season)).toEqual(["2026-27"]);
  });
  it("takes a season that ends after the year as still running", () => {
    const y = wrapped(seasons(), "1", 2025, TODAY);
    expect(y.matches.map((m) => m.round)).toEqual(["1. hafta"]);
    expect(y.finishes.map((f) => f.kind)).toEqual(["now"]);
  });
  it("waits for unfinished weeks and refuses an unknown team", () => {
    expect(wrapped(seasons(), "1", 2026, "2026-10-30").matches.filter((m) => m.season === "2026-27").length).toBe(1);
    expect(() => wrapped(seasons(), "9", 2026, TODAY)).toThrow();
  });
});

describe("the year's teams side by side", () => {
  const peer = (k: string) => r.league.find((p) => p.person === k)!;
  it("lists every team that played in the year, with the seasons it played", () => {
    expect(r.league.map((p) => `${p.person} ${p.seasons.join("+")} ${p.matches}`).sort()).toEqual([
      "o:700:3 2025-26 4", "o:700:4 2025-26 4", "p:1 2025-26+2026-27 6", "p:2 2025-26+2026-27 6", "p:3 2026-27 2", "p:4 2026-27 2"]);
    expect(r.league_seasons).toEqual(["2025-26", "2026-27"]);
  });
  it("cuts each team to its MVP, most used player, best game, best arrival, top five and bench", () => {
    const me = peer("p:1"), x1 = r.players.find((p) => p.key === "x1")!;
    expect(me.mvp).toEqual({ player: "x1", name: "Oyuncu x1", games: 4, minutes: 144, value: x1.value, pts: x1.totals.PTS });
    expect(me.most_used?.player).toBe("x1");
    expect(me.best_game).toMatchObject({ player: "x2", name: "Oyuncu x2", date: "2026-01-05" });
    expect(me.best_arrival).toMatchObject({ player: "x2", name: "Oyuncu x2", kind: "add", games: 2 });
    expect(me.top5).toBeCloseTo(r.players.filter((p) => p.games > 0).reduce((a, p) => a + p.value, 0));
    expect(me.bench_pts).toBe(55);
    expect(["p:2", "p:3", "p:4", "o:700:3", "o:700:4"].map((k) => peer(k).mvp?.player)).toEqual(["o2", "o3", "o4", "o3", "o4"]);
    // the second Ali traded for his player: only the games after the trade count for the trade
    expect(peer("p:3").best_arrival).toMatchObject({ player: "o3", kind: "trade", games: 1 });
    expect(peer("p:4").best_arrival).toBeNull();      // Eren's adds never played
  });
  it("ranks the team among them, ties sharing a place", () => {
    expect(r.ranks.mvp).toMatchObject({ rank: 2, of: 6, ahead: 4, behind: 1, tied: 0, other: "p:2" });
    expect(r.ranks.mvp!.gap).toBeCloseTo(peer("p:1").mvp!.value - peer("p:2").mvp!.value);
    expect(r.ranks.mvp!.gap).toBeLessThan(0);
    // x1 and Bora's player both played 4 games
    expect(r.ranks.most_used).toMatchObject({ rank: 1, of: 6, ahead: 4, behind: 0, tied: 1, other: "p:2", gap: 0 });
    expect(r.ranks.best_game).toMatchObject({ rank: 2, of: 6, behind: 1, other: "p:2" });
    expect(r.ranks.best_arrival).toMatchObject({ rank: 1, of: 2, ahead: 1, other: "p:3" });
    expect(r.ranks.top5).toMatchObject({ rank: 1, of: 6, ahead: 5 });
    expect(r.ranks.bench_pts).toMatchObject({ rank: 1, of: 6, ahead: 5, other: "p:2", gap: 55 });
  });
});

describe("the words", () => {
  it("puts the locative ending after a year as it is read out", () => {
    expect([2020, 2023, 2025, 2026, 2027, 2029, 2030, 2040, 2000].map(yearIn))
      .toEqual(["2020'de", "2023'te", "2025'te", "2026'da", "2027'de", "2029'da", "2030'da", "2040'ta", "2000'de"]);
  });
  it("gives a day outside the year its year", () => {
    expect([dayOf("2026-03-12", 2026), dayOf("2025-12-29", 2026)]).toEqual(["12 Mart", "29 Aralık 2025"]);
    expect([dayInOf("2026-03-12", 2026), dayInOf("2025-12-29", 2026)]).toEqual(["12 Mart'ta", "29 Aralık 2025'te"]);
    expect([span("2026-01-12", "2026-01-18"), span("2025-12-29", "2026-01-04"), span("2025-12-29", "2026-02-22", 2026)])
      .toEqual(["12–18 Ocak", "29 Aralık – 4 Ocak", "29 Aralık 2025 – 22 Şubat"]);
  });
  it("says how far apart a category was", () => {
    expect(gapText({ key: "REB", label: "REB", mine: 50, theirs: 51, result: "L" })).toBe("1 ribaund");
    expect(gapText({ key: "FG%", label: "FG%", mine: 0.5036, theirs: 0.506, result: "L" })).toBe("0,2 puan");
    expect(gapText({ key: "FT%", label: "FT%", mine: 0.8, theirs: 0.8005, result: "L" })).toBe("0,05 puan");
    expect([catValue("FG%", 0.4651), catValue("PTS", 1234), catValue("TO", null)]).toEqual(["%46,5", "1.234", "–"]);
  });
});


describe("the league's awards", () => {
  const award = (id: string) => r.awards.find((a) => a.id === id);
  it("ranks every team of the year that played enough, the winner first", () => {
    expect(r.awards.map((a) => a.id)).toEqual(["dolsuz", "kasap", "aglak", "balli", "bahtsiz", "essek", "amele", "tursucu", "kazikci"]);
    for (const a of r.awards) {
      expect(a.rows.length).toBeGreaterThanOrEqual(2);
      expect(new Set(a.rows.map((x) => x.person)).size).toBe(a.rows.length);
      for (const x of a.rows) { expect(Number.isFinite(x.value)).toBe(true); expect(r.persons[x.person]).toBeTruthy(); }
    }
    // teams of one half season are in the running too (2 matchups of the busiest team's 6)
    expect(award("balli")!.rows.map((x) => x.person).sort()).toEqual(["o:700:3", "o:700:4", "p:1", "p:2", "p:3", "p:4"]);
  });

  it("measures how categories are lost and won by their relative gap", () => {
    const dolsuz = award("dolsuz")!, aglak = award("aglak")!;
    // the same number from both ends: who loses by the most, who by the least
    expect(aglak.rows.map((x) => x.person)).toEqual([...dolsuz.rows].reverse().map((x) => x.person));
    expect(dolsuz.rows[0]).toMatchObject({ person: "p:1", n: 13 });
    // team 1's closest lost category of the year: the rebound it lost the heartbreak week by
    expect(aglak.rows.find((x) => x.person === "p:1")!.cat).toMatchObject({ key: "REB", mine: 50, theirs: 51, opp: "o:700:3", round: "3. hafta", season: "2025-26" });
    // five categories a matchup: a team with fewer than five won is left out
    expect(award("kasap")!.rows.every((x) => x.n >= 5)).toBe(true);
    expect(award("kasap")!.rows[0].person).toBe("p:1");
  });

  it("names the luckiest and the unluckiest by the same luck the luck story tells", () => {
    expect(award("bahtsiz")!.rows[0]).toMatchObject({ person: "p:1", n: r.luck!.weeks });
    expect(award("bahtsiz")!.rows[0].value).toBeCloseTo(r.luck!.value);
    expect(award("balli")!.rows[0].person).toBe("o:700:3");
    expect(award("balli")!.rows.at(-1)!.person).toBe("p:1");
  });

  it("counts games, adds and trades per team", () => {
    // team 1 starts two players a matchup, everyone else one; old playoff weeks have no days
    expect(award("amele")!.rows[0]).toMatchObject({ person: "p:1", value: 2, n: 8 });
    // only team 1 has a bench: 5 + 5 + 5 + 40 points left on it over its four matchups with days
    expect(award("essek")!.rows[0]).toMatchObject({ person: "p:1", value: 13.75, n: 55 });
    // adds dated in the year over the matchups played: Eren 3 in 2, Ali 2 in 6
    expect(award("tursucu")!.rows.at(-1)).toMatchObject({ person: "p:4", value: 1.5, n: 3 });
    expect(award("tursucu")!.rows.find((x) => x.person === "p:1")).toMatchObject({ n: 2 });
    // one trade, two sides: what one won the other lost
    const k = award("kazikci")!.rows;
    expect(k.map((x) => x.person)).toEqual(["p:1", "p:3"]);
    expect(k[0].value).toBeCloseTo(-k[1].value);
    expect(k[0].value).toBeGreaterThan(0);
  });

  it("lists the awards a team won by their titles", () => {
    expect(wonAwards(r)).toEqual(["Yılın Dölsüzü", "Yılın Kasabı", "Yılın Bahtsızı", "Yılın Eşşeği", "Yılın Amelesi", "Yılın Kazıkçısı"]);
    expect(listOf(["A"])).toBe("A");
    expect(listOf(["A", "B"])).toBe("A ve B");
    expect(listOf(["A", "B", "C"])).toBe("A, B ve C");
    expect(wonAwards(wrapped(seasons(), "2", 2026, TODAY))).toEqual([]);
  });

  it("gives no award for moves when nobody's moves won a category", () => {
    expect(award("hoca")).toBeUndefined();
  });
});
