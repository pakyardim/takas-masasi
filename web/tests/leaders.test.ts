// Category leaders on the small made-up fixture league: 6 rostered players (a1 a2 b1 b2 c1 c2,
// b2 without a game) and 2 free agents (fa1 fa2) in the league's player list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LeagueData, type RawStore } from "../src/engine/data";
import { leaderPeriods, leaders, managerLeaders } from "../src/engine/leaders";
import { standings } from "../src/engine/rankings";

const fx: { store: RawStore } = JSON.parse(readFileSync(new URL("./fixtures/small-league.json", import.meta.url), "utf8"));
const fresh = (): RawStore => structuredClone(fx.store);
const cat = (r: ReturnType<typeof leaders>, k: string) => r.cats.find((c) => c.key === k)!;

describe("category leaders", () => {
  it("ranks the league's players, free agents too, per game", () => {
    const r = leaders(new LeagueData(fresh()));
    expect(r.available).toBe(true);
    expect(r.periods).toEqual(["season", "last30", "last14", "last7"]);
    expect(r.cats.map((c) => c.key)).toEqual(["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"]);
    expect(r.max_gp).toBe(10);
    expect(r.min_gp).toBe(5);
    expect(r.pool).toBe(7); // b2 has no game
    const pts = cat(r, "PTS");
    expect(pts.rows.map((x) => [x.key, x.value])).toEqual([["a1", 30], ["c1", 24], ["b1", 20], ["fa1", 14], ["c2", 11], ["a2", 8], ["fa2", 4]]);
    expect(pts.rows[0]).toMatchObject({ rank: 1, owner: "1", gp: 10 });
    expect(pts.rows[3].owner).toBeNull();
    expect(Object.keys(r.info)).toContain("fa1");
  });

  it("needs the median attempts in a ratio category", () => {
    const fg = cat(leaders(new LeagueData(fresh())), "FG%");
    // median FGA of the 7 is fa1's 11.7: fa2 (.509 on 3.3 shots) is left out
    expect(fg.rows.map((x) => x.key)).toEqual(["a1", "fa1", "c1", "b1"]);
    expect(fg.eligible).toBe(4);
    expect(fg.rows[0].value).toBeCloseTo(14.16 / 25);
    expect(fg.rows[0]).toMatchObject({ made: 14.16, att: 25 });
    expect(fg.rule).toBe("en az 5 maç, maç başı en az 11.7 atış");
    expect(cat(leaders(new LeagueData(fresh())), "FT%").rule).toContain("serbest atış");
  });

  it("leaves out players with under half the games of the busiest", () => {
    const s = fresh();
    s.base!.averages.season.a1 = { ...s.base!.averages.season.a1, GP: 4 };
    const r = leaders(new LeagueData(s));
    expect(cat(r, "PTS").rows.map((x) => x.key)).not.toContain("a1");
    expect(r.pool).toBe(6);
  });

  it("ranks turnovers from the fewest, among players with the median minutes", () => {
    const s = fresh();
    const av = s.base!.averages.season;
    const set = (k: string, TO: number, MIN: number) => { av[k] = { ...av[k], TO, MIN }; };
    set("a1", 3, 36); set("a2", 0.5, 10); set("b1", 1.5, 30); set("c1", 2, 32); set("c2", 1, 20);
    const to = cat(leaders(new LeagueData(s), "season", "rostered"), "TO");
    expect(to.higher).toBe(false);
    // median minutes of the 5: 30 (a2 and c2 play less)
    expect(to.rows.map((x) => x.key)).toEqual(["b1", "c1", "a1"]);
    expect(to.rule).toBe("en az 5 maç, maç başı en az 30 dakika");
  });

  it("uses only rostered players when asked, and always for the shorter periods", () => {
    const d = new LeagueData(fresh());
    const ros = leaders(d, "season", "rostered");
    expect(ros.scope).toBe("rostered");
    expect(cat(ros, "PTS").rows.map((x) => x.key)).not.toContain("fa1");
    const l7 = leaders(d, "last7", "all");
    expect(l7.period).toBe("last7");
    expect(l7.scope).toBe("rostered");
    expect(cat(l7, "PTS").rows.every((x) => x.owner)).toBe(true);
  });

  it("lists the fantasy teams in front over the season", () => {
    const r = leaders(new LeagueData(fresh()));
    for (const c of r.cats) {
      expect(c.teams.length).toBeLessThanOrEqual(3);
      expect(c.teams.map((t) => t.rank)).toEqual([...c.teams.map((t) => t.rank)].sort((a, b) => a - b));
    }
  });

  it("has nothing to show without averages, or for a period without them", () => {
    const s = fresh();
    for (const p of ["last30", "last14", "last7"]) delete s.base!.averages[p];
    const d = new LeagueData(s);
    expect(leaderPeriods(d)).toEqual(["season"]);
    expect(leaders(d, "last7").available).toBe(false);
    s.base!.averages = { season: {} };
    s.pool = {};
    expect(leaders(new LeagueData(s)).available).toBe(false);
  });

  it("ranks the fantasy teams category by category", () => {
    const d = new LeagueData(fresh());
    const st = standings(d);
    const m = leaders(d).managers!;
    expect(m).not.toBeNull();
    expect(m.teams.map((t) => t.team).sort()).toEqual(st.teams.map((t) => t.team).sort());
    // best average place first; every category has a first
    expect(m.teams.map((t) => t.avg_rank)).toEqual([...m.teams.map((t) => t.avg_rank)].sort((a, b) => a - b));
    expect(m.teams.reduce((a, t) => a + t.firsts, 0)).toBeGreaterThanOrEqual(d.categories.length);
    for (const t of m.teams) {
      const s = st.teams.find((x) => x.team === t.team)!;
      for (const c of d.categories) {
        expect(t.cats[c.key].rank).toBe(s.roto.cats[c.key].rank);
        // one result per finished week the team played
        const games = st.weeks_done.filter((w) => d.store.weeks[String(w)].pairs.some((p) => p.includes(t.team))).length;
        expect(t.cats[c.key].rec.reduce((a, b) => a + b, 0)).toBe(games);
      }
    }
    // a category's wins and losses across the league balance out
    for (const c of d.categories) {
      const sum = m.teams.reduce((a, t) => [a[0] + t.cats[c.key].rec[0], a[1] + t.cats[c.key].rec[1]], [0, 0]);
      expect(sum[0]).toBe(sum[1]);
    }
    expect(m.best_weeks.map((b) => b.key)).toEqual(d.categories.map((c) => c.key));
    for (const b of m.best_weeks) expect(st.weeks_done).toContain(b.week);
    expect(managerLeaders(d)).toEqual(m);
  });
});
