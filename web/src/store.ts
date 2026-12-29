// League-wide data loaded once at startup, plus a registry of every player any
// response has mentioned. Components read it while rendering; it is not reactive
// (responses register their players before the state that renders them is set).
import { LocalApi } from "./engine/api";
import { applyManagerFixes, LeagueData, seasonLabel, type ManagerFixes, type RawStore } from "./engine/data";
import { allTime, playoffHistory, seasonSummary, type AllTime, type HistoryIndex, type HistoryIndexEntry, type PlayoffHistory, type SeasonSummary } from "./engine/history";
import type { Category, League, Player, Players } from "./types";

/** A season the app can show. key "" = the running season (data/league.json). */
export interface SeasonOption { key: string; label: string; archived: boolean; league_id: string }

export const store = {
  league: null as unknown as League,
  rosters: {} as Record<string, string[]>,
  players: {} as Players,
  teamName: {} as Record<string, string>,
  teamLogo: {} as Record<string, string | null | undefined>,
  /** the season on screen */
  season: { key: "", label: "Güncel sezon", archived: false, league_id: "" } as SeasonOption,
  /** every season that can be shown: the running one, then old seasons (newest first) */
  seasons: [] as SeasonOption[],
  /** old seasons read with the extension (data/history/index.json) */
  history: [] as HistoryIndexEntry[],
};

export function registerPlayers(more?: Players | Player[] | null) {
  if (!more) return;
  for (const p of Array.isArray(more) ? more : Object.values(more)) {
    if (p?.key) store.players[p.key] = { ...store.players[p.key], ...p };
  }
}

let local: LocalApi | null = null;
let dataUrl = "/data";
const SEASON_PARAM = "sezon";
const MY_TEAM_KEY = "takas.myTeam", MY_MANAGER_KEY = "takas.myManager";
const remembered = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const norm = (s: string | undefined) => (s ?? "").trim().toLocaleLowerCase("tr");

/** Load the season on screen (the running one, or ?sezon=2025 for an old one) and set up
 *  in-browser calculation. Switching seasons reloads the page, so every tab starts fresh. */
export async function loadLeague(url = "/data"): Promise<void> {
  dataUrl = url;
  const [hist] = await Promise.all([loadHistoryIndex().catch(() => ({ seasons: [] as HistoryIndexEntry[] })), loadPhotos()]);
  store.history = hist.seasons;
  const want = new URLSearchParams(location.search).get(SEASON_PARAM);
  const entry = want ? store.history.find((e) => String(e.season) === want || e.league_id === want) : undefined;
  const r = await fetch(entry ? `${dataUrl}/history/${entry.file}` : `${dataUrl}/league.json`, { cache: "no-cache" });
  if (r.status === 404 && !entry) throw new Error("NO_DATA");
  if (!r.ok) throw new Error(`Lig verisi yüklenemedi (${r.status}).`);
  const data = new LeagueData(fixed((await r.json()) as RawStore), dataUrl, { archived: !!entry });
  local = new LocalApi(data);
  const d = local.league();

  const option = (e: HistoryIndexEntry): SeasonOption => ({ key: String(e.season ?? e.league_id), label: seasonLabel(e.season), archived: true, league_id: e.league_id });
  const current: SeasonOption = { key: "", label: "Güncel sezon", archived: false, league_id: entry ? "" : data.base.league_id };
  store.seasons = [current, ...store.history.filter((e) => e.league_id !== current.league_id).map(option)];
  store.season = entry ? option(entry) : current;

  // "my team" is the viewer's choice, remembered per season in this browser. An old season
  // defaults to the team of the same manager; else the team of whoever read that season.
  const saved = remembered(myTeamKey());
  if (saved && d.league.teams.some((t) => t.key === saved)) d.league.my_team = saved;
  else if (entry) {
    const mine = norm(remembered(MY_MANAGER_KEY) ?? "");
    const same = mine ? d.league.teams.find((t) => norm(t.manager) === mine) : undefined;
    if (same) d.league.my_team = same.key;
  }
  if (!entry) {
    const m = d.league.teams.find((t) => t.key === d.league.my_team)?.manager;
    if (m) remember(MY_MANAGER_KEY, m);
  }
  store.league = d.league; store.rosters = d.rosters; store.players = d.players;
  store.teamName = Object.fromEntries(d.league.teams.map((t) => [t.key, t.name]));
  store.teamLogo = Object.fromEntries(d.league.teams.map((t) => [t.key, t.logo]));
}

const myTeamKey = () => (store.season.archived ? `${MY_TEAM_KEY}.${store.season.league_id}` : MY_TEAM_KEY);

export function setMyTeam(team: string) {
  remember(myTeamKey(), team);
  location.reload();          // every tab picks its defaults from "my team" when it starts
}

/** Show another season ("" = the running one): same page and tab, other data. */
export function setSeason(key: string) {
  const u = new URL(location.href);
  if (key) u.searchParams.set(SEASON_PARAM, key); else u.searchParams.delete(SEASON_PARAM);
  location.href = u.toString();
}

// ---------------------------------------------------------------- old seasons side by side
// ---------------------------------------------------------------- players' pictures
/** data/players/index.json: player id -> "file?v=" (every season's players; written by the sync). */
let photos: Record<string, string> = {};
async function loadPhotos() {
  try {
    const r = await fetch(`${dataUrl}/players/index.json`, { cache: "no-cache" });
    photos = r.ok ? ((await r.json()) as Record<string, string>) : {};
  } catch {
    photos = {};                   // none downloaded yet, or a host's HTML "not found" page
  }
}
/** The address of a file in the data folder ("music/index.json"). */
export const dataFile = (path: string) => `${dataUrl}/${path}`;
/** A player's picture, or null when there is none. */
export const photoUrl = (player: string | null | undefined): string | null => (player && photos[player] ? `${dataUrl}/players/${photos[player]}` : null);

/** Managers Yahoo hid, named by hand (data/history/managers.json: {"seasons": {league id: {team id: name}}}). */
let managerFixes: ManagerFixes = {};
async function loadManagerFixes(): Promise<ManagerFixes> {
  try {
    const r = await fetch(`${dataUrl}/history/managers.json`, { cache: "no-cache" });
    return r.ok ? ((await r.json()) as { seasons?: ManagerFixes }).seasons ?? {} : {};
  } catch {
    return {};                     // none written, or a host's HTML "not found" page
  }
}
function fixed(raw: RawStore): RawStore {
  if (raw.base) raw.base.teams = applyManagerFixes(raw.base.league_id, raw.base.teams, managerFixes);
  return raw;
}

/** The list of old seasons; empty when none has been read. */
async function loadHistoryIndex(): Promise<HistoryIndex> {
  managerFixes = await loadManagerFixes();
  const r = await fetch(`${dataUrl}/history/index.json`, { cache: "no-cache" });
  if (!r.ok) return { seasons: [] };
  try {
    const idx = (await r.json()) as HistoryIndex;
    return { seasons: (idx.seasons ?? []).map((e) => ({ ...e, teams: applyManagerFixes(e.league_id, e.teams ?? [], managerFixes) })) };
  } catch {
    return { seasons: [] };        // a host's HTML "not found" page served with status 200
  }
}

/** An old season's whole file (not kept: callers keep what they compute from it). */
export async function fetchSeason(e: HistoryIndexEntry): Promise<LeagueData> {
  const r = await fetch(`${dataUrl}/history/${e.file}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`Sezon dosyası yüklenemedi (${r.status}).`);
  return new LeagueData(fixed((await r.json()) as RawStore), dataUrl, { archived: true });
}

/** The season on screen, as the in-browser engine reads it. */
export function seasonData(): LeagueData {
  if (!local) throw new Error("Lig verisi yüklenmedi.");
  return local.data;
}

const summaries = new Map<string, Promise<SeasonSummary>>();
function loadSummary(e: HistoryIndexEntry): Promise<SeasonSummary> {
  let p = summaries.get(e.league_id);
  if (!p) {
    p = fetchSeason(e).then(seasonSummary);
    summaries.set(e.league_id, p);
    p.catch(() => summaries.delete(e.league_id));
  }
  return p;
}

/** Every old season side by side (loads each season's file once). */
export async function loadAllTime(): Promise<AllTime> {
  return allTime(await Promise.all(store.history.map(loadSummary)));
}

/** Every old season's playoffs (same files as "Tüm sezonlar"). */
export async function loadPlayoffHistory(): Promise<PlayoffHistory> {
  return playoffHistory(await Promise.all(store.history.map(loadSummary)));
}

/** Ask the in-browser engine. Same paths and answers as the former HTTP API. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  if (!local) throw new Error("Lig verisi yüklenmedi.");
  return local.call(path, body) as T;
}

// ---------------------------------------------------------------- formatting
export const FPTS: Category = { key: "FPTS", label: "FPTS", higher: true };
export const cats = (): Category[] => (store.league.scoring === "points" ? [FPTS] : store.league.categories);
export const catByKey = (k: string) => store.league.categories.find((c) => c.key === k);

export function fmt(key: string, v: number | null | undefined, mode: "pg" | "total" = "pg"): string {
  if (v === null || v === undefined) return "–";
  if (catByKey(key)?.ratio) return v.toFixed(3).replace(/^0\./, ".");
  if (mode === "total") return Number.isInteger(v) ? String(v) : v.toFixed(1);
  return v.toFixed(1);
}
export const signed = (v: number, d = 2) => (v > 0 ? "+" : "") + v.toFixed(d);
export const cls = (v: number) => (v > 0.0001 ? "pos" : v < -0.0001 ? "neg" : "");
export const pname = (k: string) => store.players[k]?.name || k;
export const pct = (x: number) => `%${Math.round(x * 100)}`;
export const RES = { W: "Galibiyet", L: "Mağlubiyet", T: "Beraberlik" } as const;
export const rec = (x: number[]) => `${x[0]}-${x[1]}${x[2] ? "-" + x[2] : ""}`;
export const num = (x: number, d = 0) => x.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });

const at = (d: string) => new Date(d + "T12:00:00");
export const dayLabel = (d: string) => at(d).toLocaleDateString("tr-TR", { weekday: "short", day: "numeric" });
export const dayLong = (d: string) => at(d).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });

export function scoreText(x: { score?: { W: number; L: number; T: number }; a_points?: number; b_points?: number }): string {
  if (x.score) return `${x.score.W}-${x.score.L}${x.score.T ? "-" + x.score.T : ""}`;
  return `${(x.a_points ?? 0).toFixed(1)}–${(x.b_points ?? 0).toFixed(1)}`;
}
