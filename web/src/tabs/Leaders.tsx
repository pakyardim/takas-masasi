// "Kategori Liderleri": the best players in every category (per game), and the fantasy teams in
// front in each category over the season.
import { useEffect, useState } from "preact/hooks";
import { PosterButton } from "../PosterButton";
import { leadersPoster, managerLeadersPoster } from "../posters";
import { api, fmt, registerPlayers, store } from "../store";
import type { LeaderCat, LeadersReport, ManagerLeaders } from "../types";
import { Card, Empty, ErrorBox, PageHead, PlayerLabel, RankPill, TableWrap, TeamName } from "../ui";

type Period = LeadersReport["period"];
export const PERIOD_LABEL: Record<Period, string> = { season: "Sezon", last30: "Son 30 gün", last14: "Son 14 gün", last7: "Son 7 gün" };

/** A leader's value: ratio categories as a share, the rest per game. */
export const leaderValue = (c: { key: string; ratio: boolean }, v: number) => (c.ratio ? fmt(c.key, v) : v.toFixed(1));

export function Leaders() {
  const [period, setPeriod] = useState<Period>("season");
  const [scope, setScope] = useState<"all" | "rostered">("all");
  const [view, setView] = useState<"players" | "managers">("players");
  const [r, setR] = useState<LeadersReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api<LeadersReport>(`/api/leaders?period=${period}&scope=${scope}`)
      .then((d) => { if (!alive) return; if (d.available) registerPlayers(d.info); setR(d); setError(null); })
      .catch((e) => alive && setError(String(e.message || e)));
    return () => { alive = false; };
  }, [period, scope]);

  return (
    <section>
      <PageHead title="Kategori Liderleri" sub="Her kategoride maç başı en iyi oyuncular ve kategori kategori fantasy takımları.">
        {r?.available && (view === "managers" && r.managers
          ? <PosterButton name="kategori-liderleri-menajerler" make={() => managerLeadersPoster(r.managers!, r.cats)} />
          : <PosterButton name="kategori-liderleri" make={() => leadersPoster(r)} />)}
      </PageHead>
      {error ? <ErrorBox msg={error} /> : !r ? <Empty>Yükleniyor…</Empty> : !r.available ? <Empty>Bu sezon için oyuncu ortalamaları yok. Eklentiyle senkronize et.</Empty> : <>
        <div class="toolbar">
          <label>Göster
            <select value={view} onChange={(e) => setView(e.currentTarget.value as "players" | "managers")}>
              <option value="players">Oyuncular</option>
              {r.managers && <option value="managers">Menajerler</option>}
            </select>
          </label>
          {view === "players" && <>
          <label>Dönem
            <select value={period} onChange={(e) => setPeriod(e.currentTarget.value as Period)}>
              {r.periods.map((p) => <option value={p} key={p}>{PERIOD_LABEL[p]}</option>)}
            </select>
          </label>
          <label>Oyuncular
            <select value={scope} onChange={(e) => setScope(e.currentTarget.value as "all" | "rostered")} disabled={period !== "season"}>
              <option value="all">Ligdeki tüm oyuncular</option>
              <option value="rostered">Yalnızca kadrolardakiler</option>
            </select>
          </label>
          </>}
        </div>
        {view === "managers" && r.managers ? <Managers m={r.managers} r={r} /> : <>
        <div class="leaders-grid">
          {r.cats.map((c) => <CatCard key={c.key} c={c} />)}
        </div>
        <p class="muted small note">
          {PERIOD_LABEL[r.period]} ortalamaları, {r.scope === "all" ? "ligin oyuncu listesindeki herkes (serbest oyuncular dahil)" : "yalnızca bugün bir kadroda olan oyuncular"}.
          {" "}Sıralamaya giren: en çok maç oynayanın ({r.max_gp}) en az yarısı kadar, yani {r.min_gp}+ maç oynayan {r.pool} oyuncu.
          {" "}Yüzde kategorilerinde bu oyuncuların ortanca deneme sayısı, top kaybında ortanca süre de şart; her kartın altında yazıyor.
          {" "}Takım: oyuncunun bugünkü fantasy takımı{store.season.archived ? " (eski sezonda sezon sonu kadrosu)" : ""}.
          {r.team_weeks ? ` Takımlarda: sezon toplamında (rotisserie gibi) kategoride önde olan ilk 3 fantasy takımı.` : ""}
          {r.periods.length === 1 && !store.season.archived ? "" : r.periods.length === 1 ? " Eski sezonlarda yalnızca sezon ortalamaları var." : " Son 30/14/7 gün ortalamaları yalnızca kadrolu oyuncular için var."}
        </p>
        </>}
      </>}
    </section>
  );
}

function CatCard({ c }: { c: LeaderCat }) {
  const me = store.league.my_team;
  return (
    <div class="card">
      <h3>{c.label}{!c.higher ? <span class="muted small"> · az olan iyi</span> : null}</h3>
      <TableWrap>
        <thead><tr><th>#</th><th class="l">Oyuncu</th><th class="l">Takım</th><th>Maç</th><th>{c.ratio ? "Oran" : "Maç başı"}</th></tr></thead>
        <tbody>
          {c.rows.map((x) => (
            <tr key={x.key} class={x.owner && x.owner === me ? "me" : ""}>
              <td>{x.rank}</td>
              <td class="l"><PlayerLabel k={x.key} /></td>
              <td class="l lead-team">{x.owner ? <TeamName team={x.owner} /> : <span class="muted">serbest</span>}</td>
              <td>{x.gp}</td>
              <td><b>{leaderValue(c, x.value)}</b>{c.ratio ? <small class="lead-sub">{x.made!.toFixed(1)}/{x.att!.toFixed(1)}</small> : null}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {c.teams.length > 0 && (
        <p class="lead-teams small">
          <span class="muted">Takımlarda:</span>
          {c.teams.map((t) => <span key={t.team}>{t.rank}. <TeamName team={t.team} /> <span class="muted">{t.value === null ? "–" : fmt(c.key, t.value, "total")}</span></span>)}
        </p>
      )}
      <p class="muted small note">{c.rule} · {c.eligible} oyuncu</p>
    </div>
  );
}

const recText = (r: [number, number, number]) => `${r[0]}-${r[1]}${r[2] ? `-${r[2]}` : ""}`;

function Managers({ m, r }: { m: ManagerLeaders; r: LeadersReport }) {
  const me = store.league.my_team;
  const label = (k: string) => r.cats.find((c) => c.key === k)?.label ?? k;
  return <>
    <Card title="Kategori kategori takımlar">
      <TableWrap class="mgr-table">
        <thead><tr><th>#</th><th class="l">Takım</th><th>Ort. sıra</th><th>1.lik</th>
          {r.cats.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>
          {m.teams.map((t, i) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td>{i + 1}</td>
              <td class="l"><TeamName team={t.team} /></td>
              <td><b>{t.avg_rank.toFixed(1)}</b></td>
              <td>{t.firsts || "–"}</td>
              {r.cats.map((c) => {
                const x = t.cats[c.key];
                return (
                  <td key={c.key} class={x?.rank === 1 ? "win" : ""}>
                    {x?.value === null || !x ? "–" : fmt(c.key, x.value, "total")} <RankPill n={x?.rank || "–"} />
                    {m.weeks ? <small class="lead-sub">{recText(x?.rec ?? [0, 0, 0])}</small> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        Her hücre: sezon toplamı (yüzdelerde sezon oranı) ve o kategoride takımlar arası sırası (rotisserie gibi){m.weeks ? `; altında o kategoride haftalık eşleşmelerdeki galibiyet-mağlubiyet(-beraberlik) rekoru (${m.weeks} biten hafta)` : ""}.
        {" "}Ort. sıra: kategorilerdeki sıraların ortalaması. Top kaybında az olan önde.{store.season.archived ? " Playoff hariç normal sezon." : ""}
      </p>
    </Card>
    <div class="leaders-grid">
      <Card title="Kategori liderleri">
        <TableWrap>
          <thead><tr><th class="l">Kategori</th><th class="l">Takım</th><th>Sezon</th><th>2. ile fark</th></tr></thead>
          <tbody>
            {r.cats.map((c) => {
              const ordered = m.teams.filter((t) => t.cats[c.key]?.value !== null).sort((a, b) => a.cats[c.key].rank - b.cats[c.key].rank);
              const a = ordered[0], b = ordered[1];
              const gap = a && b ? Math.abs((a.cats[c.key].value ?? 0) - (b.cats[c.key].value ?? 0)) : null;
              return (
                <tr key={c.key} class={a && a.team === me ? "me" : ""}>
                  <td class="l"><b>{c.label}</b></td>
                  <td class="l">{a ? <TeamName team={a.team} /> : "–"}</td>
                  <td>{a ? fmt(c.key, a.cats[c.key].value, "total") : "–"}</td>
                  <td>{gap === null ? "–" : fmt(c.key, gap, "total")}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </Card>
      {m.best_weeks.length > 0 && (
        <Card title="Haftalık rekorlar">
          <TableWrap>
            <thead><tr><th class="l">Kategori</th><th class="l">Takım</th><th>Hafta</th><th>Değer</th></tr></thead>
            <tbody>
              {m.best_weeks.map((b) => (
                <tr key={b.key} class={b.team === me ? "me" : ""}>
                  <td class="l"><b>{label(b.key)}</b></td>
                  <td class="l"><TeamName team={b.team} /></td>
                  <td>{b.week}</td>
                  <td><b>{fmt(b.key, b.value, "total")}</b></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <p class="muted small note">Bitmiş normal sezon haftalarında bir takımın bir haftada yaptığı en yüksek toplam (top kaybında en düşük).</p>
        </Card>
      )}
    </div>
  </>;
}
