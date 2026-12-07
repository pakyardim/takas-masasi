// Playoffs on a made-up 8-team league: a 7-week round robin (team 1 the best in every category,
// then 2, 3...), then a 6-team bracket over weeks 8-10 with byes for 1 and 2. The bracket:
//   week 8   3-6 (6 wins), 4-5 (4 wins)
//   week 9   1-6 (6 wins), 2-4 (2 wins), 3-5 for 5th (5 wins)
//   week 10  2-6 final (2 wins), 1-4 for 3rd (1 wins), 7-8 for 7th (8 wins)
// Final places: 2, 6, 1, 4, 5, 3, 8, 7.
import { describe, expect, it } from "vitest";
import { LeagueData, type RawStore } from "../src/engine/data";
import { playoffHistory, seasonSummary } from "../src/engine/history";
import { bracketColumns, gameLabel, placeWord, playoffs } from "../src/engine/playoffs";
import type { StatLine } from "../src/types";

const TEAMS = ["1", "2", "3", "4", "5", "6", "7", "8"];
/** a week's totals for a team of strength s: higher s wins every category (TO: fewer) */
const line = (s: number): StatLine => ({ PTS: 100 + 10 * s, REB: 40 + 5 * s, AST: 20 + 3 * s, TO: 30 - s, FGM: 40 + s, FGA: 90 });
const regular = (t: string) => 10 - +t;

/** everyone meets everyone once (circle method) */
function roundRobin(teams: string[]): [string, string][][] {
  const n = teams.length, rest = teams.slice(1);
  return Array.from({ length: n - 1 }, (_, r) => {
    const rot = [teams[0], ...rest.slice(r), ...rest.slice(0, r)];
    return Array.from({ length: n / 2 }, (_, i) => [rot[i], rot[n - 1 - i]] as [string, string]);
  });
}

interface PWeek { pairs: [string, string][]; s: Record<string, number> }
const BRACKET: PWeek[] = [
  { pairs: [["3", "6"], ["4", "5"]], s: { 6: 10, 3: 1, 4: 9, 5: 2 } },
  { pairs: [["1", "6"], ["2", "4"], ["3", "5"]], s: { 6: 10, 1: 1, 2: 9, 4: 2, 5: 8, 3: 3 } },
  { pairs: [["2", "6"], ["1", "4"], ["7", "8"]], s: { 2: 10, 6: 1, 1: 9, 4: 2, 8: 7, 7: 3 } },
];
/** the same bracket with two teams' places in it swapped (e.g. Yahoo seeded 7 above 6) */
const swap = (b: PWeek[], x: string, y: string): PWeek[] => {
  const m = (t: string) => (t === x ? y : t === y ? x : t);
  return b.map((w) => ({ pairs: w.pairs.map(([a, c]) => [m(a), m(c)] as [string, string]), s: Object.fromEntries(Object.entries(w.s).map(([t, v]) => [m(t), v])) }));
};

const date = (w: number) => {
  const d = new Date(Date.UTC(2024, 9, 21 + 7 * (w - 1)));
  return d.toISOString().slice(0, 10);
};

function league(opts: { archived: boolean; bracket?: PWeek[]; playoffWeeksStored?: number; teams?: number | null; managers?: string[]; lid?: string; year?: number }): RawStore {
  const bracket = opts.bracket ?? BRACKET;
  const stored = opts.playoffWeeksStored ?? bracket.length;
  const weeks: RawStore["weeks"] = {}, days: RawStore["days"] = {};
  roundRobin(TEAMS).forEach((pairs, i) => {
    const w = i + 1, d = date(w);
    weeks[String(w)] = { pairs, dates: [d], official: Object.fromEntries(TEAMS.map((t) => [t, line(regular(t))])), final: true };
    days[d] = Object.fromEntries(TEAMS.map((t) => [t, [{ player: `p${t}`, slot: "UTIL", line: line(regular(t)) }]]));
  });
  bracket.slice(0, stored).forEach((b, i) => {
    const w = 8 + i;
    const official = Object.fromEntries(b.pairs.flat().map((t) => [t, line(b.s[t])]));
    weeks[String(w)] = { pairs: b.pairs, dates: [date(w)], official, final: opts.archived || i < stored - 1, ...(opts.archived ? { days_skipped: true } : {}) };
  });
  return {
    base: {
      league_id: opts.lid ?? "800", name: "Uydurma Lig", scoring_type: "Head-to-Head - Categories", categories: ["FG%", "PTS", "REB", "AST", "TO"],
      teams: TEAMS.map((t, i) => ({ id: t, name: `Takım ${t}`, ...(opts.managers ? { manager: opts.managers[i] } : {}) })),
      my_team: "1", current_week: 7 + stored, season: opts.year ?? 2024, playoff_weeks: [8, 9, 10],
      ...(opts.teams !== undefined ? { playoff_teams: opts.teams } : {}),
      rosters: Object.fromEntries(TEAMS.map((t) => [t, [`p${t}`]])), averages: { season: {} },
    },
    weeks, days, players: Object.fromEntries(TEAMS.map((t) => [`p${t}`, { id: `p${t}`, name: `Oyuncu ${t}` }])),
  };
}
const old = (o: Partial<Parameters<typeof league>[0]> = {}) => new LeagueData(league({ archived: true, ...o }), "./data", { archived: true });
const placesOf = (r: ReturnType<typeof playoffs>) => [...r.teams].sort((a, b) => a.place! - b.place!).map((t) => t.team);

describe("place words and labels", () => {
  it("adds the Turkish suffix to a place", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 20].map(placeWord)).toEqual(
      ["1.lik", "2.lik", "3.lük", "4.lük", "5.lik", "6.lık", "7.lik", "8.lik", "9.luk", "10.luk", "11.lik", "20.lik"]);
  });
  it("names a game by the places at stake", () => {
    expect(gameLabel([1, 2])).toBe("Final");
    expect(gameLabel([1, 4])).toBe("Yarı final");
    expect(gameLabel([1, 6])).toBe("Çeyrek final");
    expect(gameLabel([3, 4])).toBe("3.lük maçı");
    expect(gameLabel([5, 8])).toBe("5.–8. sıra maçı");
  });
});

describe("a finished season's playoffs", () => {
  const r = playoffs(old());

  it("finds the bracket size from the games (settings not read)", () => {
    expect(r.available).toBe(true);
    expect(r.status).toBe("done");
    expect([r.size, r.size_from, r.byes]).toEqual([6, "games", 2]);
    expect(r.rounds.map((x) => x.label)).toEqual(["Çeyrek final", "Yarı final", "Final"]);
    expect(r.teams.filter((t) => t.bye).map((t) => t.team).sort()).toEqual(["1", "2"]);
  });

  it("plays out the places", () => {
    expect(placesOf(r)).toEqual(["2", "6", "1", "4", "5", "3", "8", "7"]);
    expect([r.champion, r.runner_up, r.third]).toEqual(["2", "6", "1"]);
    expect(r.teams.every((t) => !t.by_seed)).toBe(true);
  });

  it("labels every game and tells the bracket from the other games", () => {
    const g = (round: number, t: string) => r.games.find((x) => x.round === round && (x.a === t || x.b === t))!;
    expect([g(1, "3").label, g(1, "3").kind, g(1, "3").a, g(1, "3").winner]).toEqual(["Çeyrek final", "winners", "3", "6"]);
    expect([g(2, "3").label, g(2, "3").kind, g(2, "3").places]).toEqual(["5.lik maçı", "place", [5, 6]]);
    expect([g(3, "6").label, g(3, "6").score]).toEqual(["Final", { W: 5, L: 0, T: 0 }]);
    expect([g(3, "1").label, g(3, "7").label, g(3, "7").kind]).toEqual(["3.lük maçı", "7.lik maçı", "consolation"]);
    expect(g(3, "6").categories!.map((c) => c.result)).toEqual(["W", "W", "W", "W", "W"]);
  });

  it("counts playoff records", () => {
    const t = (k: string) => r.teams.find((x) => x.team === k)!;
    expect(t("6").games).toEqual([2, 1, 0]);
    expect(t("6").cats).toEqual([10, 5, 0]);
    expect(t("1").games).toEqual([1, 1, 0]);
    expect(t("7").playoff).toBe(false);
  });

  it("draws the bracket with the top seed's half on top", () => {
    const cols = bracketColumns(r).map((c) => c.nodes.map((x) => x?.bye ? `bay ${x.bye}` : x?.game ?? "?"));
    expect(cols).toEqual([["bay 1", "1:3-6", "bay 2", "1:4-5"], ["2:1-6", "2:2-4"], ["3:2-6"]]);
  });

  it("uses the settings' team count when read", () => {
    const s = playoffs(old({ teams: 6 }));
    expect([s.size, s.size_from]).toEqual([6, "settings"]);
    expect(placesOf(s)).toEqual(placesOf(r));
  });

  it("takes who is in from the games when Yahoo's order differs near the line", () => {
    // Yahoo put team 7 in, team 6 out: the bracket has 7 where 6 was
    const s = playoffs(old({ bracket: swap(BRACKET, "6", "7") }));
    const t = (k: string) => s.teams.find((x) => x.team === k)!;
    expect([t("7").playoff, t("7").seed, t("6").playoff, t("6").seed]).toEqual([true, 6, false, 7]);
    expect(placesOf(s)).toEqual(["2", "7", "1", "4", "5", "3", "8", "6"]);
  });

  it("is not shown for an old season whose playoff weeks were not read", () => {
    expect(playoffs(old({ playoffWeeksStored: 0 })).available).toBe(false);
  });
});

describe("the running season", () => {
  const today = date(9);          // week 9 under way

  it("before the playoffs: today's table and the playoff line", () => {
    const d = new LeagueData(league({ archived: false, playoffWeeksStored: 0, teams: 6 }));
    const r = playoffs(d, date(8));
    expect(r.status).toBe("upcoming");
    expect([r.size, r.byes]).toEqual([6, 2]);
    expect(r.regular).toEqual({ weeks: 7, done: 7 });
    const gap = Object.fromEntries(r.teams.map((t) => [t.team, t.line_gap]));
    // round robin: each place is one more week won, 5 categories apart. Above the line: the
    // distance to 7th; below it: to 6th
    expect([gap["1"], gap["6"], gap["7"], gap["8"]]).toEqual([30, 5, -5, -10]);
  });

  it("without the team count: no line", () => {
    const r = playoffs(new LeagueData(league({ archived: false, playoffWeeksStored: 0 })), date(8));
    expect(r.status).toBe("upcoming");
    expect(r.size).toBeNull();
    expect(r.teams.every((t) => t.line_gap === null)).toBe(true);
  });

  it("during the playoffs: finished rounds move teams, the running one does not", () => {
    const r = playoffs(new LeagueData(league({ archived: false, playoffWeeksStored: 2, teams: 6 })), today);
    expect(r.status).toBe("running");
    expect(r.rounds.map((x) => [x.started, x.done])).toEqual([[true, true], [true, false], [false, false]]);
    const range = Object.fromEntries(r.teams.map((t) => [t.team, t.place ?? t.places.join("-")]));
    expect(range).toEqual({ 1: "1-4", 2: "1-4", 4: "1-4", 6: "1-4", 3: "5-6", 5: "5-6", 7: "7-8", 8: "7-8" });
    const sf = r.games.filter((g) => g.round === 2);
    expect(sf.every((g) => g.winner === null && !g.done && g.score)).toBe(true);
    expect(bracketColumns(r).map((c) => c.nodes.length)).toEqual([4, 2, 1]);
    expect(bracketColumns(r)[2].nodes).toEqual([null]);
  });
});

describe("playoffs across old seasons", () => {
  const managers = ["Ali", "Bora", "Can", "Deniz", "Ece", "Fatih", "Gül", "Hakan"];
  it("counts titles, finals and playoff records per manager", () => {
    const a = seasonSummary(old({ lid: "801", year: 2023, managers }));
    const b = seasonSummary(old({ lid: "802", year: 2024, managers, bracket: swap(BRACKET, "2", "6") }));
    const h = playoffHistory([a, b]);
    expect(h.by).toBe("manager");
    expect(h.seasons.map((s) => [s.label, s.champion?.manager, s.runner_up?.manager])).toEqual([["2024-25", "Fatih", "Bora"], ["2023-24", "Bora", "Fatih"]]);
    expect(h.seasons[1].final).toEqual({ W: 5, L: 0, T: 0 });
    expect(h.seasons[0].leader?.manager).toBe("Ali");
    const bora = h.rows.find((x) => x.label === "Bora")!;
    expect([bora.titles, bora.finals, bora.appearances, bora.seasons]).toEqual([1, 2, 2, 2]);
    expect(h.rows.find((x) => x.label === "Gül")!.appearances).toBe(0);
    // consolation games (7th place) are not playoff games
    expect(h.rows.find((x) => x.label === "Hakan")!.games).toEqual([0, 0, 0]);
  });
});
