import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalApi } from "../src/engine/api";
import { LeagueData, type RawStore } from "../src/engine/data";
import { flip, gameScore } from "../src/homeData";

const fx: { today: string; store: RawStore } = JSON.parse(readFileSync(new URL("./fixtures/small-league.json", import.meta.url), "utf8"));

describe("home page: a week's matchups", () => {
  it("scores every pairing of the week from the box scores, the same as the team's own week", () => {
    const api = new LocalApi(new LeagueData(fx.store));
    const m = api.matchups(1);
    expect(m.games.map((g) => [g.a, g.b])).toEqual([["1", "2"]]);
    const own = api.week(1, "1");
    expect(m.games[0].score).toEqual(own.result.score);
    expect(m.games[0].result).toBe(own.result.result);
    expect(m.games[0].official).toBe(false);
  });

  it("a week that is not synced has no games", () => {
    expect(new LocalApi(new LeagueData(fx.store)).matchups(9).games).toEqual([]);
  });

  it("writes the score from either side", () => {
    const g = { a: "1", b: "2", score: { W: 5, L: 3, T: 1 }, result: "W" as const, official: true };
    expect(gameScore(g)).toBe("5-3-1");
    expect(gameScore(flip(g))).toBe("3-5-1");
    expect(flip(g).result).toBe("L");
  });
});
