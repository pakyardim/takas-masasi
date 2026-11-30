// Old seasons (data/history/<league id>.json): each a finished league in the same shape as
// data/league.json, read once by the extension. The whole app can show one (LeagueData with
// `archived`); this file lists them and puts all of them side by side ("Tüm sezonlar").

import { cleanManager, LeagueData, seasonLabel } from "./data";
import { luck, standings, versus } from "./rankings";

export { seasonLabel };
export type Rec = [number, number, number];
/** win share of a W-L-T record (a tie is half a win) */
export const recPct = (r: Rec) => { const n = r[0] + r[1] + r[2]; return n ? (r[0] + 0.5 * r[2]) / n : 0; };
const addRec = (a: Rec, b: Rec) => { a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; };

export interface HistoryIndexEntry {
  league_id: string; season: number | null; name: string; file: string;
  teams: { id: string; name: string; manager?: string }[]; weeks: number; days: number; updated?: string;
}
export interface HistoryIndex { seasons: HistoryIndexEntry[] }

/** What "Tüm sezonlar" needs from one season. */
export interface SeasonSummary {
  league_id: string; season: number | null; label: string; n: number; available: boolean;
  teams: { key: string; name: string; manager: string; logo: string | null }[];
  rows: Record<string, { h2h_rank: number; record: Rec; allplay: Rec; allplay_rank: number; luck: number; yahoo_rank: number | null }>;
}

export function seasonSummary(data: LeagueData): SeasonSummary {
  const st = standings(data), vs = versus(data), lk = luck(data);
  const head = {
    league_id: data.base.league_id, season: data.season, label: seasonLabel(data.season), n: data.teamKeys().length,
    teams: data.base.teams.map((t) => ({ key: t.id, name: t.name, manager: cleanManager(t.manager), logo: data.logoUrl(t.id) })),
  };
  if (!st.available || !vs.available) return { ...head, available: false, rows: {} };
  const ap = Object.fromEntries(vs.teams.map((r) => [r.team, r]));
  const luckOf = Object.fromEntries(lk.season.map((r) => [r.team, r.luck]));
  const rows: SeasonSummary["rows"] = {};
  for (const t of st.teams) {
    rows[t.team] = {
      h2h_rank: t.h2h.rank, record: t.h2h.record, allplay: ap[t.team].cats, allplay_rank: ap[t.team].rank,
      luck: luckOf[t.team] ?? 0, yahoo_rank: st.yahoo?.[t.team]?.rank ?? null,
    };
  }
  return { ...head, available: true, rows };
}

// ---------------------------------------------------------------- all seasons together

export interface AllTimeSeason {
  league_id: string; season: number | null; label: string; team: string; name: string; logo: string | null;
  /** place: Yahoo's final table when read, else the regular-season H2H table */
  place: number; place_from: "yahoo" | "h2h"; h2h_rank: number; allplay_rank: number;
  record: Rec; allplay: Rec; luck: number;
}
export interface AllTimeRow {
  key: string; label: string; seasons: AllTimeSeason[];
  record: Rec; pct: number; allplay: Rec; allplay_pct: number; luck: number; best: number; firsts: number;
}
export interface AllTime { by: "manager" | "name"; seasons: { league_id: string; season: number | null; label: string; n: number }[]; rows: AllTimeRow[] }

/** One row per manager across seasons (per team name when some season has no manager names). */
export function allTime(summaries: SeasonSummary[]): AllTime {
  const ok = summaries.filter((r) => r.available).sort((a, b) => (b.season ?? 0) - (a.season ?? 0));
  const by: AllTime["by"] = ok.length && ok.every((r) => r.teams.every((t) => t.manager)) ? "manager" : "name";
  const rows = new Map<string, AllTimeRow>();
  for (const r of ok) {
    for (const t of r.teams) {
      const s = r.rows[t.key];
      if (!s) continue;
      const label = by === "manager" ? t.manager : t.name;
      const key = label.trim().toLocaleLowerCase("tr");
      if (!rows.has(key)) rows.set(key, { key, label, seasons: [], record: [0, 0, 0], pct: 0, allplay: [0, 0, 0], allplay_pct: 0, luck: 0, best: Infinity, firsts: 0 });
      const row = rows.get(key)!;
      const place = s.yahoo_rank ?? s.h2h_rank;
      row.seasons.push({
        league_id: r.league_id, season: r.season, label: r.label, team: t.key, name: t.name, logo: t.logo,
        place, place_from: s.yahoo_rank != null ? "yahoo" : "h2h", h2h_rank: s.h2h_rank, allplay_rank: s.allplay_rank,
        record: s.record, allplay: s.allplay, luck: s.luck,
      });
      addRec(row.record, s.record);
      addRec(row.allplay, s.allplay);
      row.luck += s.luck;
      row.best = Math.min(row.best, place);
      if (place === 1) row.firsts += 1;
    }
  }
  const out = [...rows.values()];
  for (const r of out) { r.pct = recPct(r.record); r.allplay_pct = recPct(r.allplay); }
  out.sort((a, b) => b.allplay_pct - a.allplay_pct || b.pct - a.pct);
  return { by, seasons: ok.map((r) => ({ league_id: r.league_id, season: r.season, label: r.label, n: r.n })), rows: out };
}
