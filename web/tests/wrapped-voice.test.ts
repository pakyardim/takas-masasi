// "Paketlenmiş": which track a story gets, and the teasing lines that hang on the numbers.
import { describe, expect, it } from "vitest";
import type { WFinish, WRank } from "../src/engine/wrapped";
import { band, banter, isFirst, isLast, pick, REACTIONS } from "../src/wrapped/banter";
import { parseTrack, planTracks, type Track } from "../src/wrapped/music";

const track = (file: string): Track => ({ file, url: file, ...parseTrack(file)! });
const rank = (x: Partial<WRank>): WRank => ({ rank: 1, of: 8, ahead: 7, behind: 0, tied: 0, other: "p:2", gap: 1, ...x });

describe("music files", () => {
  it("reads the slot and the starting second from a file's name", () => {
    expect(parseTrack("gaza.mp3")).toEqual({ slot: "gaza", start: 0 });
    expect(parseTrack("gaza-2@45.mp3")).toEqual({ slot: "gaza", start: 45 });
    expect(parseTrack("Hüzün - o şarkı@72.5.m4a")).toEqual({ slot: "huzun", start: 72.5 });
    expect(parseTrack("KAPANIŞ.MP3")).toEqual({ slot: "kapanis", start: 0 });
    expect(parseTrack("notlar.txt")).toBeNull();
    expect(parseTrack("index.json")).toBeNull();
  });

  it("gives each story the first slot that has a file", () => {
    const tracks = ["genel.mp3", "gaza@30.mp3", "heart.mp3"].map(track);
    const plan = planTracks([["intro", "acilis", "genel"], ["record", "gaza", "genel"], ["heart", "huzun", "genel"], ["luck", "genel"]], tracks);
    expect(plan.map((t) => t?.file)).toEqual(["genel.mp3", "gaza@30.mp3", "heart.mp3", "genel.mp3"]);
    expect(plan[1]!.start).toBe(30);
  });

  it("keeps one track over neighbouring stories and moves on when the mood comes back", () => {
    const tracks = ["gaza-1.mp3", "gaza-2.mp3", "huzun.mp3"].map(track);
    const plan = planTracks([["gaza"], ["gaza"], ["huzun"], ["gaza"], ["huzun"], ["gaza"]], tracks);
    expect(plan.map((t) => t?.file)).toEqual(["gaza-1.mp3", "gaza-1.mp3", "huzun.mp3", "gaza-2.mp3", "huzun.mp3", "gaza-1.mp3"]);
  });

  it("leaves a story without a track when nothing fits, and plays nothing without files", () => {
    expect(planTracks([["gaza"], ["huzun", "genel"]], [track("gaza.mp3")]).map((t) => t?.file ?? null)).toEqual(["gaza.mp3", null]);
    expect(planTracks([["intro", "genel"]], [])).toEqual([null]);
  });
});

describe("the teasing lines", () => {
  const say = banter("p:6");

  it("gives a team the same wording every time, and teams different ones", () => {
    expect(banter("p:6").usedLead).toBe(say.usedLead);
    expect(pick("p:6", "x", "a", "b")).toBe(pick("p:6", "x", "a", "b"));
    const seen = new Set(Array.from({ length: 30 }, (_, i) => pick(`p:${i}`, "x", "a", "b")));
    expect(seen.size).toBe(2);
  });

  it("signs lines off with a reaction from the league's list", () => {
    const all = Object.values(REACTIONS).flat();
    expect(all.length).toBeGreaterThan(10);
    // the same team gets the same sign-off every time
    expect(banter("p:3").benchMost("X", 5)).toBe(banter("p:3").benchMost("X", 5));
    expect(all.some((w) => say.benchMost("X", 5).includes(w))).toBe(true);
    // the narrator calls itself "bizziko"
    expect(say.mvpLead(true)).toMatch(/[Bb]izziko/);
  });

  it("brags over a good record and rubs in a bad one", () => {
    const good = say.record(14, 5), bad = say.record(4, 15), even = say.record(9, 9);
    expect(new Set([good, bad, even]).size).toBe(3);
    expect(say.record(10, 0)).toContain("Yenilgi yok");
    expect(say.record(0, 10)).toContain("Tek galibiyet yok");
    expect(even).toContain("idare eder");
  });

  it("knows the top and the bottom of a ranking", () => {
    expect(isFirst(rank({}))).toBe(true);
    expect(isFirst(rank({ tied: 1 }))).toBe(false);
    expect(isLast(rank({ rank: 8, ahead: 0, behind: 7 }))).toBe(true);
    expect(isLast(rank({ rank: 7, ahead: 0, behind: 6, tied: 1 }))).toBe(false);
    expect(isLast(null)).toBe(false);
    expect(say.points(rank({ rank: 8, ahead: 0, behind: 7 }))).toContain("7 takımın hepsi senden fazla");
    expect(say.points(rank({ rank: 3, ahead: 5, behind: 2 }))).toContain("3. sıra");
    expect(say.mvpsHead(rank({}))).toContain("senin");
    expect(say.mvpsHead(rank({ rank: 8, ahead: 0, behind: 7 }))).toContain("sonuncu");
  });

  it("says who got the better of a trade", () => {
    expect(say.tradeGap(3.2, "Rakip", "3,2")).toContain("senin lehine: 3,2 değer");
    expect(say.tradeGap(-3.2, "Rakip", "3,2")).toContain("Rakip lehine: 3,2 değer");
    expect(say.tradeGap(0.01, "Rakip", "0,0")).toContain("aynı değeri");
  });

  it("only needles about a rival the record backs up", () => {
    const x = { opp: "p:2", games: 3, cats: [10, 17, 0] as [number, number, number] };
    // one line for a rival who really has the upper hand, another when the record does not say so
    expect(say.rival({ ...x, rec: [0, 3, 0] }, "nemesis")).not.toBe(say.rival({ ...x, rec: [2, 1, 0] }, "nemesis"));
    expect(say.rival({ ...x, rec: [3, 0, 0] }, "favorite")).not.toBe(say.rival({ ...x, rec: [1, 1, 1] }, "favorite"));
  });

  it("has a word for how a season ended, when there is something to say", () => {
    const f = (x: Partial<WFinish>): WFinish => ({ season: "2025-26", n: 8, kind: "final", place: 4, seed: 4, playoff: true, champion: false, record: [80, 70, 2], path: [], ...x });
    expect(say.finish(f({ champion: true, place: 1 }))).toContain("Kupa sende");
    expect(say.finish(f({ place: 2 }))).toContain("Finalde");
    expect(say.finish(f({ place: 8, playoff: false }))).toContain("Sonunculuk");
    expect(say.finish(f({ place: 7, playoff: false }))).toContain("Playoff");
    expect(say.finish(f({ kind: "now", place: 1 }))).toContain("lidersin");
    expect(say.finish(f({ place: null }))).toBeNull();
    // every place in between has its own word too
    const lines = [2, 3, 5, 6, 7].map((place) => say.finish(f({ kind: "now", place })));
    expect(lines.every(Boolean)).toBe(true);
    expect(new Set(lines).size).toBe(5);
    expect(say.finish(f({ place: 3 }))).toContain("Bronz");
    expect(say.finish(f({ place: 4 }))).toContain("Playoff");
  });

  it("splits the places between first and last into bands, each with its own line", () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9].map((r) => band(r, 10))).toEqual(["second", "top", "top", "mid", "mid", "low", "low", "nearLast"]);
    expect(band(2, 3)).toBe("second");
    expect(band(3, 4)).toBe("nearLast");
    const mid = (r: number) => rank({ rank: r, ahead: 10 - r, behind: r - 1, of: 10 });
    for (const line of [(r: number) => say.points(mid(r)), (r: number) => say.mvpsHead(mid(r)), (r: number) => say.top5(mid(r), "+1", "T", "+9"),
      (r: number) => say.benchRank(mid(r), "T", "100"), (r: number) => say.movesRank(r, 10)]) {
      const tails = [2, 3, 5, 7, 9].map((r) => line(r).replace(/\d+/g, "#"));
      expect(new Set(tails).size).toBe(5);
    }
  });
});
