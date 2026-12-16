// Shapes of the JSON the FastAPI backend returns.

export type Res = "W" | "L" | "T";
export type StatLine = Record<string, number>;

export interface Category { key: string; label: string; higher: boolean; ratio?: [string, string] }
export interface Team { key: string; name: string; manager?: string; logo?: string | null }
export interface WeekInfo { week: number; start: string; end: string }

export interface League {
  key: string; name: string; scoring: "categories" | "points";
  categories: Category[]; current_week: number; my_team: string;
  teams: Team[]; weeks: WeekInfo[]; demo: boolean; synced_at?: string | null;
}

export interface Player {
  key: string; name: string; nba_team: string; positions: string[]; status: string; owner?: string | null;
}
export type Players = Record<string, Player>;

export interface LeagueResponse { league: League; rosters: Record<string, string[]>; players: Players }

export interface Score { W: number; L: number; T: number }
export interface CatResult { key: string; a: number | null; b: number | null; result: Res; changed?: boolean }
export interface Matchup {
  categories?: CatResult[]; score?: Score; result: Res; a_points?: number; b_points?: number;
}
export interface Brief { score?: Score; result: Res; a_points?: number; b_points?: number }
/** A week's pairings with their scores (home page): Yahoo's official totals once the week has
 *  them, else the daily box scores so far; score null before any game is played. */
export interface WeekGame { a: string; b: string; score: Score | null; result: Res | null; a_points?: number; b_points?: number; official: boolean }
/** final: the week is over and its official totals are stored for good */
export interface WeekMatchups { week: number; start: string | null; end: string | null; final: boolean; games: WeekGame[] }

// ---- trade
export interface TradeCat {
  key: string; label: string; higher: boolean;
  a_gives: number | null; b_gives: number | null; a_net: number | null; b_net: number | null;
  better_for_a: Res; better_for_b: Res;
}
export interface TradePlayer { avg: StatLine; z?: Record<string, number>; fpts?: number }
export interface ImpactRow { key: string; label: string; before: number | null; after: number | null; rank_before: number; rank_after: number }
export interface Option { key: string; value: number | null }
export interface Balance {
  team: string; need_drop: number; room: number; drops: string[]; adds: string[];
  drop_options: Option[]; add_options: Option[]; il: string[];
}
export interface TradeResult {
  scoring: "categories" | "points"; categories: TradeCat[]; players: Record<string, TradePlayer>;
  a_gives_value: number; b_gives_value: number; a_net_value: number; b_net_value: number;
  moves: { drops_a: string[]; drops_b: string[]; adds_a: string[]; adds_b: string[] };
  team_impact: Record<string, ImpactRow[]>; teams: { a: string; b: string }; league_size: number;
  balance: { a: Balance; b: Balance; capacity: number; has_free_agents: boolean };
  info: Players;
}
export interface TradeFix { drops_a: string[]; drops_b: string[]; adds_a: string[]; adds_b: string[] }

// ---- what-if
export interface GridCell { slot: string; active: boolean; played: boolean; pts: number | null }
export interface VersusRow { team: string; actual: Brief; hypothetical?: Brief }
export interface WeekData {
  week: number; start: string; end: string; dates: string[];
  team: string; opponent: string; real_opponent: string | null;
  result: Matchup; official: Matchup | null; players: Players;
  usage: Record<string, { team: string; active_games: number; bench_games: number }>;
  grid: Record<string, Record<string, Record<string, GridCell>>>;
  versus: VersusRow[]; active_slots: number;
}
export interface Edit { team: string; type: "swap" | "bench" | "start"; out?: string; into?: string; player?: string; dates?: string[] }
export interface WhatIfResult {
  scoring: "categories" | "points"; actual: Matchup; hypothetical: Matchup; flipped: boolean;
  players: Record<string, { actual: StatLine; hypothetical: StatLine }>;
  warnings: { team: string; date: string; played: number; slots: number }[];
  info: Players; versus: VersusRow[];
}
export interface AllPlay {
  team: string; league: string; scoring: "categories" | "points"; teams: Team[];
  weeks: { week: number; start: string; end: string; complete: boolean; real_opponent: string | null; rows: VersusRow[] }[];
}

// ---- power / standings
export interface PowerTeam {
  team: string; name: string; rank: number; prev_rank: number | null; power: number;
  allplay: [number, number, number]; allplay_pct: number; form_pct: number; roster: number;
  record: [number, number, number]; standing: number; luck: number; beat: number; beat_of: number;
}
export interface Power { available: boolean; weeks: number[]; teams: PowerTeam[]; weights: { allplay: number; form: number; roster: number } }

type Rec = [number, number, number];
export interface StandingsTeam {
  team: string; name: string;
  h2h: { record: Rec; pct: number; rank: number };
  one_win: { record: Rec; pct: number; rank: number };
  roto: { points: number; rank: number; cats: Record<string, { value: number | null; points: number; rank: number }> };
  points: { total: number; rank: number; record: Rec; record_rank: number };
}
export interface Standings {
  available: boolean; teams: StandingsTeam[]; n: number; weeks_done: number[]; last_day: string; point_values: Record<string, number>;
  /** weeks in the season totals (the running one too) */
  weeks_total?: number[];
  /** old seasons: Yahoo's own standings page (its final table) */
  yahoo?: Record<string, { rank: number; record?: Rec }>;
}

/** Everyone against everyone: the row team's record against the column team, had they met every
 *  week (weeks won-lost-tied and categories won-lost-tied). */
export interface VsCell { weeks: Rec; cats: Rec }
export interface AllPlayRow { team: string; name: string; cats: Rec; weeks: Rec; pct: number; week_pct: number; rank: number }
export interface Versus {
  available: boolean; weeks: number[]; teams: AllPlayRow[];
  vs: Record<string, Record<string, VsCell>>;
  /** per week: row team's category score against the column team */
  byWeek: Record<number, Record<string, Record<string, Score>>>;
}

// ---- draft / transfers
export interface DraftPick {
  round: number; pick: number; overall: number; team: string | null; team_name: string; player: Player;
  known: boolean; gp: number; z: number | null; value: number; rank: number | null; expected: number; surplus: number; kept: boolean;
}
export interface DraftTeam { team: string | null; name: string; total: number; surplus: number; picks: number; kept: number; best: DraftPick | null; worst: DraftPick | null }
export interface DraftReport { available: boolean; has_pool: boolean; teams: DraftTeam[]; picks: DraftPick[] }

export interface Stint { games: number; active_games: number; value: number; first: string | null; last: string | null; ongoing: boolean }
export interface Pickup extends Stint { date: string; team: string; team_name: string; player: Player; per_game: number | null }
export interface MovesReport {
  available: boolean; count: number; first: string; last: string; pickups: Pickup[];
  teams: { team: string; name: string; adds: number; value: number; best: Pickup | null }[];
  trades: { date: string; sides: { team: string; name: string; value: number; players: (Stint & { player: Player })[] }[] }[];
}

// ---- matchup luck
export interface LuckRow { team: string; name: string; result: Res; beaten: number; of: number; luck: number }
export interface LuckReport {
  available: boolean; weeks: number[]; byWeek: Record<number, LuckRow[]>;
  season: { team: string; name: string; wins: number; losses: number; ties: number; luck: number }[];
}

// ---- injuries
export interface InjuryCell { il: number; missed: number; lost: number }
export interface InjuryReport {
  available: boolean; days_covered: number; first_day: string | null; last_day: string | null; weeks: number[];
  teams: { team: string; name: string; il: number; missed: number; lost: number; byWeek: Record<number, InjuryCell> }[];
  players: { key: string; name: string; nba_team: string; positions: string[]; team: string | null; team_name: string | null; il: number; missed: number; lost: number; status: string; byWeek: Record<number, InjuryCell> }[];
}

// ---- playoffs
/** winners: the championship bracket; place: playoff teams playing for 3rd, 5th...;
 *  consolation: teams that missed the playoffs */
export type PlayoffKind = "winners" | "place" | "consolation";
export interface PlayoffGame {
  id: string; round: number; weeks: number[];
  /** a: the better seed */
  a: string; b: string;
  /** a's category score against b; null when the week has no totals */
  score: Score | null; categories: CatResult[] | null;
  /** the team that went on (or took the better place); null while the round is running */
  winner: string | null;
  done: boolean;
  /** tied on categories: the better seed is taken to go on (Yahoo's tie-breaker is not read) */
  tie: boolean;
  kind: PlayoffKind;
  /** the places this game is played for: [1, 2] for the final, [1, 6] for a 6-team first round */
  places: [number, number];
  label: string;
}
export interface PlayoffTeam {
  team: string; name: string; seed: number; record: [number, number, number];
  playoff: boolean; bye: boolean;
  /** final place; null while open (then `places` is the range still possible) */
  place: number | null; places: [number, number];
  /** place not settled by a game: the regular-season order decides it */
  by_seed: boolean;
  games: [number, number, number]; cats: [number, number, number];
  /** category wins ahead of (+) or behind (−) the playoff line in the regular season */
  line_gap: number | null;
}
export interface PlayoffRound { round: number; weeks: number[]; start: string | null; end: string | null; label: string; started: boolean; done: boolean }
/** The championship bracket as a tree, latest round at the root. A leaf is a first-round game or a bye. */
export interface BracketNode { round: number; game?: string; bye?: string; children: BracketNode[] }
export interface PlayoffReport {
  available: boolean;
  status: "upcoming" | "running" | "done";
  rounds: PlayoffRound[];
  /** playoff teams (null: not known yet) and first-round byes */
  size: number | null; size_from: "settings" | "games" | null; byes: number;
  teams: PlayoffTeam[]; games: PlayoffGame[]; bracket: BracketNode[];
  champion: string | null; runner_up: string | null; third: string | null;
  /** regular-season weeks in all and finished */
  regular: { weeks: number; done: number };
}

// ---- category leaders
export interface LeaderRow {
  rank: number; key: string; owner: string | null; gp: number;
  /** per game; ratio categories: the share (with made / attempted per game) */
  value: number; made?: number; att?: number;
}
export interface LeaderCat {
  key: string; label: string; higher: boolean; ratio: boolean;
  /** who counts for this category, in words */
  rule: string; eligible: number; rows: LeaderRow[];
  /** fantasy teams in front over the season (season totals, as in rotisserie) */
  teams: { team: string; value: number | null; rank: number }[];
}
export interface LeadersReport {
  available: boolean;
  period: "season" | "last30" | "last14" | "last7"; periods: LeadersReport["period"][];
  /** all: the league's player list (free agents too, season only); rostered: players on a roster */
  scope: "all" | "rostered";
  min_gp: number; max_gp: number; pool: number;
  cats: LeaderCat[]; info: Players;
  /** finished weeks behind the team leaders */
  team_weeks: number;
  /** the fantasy teams category by category (season-long); null for a points league */
  managers: ManagerLeaders | null;
}
export interface ManagerLeaders {
  /** finished weeks behind the records and best weeks; total_weeks: weeks in the season totals */
  weeks: number; total_weeks: number;
  /** best average place first */
  teams: { team: string; firsts: number; avg_rank: number;
    cats: Record<string, { value: number | null; rank: number; rec: [number, number, number] }> }[];
  /** each category's best single week (TO: the fewest) */
  best_weeks: { key: string; team: string; week: number; value: number }[];
}

// ---- profiles (popup when a player or team name is clicked)
export interface Ranked { rank: number; of: number }
export interface GameRef { date: string; team: string; line: StatLine; value: number; active: boolean }
export interface PlayerProfile {
  key: string; name: string; nba_team: string; positions: string[]; status: string; owner: string | null;
  gp: number; z: number | null; z_rank: Ranked | null; value: number | null; value_rank: Ranked | null; min_gp: number;
  cats: { key: string; label: string; value: number | null; z: number; rank: number | null; of: number }[];
  periods: { period: "last30" | "last14" | "last7"; gp: number; z: number }[];
  prev: { season: string; gp: number; z: number } | null;
  fantasy: { teams: string[]; days: number; games: number; active_games: number; active_value: number; bench_games: number; bench_pts: number; best: GameRef | null };
  draft: { round: number; overall: number; team: string | null; team_name: string; surplus: number | null } | null;
  moves: { date: string; team: string; action: "add" | "drop" | "trade"; source: string }[];
  injury: { il: number; missed: number; lost: number } | null;
}
export interface WeekRef { week: number; opponent: string | null; result: Res | null; score: Score | null; beaten: number; of: number }
export interface PlayerRef { key: string; name: string }
export interface PositionPoint { week: number; rank: number; record: [number, number, number]; result: Res | null; score: Score | null; opponent: string | null }
export interface TeamProfile {
  team: string; name: string; teams: number;
  /** place in the real standings after each completed week */
  history: PositionPoint[];
  power: { rank: number; power: number; allplay_pct: number; form_pct: number; beat: number; beat_of: number } | null;
  standings: { h2h_rank: number; record: [number, number, number]; one_win_rank: number; roto_rank: number; points_rank: number;
               cats: { key: string; label: string; rank: number; value: number | null }[] } | null;
  luck: { luck: number; rank: number } | null;
  weeks: WeekRef[]; streak: { result: Res; n: number } | null;
  best_week: WeekRef | null; worst_week: WeekRef | null; biggest_win: WeekRef | null; closest_loss: WeekRef | null;
  usage: { players: number; bench_games: number; bench_pts: number; top: (PlayerRef & { games: number; value: number })[]; bench_top: (PlayerRef & { games: number; pts: number }) | null };
  roster_best: (PlayerRef & { z: number }) | null;
  draft: { rank: number; total: number; surplus: number; kept: number; picks: number;
           best: (PlayerRef & { overall: number; surplus: number }) | null; worst: (PlayerRef & { overall: number; surplus: number }) | null } | null;
  moves: { rank: number; adds: number; value: number; trades: number; best: (PlayerRef & { date: string; value: number }) | null } | null;
  injuries: { rank: number; il: number; missed: number; lost: number; top: (PlayerRef & { missed: number }) | null } | null;
}
