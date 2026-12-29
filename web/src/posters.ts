// What goes on each tab's poster. Each function turns a report into a PosterSpec and draws it.
import { bracketColumns } from "./engine/playoffs";
import { drawPoster, TONE, type Cell, type PBracketBox, type PBracketColumn, type PCell, type PosterSpec, type PSection, type PTile } from "./poster";
import { gameScore, tableOrder, weekState, type HomeData } from "./homeData";
import { loadLogos, loadLogoUrls, loadPhotos, type Logos } from "./share";
import { catByKey, dayLong, fmt, num, pct, photoUrl, pname, rec, RES, scoreText, signed, store } from "./store";
import type {
  Category, DraftPick, DraftReport, Edit, InjuryReport, LeadersReport, ManagerLeaders, MovesReport, PlayerProfile, PlayoffGame, PlayoffReport, Power, Standings, StandingsTeam, TeamProfile, Versus, WeekData, WhatIfResult,
} from "./types";
import { playerFacts, playerSub, PROFILE_NOTE, teamFacts, teamSub, type Fact, type FactSection } from "./profileFacts";
import { recPct, type AllTime, type PlayoffHistory, type PlayoffWho } from "./engine/history";
import type { WFinish, WPeer, WRank, WTrade, WrappedReport } from "./engine/wrapped";
import { type FixtureReport, type FixtureRow, type RankMode } from "./engine/fixture";
import type { NoMovesReport, NoMovesWeek } from "./engine/nomoves";
import * as wt from "./wrapped/text";

/** Draws a poster after loading the pictures of the players in it (cells with `photo`, a "ph:" header). */
async function draw(spec: PosterSpec, logos: Logos = {}): Promise<HTMLCanvasElement> {
  const keys = (spec.sections ?? []).flatMap((sec) => sec.rows.flat())
    .flatMap((c) => (c && typeof c === "object" && c.photo ? [c.photo] : []));
  if (spec.logo?.startsWith("ph:")) keys.push(spec.logo.slice(3));
  return drawPoster(spec, { ...logos, ...(await loadPhotos(keys)) });
}
const allLogos = () => loadLogos(store.league.teams.map((t) => t.key));
const tone = (v: number, eps = 0.0001) => (v > eps ? TONE.good : v < -eps ? TONE.bad : undefined);
const val = (v: number, d = 1): PCell => ({ text: signed(v, d), color: tone(v), bold: true });
const team = (key: string | null | undefined, name?: string): Cell => (key ? { team: key, text: name ?? store.teamName[key] } : name ?? "–");
const player = (k: string, name?: string): PCell => {
  const p = store.players[k];
  return { text: name ?? p?.name ?? k, bold: true, photo: k, sub: p ? [p.nba_team, (p.positions || []).join(",")].filter(Boolean).join(" - ") : undefined };
};
const short = (name: string) => (name.length > 11 ? name.slice(0, 10).trimEnd() + "…" : name);
const trend = (d: number): PCell => (d > 0 ? { text: `▲${d}`, color: TONE.good, bold: true } : d < 0 ? { text: `▼${-d}`, color: TONE.bad, bold: true } : { text: "·", color: TONE.muted });

// ---------------------------------------------------------------- power rankings
export async function powerPoster(r: Power) {
  const w = r.weights;
  return draw({
    title: "Güç Sıralaması", width: 1280,
    subtitle: `${r.weeks.length} tamamlanmış hafta · %${w.allplay * 100} herkese karşı + %${w.form * 100} form + %${w.roster * 100} kadro gücü`,
    sections: [{
      columns: [
        { label: "#", w: 0.6, align: "c" }, { label: "", w: 0.6, align: "c" }, { label: "Takım", w: 3.4, align: "l" },
        { label: "Güç", w: 1.1 }, { label: "Herkese karşı", w: 1.9 }, { label: "Form", w: 0.9 }, { label: "Kadro gücü", w: 1.3 },
        { label: "Gerçek rekor", w: 1.7 }, { label: "Şans", w: 0.9 }, { label: "Yeneceği rakip", w: 1.5 },
      ],
      rows: r.teams.map((t) => [
        { pill: true, text: String(t.rank) },
        t.prev_rank == null ? { text: "·", color: TONE.muted } : trend(t.prev_rank - t.rank),
        team(t.team),
        { text: t.power.toFixed(1), bold: true, bar: t.power },
        { text: rec(t.allplay), sub: pct(t.allplay_pct) },
        pct(t.form_pct),
        { text: signed(t.roster, 1) },
        { text: rec(t.record), sub: `${t.standing}. sırada` },
        { text: `${t.luck > 0 ? "+" : ""}${Math.round(t.luck * 100)}`, color: tone(t.luck, 0.03), bold: true },
        `${t.beat}/${t.beat_of}`,
      ]),
    }],
    footer: "Herkese karşı: her hafta tüm ligle oynansa kazanılacak kategori oranı · Şans: gerçek oran eksi herkese karşı oran",
  }, await allLogos());
}

// ---------------------------------------------------------------- standings in four formats
export async function standingsPoster(r: Standings, order: StandingsTeam[], versus?: Versus | null) {
  const cats = store.league.categories;
  const delta = (rank: number, base: number) => {
    const d = base - rank;
    return d > 0 ? { sub: `▲${d} gerçeğe göre`, subColor: TONE.good } : d < 0 ? { sub: `▼${-d} gerçeğe göre`, subColor: TONE.bad } : { sub: "aynı sıra" };
  };
  const shade = (p: number) => `rgba(0, 99, 235, ${(0.05 + (0.3 * (p - 1)) / Math.max(1, r.n - 1)).toFixed(3)})`;
  const main: PSection = {
    heading: "Dört formatta sıralama",
    columns: [{ label: "Takım", w: 3.2, align: "l" }, ...(r.yahoo ? [{ label: "Yahoo sırası", w: 1.2 }] : []),
      { label: "H2H Kategori (gerçek)", w: 2 }, { label: "H2H Tek Galibiyet", w: 2 }, { label: "Rotisserie", w: 2 }, { label: "Puan ligi", w: 2 }],
    rows: order.map((t) => [
      team(t.team),
      ...(r.yahoo ? [{ text: r.yahoo[t.team] ? `${r.yahoo[t.team].rank}.` : "–", bold: true, sub: "playoff dahil" }] : []),
      { text: `${t.h2h.rank}.   ${rec(t.h2h.record)}`, bold: true, sub: "ligin formatı" },
      { text: `${t.one_win.rank}.   ${rec(t.one_win.record)}`, bold: true, ...delta(t.one_win.rank, t.h2h.rank) },
      { text: `${t.roto.rank}.   ${num(t.roto.points, 1)} p`, bold: true, ...delta(t.roto.rank, t.h2h.rank) },
      { text: `${t.points.rank}.   ${num(t.points.total)}`, bold: true, ...delta(t.points.rank, t.h2h.rank) },
    ]),
  };
  const roto: PSection = {
    heading: "Rotisserie ayrıntısı",
    note: `Büyük sayı: kategoriden alınan puan (${r.n} = ligin en iyisi). Küçük sayı: sezon toplamı.`,
    columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 3.2, align: "l" },
      ...cats.map((c) => ({ label: c.label, w: 1, align: "c" as const })), { label: "Toplam", w: 1.1 }],
    rows: [...r.teams].sort((a, b) => a.roto.rank - b.roto.rank).map((t) => [
      { pill: true, text: String(t.roto.rank) }, team(t.team),
      ...cats.map((c): Cell => {
        const x = t.roto.cats[c.key];
        return { text: num(x.points, x.points % 1 ? 1 : 0), bold: true, sub: fmt(c.key, x.value, "total"), bg: shade(x.points) };
      }),
      { text: num(t.roto.points, 1), bold: true },
    ]),
  };
  return draw({
    title: "Puan Durumu", width: 1280,
    subtitle: "Aynı sezon, başka lig formatlarında nasıl görünürdü?",
    sections: [main, ...(versus?.available ? [versusSection(versus)] : []), roto],
    footer: `Rekorlar tamamlanmış ${r.weeks_done.length} haftadan · sezon toplamları ${dayLong(r.last_day)} gününe kadar`,
  }, await allLogos());
}

// ---------------------------------------------------------------- draft
export async function draftPoster(r: DraftReport, teamFilter: string) {
  const pickRow = (p: DraftPick): Cell[] => [
    { text: `#${p.overall}`, sub: `${p.round}. tur`, bold: true }, player(p.player.key, p.player.name), team(p.team, p.team_name),
    String(p.gp || 0), p.known ? val(p.value) : { text: "veri yok", color: TONE.muted }, p.rank ? `${p.rank}.` : "–", val(p.surplus),
  ];
  const pickCols = [{ label: "Seçim", w: 1, align: "l" as const }, { label: "Oyuncu", w: 3, align: "l" as const }, { label: "Seçen", w: 3, align: "l" as const },
    { label: "Maç", w: 0.8 }, { label: "Değer", w: 1.1 }, { label: "Değer sırası", w: 1.3 }, { label: "Beklenene göre", w: 1.5 }];
  const brief = (p: DraftPick | null): Cell => (p ? { text: p.player.name, sub: `#${p.overall} · ${signed(p.surplus, 1)}` } : "–");
  const sections: PSection[] = [{
    heading: "En iyi draft",
    columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 3.2, align: "l" }, { label: "Toplam değer", w: 1.5 }, { label: "Beklenene göre", w: 1.6 },
      { label: "Hâlâ kadroda", w: 1.4 }, { label: "En iyi seçim", w: 2.4, align: "l" }, { label: "En kötü seçim", w: 2.4, align: "l" }],
    rows: r.teams.map((t, i) => [{ pill: true, text: String(i + 1) }, team(t.team, t.name), val(t.total), val(t.surplus), `${t.kept}/${t.picks}`, brief(t.best), brief(t.worst)]),
  }];
  const mine = teamFilter ? r.picks.filter((p) => (p.team || p.team_name) === teamFilter) : [];
  if (mine.length) {
    sections.push({ heading: `${mine[0].team_name}: seçimler`, columns: pickCols, rows: mine.map(pickRow) });
  } else {
    const played = r.picks.filter((p) => p.gp > 0);
    sections.push({ heading: "En isabetli 8 seçim", columns: pickCols, rows: [...played].sort((a, b) => b.surplus - a.surplus).slice(0, 8).map(pickRow) });
    sections.push({ heading: "En çok hayal kırıklığı yaratan 8 seçim", columns: pickCols, rows: [...r.picks].sort((a, b) => a.surplus - b.surplus).slice(0, 8).map(pickRow) });
  }
  return draw({
    title: "Draft Karnesi", width: 1280,
    subtitle: "Her seçimin bugüne kadarki değeri: kim iyi draft yaptı?",
    sections,
    footer: "Değer: maç başı z-skor eksi yedek seviyesi, çarpı maç · beklenene göre: o draft sırasının ortalamasına göre fark",
  }, await allLogos());
}

// ---------------------------------------------------------------- transfers
export async function movesPoster(r: MovesReport) {
  const sections: PSection[] = [{
    heading: "Takımların serbest oyuncu hamleleri",
    columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 3.4, align: "l" }, { label: "Ekleme", w: 1 }, { label: "Toplam değer", w: 1.5 }, { label: "En iyi ekleme", w: 3, align: "l" }],
    rows: r.teams.map((t, i) => [{ pill: true, text: String(i + 1) }, team(t.team, t.name), String(t.adds), val(t.value),
      t.best ? { text: t.best.player.name, sub: `${dayLong(t.best.date)} · ${signed(t.best.value, 1)}` } : "–"]),
  }, {
    heading: "En iyi 10 ekleme",
    columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Oyuncu", w: 3, align: "l" }, { label: "Ekleyen", w: 3, align: "l" }, { label: "Tarih", w: 1.1 },
      { label: "Aktif maç", w: 1.1 }, { label: "Değer", w: 1.1 }, { label: "Durum", w: 1.6 }],
    rows: r.pickups.slice(0, 10).map((x, i) => [{ pill: true, text: String(i + 1) }, player(x.player.key, x.player.name), team(x.team, x.team_name), dayLong(x.date),
      String(x.active_games), val(x.value), x.ongoing ? "kadroda" : { text: x.last ? `${dayLong(x.last)}'e kadar` : "hiç oynamadı", color: TONE.muted }]),
  }];
  if (r.trades.length) {
    sections.push({
      heading: "Takaslar",
      columns: [{ label: "Tarih", w: 1, align: "l" }, { label: "Taraf 1", w: 3.2, align: "l" }, { label: "Değer", w: 1 }, { label: "Taraf 2", w: 3.2, align: "l" }, { label: "Değer", w: 1 }, { label: "Önde", w: 2.2, align: "l" }],
      rows: r.trades.map((t) => {
        const [a, b] = t.sides;
        const side = (s: (typeof t.sides)[number] | undefined): Cell[] => s
          ? [{ team: s.team, text: s.name, sub: "aldı: " + s.players.map((x) => x.player.name).join(", ") }, val(s.value)] : ["–", "–"];
        const diff = a && b ? a.value - b.value : 0;
        return [dayLong(t.date), ...side(a), ...side(b), a && b && Math.abs(diff) > 0.05 ? { text: a.name, sub: signed(diff, 1) + " fark" } : "başa baş"];
      }),
    });
  }
  return draw({
    title: "Transfer Karnesi", width: 1280,
    subtitle: `${r.count} işlem · ${dayLong(r.first)} – ${dayLong(r.last)}`,
    sections,
    footer: "Değer: oyuncunun o takımda aktif kadroda oynadığı maçlarda, yedek seviyesinin üstünde ürettiği katkı",
  }, await allLogos());
}

// ---------------------------------------------------------------- what-if scenario
export async function scenarioPoster(wk: WeekData, r: WhatIfResult, edits: Edit[]) {
  const T = store.teamName[wk.team], O = store.teamName[wk.opponent];
  const a = r.actual, h = r.hypothetical;
  const real = wk.opponent === wk.real_opponent;
  const text = (s: Edit) => `${store.teamName[s.team]}: ` + (s.type === "swap"
    ? `${pname(s.out!)} yerine ${pname(s.into!)}`
    : `${pname(s.player!)} ${dayLong(s.dates![0])} günü ${s.type === "bench" ? "oynatılmasaydı" : "oynatılsaydı"}`);
  const tag = (res: string): PCell => ({ text: res === "W" ? "K" : res === "L" ? "M" : "B", bold: true, color: res === "W" ? TONE.good : res === "L" ? TONE.bad : TONE.muted });
  const sections: PSection[] = [];
  if (a.categories && h.categories) {
    sections.push({
      // long team names would shrink the column headers to nothing: shorten them
      columns: [{ label: "Kategori", w: 1.4, align: "l" }, { label: `${short(T)} gerçek`, w: 1.6 }, { label: `${short(T)} senaryo`, w: 1.6 },
        { label: `${short(O)} gerçek`, w: 1.6 }, { label: `${short(O)} senaryo`, w: 1.6 }, { label: "Gerçek", w: 0.9, align: "c" }, { label: "Senaryo", w: 0.9, align: "c" }],
      rows: h.categories.map((c, i) => {
        const c0 = a.categories![i];
        return [{ text: catByKey(c.key)?.label ?? c.key, bold: true }, { text: fmt(c.key, c0.a, "total"), color: TONE.muted },
          { text: fmt(c.key, c.a, "total"), bold: c.result === "W" }, { text: fmt(c.key, c0.b, "total"), color: TONE.muted },
          { text: fmt(c.key, c.b, "total"), bold: c.result === "L" }, tag(c0.result), tag(c.result)];
      }),
      rowBg: h.categories.map((c) => (c.changed ? TONE.flip : undefined)),
      note: `K = ${T} kazanır, M = kaybeder, B = berabere · sarı satır: sonucu değişen kategori`,
    });
  }
  return draw({
    title: "Ya Olsaydı?",
    subtitle: `${wk.week}. hafta · ${T} – ${O}${real ? "" : " (gerçekte oynanmadı)"}`,
    tiles: [
      { k: real ? "Gerçek sonuç" : "Gerçek dizilişle", v: `${scoreText(a)}  ${RES[a.result]}`, tone: "plain" },
      { k: "Senaryoda", v: `${scoreText(h)}  ${RES[h.result]}`, s: r.flipped ? "Sonuç değişirdi" : "Sonuç değişmezdi",
        tone: h.result === "W" ? "good" : h.result === "L" ? "bad" : "plain" },
    ],
    bullets: { heading: "Senaryo", items: edits.map(text) },
    sections,
    footer: "Geçmiş haftanın gerçek kutu skorlarıyla yeniden hesaplandı",
  }, await loadLogos([wk.team, wk.opponent]));
}

// ---------------------------------------------------------------- injuries
export async function injuriesPoster(r: InjuryReport) {
  const old = store.season.archived;
  const top = r.teams[0];
  const byMissed = [...r.players].sort((a, b) => b.missed - a.missed || b.il - a.il).slice(0, 12);
  const worst = byMissed[0];
  const totalMissed = r.teams.reduce((a, t) => a + t.missed, 0);
  // lost value: a positive number is a loss, so it is red (the reverse of the usual good/bad colouring)
  const lostCell = (v: number): PCell => ({ text: signed(v, 1), bold: true, color: v > 0.05 ? TONE.bad : v < -0.05 ? TONE.good : undefined });
  const status = (s: string): Cell => (s ? { text: s, color: TONE.bad, bold: true } : { text: "sağlıklı", color: TONE.muted });
  const numCol = { label: "#", w: 0.6, align: "c" as const };
  return draw({
    title: "Sakatlıklar", width: 1280,
    subtitle: `${r.days_covered} gün · kaçırılan maçlar ve kaybedilen üretim`,
    tiles: [
      { k: "En çok kayıp yaşayan", v: top?.name ?? "–", s: top ? `${signed(top.lost, 1)} değer · ${top.missed} maç` : "", tone: "bad" },
      { k: "En çok maç kaçıran", v: worst?.name ?? "–", s: worst ? `${worst.missed} maç · ${signed(worst.lost, 1)} değer` : "", tone: "plain" },
      { k: "Toplam kaçırılan maç", v: String(totalMissed), s: `${r.days_covered} gün`, tone: "plain" },
    ],
    sections: [
      {
        heading: "Takımlar",
        columns: [numCol, { label: "Takım", w: 3.4, align: "l" }, { label: "IL gün", w: 1 }, { label: "Kaçırılan maç", w: 1.3 }, { label: "Kaybedilen değer", w: 1.6 }],
        rows: r.teams.map((t, i) => [{ pill: true, text: String(i + 1) }, team(t.team), String(t.il), String(t.missed), lostCell(t.lost)]),
      },
      {
        heading: "En çok maç kaçıranlar",
        // an old season: today's injury tag says nothing about that season
        columns: [numCol, { label: "Oyuncu", w: 3, align: "l" }, { label: "Takım", w: 3, align: "l" }, { label: "IL gün", w: 1 },
          { label: "Kaçırılan maç", w: 1.3 }, { label: "Kaybedilen değer", w: 1.6 }, ...(old ? [] : [{ label: "Şu an", w: 1.4, align: "l" as const }])],
        rows: byMissed.map((p, i) => [{ pill: true, text: String(i + 1) }, player(p.key, p.name),
          p.team ? team(p.team, p.team_name ?? undefined) : "–", String(p.il || "–"), { text: String(p.missed), bold: true },
          lostCell(p.lost), ...(old ? [] : [status(p.status)])]),
      },
    ],
    footer: "Kaçırılan maç: aktif kadroda olup NBA takımı oynarken kutu skoru olmayan günler · değer: yedek seviyesi üstü, az maçı olanlarda geçen sezon ortalaması",
  }, await allLogos());
}

// ---------------------------------------------------------------- profiles (name popups)
/** The first three facts as tiles, everything else as "fact | value | detail" tables. */
function profileSpec(title: string, subtitle: string, facts: FactSection[], logo: string | null) {
  const TILES = 3;      // wider tiles keep their detail line readable
  const first = facts[0];
  const rest: FactSection[] = first && first.items.length > TILES
    ? [{ ...first, items: first.items.slice(TILES) }, ...facts.slice(1)] : facts.slice(1);
  const ftone = (f: Fact) => (f.tone === "good" ? TONE.good : f.tone === "bad" ? TONE.bad : undefined);
  const sections: PSection[] = [];
  for (const sec of rest) {
    if (sec.chart) {
      sections.push({ heading: sec.title, columns: [], rows: [], note: sec.chart.note,
        chart: { n: sec.chart.n, points: sec.chart.points.map((p) => ({ label: `${p.week}. hf`, rank: p.rank })) } });
    }
    if (sec.items.length) sections.push({
      heading: sec.title,
      columns: [{ label: "Bilgi", w: 2.6, align: "l" }, { label: "Değer", w: 3, align: "l" }, { label: "Ayrıntı", w: 5, align: "l" }],
      rows: sec.items.map((f) => [{ text: f.k, color: TONE.muted, bold: true },
        { text: f.v, bold: true, color: ftone(f), team: f.team, photo: f.player }, { text: f.s ?? "", color: TONE.muted }]),
    });
    if (sec.table) {
      sections.push({
        columns: sec.table.columns.map((label, i) => ({ label, w: i ? 1 : 1.4, align: i ? "r" as const : "l" as const })),
        rows: sec.table.rows,
      });
    }
  }
  return {
    title, subtitle, width: 1080, logo,
    tiles: first ? first.items.slice(0, TILES).map((f) => ({ k: f.k, v: f.v, s: f.s, tone: f.tone === "good" ? "good" as const : f.tone === "bad" ? "bad" as const : "plain" as const })) : [],
    sections, footer: PROFILE_NOTE,
  };
}

export async function playerPoster(p: PlayerProfile) {
  // his picture in the header, else his team's
  const head = photoUrl(p.key) ? `ph:${p.key}` : p.owner;
  return draw(profileSpec(p.name, playerSub(p) + (p.status ? ` · ${p.status}` : ""), playerFacts(p), head), await allLogos());
}

export async function teamPoster(t: TeamProfile) {
  return draw(profileSpec(t.name, teamSub(t), teamFacts(t), t.team), await allLogos());
}

// ---------------------------------------------------------------- fixture luck
export const RANK_MODE: Record<RankMode, { label: string; text: string }> = {
  now: { label: "Güncel sıra", text: "rakibin puan durumundaki son sırası" },
  then: { label: "O hafta sonundaki sıra", text: "rakibin o hafta bittiğinde puan durumundaki sırası" },
  form: { label: "O haftaki performans sırası", text: "rakibin yalnızca o haftaki istatistikleriyle lig içindeki sırası" },
};
/** a share of the schedules; a small one that did happen is not shown as 0 */
export const share = (x: number) => (x > 0 && x < 0.005 ? "<%1" : x < 1 && x > 0.995 ? ">%99" : pct(x));
/** stronger opponent (better place) = darker */
export const rankShade = (rank: number, n: number) => `rgba(96, 1, 210, ${(0.04 + (0.34 * (n - rank)) / Math.max(1, n - 1)).toFixed(3)})`;
/** hardest opponents first */
export const byHardest = (r: FixtureReport, mode: RankMode) => [...r.teams].sort((a, b) => b.opp[mode].harder - a.opp[mode].harder);
/** +1,5 / -1,5: signed, with the decimal comma the averages use */
export const signedTr = (x: number, d = 1) => (Number(x.toFixed(d)) > 0 ? "+" : "") + num(Number(x.toFixed(d)) || 0, d);
export const fixtureRuns = (r: FixtureReport) => (r.exact ? `olası ${num(r.runs)} fikstürün hepsi` : `rastgele ${num(r.runs)} fikstür`);

export async function fixturePoster(r: FixtureReport, me: FixtureRow, mode: RankMode) {
  const bad = r.teams[0], good = r.teams[r.teams.length - 1], hard = byHardest(r, mode), top = hard[0];
  const lucky = (t: FixtureRow) => `${signedTr(t.luck)} kategori · gerçek ${t.rank}., ortalama ${num(t.avg_rank, 1)}.`;
  const order = [...r.teams].sort((a, b) => a.rank - b.rank);
  const places = Array.from({ length: r.n }, (_, i) => i + 1);
  return draw({
    title: "Fikstür Şansı", width: 1480,
    subtitle: `${r.weeks.length} tamamlanmış hafta · aynı istatistikler, ${fixtureRuns(r)}`,
    tiles: [
      { k: "En şanssız fikstür", v: bad.name, s: lucky(bad), tone: "bad" },
      { k: "En şanslı fikstür", v: good.name, s: lucky(good), tone: "good" },
      { k: "En zor rakipler", v: top.name, s: `rakip sırası ortalama ${num(top.opp[mode].avg, 1)}`, tone: "plain" },
    ],
    sections: [{
      heading: "Fikstür başka türlü olsaydı",
      columns: [{ label: "Takım", w: 3, align: "l" }, { label: "Gerçek sıra", w: 1.2, align: "c" }, { label: "Rekor", w: 1.5 }, { label: "Fikstür farkı", w: 1.4 },
        { label: "Ortalama sıra", w: 1.4 }, { label: "Olağan aralık", w: 1.5 }, { label: "Daha iyi", w: 1.1 }, { label: "Aynı", w: 1 }, { label: "Daha kötü", w: 1.1 }],
      rows: r.teams.map((t) => [team(t.team), { pill: true, text: String(t.rank) }, rec(t.record), { text: signedTr(t.luck), bold: true, color: tone(t.luck, 0.05) }, num(t.avg_rank, 1),
        { text: `${t.usual[0]}. – ${t.usual[1]}.`, sub: `uçlar ${t.best_rank}. – ${t.worst_rank}.` }, share(t.better), share(t.same), share(t.worse)]),
      note: "Fikstür farkı: gerçekte alınan kategori eksi bütün fikstürlerin ortalaması (beraberlik yarım) · olağan aralık: fikstürlerin %90'ı · daha iyi / aynı / daha kötü: gerçek sıraya göre fikstürlerin oranı",
    }, {
      heading: `${me.name}: fikstürlerin yüzde kaçında kaçıncı olurdu?`,
      columns: places.map((p) => ({ label: `${p}.${p === me.rank ? " (gerçek)" : ""}`, w: 1, align: "c" as const })),
      rows: [me.dist.map((d, i): Cell => ({ text: share(d), bold: true, bg: i + 1 === me.rank ? TONE.flip : undefined, color: d ? undefined : TONE.muted }))],
    }, {
      heading: "Kaçıncıyla oynadı?",
      columns: [{ label: "Takım", w: 4, align: "l" }, ...r.weeks.map((w) => ({ label: String(w), w: 0.85, align: "c" as const })), { label: "Ort.", w: 1.1 }, { label: "Zorluk", w: 1.3 }],
      rows: hard.map((t) => [team(t.team),
        ...r.weeks.map((w): Cell => {
          const g = t.games.find((x) => x.week === w);
          return g ? { text: String(g.rank[mode]), bold: true, bg: rankShade(g.rank[mode], r.n) } : { text: "–", color: TONE.muted };
        }),
        num(t.opp[mode].avg, 1), { text: signedTr(t.opp[mode].harder), bold: true, color: tone(-t.opp[mode].harder, 0.05) }]),
      note: `Sütunlar hafta, sayı ${RANK_MODE[mode].text} (koyu: güçlü) · zorluk: herkesle eşit sayıda oynansa çıkacak ortalama eksi gerçek; + daha zor rakipler`,
    }, {
      heading: "Fikstürleri değiştirselerdi",
      columns: [{ label: "Takım", w: 3.2, align: "l" }, ...order.map((t) => ({ label: short(t.name), w: 1.1, align: "c" as const }))],
      rows: order.map((a) => [team(a.team), ...order.map((b): Cell => {
        const c = r.swap[a.team][b.team], d = a.rank - c.rank;
        return { text: `${c.rank}.`, sub: rec(c.record), bold: true, bg: a === b ? TONE.flip : d ? recShade(d > 0 ? 0.8 : 0.2) : undefined };
      })]),
      note: "Satırdaki takım sütundakiyle fikstürünü değiştirseydi kaçıncı olurdu ve rekoru · yeşil: gerçek sırasından iyi, kırmızı: kötü, sarı: gerçek",
    }],
    footer: "Yalnızca biten haftalar; takımların haftalık istatistikleri değişmez, yalnızca rakipler değişir",
  }, await allLogos());
}

// ---------------------------------------------------------------- effect of the moves
/** +2 / −1,5: signed, the half shown only when there is one (or `d` decimals) */
export const half = (x: number, d?: number) => {
  const digits = d ?? (Math.abs(x % 1) > 1e-9 ? 1 : 0);
  const v = Number(x.toFixed(digits)) || 0;
  return (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), digits);
};
/** green for categories the moves won, red for the ones they lost; stronger with the size */
export const nmShade = (v: number, max: number) => {
  if (Math.abs(v) < 1e-9) return undefined;
  const a = (0.1 + 0.4 * Math.min(1, Math.abs(v) / Math.max(1, max))).toFixed(3);
  return v > 0 ? `rgba(15, 138, 67, ${a})` : `rgba(194, 20, 58, ${a})`;
};
/** who takes a game on the week-start rosters, in words (the score is the left team's) */
export const nmWinner = (g: { a: string; b: string; frozen: { result: string } }) =>
  (g.frozen.result === "T" ? "berabere biterdi" : `${store.teamName[g.frozen.result === "W" ? g.a : g.b]} kazanırdı`);
/** how far the moves moved a season total: "+312", or "+.004" for a percentage */
export const nmStat = (c: Category, real: number | null, frozen: number | null) => {
  if (real == null || frozen == null) return "–";
  const d = real - frozen;
  if (!c.ratio) return half(d, 0);
  const t = Math.abs(d).toFixed(3).replace(/^0\./, ".");
  return t === ".000" ? t : (d > 0 ? "+" : "−") + t;
};

export async function noMovesPoster(r: NoMovesReport, wk: NoMovesWeek) {
  const cats = store.league.categories, me = store.league.my_team;
  const net = (v: number, d?: number): PCell => ({ text: half(v, d), bold: true, color: tone(v, 0.001) });
  const mine = (rows: { team: string }[]) => rows.map((t) => (t.team === me ? "#f1eaff" : undefined));
  const sections: PSection[] = [];
  const tiles: PTile[] = [];
  if (r.done.length) {
    const best = r.teams[0], worst = r.teams[r.teams.length - 1];
    const order = [...r.teams].sort((a, b) => a.frozen.rank - b.frozen.rank || b.frozen.pct - a.frozen.pct);
    const games = r.weeks.filter((w) => w.complete).flatMap((w) => w.games);
    const maxCat = Math.max(1, ...r.teams.flatMap((t) => cats.map((c) => Math.abs(t.own.cats[c.key] ?? 0))));
    tiles.push(
      { k: "Hamleleri en çok yarayan", v: best.name, s: `${half(best.own.net)} kategori · ${best.adds} ekleme`, tone: "good" },
      { k: worst.own.net < 0 ? "Hamleleri zarar veren" : "Hamleleri en az yarayan", v: worst.name, s: `${half(worst.own.net)} kategori · ${worst.adds} ekleme`, tone: worst.own.net < 0 ? "bad" : "plain" },
      { k: "Hamlesiz ligin lideri", v: order[0].name, s: `${rec(order[0].frozen.record)} · gerçekte ${order[0].real.rank}.`, tone: "plain" },
      { k: "Sonucu değişen maç", v: `${games.filter((g) => g.flipped).length} / ${games.length}`, s: "hamleler olmasa", tone: "plain" },
    );
    sections.push({
      heading: "Hamleler kime yaradı?",
      columns: [{ label: "Takım", w: 3.2, align: "l" }, { label: "Ekleme", w: 1 }, { label: "Gerçek rekor", w: 1.5 }, { label: "Hamleleri olmasa", w: 1.7 },
        { label: "Kazanç", w: 1.1 }, { label: "Kazandırdığı", w: 1.4 }, { label: "Kaybettirdiği", w: 1.4 }, { label: "Çevirdiği hafta", w: 1.5 }, { label: "Herkese karşı", w: 1.5 }],
      rows: r.teams.map((t) => [team(t.team), String(t.adds), rec(t.real.record), rec(t.own.record), net(t.own.net),
        t.own.won ? { text: half(t.own.won), color: TONE.good } : null, t.own.lost ? { text: half(-t.own.lost), color: TONE.bad } : null,
        t.own.weeks_won || t.own.weeks_lost ? { text: [t.own.weeks_won ? `+${t.own.weeks_won}` : "", t.own.weeks_lost ? `−${t.own.weeks_lost}` : ""].filter(Boolean).join(" / "), bold: true } : null,
        { ...net(t.allplay, 2), sub: "kategori / hafta" }]),
      rowBg: mine(r.teams),
      note: "Her takımın yalnızca kendi hafta içi hamleleri geri alındı, rakipleri gerçekteki gibi · kazanç: gerçek kategori eksi hamlesiz kategori (beraberlik yarım) · herkese karşı: aynı hesap bütün lige karşı, rakip başına",
    }, {
      heading: "Hangi kategoride?",
      columns: [{ label: "Takım", w: 3.2, align: "l" }, ...cats.map((c) => ({ label: c.label, w: 1, align: "c" as const })), { label: "Toplam", w: 1.1 }],
      rows: r.teams.map((t) => [team(t.team),
        ...cats.map((c): Cell => {
          const v = t.own.cats[c.key] ?? 0, st = t.stat[c.key];
          return { text: half(v), bold: true, sub: nmStat(c, st.real, st.frozen), bg: nmShade(v, maxCat) };
        }),
        net(t.own.net)]),
      note: "Büyük sayı: hamlelerin o kategoride kazandırdığı (+) ya da kaybettirdiği (−) hafta · küçük sayı: hamlelerle sezon toplamındaki değişim",
    }, {
      heading: "Kimse hamle yapmasaydı puan durumu",
      columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 3.2, align: "l" }, { label: "Hamlesiz rekor", w: 1.7 }, { label: "Hafta", w: 1.2 },
        { label: "Gerçek sıra", w: 1.3 }, { label: "Gerçek rekor", w: 1.6 }, { label: "Hafta", w: 1.2 }, { label: "Sıra farkı", w: 1.2 }, { label: "Kategori farkı", w: 1.5 }],
      rows: order.map((t) => [{ pill: true, text: String(t.frozen.rank) }, team(t.team), { text: rec(t.frozen.record), bold: true }, rec(t.frozen.weeks),
        `${t.real.rank}.`, rec(t.real.record), rec(t.real.weeks), trend(t.frozen.rank - t.real.rank),
        net(t.real.record[0] + t.real.record[2] / 2 - t.frozen.record[0] - t.frozen.record[2] / 2)]),
      rowBg: mine(order),
      note: "Bütün takımların hamleleri birlikte geri alındı · sıra farkı: gerçek sıra hamlesiz sıraya göre kaç basamak yukarıda (▲) ya da aşağıda (▼)",
    });
  }
  sections.push({
    heading: `${wk.week}. hafta: gerçek ve hamlesiz skorlar${wk.complete ? "" : " (sürüyor)"}`,
    columns: [{ label: "Takım", w: 3.4, align: "l" }, { label: "Kendi hamleleri", w: 1.4, align: "c" }, { label: "Gerçek", w: 1.2, align: "c" }, { label: "Hamlesiz", w: 1.2, align: "c" },
      { label: "Kendi hamleleri", w: 1.4, align: "c" }, { label: "Takım", w: 3.4, align: "l" }, { label: "Sonuç", w: 2, align: "l" }],
    rows: wk.games.map((g) => [
      { ...(team(g.a) as PCell), bold: g.frozen.result === "W" }, wk.teams[g.a].own ? net(wk.teams[g.a].own!.net) : null,
      { text: scoreText(g.real), color: TONE.muted }, { text: scoreText(g.frozen), bold: true },
      wk.teams[g.b].own ? net(wk.teams[g.b].own!.net) : null, { ...(team(g.b) as PCell), bold: g.frozen.result === "L" },
      g.flipped ? { text: "değişirdi", bold: true, sub: nmWinner(g) } : { text: scoreText(g.real) === scoreText(g.frozen) ? "aynı skor" : "değişmezdi", color: TONE.muted },
    ]),
    rowBg: wk.games.map((g) => (g.flipped ? TONE.flip : undefined)),
    note: `${dayLong(wk.start)} – ${dayLong(wk.end)} · skorlar soldaki takımın gözünden · sarı satır: sonucu değişen maç · kendi hamleleri: o takımın hamlelerinin gerçek rakibe karşı kazandırdığı kategori`,
  });
  return draw({
    title: "Hamle Etkisi", width: 1480,
    subtitle: `${r.done.length} tamamlanmış hafta · herkes haftaya başladığı kadroyla oynasaydı`,
    tiles, sections,
    footer: "Kadro haftanın ilk maçı başlarken dondurulur; sonradan gelenlerin maçları çıkar, bırakılanların gerçek kutu skorları girer",
  }, await allLogos());
}

// ---------------------------------------------------------------- everyone against everyone, all seasons
/** green above an even record, red below; stronger the further from even */
export const recShade = (p: number) => {
  const a = (0.06 + 0.5 * Math.min(0.5, Math.abs(p - 0.5))).toFixed(3);
  return Math.abs(p - 0.5) < 1e-9 ? undefined : p > 0.5 ? `rgba(15, 138, 67, ${a})` : `rgba(194, 20, 58, ${a})`;
};

/** The "who would beat whom" table: the row team's week record against each column team. */
function versusSection(v: Versus): PSection {
  return {
    heading: "Kim kimi yenerdi? Her hafta karşılaşsalar (hafta rekoru)",
    columns: [{ label: "Takım", w: 2.8, align: "l" }, ...v.teams.map((a) => ({ label: short(store.teamName[a.team] ?? a.name), w: 1, align: "c" as const })), { label: "Toplam", w: 1.2 }],
    rows: v.teams.map((row) => [
      team(row.team),
      ...v.teams.map((col): Cell => {
        if (col.team === row.team) return { text: "·", color: TONE.muted };
        const c = v.vs[row.team][col.team];
        return { text: rec(c.weeks), bold: true, bg: recShade(recPct(c.weeks)) };
      }),
      { text: rec(row.weeks), bold: true, sub: pct(row.week_pct) },
    ]),
    note: `Satırdaki takımın sütundaki takıma karşı rekoru, ${v.weeks.length} haftanın her birinde karşılaşsalardı · sıra: herkese karşı kategori oranı`,
  };
}

export async function allTimePoster(a: AllTime) {
  const urls: Record<string, string | null> = {};
  for (const row of a.rows) for (const s of row.seasons) urls[`h${s.league_id}:${s.team}`] = s.logo;
  return draw({
    title: "Tüm sezonlar", width: 1280,
    subtitle: `${a.seasons.length} sezon · ${a.by === "manager" ? "menajer" : "takım adı"} bazında`,
    sections: [{
      columns: [{ label: "#", w: 0.6, align: "c" }, { label: a.by === "manager" ? "Menajer" : "Takım", w: 2.6, align: "l" },
        ...a.seasons.map((s) => ({ label: s.label, w: 1.3, align: "c" as const })),
        { label: "Rekor", w: 1.7 }, { label: "Herkese karşı", w: 1.4 }, { label: "Şans", w: 0.9 }, { label: "1.lik", w: 0.8 }],
      rows: a.rows.map((row, i) => {
        const latest = row.seasons[0];
        return [
          { pill: true, text: String(i + 1) },
          { team: `h${latest.league_id}:${latest.team}`, text: row.label, sub: a.by === "manager" ? latest.name : undefined },
          ...a.seasons.map((s): Cell => {
            const x = row.seasons.find((y) => y.league_id === s.league_id);
            return x ? { text: `${x.place}.`, bold: true, sub: short(x.name), color: x.place === 1 ? TONE.good : undefined } : { text: "–", color: TONE.muted };
          }),
          { text: rec(row.record), bold: true, sub: pct(row.pct) },
          { text: pct(row.allplay_pct), bold: true },
          { text: signed(row.luck, 1), bold: true, color: tone(row.luck, 0.05) },
          String(row.firsts || "–"),
        ];
      }),
      note: "Sıra: Yahoo'nun sezon sonu puan durumu (okunamadıysa normal sezon H2H sırası) · rekor: normal sezon kategori rekoru · herkese karşı: her hafta herkesle oynansa kazanılan kategori oranı",
    }],
    footer: "Biten sezonların playoff hariç normal sezonları · hesap tarayıcıda, Yahoo'nun haftalık toplamlarından",
  }, await loadLogoUrls(urls));
}

// ---------------------------------------------------------------- playoffs
const weeksText = (ws: number[]) => (ws.length > 1 ? `${ws[0]}–${ws[ws.length - 1]}. hafta` : `${ws[0]}. hafta`);
const gapText = (g: number | null): PCell => (g === null ? { text: "–", color: TONE.muted }
  : { text: `${g > 0 ? "+" : g < 0 ? "−" : ""}${num(Math.abs(g), g % 1 ? 1 : 0)}`, bold: true, color: g > 0 ? TONE.good : g < 0 ? TONE.bad : undefined });

/** The bracket, the other playoff games, the final places and one game category by category;
 *  before the playoffs, today's table with the playoff line. */
export async function playoffsPoster(r: PlayoffReport, game?: PlayoffGame | null) {
  const seed = Object.fromEntries(r.teams.map((t) => [t.team, t.seed]));
  const ws = r.rounds.flatMap((x) => x.weeks);
  if (r.status === "upcoming") {
    const left = r.regular.weeks - r.regular.done;
    return draw({
      title: "Playoff yarışı", width: 1080,
      subtitle: `Playoff: ${weeksText(ws)} · ${r.size ? `${r.size} takım` : "takım sayısı okunmadı"} · normal sezonda ${left} hafta kaldı`,
      sections: [{
        heading: "Bugünkü sıralamayla",
        columns: [{ label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 3.6, align: "l" }, { label: "Rekor", w: 1.4 }, { label: "Oran", w: 1 },
          ...(r.size ? [{ label: "Playoff hattına", w: 1.5 }] : [])],
        rows: r.teams.map((t) => [
          { pill: true, text: String(t.seed) },
          { team: t.team, text: t.name, sub: r.size ? (t.seed <= r.byes ? "ilk turda bay" : t.seed <= r.size ? "playoff hattının üstünde" : undefined) : undefined },
          rec(t.record), pct(recPct(t.record)), ...(r.size ? [gapText(t.line_gap)] : []),
        ]),
        rowBg: r.teams.map((t) => (r.size && t.seed <= r.size ? "#eef8f1" : undefined)),
        note: "Sıra: normal sezon H2H kategori oranı" + (r.size ? " · hatta fark: playoff'un son takımıyla ya da ilk dışarıda kalanla kategori galibiyeti farkı" : ""),
      }],
      footer: `Normal sezonun ${r.regular.done}/${r.regular.weeks} haftası tamamlandı · tahmin değil, bugünkü tablo`,
    }, await allLogos());
  }

  const sc = (g: PlayoffGame, t: string) => (g.score ? String(t === g.a ? g.score.W : g.score.L) : "–");
  const games = new Map(r.games.map((g) => [g.id, g]));
  const box = (g: PlayoffGame): PBracketBox => ({
    hl: !!game && g.id === game.id,
    teams: [g.a, g.b].map((t) => ({ team: t, text: store.teamName[t] ?? t, seed: String(seed[t]), score: sc(g, t),
      win: g.winner === t, muted: !!g.winner && g.winner !== t })),
  });
  const columns: PBracketColumn[] = bracketColumns(r).map(({ round, nodes }) => ({
    label: round.label, sub: weeksText(round.weeks) + (round.done ? "" : round.started ? " · sürüyor" : ""),
    boxes: nodes.map((x): PBracketBox => (!x ? { teams: [] }
      : x.bye ? { teams: [{ team: x.bye, text: store.teamName[x.bye] ?? x.bye, seed: String(seed[x.bye]) }], tag: "bay" }
      : box(games.get(x.game!)!))),
  }));
  if (r.status === "done" && r.champion) {
    columns.push({ label: "Şampiyon", sub: store.season.label, boxes: [{ hl: true, tag: "", teams: [{ team: r.champion, text: store.teamName[r.champion] ?? r.champion, seed: String(seed[r.champion]), win: true }] }] });
  }
  const sections: PSection[] = [{ heading: "Eşleşme ağacı", columns: [], rows: [], bracket: columns }];

  const others = r.games.filter((g) => g.kind !== "winners");
  if (others.length) {
    sections.push({
      heading: "Sıralama maçları",
      columns: [{ label: "Maç", w: 1.6, align: "l" }, { label: "Hafta", w: 0.9 }, { label: "Takım", w: 3, align: "l" }, { label: "Skor", w: 1, align: "c" }, { label: "Takım", w: 3, align: "l" }],
      rows: others.map((g) => [
        { text: g.label, bold: true, sub: g.kind === "consolation" ? "playoff dışı" : undefined },
        weeksText(g.weeks), { team: g.a, text: store.teamName[g.a], color: g.winner && g.winner !== g.a ? TONE.muted : undefined },
        { text: g.score ? `${g.score.W}-${g.score.L}${g.score.T ? "-" + g.score.T : ""}` : "–", bold: true },
        { team: g.b, text: store.teamName[g.b], color: g.winner && g.winner !== g.b ? TONE.muted : undefined },
      ]),
    });
  }

  sections.push({
    heading: r.status === "done" ? "Son sıralama" : "Sıralama (playoff sürüyor)",
    columns: [{ label: "Sıra", w: 0.8, align: "c" }, { label: "Takım", w: 3.4, align: "l" }, { label: "Normal sezon", w: 1.4 },
      { label: "Playoff maçları", w: 1.4 }, { label: "Playoff kategori", w: 1.5 }, { label: "Değişim", w: 1 }],
    rows: r.teams.map((t) => {
      const played = t.games[0] + t.games[1] + t.games[2] > 0;
      return [
        t.place ? { pill: true, text: String(t.place) } : { text: `${t.places[0]}–${t.places[1]}`, color: TONE.muted },
        { team: t.team, text: t.name, sub: !t.playoff ? "playoff dışı" : t.bye ? "ilk turda bay" : undefined },
        { text: `${t.seed}.`, bold: true, sub: rec(t.record) },
        played ? rec(t.games) : "–", played ? rec(t.cats) : "–",
        t.place ? trend(t.seed - t.place) : "",
      ];
    }),
    rowBg: r.teams.map((t) => (t.place === 1 ? "#fff6d6" : undefined)),
    note: "Normal sezon: H2H kategori sırası (playoff takımları önde) · değişim: normal sezon sırasına göre",
  });

  if (game?.categories) {
    const A = store.teamName[game.a], B = store.teamName[game.b];
    sections.push({
      heading: `${game.label} · ${weeksText(game.weeks)}: ${A} ${sc(game, game.a)}–${sc(game, game.b)} ${B}`,
      columns: [{ label: "Takım", w: 3, align: "l" }, ...game.categories.map((c) => ({ label: catByKey(c.key)?.label ?? c.key, w: 1, align: "c" as const }))],
      rows: [game.a, game.b].map((t, i) => [
        { team: t, text: store.teamName[t] },
        ...game.categories!.map((c): Cell => {
          const won = i === 0 ? c.result === "W" : c.result === "L";
          return { text: fmt(c.key, i === 0 ? c.a : c.b, "total"), bold: won, bg: won ? "#e9f3ff" : undefined };
        }),
      ]),
      note: "Mavi: kategoriyi kazanan",
    });
  }

  const ch = r.champion ? r.teams.find((t) => t.team === r.champion) : null;
  const fin = r.games.find((g) => g.kind === "winners" && g.places[0] === 1 && g.places[1] === 2);
  const cur = r.rounds.find((x) => x.started && !x.done) ?? r.rounds.find((x) => !x.started);
  const who = (t: string | null, k: string, tone: "good" | "plain") => {
    const x = t ? r.teams.find((y) => y.team === t) : null;
    return { k, v: x?.name ?? "–", s: x ? `normal sezon ${x.seed}. · ${rec(x.record)}` : "", tone };
  };
  return draw({
    title: "Playoff", width: 1280,
    subtitle: r.status === "done" && ch
      ? `Şampiyon: ${ch.name} · ${r.size} takım, ${weeksText(ws)}`
      : `${cur ? `${cur.label} (${weeksText(cur.weeks)})` : "Sürüyor"} · ${r.size ?? "?"} takım`,
    tiles: r.status === "done"
      ? [
        { ...who(r.champion, "Şampiyon", "good"), s: ch ? `normal sezon ${ch.seed}.${fin?.score ? ` · final ${Math.max(fin.score.W, fin.score.L)}-${Math.min(fin.score.W, fin.score.L)}` : ""}` : "" },
        who(r.runner_up, "İkinci", "plain"), who(r.third, "Üçüncü", "plain"),
      ]
      : undefined,
    sections,
    footer: "Skorlar Yahoo'nun haftalık toplamlarından, kategori kategori · sıra maçlarla belirlenir, maçı olmayanlar arasında normal sezon sırası",
  }, await allLogos());
}

/** Every old season's champions, and per manager: titles, finals and playoff record. */
export async function playoffHistoryPoster(h: PlayoffHistory) {
  const urls: Record<string, string | null> = {};
  const key = (lid: string, w: PlayoffWho) => { const k = `h${lid}:${w.team}`; urls[k] = w.logo; return k; };
  const cell = (lid: string, w: PlayoffWho | null, sub?: string): Cell => (w
    ? { team: key(lid, w), text: w.name, sub: [h.by === "manager" ? w.manager : "", sub].filter(Boolean).join(" · ") || undefined } : "–");
  for (const row of h.rows) urls[row.logo_key] = row.logo;
  // built first: the cells fill `urls` with the pictures they need
  const spec: PosterSpec = {
    title: "Playoff geçmişi", width: 1280,
    // every season: the league's name without the season on screen
    league: store.league.name.replace(/ · \d{4}-\d{2} sezonu$/, ""),
    subtitle: `${h.seasons.length} sezon · şampiyonlar ve ${h.by === "manager" ? "menajer" : "takım"} bazında playoff karnesi`,
    sections: [{
      heading: "Şampiyonlar",
      columns: [{ label: "Sezon", w: 1, align: "l" }, { label: "Şampiyon", w: 3, align: "l" }, { label: "Final", w: 0.9, align: "c" },
        { label: "İkinci", w: 2.6, align: "l" }, { label: "Üçüncü", w: 2.6, align: "l" }, { label: "Normal sezon lideri", w: 2.6, align: "l" }],
      rows: h.seasons.map((s) => [
        { text: s.label, bold: true }, cell(s.league_id, s.champion, s.champion ? `${s.champion.seed}. sıradan` : undefined),
        { text: s.final ? `${s.final.W}-${s.final.L}${s.final.T ? "-" + s.final.T : ""}` : "–", bold: true },
        cell(s.league_id, s.runner_up), cell(s.league_id, s.third),
        cell(s.league_id, s.leader, s.leader?.place ? `playoff'u ${s.leader.place}. bitirdi` : undefined),
      ]),
    }, {
      heading: h.by === "manager" ? "Menajerler" : "Takımlar",
      columns: [{ label: "#", w: 0.6, align: "c" }, { label: h.by === "manager" ? "Menajer" : "Takım", w: 3, align: "l" },
        { label: "Şampiyonluk", w: 1.3 }, { label: "Final", w: 0.9 }, { label: "İlk 3", w: 0.9 }, { label: "Playoff", w: 1.1 },
        { label: "Maç rekoru", w: 1.3 }, { label: "Kategori", w: 1.3 }, { label: "En iyi", w: 0.9 }],
      rows: h.rows.map((row, i) => [
        { pill: true, text: String(i + 1) },
        { team: row.logo_key, text: row.label, sub: h.by === "manager" ? row.name : undefined },
        { text: String(row.titles || "–"), bold: true, color: row.titles ? TONE.good : TONE.muted },
        String(row.finals || "–"), String(row.podiums || "–"), `${row.appearances}/${row.seasons}`,
        ...(row.games.some(Boolean) ? [{ text: rec(row.games), sub: pct(recPct(row.games)) }, rec(row.cats)] : ["–", "–"]), row.best ? `${row.best}.` : "–",
      ]),
      note: "Playoff: playoff'a kaldığı sezon / okunan sezon · maç ve kategori rekoru playoff takımları arasındaki maçlardan (sıralama maçları dahil)",
    }],
    footer: "Biten sezonların playoff'ları · Yahoo'nun haftalık toplamlarından, kategori kategori",
  };
  return draw(spec, await loadLogoUrls(urls));
}

// ---------------------------------------------------------------- category leaders
const LEADER_PERIOD: Record<LeadersReport["period"], string> = { season: "Sezon", last30: "Son 30 gün", last14: "Son 14 gün", last7: "Son 7 gün" };

export async function leadersPoster(r: LeadersReport) {
  const me = store.league.my_team;
  const v = (c: LeadersReport["cats"][number], x: number) => (c.ratio ? fmt(c.key, x) : x.toFixed(1));
  const top = r.cats.map((c) => ({ c, x: c.rows[0] })).filter((t) => t.x);
  // how many first places each fantasy team's players hold
  const firsts = new Map<string, number>();
  for (const t of top) if (t.x.owner) firsts.set(t.x.owner, (firsts.get(t.x.owner) ?? 0) + 1);
  const most = [...firsts].sort((a, b) => b[1] - a[1])[0];
  const lead = new Map<string, number>();
  for (const c of r.cats) if (c.teams[0]) lead.set(c.teams[0].team, (lead.get(c.teams[0].team) ?? 0) + 1);
  const leadMost = [...lead].sort((a, b) => b[1] - a[1])[0];
  const cell = (c: LeadersReport["cats"][number], i: number): Cell => {
    const x = c.rows[i];
    if (!x) return "–";
    const p = store.players[x.key];
    return { text: p?.name ?? x.key, bold: true, photo: x.key, bg: x.owner && x.owner === me ? "#eef4ff" : undefined,
      sub: `${v(c, x.value)} · ${x.owner ? store.teamName[x.owner] ?? "" : "serbest"}` };
  };
  return draw({
    title: "Kategori Liderleri", width: 1480,
    subtitle: `${LEADER_PERIOD[r.period]} · maç başı · ${r.scope === "all" ? "ligdeki tüm oyuncular" : "kadrolu oyuncular"} · en az ${r.min_gp} maç`,
    tiles: [
      { k: "En çok 1.lik", v: most ? store.teamName[most[0]] ?? most[0] : "–", s: most ? `${most[1]} kategoride lider oyuncu` : "", tone: "plain" },
      { k: "Takımlarda en çok liderlik", v: leadMost ? store.teamName[leadMost[0]] ?? leadMost[0] : "–", s: leadMost ? `${leadMost[1]} kategoride sezon toplamında 1.` : "", tone: "plain" },
      { k: "Sıralamaya giren", v: String(r.pool), s: `oyuncu · ${r.min_gp}+ maç`, tone: "plain" },
    ],
    sections: [{
      columns: [{ label: "Kategori", w: 1.1, align: "l" }, { label: "1.", w: 2.6, align: "l" }, { label: "2.", w: 2.6, align: "l" },
        { label: "3.", w: 2.6, align: "l" }, { label: "Takım lideri", w: 2.6, align: "l" }],
      rows: r.cats.map((c) => [{ text: c.label, bold: true, sub: c.higher ? undefined : "az olan iyi" }, cell(c, 0), cell(c, 1), cell(c, 2),
        c.teams[0] ? { team: c.teams[0].team, text: store.teamName[c.teams[0].team], sub: c.teams[0].value === null ? undefined : fmt(c.key, c.teams[0].value, "total") } : "–"]),
    }],
    footer: "Yüzde kategorilerinde ortanca deneme sayısı, top kaybında ortanca süre şartı var · takım: oyuncunun fantasy takımı · takım lideri: sezon toplamı",
  }, await allLogos());
}

/** The fantasy teams category by category (the "Menajerler" view of the leaders page). */
export async function managerLeadersPoster(m: ManagerLeaders, cats: LeadersReport["cats"]) {
  const me = store.league.my_team;
  const label = (k: string) => cats.find((c) => c.key === k)?.label ?? k;
  const best = m.teams[0];
  const most = [...m.teams].sort((a, b) => b.firsts - a.firsts || a.avg_rank - b.avg_rank)[0];
  const recText = (r: [number, number, number]) => `${r[0]}-${r[1]}${r[2] ? `-${r[2]}` : ""}`;
  return draw({
    title: "Kategori Liderleri: Menajerler", width: 1900,
    subtitle: `Sezon toplamı ve kategorideki sırası${m.weeks ? ` · ${m.weeks} haftanın kategori rekoru` : ""}`,
    tiles: [
      { k: "En iyi ortalama sıra", v: best ? store.teamName[best.team] : "–", s: best ? `ortalama ${best.avg_rank.toFixed(1)}. · ${best.firsts} kategoride 1.` : "", tone: "plain" },
      { k: "En çok 1.lik", v: most ? store.teamName[most.team] : "–", s: most ? `${most.firsts} kategori` : "", tone: "plain" },
      { k: "Biten hafta", v: String(m.weeks), s: m.total_weeks > m.weeks ? "sezon toplamına süren hafta da dahil" : `${cats.length} kategori`, tone: "plain" },
    ],
    sections: [
      {
        heading: "Kategori kategori",
        columns: [{ label: "#", w: 0.5, align: "c" }, { label: "Takım", w: 3.2, align: "l" }, { label: "Ort. sıra", w: 1 }, { label: "1.lik", w: 0.8 },
          ...cats.map((c) => ({ label: c.label, w: 1.15 }))],
        rows: m.teams.map((t, i) => [{ pill: true, text: String(i + 1) }, team(t.team), { text: t.avg_rank.toFixed(1), bold: true }, t.firsts ? String(t.firsts) : "–",
          ...cats.map((c): Cell => {
            const x = t.cats[c.key];
            if (!x || x.value === null) return "–";
            return { text: fmt(c.key, x.value, "total"), bold: x.rank === 1, bg: x.rank === 1 ? "#e6f6ec" : undefined,
              sub: `${x.rank}.${m.weeks ? ` · ${recText(x.rec)}` : ""}` };
          })]),
        rowBg: m.teams.map((t) => (t.team === me ? "#eef4ff" : undefined)),
      },
      ...(m.best_weeks.length ? [{
        heading: "Haftalık rekorlar",
        columns: [{ label: "Kategori", w: 1.4, align: "l" as const }, { label: "Takım", w: 4, align: "l" as const }, { label: "Hafta", w: 1 }, { label: "Değer", w: 1.4 }],
        rows: m.best_weeks.map((b) => [{ text: label(b.key), bold: true }, team(b.team), String(b.week), { text: fmt(b.key, b.value, "total"), bold: true }]),
      }] : []),
    ],
    footer: `Sıra: takımlar arasında o kategorideki yeri (rotisserie gibi; top kaybında az olan önde) · alt satır: o kategoride haftalık eşleşmelerdeki G-M(-B) · rekor: bitmiş normal sezon haftaları`,
  }, await allLogos());
}

// ---------------------------------------------------------------- 2026 Paketlenmiş (flags.ts)
const FINISH: Record<WFinish["kind"], string> = { final: "Playoff sonrası son sıra", regular: "Normal sezon sırası", now: "Yılın son haftasından sonraki sıra" };

/** One team's year: the summary tiles, the year's highlights, its players, every matchup,
 *  the categories and where each season ended. */
export async function wrappedPoster(r: WrappedReport) {
  const urls: Record<string, string | null> = { "w:me": r.me.logo };
  const name = (k: string) => r.persons[k]?.name ?? "?";
  const logo = (k: string) => { urls[`w:${k}`] = r.persons[k]?.logo ?? null; return `w:${k}`; };
  const opp = (k: string): Cell => ({ team: logo(k), text: name(k) });
  const player = (k: string | null | undefined) => (k ? r.players.find((p) => p.key === k) : undefined);
  const mvp = player(r.mvp), used = player(r.most_used);
  const big = r.biggest_win != null ? r.matches[r.biggest_win] : null;
  const hb = r.heartbreak != null ? r.matches[r.heartbreak] : null;
  const bg = r.best_game, bgp = player(bg?.player);
  const mv = r.moves, arrived = player(mv.best?.player);
  const [W, L] = r.record;

  const items: string[] = [];
  const won = wt.wonAwards(r);
  if (won.length) items.push(`Ligin ödülleri: ${wt.listOf(won)}`);
  if (bg && bgp) items.push(`Yılın performansı: ${bgp.name}, ${wt.dayOf(bg.date, r.year)} · ${wt.lineText(bg.line, 5)}`);
  if (hb) items.push(`Kalbini kıran hafta: ${wt.score(hb.score)}, ${name(hb.opp)} karşısında (${hb.season}, ${hb.round})`
    + (r.closest ? ` · ${r.closest.label} farkı ${wt.gapText(r.closest)}` : ""));
  const rivals = [r.nemesis && `baş belan ${name(r.nemesis.opp)} (${wt.rec(r.nemesis.rec)})`, r.favorite && `favori rakibin ${name(r.favorite.opp)} (${wt.rec(r.favorite.rec)})`].filter(Boolean);
  if (rivals.length) items.push(`Rakipler: ${rivals.join(" · ")}`);
  if (r.categories.length > 1) {
    const b = r.categories[0], w = r.categories[r.categories.length - 1];
    items.push(`Kategori kimliği: ${wt.catWords(b.key, b.label).title} (${b.label} ${wt.rec(b.rec)}) · en zoru ${w.label} (${wt.rec(w.rec)})`);
  }
  items.push(r.bench.games ? `Yedek kulübesi: yedekteyken ${r.bench.games} maç oynandı, ${num(r.bench.pts)} sayı kulübede kaldı` : "Yedek kulübesi: yedekteyken oynanan maç yok");
  items.push(`Transfer: ${mv.adds} ekleme, ${mv.drops} bırakma${mv.trades ? `, ${mv.trades} takas` : ""}`
    + (mv.best && arrived ? ` · gelenler içinde en çok katkı veren ${arrived.name} (${mv.best.games} maç, ${wt.signedNum(mv.best.value)})` : ""));
  if (mv.busiest && mv.weekday && mv.weekday.of > 2) items.push(`En hareketli gün: ${wt.dayOf(mv.busiest.date, r.year)} (${mv.busiest.adds} ekleme, ${mv.busiest.drops} bırakma)`
    + ` · en çok ${wt.WEEKDAYS[mv.weekday.day]} günleri, ${mv.weekday.of} ekleme ve bırakmanın ${mv.weekday.moves} tanesi`);
  if (r.luck) items.push(`Fikstür şansı: ${wt.signedNum(r.luck.value, 2)} galibiyet, ${r.luck.weeks} normal sezon haftasında`
    + (r.luck.sweeps ? ` · ${r.luck.sweeps} haftada ligdeki herkesi yenecek takım` : ""));

  const top = r.players.filter((p) => p.games > 0).slice(0, 10);
  const sections: PSection[] = [];
  if (top.length) sections.push({
    heading: "Yılın oyuncuları",
    columns: [{ label: "#", w: 0.5, align: "c" }, { label: "Oyuncu", w: 3.2, align: "l" }, { label: "Maç", w: 0.8 }, { label: "Dakika", w: 1 },
      { label: "Sayı", w: 0.9 }, { label: "Ribaund", w: 1 }, { label: "Asist", w: 0.9 }, { label: "Üçlük", w: 0.9 }, { label: "Değer", w: 0.9 }],
    rows: top.map((p, i) => [
      { pill: true, text: String(i + 1) }, { text: p.name, bold: true, photo: p.key, sub: wt.playerSub(p) || undefined },
      String(p.games), num(Math.round(p.minutes)), num(p.totals.PTS ?? 0), num(p.totals.REB ?? 0), num(p.totals.AST ?? 0), num(p.totals["3PTM"] ?? 0),
      { text: wt.signedNum(p.value), bold: true, color: tone(p.value) },
    ]),
    note: "Aktif kadrodayken oynadığı maçlar · değer: yedek seviyesinin üstündeki z-skor toplamı, her sezon kendi içinde"
      + (r.days_missing ? ` · kutu skoru olmayan ${r.days_missing} playoff maçı sayılmadı` : ""),
  });
  // ---- the year's other teams
  const peer = (k: string | undefined) => (k ? r.league.find((p) => p.person === k) : undefined);
  const me = peer(r.me.key);
  type Pick = { text: string; sub?: string; photo?: string } | null;
  const vsRows: Cell[][] = [];
  const vs = (label: string, rk: WRank | null, mine: Pick, pick: (p: WPeer) => Pick, gap: (g: number) => PCell) => {
    const o = peer(rk?.other), x = o && pick(o);
    if (!rk || !mine || !o || !x) return;
    vsRows.push([
      { text: label, bold: true }, { text: mine.text, bold: true, sub: mine.sub, photo: mine.photo },
      { text: `${rk.rank}/${rk.of}`, bold: true, color: rk.rank === 1 && !rk.tied ? TONE.good : undefined },
      { team: logo(o.person), text: x.text, sub: x.sub }, gap(rk.gap),
    ]);
  };
  const valueGap = (g: number): PCell => ({ text: wt.signedNum(g), bold: true, color: tone(g) });
  const valueGapU = (g: number): PCell => ({ ...valueGap(g), text: `${wt.signedNum(g)} değer` });
  const countGap = (unit: string, lessIsBetter = false) => (g: number): PCell =>
    ({ text: `${g > 0 ? "+" : g < 0 ? "−" : ""}${num(Math.abs(g))} ${unit}`, bold: true, color: tone(lessIsBetter ? -g : g) });
  // a player: his name, then (for another team) the team, then the number
  const pl = (x: { name: string; player: string } | null | undefined, sub: string, team?: string): Pick =>
    (x ? { text: x.name, sub: [team, sub].filter(Boolean).join(" · "), photo: team ? undefined : x.player } : null);
  if (me) {
    const R = r.ranks;
    const value = (x: { value: number } | null | undefined) => (x ? `${wt.signedNum(x.value)} değer` : "");
    const games = (x: { games: number } | null | undefined) => (x ? `${x.games} maç` : "");
    const line = (x: { line: Record<string, number> } | null | undefined) => (x ? wt.lineText(x.line, 3) : "");
    vs("MVP", R.mvp, pl(me.mvp, value(me.mvp)), (o) => pl(o.mvp, value(o.mvp), name(o.person)), valueGapU);
    vs("En çok oynayan", R.most_used, pl(me.most_used, games(me.most_used)), (o) => pl(o.most_used, games(o.most_used), name(o.person)), countGap("maç"));
    vs("Yılın performansı", R.best_game, pl(me.best_game, line(me.best_game)), (o) => pl(o.best_game, line(o.best_game), name(o.person)), valueGapU);
    vs("Yılın transferi", R.best_arrival, pl(me.best_arrival, value(me.best_arrival)), (o) => pl(o.best_arrival, value(o.best_arrival), name(o.person)), valueGapU);
    vs("Beşlinin değeri", R.top5, { text: wt.signedNum(me.top5) }, (o) => ({ text: name(o.person), sub: wt.signedNum(o.top5) }), valueGapU);
    vs("Kulübede kalan sayı", R.bench_pts, { text: `${num(me.bench_pts)} sayı` }, (o) => ({ text: name(o.person), sub: `${num(o.bench_pts)} sayı` }), countGap("sayı", true));
  }
  if (vsRows.length) sections.push({
    heading: "Ligle karşılaştırma",
    columns: [{ label: "Ölçü", w: 1.9, align: "l" }, { label: "Senin", w: 3, align: "l" }, { label: "Sıra", w: 0.8, align: "c" },
      { label: "Diğer takımlarda en yüksek", w: 3.6, align: "l" }, { label: "Fark", w: 1.3 }],
    rows: vsRows,
    note: "Sıra: yılın takımları arasında büyükten küçüğe (kulübede en çok sayı bırakan 1.) · fark: seninki eksi diğer takımlardaki en yüksek",
  });
  // ---- the team's numbers against the league, by the average per matchup
  const NUMS: [string, string][] = [["PTS", "Sayı"], ["REB", "Ribaund"], ["AST", "Asist"], ["3PTM", "Üçlük"], ["ST", "Top çalma"], ["BLK", "Blok"]];
  const per = (p: WPeer, k: string) => (p.matches ? (p.totals[k] ?? 0) / p.matches : 0);
  const numRows = me ? NUMS.flatMap(([k, label]): Cell[][] => {
    const rk = r.ranks.totals[k], o = peer(rk?.other);
    if (!rk || !o) return [];
    return [[
      { text: label, bold: true }, num(r.totals[k] ?? 0), { text: num(per(me, k), 1), bold: true },
      { text: `${rk.rank}/${rk.of}`, bold: true, color: rk.rank === 1 && !rk.tied ? TONE.good : undefined },
      { team: logo(o.person), text: name(o.person), sub: `${num(per(o, k), 1)} eşleşme başına` },
      { text: `${rk.gap > 0 ? "+" : rk.gap < 0 ? "−" : ""}${num(Math.abs(per(me, k) - per(o, k)), 1)}`, bold: true, color: tone(rk.gap) },
    ]];
  }) : [];
  if (numRows.length) sections.push({
    heading: "Takımın sayıları ligde",
    columns: [{ label: "Kategori", w: 1.6, align: "l" }, { label: "Toplam", w: 1.2 }, { label: "Eşleşme başına", w: 1.6 }, { label: "Sıra", w: 0.8, align: "c" },
      { label: "Diğer takımlarda en yüksek", w: 3.4, align: "l" }, { label: "Fark", w: 1.1 }],
    rows: numRows,
    note: "Sıra eşleşme başına ortalamaya göre: takımların yıl içinde oynadığı eşleşme sayısı farklı · fark: eşleşme başına",
  });

  const mvps = r.league.filter((p) => p.mvp).sort((a, b) => b.mvp!.value - a.mvp!.value);
  if (me?.mvp && mvps.length > 1) {
    const mine = me.mvp.value;
    sections.push({
      heading: "Ligin MVP'leri",
      columns: [{ label: "#", w: 0.5, align: "c" }, { label: "Takım", w: 3.2, align: "l" }, { label: "MVP", w: 3, align: "l" },
        { label: "Maç", w: 0.8 }, { label: "Değer", w: 1 }, { label: "Seninkiyle fark", w: 1.5 }],
      rows: mvps.map((p) => [
        { pill: true, text: String(1 + mvps.filter((q) => q.mvp!.value > p.mvp!.value + 1e-9).length) },
        { team: logo(p.person), text: name(p.person), sub: p.seasons.length < r.league_seasons.length ? `yalnızca ${p.seasons.join(", ")}` : undefined },
        { text: p.mvp!.name, bold: true, photo: p.mvp!.player }, String(p.mvp!.games), { text: wt.signedNum(p.mvp!.value), bold: true },
        p.person === r.me.key ? { text: "sen", color: TONE.muted } : valueGap(mine - p.mvp!.value),
      ]),
      rowBg: mvps.map((p) => (p.person === r.me.key ? "#f1e8ff" : undefined)),
      note: "Her takımın aktif kadrosunda en çok değer üreten oyuncu · fark: senin MVP'nin o MVP'den önde (+) ya da geride (−) olduğu değer",
    });
  }

  // ---- the trade of the year: this team's, or the league's
  const myT = r.my_trade != null ? r.trades[r.my_trade] : null, lgT = r.league_trade != null ? r.trades[r.league_trade] : null;
  const tradeSection = (t: WTrade, heading: string, mine: boolean) => {
    const sides = mine ? [...t.sides].sort((a, b) => (a.person === r.me.key ? -1 : b.person === r.me.key ? 1 : 0)) : [...t.sides].sort((a, b) => b.value - a.value);
    const spread = Math.max(...t.sides.map((x) => x.value)) - Math.min(...t.sides.map((x) => x.value));
    sections.push({
      heading,
      columns: [{ label: "Alan takım", w: 3, align: "l" }, { label: "Oyuncu", w: 3, align: "l" }, { label: "Maç", w: 0.8 }, { label: "Değer", w: 1 }, { label: "Taraf toplamı", w: 1.4 }],
      rows: sides.flatMap((x) => x.players.map((q, i): Cell[] => [
        i ? "" : { team: logo(x.person), text: name(x.person), bold: x.person === r.me.key },
        { text: q.name, bold: true, photo: q.player }, String(q.games), { text: wt.signedNum(q.value), color: tone(q.value) },
        i ? "" : { text: wt.signedNum(x.value), bold: true, color: tone(x.value) },
      ])),
      rowBg: sides.flatMap((x) => x.players.map(() => (x.person === r.me.key ? "#f1e8ff" : undefined))),
      note: `${wt.dayOf(t.date, r.year)} · taraflar arasındaki fark ${num(spread, 1)} değer`
        + " · değer: oyuncunun takastan sonra yeni takımının aktif kadrosunda, takımdan ayrılana kadar ürettiği değer",
    });
  };
  if (myT) tradeSection(myT, "Yılın takası", true);
  if (lgT && lgT !== myT) tradeSection(lgT, "Ligin yılın takası", false);

  sections.push({
    heading: "Eşleşmeler",
    columns: [{ label: "Sezon", w: 1, align: "l" }, { label: "Hafta", w: 1.4, align: "l" }, { label: "Tarih", w: 2, align: "l" },
      { label: "Rakip", w: 3.2, align: "l" }, { label: "Skor", w: 0.9, align: "c" }, { label: "Sonuç", w: 1.3, align: "c" }],
    rows: r.matches.map((m) => [
      m.season, m.round, wt.span(m.start, m.end), opp(m.opp), { text: wt.score(m.score), bold: true },
      { text: RES[m.result], bold: true, color: m.result === "W" ? TONE.good : m.result === "L" ? TONE.bad : TONE.muted },
    ]),
    rowBg: r.matches.map((_, i) => (i === r.biggest_win ? "#e3f6ea" : i === r.heartbreak ? "#fdecef" : undefined)),
    note: [big && "yeşil: en fark attığın maç", hb && "kırmızı: kalbini kıran hafta"].filter(Boolean).join(" · ") || undefined,
  });
  if (r.categories.length) sections.push({
    heading: "Kategoriler",
    columns: [{ label: "Kategori", w: 2.6, align: "l" }, { label: "Galibiyet", w: 1 }, { label: "Mağlubiyet", w: 1.1 }, { label: "Beraberlik", w: 1.1 }, { label: "Kazanma oranı", w: 2.4 }],
    rows: r.categories.map((c) => [
      { text: wt.catWords(c.key, c.label).name, bold: true, sub: c.label }, String(c.rec[0]), String(c.rec[1]), String(c.rec[2]),
      { text: pct(c.pct), bold: true, bar: c.pct * 100 },
    ]),
    note: "Kazanma oranı: beraberlik yarım galibiyet sayılır",
  });
  if (r.finishes.length) sections.push({
    heading: "Sezonlar",
    columns: [{ label: "Sezon", w: 1, align: "l" }, { label: "Takım", w: 2.4, align: "l" }, { label: "Sıra", w: 0.8, align: "c" },
      { label: "Ne zaman", w: 2.6, align: "l" }, { label: "Kategori", w: 1.2 }, { label: "Playoff", w: 3.2, align: "l" }],
    rows: r.finishes.map((f) => [
      { text: f.season, bold: true }, r.seasons.find((s) => s.season === f.season)?.name ?? "–",
      { text: f.place ? `${f.place}.` : "–", bold: true, color: f.champion ? TONE.good : undefined, sub: `${f.n} takım` },
      f.champion ? { text: "Şampiyon", bold: true, color: TONE.good } : FINISH[f.kind],
      wt.rec(f.record),
      f.path.length ? f.path.map((p) => `${p.round} ${wt.score(p.score)}`).join(" · ") : f.kind === "now" ? "–" : "Playoff yok",
    ]),
    note: "Kategori: normal sezon kategori rekoru",
  });

  if (r.awards.length) sections.push({
    heading: "Ligin ödülleri",
    columns: [{ label: "Ödül", w: 2.2, align: "l" }, { label: "Neye göre", w: 4.2, align: "l" }, { label: "Kazanan", w: 3.2, align: "l" }, { label: "", w: 1.6 }, { label: "Sen", w: 1.8 }],
    rows: r.awards.map((a) => {
      const w = wt.AWARDS[a.id], top = a.rows[0], at = a.rows.findIndex((x) => x.person === r.me.key), v = wt.awardValue(a.id, top);
      return [{ text: w.title, bold: true }, w.what.replace(/\.$/, ""), opp(top.person), { text: v.v, bold: true, sub: v.u },
        at < 0 ? null : at === 0 ? { text: "kazandın", bold: true } : { text: `${at + 1}.`, sub: wt.awardValue(a.id, a.rows[at]).v }];
    }),
    rowBg: r.awards.map((a) => (a.rows[0].person === r.me.key ? "#f1eaff" : undefined)),
    note: "Bütün lig için aynı: yılın eşleşmelerinin en az üçte birini oynayan takımlar arasında",
  });

  return draw({
    title: `${r.year} Paketlenmiş`, width: 1280, logo: "w:me",
    league: store.league.name.replace(/ · \d{4}-\d{2} sezonu$/, ""),
    subtitle: [r.me.name, r.me.manager, `${r.matches.length} eşleşme`, r.seasons.map((s) => s.season).join(" + ")].filter(Boolean).join(" · "),
    tiles: [
      { k: "Rekor", v: wt.rec(r.record), s: `kategoride ${wt.rec(r.cats)}`, tone: W > L ? "good" : W < L ? "bad" : "plain" },
      { k: "MVP", v: mvp?.name ?? "–", s: mvp ? `${num(mvp.totals.PTS ?? 0)} sayı · ${mvp.games} maç${r.ranks.mvp ? ` · ligde ${r.ranks.mvp.rank}.` : ""}` : undefined },
      { k: "En çok oynayan", v: used?.name ?? "–", s: used ? `${used.games} maç · ${num(Math.round(used.minutes))} dakika` : undefined },
      { k: "En fark attığın maç", v: big ? wt.score(big.score) : "–", s: big ? `${name(big.opp)} · ${big.round}` : undefined },
    ],
    bullets: { heading: "Yılın öne çıkanları", items },
    sections,
    footer: r.first && r.last
      ? `${wt.day(r.first)} ${r.first.slice(0, 4)} – ${wt.day(r.last)} ${r.last.slice(0, 4)} arasında oynanan eşleşmeler · hesap tarayıcıda, Yahoo verisinden`
      : "Hesap tarayıcıda, Yahoo verisinden",
  }, await loadLogoUrls(urls));
}

// ---------------------------------------------------------------- home page: the league at a glance
export async function homePoster(h: HomeData) {
  const lg = store.league, me = lg.my_team, old = store.season.archived;
  const order = h.standings?.available ? tableOrder(h.standings) : [];
  const pw = new Map(h.power?.available ? h.power.teams.map((t) => [t.team, t]) : []);
  const pts = lg.scoring === "points";
  const leader = order[0], top = h.power?.available ? h.power.teams[0] : undefined;
  const po = h.playoffs?.available ? h.playoffs : null;
  const tiles: PTile[] = [];
  if (leader) tiles.push({ k: old ? "Normal sezon 1.si" : "Lider", v: store.teamName[leader.team], s: rec(pts ? leader.points.record : leader.h2h.record) });
  if (top) tiles.push({ k: "Güç sıralaması 1.si", v: store.teamName[top.team], s: `güç ${top.power.toFixed(1)}` });
  if (po?.status === "done" && po.champion) tiles.push({ k: "Şampiyon", v: store.teamName[po.champion], tone: "good" });
  else if (po?.size) tiles.push({ k: "Playoff", v: `${po.size} takım`, s: `${po.regular.done}/${po.regular.weeks} hafta tamamlandı` });

  const sections: PSection[] = [];
  if (h.week?.games.length) {
    sections.push({
      heading: `${h.week.week}. hafta`,
      note: weekState(h.week),
      columns: [{ label: "Takım", w: 4, align: "l" }, { label: "Skor", w: 1.6, align: "c" }, { label: "Takım", w: 4, align: "l" }],
      rows: h.week.games.map((g) => [
        { ...(team(g.a) as PCell), bold: g.result === "W" }, { text: gameScore(g), bold: true }, { ...(team(g.b) as PCell), bold: g.result === "L" },
      ]),
      rowBg: h.week.games.map((g) => (g.a === me || g.b === me ? "#f1eaff" : undefined)),
    });
  }
  if (order.length) {
    sections.push({
      heading: "Puan durumu",
      columns: [
        { label: "#", w: 0.6, align: "c" }, { label: "Takım", w: 4, align: "l" }, { label: pts ? "Rekor" : "Kategori", w: 1.6 },
        { label: "Oran", w: 1 }, ...(pw.size ? [{ label: "Güç", w: 1 }] : []),
      ],
      rows: order.map((t, i) => [
        { pill: true, text: String(i + 1) }, team(t.team), rec(pts ? t.points.record : t.h2h.record), pct(t.h2h.pct),
        ...(pw.size ? [pw.get(t.team) ? `${pw.get(t.team)!.rank}.` : "–"] : []),
      ]),
      rowBg: order.map((t) => (t.team === me ? "#f1eaff" : undefined)),
    });
  }
  // the pages' headline numbers
  const hl: Cell[][] = [];
  const cat = h.leaders?.available ? h.leaders.cats.find((c) => c.key === "PTS") ?? h.leaders.cats[0] : undefined;
  if (cat?.rows[0]) hl.push(["Kategori Liderleri", `${cat.label} lideri`, { ...player(cat.rows[0].key, h.leaders!.info[cat.rows[0].key]?.name), sub: num(cat.rows[0].value, 1) }]);
  const pick = h.moves?.available ? [...h.moves.pickups].sort((a, b) => b.value - a.value)[0] : undefined;
  if (pick) hl.push(["Transferler", `En iyi ekleme · ${pick.team_name}`, { ...player(pick.player.key, pick.player.name), sub: signed(pick.value, 1) }]);
  const steal = h.draft?.available ? [...h.draft.picks].filter((p) => p.known).sort((a, b) => b.surplus - a.surplus)[0] : undefined;
  if (steal) hl.push(["Draft", `Kelepir · ${steal.overall}. seçim`, { ...player(steal.player.key, steal.player.name), sub: signed(steal.surplus, 1) }]);
  const hurt = h.injuries?.available ? [...h.injuries.teams].sort((a, b) => b.lost - a.lost).find((t) => t.lost > 0) : undefined;
  if (hurt) hl.push(["Sakatlıklar", "En çok değer kaybeden", { ...(team(hurt.team) as PCell), sub: signed(-hurt.lost, 1) }]);
  const lucky = h.luck?.available ? h.luck.season[0] : undefined;
  if (lucky) hl.push(["Ya Olsaydı?", "Sezonun en şanslısı", { ...(team(lucky.team) as PCell), sub: signed(lucky.luck, 1) }]);
  const mover = h.nomoves?.available && h.nomoves.done.length ? h.nomoves.teams[0] : undefined;
  if (mover) hl.push(["Hamle Etkisi", "Hamleleri en çok yarayan", { ...(team(mover.team) as PCell), sub: `${half(mover.own.net)} kategori` }]);
  if (hl.length) sections.push({ heading: "Sayfalardan", columns: [{ label: "Sayfa", w: 2.2, align: "l" }, { label: "", w: 2.6, align: "l" }, { label: "", w: 4, align: "l" }], rows: hl });

  return draw({
    title: lg.name, width: 1280,
    subtitle: old ? `${store.season.label} sezonu · özet` : `Lig özeti · ${lg.current_week}. hafta`,
    tiles, sections,
    footer: "Kategori: kazanılan-kaybedilen-berabere kategori · Güç: Güç Sıralaması'ndaki yeri",
  }, await allLogos());
}
