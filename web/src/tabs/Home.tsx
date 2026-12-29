// Home page: where the league stands (this week's matchups, the table, the playoff picture) and a
// card per page with its headline numbers. Every card opens its page.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { WRAPPED, WRAPPED_YEAR } from "../flags";
import PAGES from "../pages.json";
import { PosterButton } from "../PosterButton";
import { half, homePoster } from "../posters";
import { goTo, hrefOf, plainClick } from "../route";
import { api, num, pct, rec, signed, store } from "../store";
import type { DraftReport, InjuryReport, LeadersReport, LuckReport, MovesReport, PlayoffReport, Power, Standings, WeekMatchups } from "../types";
import { flip, gameScore, loadHome, tableOrder, weekState, type HomeData } from "../homeData";
import type { FixtureReport } from "../engine/fixture";
import type { NoMovesReport } from "../engine/nomoves";
import { ErrorBox, PageHead, PlayerName, RankPill, TableWrap, TeamLogo, TeamName, useLoad } from "../ui";

const desc = (id: string) => PAGES.find((p) => p.id === id)?.desc ?? "";
const label = (id: string) => PAGES.find((p) => p.id === id)?.label ?? id;
const day = (iso: string | null | undefined) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" }) : "");
const safe = <T,>(path: string) => api<T>(path).catch(() => null);

/** A link that switches the page in place (and still opens in a new tab with ⌘ / Ctrl). */
export function PageLink({ to, children, class: c = "" }: { to: string; children: ComponentChildren; class?: string }) {
  return <a href={hrefOf(to) + location.search} class={c} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); goTo(to); } }}>{children}</a>;
}

export function Home() {
  const { data: h, error } = useLoad(loadHome);
  const lg = store.league, me = lg.my_team, old = store.season.archived;
  const sub = old
    ? `${store.season.label} sezonu: sezonun sonu ve bütün sayfaların özeti.`
    : `${lg.current_week}. hafta · ligin şu anki durumu ve bütün sayfaların özeti. Bir karta tıklayınca o sayfa açılır.`;
  return (
    <section class="home">
      <PageHead title={lg.name} sub={sub}>
        {h?.standings?.available && <PosterButton name="lig-ozeti" make={() => homePoster(h)} />}
      </PageHead>
      {error ? <ErrorBox msg={error} /> : !h ? <div class="card empty">Yükleniyor…</div> : <>
        <MyTeam h={h} me={me} />
        {h.week && h.week.games.length > 0 && <ThisWeek w={h.week} me={me} />}
        <div class="home-two">
          {h.standings?.available && <Table r={h.standings} power={h.power} me={me} />}
          <PlayoffCard r={h.playoffs} me={me} />
        </div>
        <h2 class="home-h">Sayfalar</h2>
        <div class="home-cards">
          {WRAPPED && !old && (
            <PageLink to="wrapped" class="home-card home-card-special">
              <div class="hc-title">{WRAPPED_YEAR} Paketlenmiş</div>
              <p class="hc-desc">Takımının {WRAPPED_YEAR} yılı, hikâye hikâye.</p>
              <div class="hc-go">Hikâyeleri aç →</div>
            </PageLink>
          )}
          <TradeCard m={h.moves} />
          <WhatIfCard luck={h.luck} me={me} />
          <FixtureCard />
          <NoMovesCard r={h.nomoves} />
          {h.power?.available && <PowerCard r={h.power} me={me} />}
          <LeadersCard r={h.leaders} />
          <InjuriesCard r={h.injuries} />
          <DraftCard r={h.draft} />
          <MovesCard r={h.moves} />
        </div>
      </>}
    </section>
  );
}

// ---------------------------------------------------------------- the top: my team, this week
function MyTeam({ h, me }: { h: HomeData; me: string }) {
  const row = h.standings?.available ? tableOrder(h.standings).findIndex((t) => t.team === me) : -1;
  const st = row >= 0 ? h.standings!.teams.find((t) => t.team === me)! : null;
  const pw = h.power?.teams.find((t) => t.team === me);
  const game = h.week?.games.find((g) => g.a === me || g.b === me);
  const g = game && game.b === me ? flip(game) : game;
  const pt = h.playoffs?.teams.find((t) => t.team === me);
  const n = h.standings?.teams.length ?? store.league.teams.length;
  return (
    <div class="home-me">
      <div class="home-me-team"><TeamLogo team={me} size={48} /><div><div class="muted small">Takımın</div><b>{store.teamName[me]}</b></div></div>
      <div class="home-me-facts">
        {st && <Fact k="Sıralama" v={`${row + 1}.`} s={`${n} takım içinde · ${rec(store.league.scoring === "points" ? st.points.record : st.h2h.record)}`} />}
        {pw && <Fact k="Güç sıralaması" v={`${pw.rank}.`} s={`güç ${pw.power.toFixed(1)}`} />}
        {g && <Fact k={`${h.week!.week}. hafta`} v={gameScore(g)} s={<>rakip: <TeamName team={g.b} plain /></>} tone={g.result === "W" ? "pos" : g.result === "L" ? "neg" : ""} />}
        {pt && pt.place != null && <Fact k="Son sıra" v={`${pt.place}.`} s="playoff sonunda" />}
      </div>
    </div>
  );
}

function Fact({ k, v, s, tone = "" }: { k: string; v: string; s?: ComponentChildren; tone?: string }) {
  return <div class="home-fact"><div class="k">{k}</div><div class={`v ${tone}`}>{v}</div>{s && <div class="s">{s}</div>}</div>;
}

function ThisWeek({ w, me }: { w: WeekMatchups; me: string }) {
  return (
    <div class="card home-week">
      <div class="home-card-head">
        <h3>{w.week}. hafta <span class="muted small">{day(w.start)} – {day(w.end)} · {weekState(w)}</span></h3>
        <PageLink to="whatif" class="home-more">Ya Olsaydı? →</PageLink>
      </div>
      <div class="home-games">
        {w.games.map((g) => {
          const mine = g.a === me || g.b === me;
          return (
            <div key={g.a + g.b} class={`home-game${mine ? " me" : ""}`}>
              <div class={`hg-team${g.result === "W" ? " win" : ""}`}><TeamName team={g.a} /></div>
              <div class="hg-score">{gameScore(g)}</div>
              <div class={`hg-team r${g.result === "L" ? " win" : ""}`}><TeamName team={g.b} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the table and the playoffs
function Table({ r, power, me }: { r: Standings; power: Power | null; me: string }) {
  const order = tableOrder(r);
  const pw = new Map(power?.teams.map((t) => [t.team, t]) ?? []);
  const pts = store.league.scoring === "points";
  return (
    <div class="card home-table">
      <div class="home-card-head"><h3>Puan Durumu</h3><PageLink to="standings" class="home-more">Tüm tablo →</PageLink></div>
      <TableWrap class="compact">
        <thead><tr><th>#</th><th class="l">Takım</th><th>{pts ? "Rekor" : "Kategori"}</th><th>Oran</th>{power?.available && <th>Güç</th>}</tr></thead>
        <tbody>
          {order.map((t, i) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td><RankPill n={i + 1} /></td>
              <td class="l"><TeamName team={t.team} /></td>
              <td>{rec(pts ? t.points.record : t.h2h.record)}</td>
              <td class="muted">{pct(t.h2h.pct)}</td>
              {power?.available && <td class="muted">{pw.get(t.team) ? `${pw.get(t.team)!.rank}.` : "–"}</td>}
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">{r.weeks_done.length} tamamlanmış hafta. Güç: Güç Sıralaması'ndaki yeri.</p>
    </div>
  );
}

function PlayoffCard({ r, me }: { r: PlayoffReport | null; me: string }) {
  if (!r?.available) return <div class="card home-po"><div class="home-card-head"><h3>Playoff</h3></div><p class="muted">Playoff bilgisi yok.</p></div>;
  const mine = r.teams.find((t) => t.team === me);
  const name = (t: string | null) => (t ? <TeamName team={t} /> : "–");
  return (
    <div class="card home-po">
      <div class="home-card-head"><h3>Playoff</h3><PageLink to="playoffs" class="home-more">Playoff →</PageLink></div>
      {r.status === "done" ? (
        <div class="home-podium">
          <div class="pod gold"><span>Şampiyon</span><b>{name(r.champion)}</b></div>
          <div class="pod"><span>2.</span><b>{name(r.runner_up)}</b></div>
          <div class="pod"><span>3.</span><b>{name(r.third)}</b></div>
        </div>
      ) : r.status === "running" ? (
        <>
          <p class="home-po-big">{r.rounds.find((x) => x.started && !x.done)?.label ?? "Playoff sürüyor"}</p>
          <ul class="home-list">
            {r.teams.filter((t) => t.playoff).sort((a, b) => a.seed - b.seed).map((t) => (
              <li key={t.team} class={t.team === me ? "me" : ""}><span class="muted">{t.seed}.</span> <TeamName team={t.team} />
                <span class="muted small"> {t.place != null ? `${t.place}. oldu` : t.places[0] === t.places[1] ? "" : `${t.places[0]}.–${t.places[1]}. sıra açık`}</span></li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p class="home-po-big">{r.size ? `${r.size} takım playoff'a girer` : "Playoff henüz başlamadı"}</p>
          <p class="muted small" style="margin:0 0 8px">Normal sezon: {r.regular.done}/{r.regular.weeks} hafta tamamlandı. Şu anki sıraya göre:</p>
          <ul class="home-list">
            {[...r.teams].sort((a, b) => a.seed - b.seed).map((t) => (
              <li key={t.team} class={`${t.team === me ? "me" : ""}${r.size && t.seed === r.size ? " line" : ""}`}>
                <span class="muted">{t.seed}.</span> <TeamName team={t.team} />
                {t.line_gap != null && <span class={`small ${t.line_gap >= 0 ? "pos" : "neg"}`}> {t.line_gap > 0 ? "+" : ""}{t.line_gap}</span>}
              </li>
            ))}
          </ul>
          <p class="muted small note">+/−: playoff hattının kaç kategori galibiyeti önünde ya da gerisinde.</p>
        </>
      )}
      {mine && r.status !== "done" && mine.playoff && <p class="small" style="margin:8px 0 0"><b>Sen:</b> {mine.seed}. sıradan playoff'tasın.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- one card per page
function PageCard({ to, children, title }: { to: string; children?: ComponentChildren; title?: string }) {
  return (
    <PageLink to={to} class="home-card">
      <div class="hc-title">{title ?? label(to)}</div>
      <p class="hc-desc">{desc(to)}</p>
      {children && <div class="hc-body">{children}</div>}
      <div class="hc-go">Aç →</div>
    </PageLink>
  );
}
const Line = ({ k, children }: { k: string; children: ComponentChildren }) => <div class="hc-line"><span class="k">{k}</span><span class="v">{children}</span></div>;

function TradeCard({ m }: { m: MovesReport | null }) {
  const last = m?.available ? [...m.trades].sort((a, b) => b.date.localeCompare(a.date))[0] : undefined;
  return (
    <PageCard to="trade">
      {last ? <Line k={`Son takas · ${day(last.date)}`}><TeamName team={last.sides[0].team} plain /> ↔ <TeamName team={last.sides[1]?.team} plain /></Line>
        : <Line k="Bu sezon">ligde takas yok</Line>}
      {m?.available && <Line k="Sezonun takasları">{m.trades.length}</Line>}
    </PageCard>
  );
}

function WhatIfCard({ luck, me }: { luck: LuckReport | null; me: string }) {
  const wk = luck?.available ? luck.weeks[luck.weeks.length - 1] : undefined;
  const row = wk != null ? luck!.byWeek[wk]?.find((x) => x.team === me) : undefined;
  const best = luck?.available ? luck.season[0] : undefined, worst = luck?.available ? luck.season[luck.season.length - 1] : undefined;
  return (
    <PageCard to="whatif">
      {row && <Line k={`${wk}. haftada sen`}>ligin {row.beaten}/{row.of} takımını yenerdin</Line>}
      {best && <Line k="Sezonun en şanslısı"><TeamName team={best.team} plain /> <span class="pos">{signed(best.luck, 1)}</span></Line>}
      {worst && <Line k="En şanssızı"><TeamName team={worst.team} plain /> <span class="neg">{signed(worst.luck, 1)}</span></Line>}
    </PageCard>
  );
}

/** The fixture report tries thousands of schedules: it is worked out after the page is shown. */
function FixtureCard() {
  const [r, setR] = useState<FixtureReport | null>(null);
  useEffect(() => {
    const t = setTimeout(() => { safe<FixtureReport>("/api/fixture").then(setR); }, 400);
    return () => clearTimeout(t);
  }, []);
  const ok = r?.available && r.teams.length > 0;
  const unluckiest = ok ? r!.teams[0] : undefined, luckiest = ok ? r!.teams[r!.teams.length - 1] : undefined;
  return (
    <PageCard to="fixture">
      {!r ? <Line k="Hesaplanıyor">…</Line> : ok ? <>
        <Line k="Fikstürden en çok kazanan"><TeamName team={luckiest!.team} plain /> <span class="pos">{signed(luckiest!.luck, 1)} kategori</span></Line>
        <Line k="En çok kaybeden"><TeamName team={unluckiest!.team} plain /> <span class="neg">{signed(unluckiest!.luck, 1)} kategori</span></Line>
      </> : null}
    </PageCard>
  );
}

function NoMovesCard({ r }: { r: NoMovesReport | null }) {
  if (!r?.available || !r.done.length) return <PageCard to="nomoves" />;
  const best = r.teams[0], worst = r.teams[r.teams.length - 1];
  return (
    <PageCard to="nomoves">
      <Line k="Hamleleri en çok yarayan"><TeamName team={best.team} plain /> <span class={best.own.net > 0 ? "pos" : "muted"}>{half(best.own.net)} kategori</span></Line>
      <Line k={worst.own.net < 0 ? "Hamleleri zarar veren" : "En az yarayan"}><TeamName team={worst.team} plain /> <span class={worst.own.net < 0 ? "neg" : "muted"}>{half(worst.own.net)} kategori</span></Line>
    </PageCard>
  );
}

function PowerCard({ r, me }: { r: Power; me: string }) {
  const top = r.teams.slice(0, 3), mine = r.teams.find((t) => t.team === me);
  const riser = [...r.teams].filter((t) => t.prev_rank != null).sort((a, b) => (b.prev_rank! - b.rank) - (a.prev_rank! - a.rank))[0];
  return (
    <PageCard to="power">
      <ol class="hc-top">{top.map((t) => <li key={t.team}><TeamName team={t.team} plain /> <span class="muted">{t.power.toFixed(1)}</span></li>)}</ol>
      {mine && mine.rank > 3 && <Line k="Sen">{mine.rank}. · {mine.power.toFixed(1)}</Line>}
      {riser && riser.prev_rank! > riser.rank && <Line k="En çok yükselen"><TeamName team={riser.team} plain /> <span class="pos">▲{riser.prev_rank! - riser.rank}</span></Line>}
    </PageCard>
  );
}

function LeadersCard({ r }: { r: LeadersReport | null }) {
  const pts = r?.available ? r.cats.find((c) => c.key === "PTS") ?? r.cats[0] : undefined;
  const p = pts?.rows[0];
  const mgr = r?.managers?.teams[0];
  return (
    <PageCard to="leaders">
      {p && pts && <Line k={`${pts.label} lideri`}><PlayerName k={p.key} name={r!.info[p.key]?.name} /> <span class="muted">{num(p.value, 1)}</span></Line>}
      {mgr && <Line k="Kategorilerde en önde"><TeamName team={mgr.team} plain /> <span class="muted">{mgr.firsts} kategoride 1.</span></Line>}
    </PageCard>
  );
}

function InjuriesCard({ r }: { r: InjuryReport | null }) {
  if (!r?.available) return <PageCard to="injuries" />;
  // old seasons may have no injury data: nothing to show then
  const team = [...r.teams].sort((a, b) => b.lost - a.lost).find((t) => t.lost > 0);
  const pl = [...r.players].sort((a, b) => b.missed - a.missed).find((p) => p.missed > 0);
  if (!team && !pl) return <PageCard to="injuries" />;
  return (
    <PageCard to="injuries">
      {team && <Line k="En çok değer kaybeden"><TeamName team={team.team} plain /> <span class="neg">{signed(-team.lost, 1)}</span></Line>}
      {pl && <Line k="En çok maç kaçıran"><PlayerName k={pl.key} name={pl.name} /> <span class="muted">{pl.missed} maç</span></Line>}
    </PageCard>
  );
}

function DraftCard({ r }: { r: DraftReport | null }) {
  if (!r?.available) return <PageCard to="draft" />;
  const best = [...r.teams].filter((t) => t.team).sort((a, b) => b.total - a.total)[0];
  const steal = [...r.picks].filter((p) => p.known).sort((a, b) => b.surplus - a.surplus)[0];
  return (
    <PageCard to="draft">
      {best && <Line k="Draftı en çok değer üreten"><TeamName team={best.team} plain /> <span class="muted">{signed(best.total, 1)}</span></Line>}
      {steal && <Line k={`Draftın kelepiri · ${steal.overall}. seçim`}><PlayerName k={steal.player.key} name={steal.player.name} /> <span class="pos">{signed(steal.surplus, 1)}</span></Line>}
    </PageCard>
  );
}

function MovesCard({ r }: { r: MovesReport | null }) {
  if (!r?.available) return <PageCard to="moves" />;
  const best = [...r.pickups].sort((a, b) => b.value - a.value)[0];
  const busy = [...r.teams].sort((a, b) => b.adds - a.adds)[0];
  return (
    <PageCard to="moves">
      {best && <Line k={`En iyi ekleme · ${best.team_name}`}><PlayerName k={best.player.key} name={best.player.name} /> <span class="pos">{signed(best.value, 1)}</span></Line>}
      {busy && <Line k="En hareketli takım"><TeamName team={busy.team} plain /> <span class="muted">{busy.adds} ekleme</span></Line>}
    </PageCard>
  );
}
