// Loads "Paketlenmiş": the running season plus the old seasons that reach into the year
// (2026: the second half of 2025-26), then asks the engine.
import { wrapped, type WrappedReport } from "../engine/wrapped";
import type { LeagueData } from "../engine/data";
import { fetchSeason, seasonData, store } from "../store";

let parts: Promise<LeagueData[]> | null = null;
const reports = new Map<string, WrappedReport>();

/** The seasons that share the year: old ones that started the year before or in it. */
function seasonsOf(year: number): Promise<LeagueData[]> {
  if (!parts) {
    const now = seasonData();
    const old = store.history.filter((e) => e.league_id !== now.base.league_id && (e.season === year - 1 || e.season === year));
    parts = Promise.all(old.map(fetchSeason)).then((olds) => [...olds, now]);
    parts.catch(() => { parts = null; });
  }
  return parts;
}

/** One team's year (a team of the running season), computed once per team. */
export async function loadWrapped(team: string, year: number): Promise<WrappedReport> {
  const key = `${year}:${team}`;
  let r = reports.get(key);
  if (!r) {
    r = wrapped(await seasonsOf(year), team, year);
    reports.set(key, r);
  }
  return r;
}
