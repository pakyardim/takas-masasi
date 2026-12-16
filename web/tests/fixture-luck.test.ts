// Fixture luck on a made-up league of four: totals are points only, so who beats whom is plain.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LeagueData, type RawStore } from "../src/engine/data";
import { fixture, fixtureFromTotals, RANK_MODES } from "../src/engine/fixture";
import { standings } from "../src/engine/rankings";

const teams = ["a", "b", "c", "d"];
const league = { scoring: "categories" as const, modifiers: {}, categories: [{ key: "PTS", label: "PTS", higher: true }] };
// a is the 2nd best team every week but meets the best one (b) each time
const pts: Record<number, number[]> = { 1: [90, 100, 50, 40], 2: [90, 100, 50, 40], 3: [90, 100, 40, 50] };
const input = (pairs: Record<number, [string, string][]>) => ({
  teams, names: Object.fromEntries(teams.map((t) => [t, t.toUpperCase()])), league, weeks: [1, 2, 3],
  totals: (w: number) => Object.fromEntries(teams.map((t, i) => [t, { PTS: pts[w][i] }])),
  pairs: (w: number) => pairs[w],
});
const same: [string, string][] = [["a", "b"], ["c", "d"]];

describe("fixture luck", () => {
  const r = fixtureFromTotals(input({ 1: same, 2: same, 3: same }));
  const row = (t: string) => r.teams.find((x) => x.team === t)!;

  it("tries every deal of a small league", () => {
    expect(r.exact).toBe(true);
    expect(r.runs).toBe(24);
    for (const t of r.teams) {
      expect(t.dist.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      expect(t.better + t.same + t.worse).toBeCloseTo(1);
    }
  });

  it("finds the team the schedule hurt", () => {
    // a: 0 of 3 for real; in two of three deals it meets c or d all season and wins all 3
    expect(row("a")).toMatchObject({ record: [0, 3, 0], rank: 4, best_rank: 1, worst_rank: 4, usual: [1, 4] });
    expect(row("a").avg_won).toBeCloseTo(2);
    expect(row("a").luck).toBeCloseTo(-2);
    expect(row("a").better).toBeCloseTo(2 / 3);
    expect(r.teams[0].team).toBe("a");                        // unluckiest first
    expect(row("b").luck).toBeCloseTo(0);                     // the best team wins under any schedule
    expect(r.teams.reduce((s, t) => s + t.luck, 0)).toBeCloseTo(0);
  });

  it("trades two teams' schedules", () => {
    expect(r.swap.a.a).toEqual({ rank: 4, record: [0, 3, 0] });
    expect(r.swap.a.c).toEqual({ rank: 1, record: [3, 0, 0] });      // a-d and b-c
    expect(r.swap.a.b).toEqual(r.swap.a.a);                          // they play each other: nothing changes
  });

  it("lists the opponents' places and compares them with an even schedule", () => {
    expect(row("a").games.map((g) => g.opp)).toEqual(["b", "b", "b"]);
    expect(row("a").games.map((g) => g.rank.form)).toEqual([1, 1, 1]);
    const { avg, expected, harder } = row("a").opp.form;
    expect(avg).toBe(1);
    expect(expected).toBeCloseTo((1 + 3 + 4) / 3);
    expect(harder).toBeCloseTo(expected - avg);
  });

  it("shows no difficulty when everyone met everyone once", () => {
    const even = fixtureFromTotals(input({ 1: same, 2: [["a", "c"], ["b", "d"]], 3: [["a", "d"], ["b", "c"]] }));
    for (const t of even.teams) expect(t.opp.now.harder).toBeCloseTo(0);
  });

  it("matches the standings page and handles a week off", () => {
    const fx: { today: string; store: RawStore } = JSON.parse(readFileSync(new URL("./fixtures/small-league.json", import.meta.url), "utf8"));
    const data = new LeagueData(fx.store), f = fixture(data, fx.today), st = standings(data, fx.today);
    for (const t of st.teams) {
      const x = f.teams.find((y) => y.team === t.team)!;
      expect(x.rank).toBe(t.h2h.rank);
      expect(x.record).toEqual(t.h2h.record);
      for (const m of RANK_MODES) expect(Number.isFinite(x.opp[m].harder)).toBe(true);
    }
  });

  it("samples a large league the same way every time", () => {
    const big = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const x = {
      teams: big, names: {}, league, weeks: [1, 2],
      totals: (w: number) => Object.fromEntries(big.map((t, i) => [t, { PTS: (i * 7 * w) % 11 }])),
      pairs: () => [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9]].map(([a, b]) => [big[a], big[b]] as [string, string]),
    };
    const one = fixtureFromTotals(x);
    expect(one.exact).toBe(false);
    expect(fixtureFromTotals(x)).toEqual(one);
  });
});
