// What the home page shows, shared with its poster (posters.ts).
import { api, num, store } from "./store";
import type {
  DraftReport, InjuryReport, LeadersReport, LuckReport, MovesReport, PlayoffReport, Power, Standings, WeekGame, WeekMatchups,
} from "./types";
import type { NoMovesReport } from "./engine/nomoves";

const safe = <T,>(path: string) => api<T>(path).catch(() => null);

/** a's score against b, "5-3-1" (points leagues: "112.5-98.0") */
export const gameScore = (g: WeekGame) =>
  g.a_points != null && g.b_points != null ? `${num(g.a_points, 1)}-${num(g.b_points, 1)}`
    : g.score ? `${g.score.W}-${g.score.L}${g.score.T ? "-" + g.score.T : ""}` : "–";

/** Standings order for the league's scoring: head-to-head record (points leagues: their record). */
export const tableOrder = (r: Standings) =>
  [...r.teams].sort((a, b) => (store.league.scoring === "points" ? a.points.record_rank - b.points.record_rank : a.h2h.rank - b.h2h.rank));

export interface HomeData {
  standings: Standings | null; power: Power | null; week: WeekMatchups | null; playoffs: PlayoffReport | null;
  luck: LuckReport | null; moves: MovesReport | null; draft: DraftReport | null; injuries: InjuryReport | null; leaders: LeadersReport | null;
  nomoves: NoMovesReport | null;
}

export async function loadHome(): Promise<HomeData> {
  const old = store.season.archived, cw = store.league.current_week;
  const [standings, power, week, playoffs, luck, moves, draft, injuries, leaders, nomoves] = await Promise.all([
    safe<Standings>("/api/standings"), old ? null : safe<Power>("/api/power"),
    old ? null : safe<WeekMatchups>(`/api/matchups?week=${cw}`), safe<PlayoffReport>("/api/playoffs"),
    safe<LuckReport>("/api/luck"), safe<MovesReport>("/api/moves"), safe<DraftReport>("/api/draft"),
    safe<InjuryReport>("/api/injuries"), safe<LeadersReport>("/api/leaders?period=season&scope=all"),
    safe<NoMovesReport>("/api/nomoves"),
  ]);
  return { standings, power, week, playoffs, luck, moves, draft, injuries, leaders, nomoves };
}

export const flip = (g: WeekGame): WeekGame => ({
  a: g.b, b: g.a, official: g.official, a_points: g.b_points, b_points: g.a_points,
  score: g.score && { W: g.score.L, L: g.score.W, T: g.score.T },
  result: g.result === "W" ? "L" : g.result === "L" ? "W" : g.result,
});


/** "bitti", "sürüyor" ... for a week's scores */
export function weekState(w: WeekMatchups): string {
  if (w.final) return "bitti · Yahoo'nun resmi skorları";
  if (w.games.some((g) => g.official)) return "sürüyor · Yahoo'nun anlık skorları";
  if (w.games.some((g) => g.score || g.a_points != null)) return "sürüyor · bugüne kadarki skor";
  return "başlamadı";
}
