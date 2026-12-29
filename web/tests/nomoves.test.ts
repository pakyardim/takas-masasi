// "Hamle Etkisi" on made-up leagues of two: every rule of the replay on a week small enough to add up by hand.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LeagueData, type DayRow, type RawStore, type RawTx } from "../src/engine/data";
import { canField, noMoves, txClock } from "../src/engine/nomoves";
import { standings } from "../src/engine/rankings";
import type { StatLine } from "../src/types";

const D1 = "2026-11-02", D2 = "2026-11-03", D3 = "2026-11-04", TODAY = "2026-11-10";
const line = (pts: number, reb = 0): StatLine => ({ PTS: pts, REB: reb, TO: 0, MIN: 30 });
const row = (player: string, slot: string, l: StatLine | null = null): DayRow => ({ player, slot, line: l });
const tx = (ts: string, date: string, team: string, add: string | null, drop: string | null): RawTx => ({
  key: `${ts}|${team}`, ts, date, team,
  moves: [...(add ? [{ player: add, action: "add" as const, source: "Free Agent" }] : []), ...(drop ? [{ player: drop, action: "drop" as const, source: "To Free Agent" }] : [])],
});
const POS: Record<string, string[]> = { a: ["PG"], b: ["C"], c: ["PG"], d: ["C"], e: ["SF"], g: ["PG"], x: ["SF"], m: ["PG"], y: ["SF"], z: ["SF"] };

function league(days: RawStore["days"], more: Partial<RawStore> = {}, slots = ["PG", "C", "Util", "BN", "BN", "IL"]): RawStore {
  const seen = new Set(Object.values(days).flatMap((t) => Object.values(t).flat().map((r) => r.player)));
  for (const t of Object.values(more.transactions ?? {})) for (const m of t.moves) seen.add(m.player);
  return {
    base: { league_id: "1", name: "Deneme", categories: ["PTS", "REB", "TO"], roster_positions: slots,
      teams: [{ id: "1", name: "Bir" }, { id: "2", name: "İki" }], my_team: "1", current_week: 1, rosters: { "1": [], "2": [] }, averages: {} },
    weeks: { "1": { pairs: [["1", "2"]], dates: Object.keys(days).sort() } },
    days,
    players: Object.fromEntries([...seen].map((p) => [p, { id: p, name: p.toUpperCase(), nba_team: "", positions: POS[p] ?? [] }])),
    ...more,
  };
}
const run = (store: RawStore, today = TODAY, archived = false) => noMoves(new LeagueData(store, "./data", { archived }), today);
const txs = (...list: RawTx[]) => Object.fromEntries(list.map((t) => [t.key, t]));

/** Team 1 drops b for x on the second day; b plays on, first unowned, then on team 2's bench. */
const streamed = () => league({
  [D1]: { "1": [row("a", "PG", line(10)), row("b", "C", line(8)), row("c", "BN")], "2": [row("m", "PG", line(15))] },
  [D2]: { "1": [row("a", "PG", line(10)), row("x", "C", line(20)), row("c", "BN")], "2": [row("m", "PG", line(15))] },
  [D3]: { "1": [row("a", "PG"), row("x", "C", line(20)), row("c", "BN")], "2": [row("m", "PG", line(15)), row("b", "BN", line(4))] },
}, {
  transactions: txs(tx("Nov 3, 10:00 am", D2, "1", "x", "b"), tx("Nov 4, 9:00 am", D3, "2", "b", null)),
  gamelogs: { b: { at: TODAY, days: { [D2]: line(6) } } },
});

describe("no-moves replay", () => {
  it("leaves a week without moves exactly as it was", () => {
    const r = run(league({
      [D1]: { "1": [row("a", "PG", line(10)), row("c", "BN", line(30))], "2": [row("m", "PG", line(15))] },
      [D2]: { "1": [row("a", "PG", line(12)), row("c", "BN")], "2": [row("m", "PG", line(5))] },
    }));
    const g = r.weeks[0].games[0];
    expect(r.available).toBe(true);
    expect(r.weeks[0].teams["1"]).toMatchObject({ real: { PTS: 22 }, frozen: { PTS: 22 }, adds: 0, came: [], left: [], stepped: [], missing: 0 });
    expect(g.frozen.score).toEqual(g.real.score);
    expect(g.flipped).toBe(false);
    expect(r.teams.every((t) => t.own.net === 0 && t.allplay === 0)).toBe(true);
  });

  it("takes out the games of who came and puts back the games of who left", () => {
    const r = run(streamed());
    const one = r.weeks[0].teams["1"], two = r.weeks[0].teams["2"];
    expect(one.real.PTS).toBe(68);
    // day 1: a 10 + b 8; day 2: a 10 + b 6 (his game log); day 3: b 4 (read off team 2's page)
    expect(one.frozen.PTS).toBe(38);
    expect(one.adds).toBe(1);
    expect(one.came).toEqual([{ player: "x", games: 2, line: { PTS: 40, REB: 0, TO: 0, MIN: 60 } }]);
    expect(one.left).toEqual([{ player: "b", games: 2, line: { PTS: 10, REB: 0, TO: 0, MIN: 60 } }]);
    // team 2 only benched b: nothing of his counted, so nothing changes
    expect(two.real.PTS).toBe(45);
    expect(two.frozen.PTS).toBe(45);
    expect(two.adds).toBe(1);
    expect(r.missing).toBe(0);
    expect(r.info.x.name).toBe("X");
  });

  it("scores the week both ways and credits the team whose moves turned it", () => {
    const r = run(streamed());
    const g = r.weeks[0].games[0];
    expect(g.real.score).toEqual({ W: 1, L: 0, T: 2 });          // 68-45 in points, nothing else
    expect(g.frozen.score).toEqual({ W: 0, L: 1, T: 2 });        // 38-45
    expect(g.flipped).toBe(true);
    expect(g.frozen.categories!.find((c) => c.key === "PTS")!.changed).toBe(true);
    const one = r.teams.find((t) => t.team === "1")!, two = r.teams.find((t) => t.team === "2")!;
    expect(r.teams[0].team).toBe("1");                           // biggest gain first
    expect(one.own).toMatchObject({ net: 1, won: 1, lost: 0, weeks_won: 1, weeks_lost: 0, record: [0, 1, 2], cats: { PTS: 1, REB: 0, TO: 0 } });
    expect(one.allplay).toBe(1);
    expect(one.real).toMatchObject({ record: [1, 0, 2], weeks: [1, 0, 0], rank: 1 });
    expect(one.frozen).toMatchObject({ record: [0, 1, 2], weeks: [0, 1, 0], rank: 2 });
    expect(one.stat.PTS).toEqual({ real: 68, frozen: 38 });
    expect(one.byWeek).toEqual({ 1: 1 });
    expect(two.own.net).toBe(0);
    expect(two.frozen.rank).toBe(1);
  });

  it("starts a benched player in place of one who came; the dropped one sits when the lineup is full", () => {
    const r = run(league({
      [D1]: { "1": [row("a", "PG", line(10)), row("d", "C", line(10)), row("b", "Util", line(8)), row("e", "BN")], "2": [row("m", "PG", line(15))] },
      [D2]: { "1": [row("a", "PG", line(10)), row("d", "C", line(10)), row("x", "Util", line(20)), row("e", "BN", line(7))], "2": [row("m", "PG", line(15))] },
    }, { transactions: txs(tx("Nov 3, 10:00 am", D2, "1", "x", "b")), gamelogs: { b: { days: { [D2]: line(6) } } } }));
    const one = r.weeks[0].teams["1"];
    expect(one.stepped).toMatchObject([{ player: "e", games: 1 }]);
    expect(one.left).toMatchObject([{ player: "b", games: 0, sat: 1 }]);
    expect(one.frozen.PTS).toBe(28 + 27);                        // day 2: a, d and e
  });

  it("does not start a benched player in a spot that was simply empty", () => {
    const r = run(league({
      [D1]: { "1": [row("a", "PG", line(10)), row("e", "BN", line(9))], "2": [row("m", "PG", line(15))] },
      [D2]: { "1": [row("a", "PG", line(10)), row("e", "BN", line(9))], "2": [row("m", "PG", line(15))] },
    }));
    expect(r.weeks[0].teams["1"]).toMatchObject({ stepped: [], frozen: { PTS: 20 } });
  });

  it("starts a dropped player only where his position fits", () => {
    const days = (gone: string) => ({
      [D1]: { "1": [row("a", "PG", line(10)), row(gone, "BN")], "2": [row("m", "PG", line(15))] },
      [D2]: { "1": [row("a", "PG", line(10)), row("x", "BN")], "2": [row("m", "PG", line(15))] },
    });
    const more = (gone: string) => ({ transactions: txs(tx("Nov 3, 10:00 am", D2, "1", "x", gone)), gamelogs: { [gone]: { days: { [D2]: line(6) } } } });
    // lineup: one guard and one centre. a holds the guard spot; another guard has nowhere to go, a centre does
    const guard = run(league(days("g"), more("g"), ["PG", "C", "BN", "BN"])).weeks[0].teams["1"];
    expect(guard.left).toMatchObject([{ player: "g", games: 0, sat: 1 }]);
    expect(guard.frozen.PTS).toBe(20);
    const centre = run(league(days("b"), more("b"), ["PG", "C", "BN", "BN"])).weeks[0].teams["1"];
    expect(centre.left).toMatchObject([{ player: "b", games: 1 }]);
    expect(centre.frozen.PTS).toBe(26);
  });

  it("keeps a move made before the first tip-off and undoes one made after it", () => {
    const store = league({
      [D1]: { "1": [row("a", "PG", line(10))], "2": [row("m", "PG", line(15)), row("y", "Util", line(9)), row("d", "C", line(4)), row("e", "BN")] },
      [D2]: { "1": [row("a", "PG", line(10))], "2": [row("m", "PG", line(15)), row("y", "Util", line(9)), row("d", "C", line(4)), row("e", "BN")] },
    }, {
      transactions: txs(
        tx("Nov 2, 11:00 am", D1, "2", "d", "c"),      // before the games: d belongs to the week
        tx("Nov 2, 8:30 pm", D1, "2", "y", "z"),       // after the first tip-off
        tx("Nov 3, 1:30 am", D2, "2", "e", "g"),       // past midnight, still Yahoo's Monday
      ),
      gamelogs: { z: { days: { [D1]: line(3), [D2]: null } }, g: { days: { [D1]: null, [D2]: null } } },
    });
    const two = run(store).weeks[0].teams["2"];
    expect(two.came.map((p) => p.player)).toEqual(["y"]);
    expect(two.left).toMatchObject([{ player: "z", games: 1, line: { PTS: 3 } }]);     // g had no game: not listed
    expect(two.adds).toBe(2);
    expect(two.real.PTS).toBe(56);
    expect(two.frozen.PTS).toBe(56 - 18 + 3);
    expect(run(store).timed).toBe(true);
  });

  it("puts a move on Yahoo's clock", () => {
    expect(txClock({ date: D1, ts: "Nov 2, 3:00 am" })).toMatchObject({ day: D1, late: false });
    expect(txClock({ date: D1, ts: "Nov 2, 6:59 pm" })).toMatchObject({ day: D1, late: false });
    expect(txClock({ date: D1, ts: "Nov 2, 7:00 pm" })).toMatchObject({ day: D1, late: true });
    expect(txClock({ date: D2, ts: "Nov 3, 12:10 am" })).toMatchObject({ day: D1, late: true });
    expect(txClock({ date: D2, ts: "Nov 3, 2:59 am" })).toMatchObject({ day: D1, late: true });
    expect(txClock({ date: D1, ts: "Nov 2, 2025" })).toBeNull();
  });

  it("takes the first day's page as it is when the moves carry no time", () => {
    const r = run(league({
      [D1]: { "1": [row("a", "PG", line(10)), row("x", "C", line(20))], "2": [row("m", "PG", line(15))] },
    }, { transactions: txs(tx("Nov 2, 2026", D1, "1", "x", "b")) }));
    expect(r.timed).toBe(false);
    expect(r.weeks[0].teams["1"]).toMatchObject({ came: [], frozen: { PTS: 30 } });
  });

  it("reports a dropped player's day with no box score instead of guessing", () => {
    const store = league({
      [D1]: { "1": [row("a", "PG", line(10)), row("b", "C", line(8))], "2": [row("m", "PG", line(15))] },
      [D2]: { "1": [row("a", "PG", line(10)), row("x", "C", line(20))], "2": [row("m", "PG", line(15))] },
      [D3]: { "1": [row("a", "PG", line(10)), row("x", "C", line(20))], "2": [row("m", "PG")] },
    }, { transactions: txs(tx("Nov 3, 10:00 am", D2, "1", "x", "b")) });
    // b and m play for the same NBA team: it played on day 2 (m has a line) and not on day 3,
    // when another NBA team did play (so the day's games are known)
    store.players.b.nba_team = "BOS"; store.players.m.nba_team = "BOS"; store.players.a.nba_team = "LAL";
    const r = run(store), one = r.weeks[0].teams["1"];
    expect(one.missing).toBe(1);
    expect(one.left).toMatchObject([{ player: "b", games: 0, unknown: 1 }]);
    expect(one.real.PTS).toBe(78);
    expect(one.frozen.PTS).toBe(78 - 40);                         // x's two games out, nothing of b's in
    expect(r.missing).toBe(1);
    expect(r.teams.find((t) => t.team === "1")!.missing).toBe(1);
  });

  it("builds an old season's replay on Yahoo's official totals", () => {
    const store = streamed();
    // Yahoo's totals after stat corrections: one point more than the box scores add up to
    store.weeks["1"].official = { "1": { PTS: 69, REB: 0, TO: 0 }, "2": { PTS: 45, REB: 0, TO: 0 } };
    const one = run(store, TODAY, true).weeks[0].teams["1"];
    expect(one.real.PTS).toBe(69);
    expect(one.frozen.PTS).toBe(69 - 40 + 10);
  });

  it("shows a running week but keeps it out of the season tables", () => {
    const r = run(streamed(), D3);
    expect(r.weeks.map((w) => [w.week, w.complete])).toEqual([[1, false]]);
    expect(r.done).toEqual([]);
    expect(r.teams.every((t) => t.own.net === 0 && t.adds === 0 && t.real.record.join() === "0,0,0")).toBe(true);
    expect(r.weeks[0].teams["1"].own!.net).toBe(1);
  });

  it("has nothing to show before a week's first day is read", () => {
    expect(run(league({})).available).toBe(false);
  });
});

describe("lineup spots", () => {
  const slots = ["PG", "SG", "G", "SF", "PF", "F", "C", "C", "Util", "Util"];
  it("fits players into the spots their positions allow", () => {
    expect(canField([["C"], ["C"], ["C"], ["C"]], slots)).toBe(true);            // two centres, two utility
    expect(canField([["C"], ["C"], ["C"], ["C"], ["C"]], slots)).toBe(false);
    expect(canField([["PG"], ["PG"], ["PG", "SG"], ["SG"]], slots)).toBe(true);   // PG, G, SG and a utility spot
    expect(canField(Array.from({ length: 11 }, () => ["PG", "C"]), slots)).toBe(false);
    expect(canField([["SF"], ["PF"], ["SF", "PF"]], ["SF", "PF", "F"])).toBe(true);
    expect(canField([["SF"], ["SF"], ["PF"]], ["SF", "PF", "G"])).toBe(false);
  });
  it("lets a player with no known position play anywhere", () => {
    expect(canField([[], [], []], ["PG", "C", "F"])).toBe(true);
  });
});

describe("no-moves replay on the test league", () => {
  const fx: { today: string; store: RawStore } = JSON.parse(readFileSync(new URL("./fixtures/small-league.json", import.meta.url), "utf8"));
  it("counts the real season as the standings do", () => {
    const data = new LeagueData(fx.store);
    const r = noMoves(data, fx.today), st = standings(data, fx.today);
    expect(r.available).toBe(true);
    expect(r.done).toEqual(st.weeks_done);
    for (const t of st.teams) expect(r.teams.find((x) => x.team === t.team)!.real.record).toEqual(t.h2h.record);
    // every team's categories are won by one side or shared: the league's gains add up on both sides
    const sum = (f: (t: (typeof r.teams)[number]) => number[]) => r.teams.reduce((a, t) => a + f(t)[0] - f(t)[1], 0);
    expect(sum((t) => t.real.record)).toBe(0);
    expect(sum((t) => t.frozen.record)).toBe(0);
  });
});
