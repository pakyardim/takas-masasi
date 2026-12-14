// Old seasons on a made-up 4-team league: three regular weeks and one playoff week.
// Team 1 is the best in every category, then 2, 3 and 4 - except in the playoff week, which
// must not count. Week 3 has no official totals and is rebuilt from its day.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalApi } from "../src/engine/api";
import { applyManagerFixes, cleanManager, LeagueData, type RawStore } from "../src/engine/data";
import { allTime, seasonSummary } from "../src/engine/history";
import { injuries } from "../src/engine/injuries";
import { power, standings, versus } from "../src/engine/rankings";
import type { StatLine } from "../src/types";

const TEAMS = ["1", "2", "3", "4"];
/** team k: k=1 best in every category (TO: fewest) */
const line = (k: number, flip = false): StatLine => {
  const s = flip ? k : 5 - k;          // strength 4..1
  return { PTS: 100 + 10 * s, REB: 40 + 5 * s, AST: 20 + 3 * s, TO: 20 - s, FGM: 40 + s, FGA: 90 };
};

function season(lid: string, year: number, managers = true): RawStore {
  const pairs: Record<number, [string, string][]> = { 1: [["1", "2"], ["3", "4"]], 2: [["1", "3"], ["2", "4"]], 3: [["1", "4"], ["2", "3"]], 4: [["1", "2"]] };
  const dates: Record<number, string> = { 1: `${year}-10-22`, 2: `${year}-10-29`, 3: `${year}-11-05`, 4: `${year + 1}-03-20` };
  const weeks: RawStore["weeks"] = {}, days: RawStore["days"] = {};
  for (const w of [1, 2, 3, 4]) {
    const flip = w === 4;                       // the playoff week turns the order upside down
    const official = w === 3 ? {} : Object.fromEntries(TEAMS.map((t) => [t, line(+t, flip)]));
    weeks[String(w)] = { pairs: pairs[w], dates: [dates[w]], official, final: true, ...(w === 4 ? { days_skipped: true } : {}) };
    if (w === 4) continue;
    days[dates[w]] = Object.fromEntries(TEAMS.map((t) => [t, [
      { player: `p${t}`, slot: "UTIL", line: line(+t), nba: "AAA" },
      // team 3's second player sits on the injured list in week 2
      { player: `q${t}`, slot: t === "3" && w === 2 ? "IL" : "BN", line: null },
    ]]));
  }
  const players = Object.fromEntries(TEAMS.flatMap((t) => [`p${t}`, `q${t}`]).map((k) => [k, { id: k, name: `Oyuncu ${k}`, nba_team: "AAA", positions: ["PG"] }]));
  const avg = (k: number): StatLine => ({ ...line(k), GP: 60, FTM: 1, FTA: 2, "3PTM": 1, ST: 1, BLK: 1 });
  return {
    base: {
      league_id: lid, name: "Uydurma Lig", scoring_type: "Head-to-Head - Categories", categories: ["FG%", "PTS", "REB", "AST", "TO"],
      teams: TEAMS.map((t) => ({ id: t, name: `Takım ${t}`, ...(managers ? { manager: ["Ali", "Bora", "Can", "Deniz"][+t - 1] } : {}) })),
      my_team: null, current_week: 4, season: year, playoff_weeks: [4],
      rosters: Object.fromEntries(TEAMS.map((t) => [t, [`p${t}`, `q${t}`]])),
      averages: { season: Object.fromEntries(TEAMS.flatMap((t) => [[`p${t}`, avg(+t)], [`q${t}`, avg(+t)]])) },
    },
    weeks, days, players,
    draft: TEAMS.map((t, i) => ({ round: 1, pick: i + 1, overall: i + 1, player: `p${t}`, team: t, team_name: `Takım ${t}` })),
    yahoo_standings: TEAMS.map((t, i) => ({ team: t, rank: i + 1 })),
  };
}
const old = (lid = "900", year = 2024, managers = true) => new LeagueData(season(lid, year, managers), "./data", { archived: true });

describe("an old season", () => {
  const data = old();

  it("counts the regular season only, ignoring a stray early playoff week", () => {
    expect(data.playoffStart()).toBe(4);
    expect(data.regularWeeks()).toEqual([1, 2, 3]);
    // an early version read "6 teams" in the playoff settings as week 6
    expect(new LeagueData({ ...season("9", 2024), base: { ...season("9", 2024).base!, playoff_weeks: [6, 21, 22, 23] } }).playoffStart()).toBe(21);
  });

  it("names the season and lists only weeks with stored days", () => {
    const lg = data.league();
    expect(lg.name).toBe("Uydurma Lig · 2024-25 sezonu");
    expect(lg.weeks.map((w) => w.week)).toEqual([1, 2, 3]);
  });

  it("uses Yahoo's official totals, and rebuilds a week without them from its day", () => {
    expect(data.officialTotals(1)?.["1"].PTS).toBe(140);
    expect(data.officialTotals(3)).toBeNull();
    const st = standings(data);
    expect(st.weeks_done).toEqual([1, 2, 3]);
    expect(st.teams.find((t) => t.team === "1")!.h2h.record).toEqual([15, 0, 0]);
    expect(st.teams.find((t) => t.team === "1")!.one_win.record).toEqual([3, 0, 0]);
    expect(st.yahoo?.["1"].rank).toBe(1);
  });

  it("knows who beats whom, both ways, without the playoff week", () => {
    const v = versus(data);
    expect(v.weeks).toEqual([1, 2, 3]);
    expect(v.vs["1"]["2"]).toEqual({ weeks: [3, 0, 0], cats: [15, 0, 0] });
    expect(v.vs["2"]["1"]).toEqual({ weeks: [0, 3, 0], cats: [0, 15, 0] });
    expect(v.byWeek[2]["4"]["3"]).toEqual({ W: 0, L: 5, T: 0 });
    expect(v.teams.map((a) => a.team)).toEqual(["1", "2", "3", "4"]);
    expect(v.teams[0].pct).toBe(1);
  });

  it("has no power rankings (they use today's rosters)", () => {
    expect(power(data).available).toBe(false);
    expect(new LocalApi(data).team("1").power).toBeNull();
  });

  it("counts injured-list days on the regular season's days", () => {
    const r = injuries(data);
    expect(r.days_covered).toBe(3);
    expect(r.teams.find((t) => t.team === "3")!.il).toBe(1);
  });

  it("does not count missed games when the NBA team is unknown", () => {
    const store = season("900", 2024);
    for (const day of Object.values(store.days)) for (const rows of Object.values(day)) for (const r of rows) { delete r.nba; r.line = r.player === "p1" ? null : r.line; }
    for (const p of Object.values(store.players)) p.nba_team = "";
    expect(injuries(new LeagueData(store, "./data", { archived: true })).players.find((p) => p.key === "p1")?.missed ?? 0).toBe(0);
  });
});

describe("all seasons together", () => {
  const a = allTime([seasonSummary(old("900", 2024)), seasonSummary(old("800", 2023))]);

  it("follows managers across seasons, newest season first", () => {
    expect(a.by).toBe("manager");
    expect(a.seasons.map((s) => s.label)).toEqual(["2024-25", "2023-24"]);
    expect(a.rows.map((r) => r.label)).toEqual(["Ali", "Bora", "Can", "Deniz"]);
    const ali = a.rows[0];
    expect(ali.seasons).toHaveLength(2);
    expect(ali.record).toEqual([30, 0, 0]);
    expect(ali.firsts).toBe(2);
    expect(ali.best).toBe(1);
  });

  it("falls back to team names when a season has no manager names", () => {
    const b = allTime([seasonSummary(old("900", 2024)), seasonSummary(old("800", 2023, false))]);
    expect(b.by).toBe("name");
    expect(b.rows[0].label).toBe("Takım 1");
  });
});

describe("running season with playoff weeks named in the settings", () => {
  const fx: { store: RawStore } = JSON.parse(readFileSync(new URL("./fixtures/small-league.json", import.meta.url), "utf8"));
  it("leaves playoff weeks out of the standings", () => {
    const all = standings(new LeagueData(fx.store), "2026-12-01") as unknown as { weeks_total: number[] };
    const store = JSON.parse(JSON.stringify(fx.store));
    store.base.playoff_weeks = [2];
    const regular = standings(new LeagueData(store), "2026-12-01") as unknown as { weeks_total: number[]; weeks_done: number[] };
    expect(all.weeks_total).toEqual([1, 2]);
    expect(regular.weeks_total).toEqual([1]);
    expect(regular.weeks_done).toEqual([1]);
  });
});

describe("managers Yahoo hid", () => {
  it("reads a hidden manager as no name, so hidden teams are not one manager", () => {
    expect(cleanManager("--hidden--")).toBe("");
    expect(cleanManager("--hidden-- (you)")).toBe("");
    expect(cleanManager("Ali (you)")).toBe("Ali");
  });
  it("names them by hand, per league and team, leaving the rest", () => {
    const teams = [{ id: "1", name: "A", manager: "--hidden--" }, { id: "2", name: "B", manager: "Ali" }];
    expect(applyManagerFixes("9", teams, { 9: { 1: "Veli" } }).map((t) => t.manager)).toEqual(["Veli", "Ali"]);
    expect(applyManagerFixes("8", teams, { 9: { 1: "Veli" } })).toBe(teams);
  });
});
