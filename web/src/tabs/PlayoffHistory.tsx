// "Playoff geçmişi": every old season's champions and, per manager, titles, finals and playoff
// record. Loads each season's file (the same ones as "Tüm sezonlar"), so it waits for a click.
import { useState } from "preact/hooks";
import { recPct, type PlayoffHistory, type PlayoffWho } from "../engine/history";
import { PosterButton } from "../PosterButton";
import { playoffHistoryPoster } from "../posters";
import { loadPlayoffHistory, pct, rec, store } from "../store";
import { ErrorBox, RankPill, TableWrap } from "../ui";

const norm = (s: string) => s.trim().toLocaleLowerCase("tr");

/** An old season's team: picture, name and (under it) the manager. Not a link: the team keys
 *  belong to that season, not to the one on screen. */
function Who({ w, sub, by }: { w: PlayoffWho | null; sub?: string; by: PlayoffHistory["by"] }) {
  if (!w) return <span class="muted">–</span>;
  return (
    <span class="tname">
      {w.logo ? <img class="tlogo" src={w.logo} width={24} height={24} alt="" loading="lazy" /> : <span class="tlogo ph" style="width:24px;height:24px;font-size:11px">{w.name.slice(0, 1)}</span>}
      <span><b>{w.name}</b><span class="hmgr">{[by === "manager" ? w.manager : "", sub].filter(Boolean).join(" · ")}</span></span>
    </span>
  );
}

export function PlayoffHistoryCard() {
  const [h, setH] = useState<PlayoffHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!store.history.length) return null;
  const load = () => {
    setBusy(true);
    loadPlayoffHistory().then(setH).catch((e) => setError(String(e.message || e))).finally(() => setBusy(false));
  };
  const mine = norm(store.league.teams.find((t) => t.key === store.league.my_team)?.manager ?? "");
  return (
    <div class="card">
      <div class="card-title-row">
        <h3 style="margin:0">Playoff geçmişi</h3>
        {h && h.seasons.length > 0 && <PosterButton name="playoff-gecmisi" make={() => playoffHistoryPoster(h)} />}
      </div>
      {error ? <ErrorBox msg={error} /> : !h ? (
        <p class="muted small" style="margin:6px 0 0">
          Okunmuş {store.history.length} eski sezonun playoff'ları: her sezonun şampiyonu ve finali, menajer bazında şampiyonluk, final ve playoff rekoru.
          {" "}<button class="primary" style="margin-left:8px;padding:6px 16px" onClick={load} disabled={busy}>{busy ? "Yükleniyor…" : "Göster"}</button>
        </p>
      ) : !h.seasons.length ? <p class="muted small" style="margin:6px 0 0">Eski sezonların playoff haftaları henüz okunmamış.</p> : <>
        <TableWrap>
          <thead><tr><th class="l">Sezon</th><th class="l">Şampiyon</th><th>Final</th><th class="l">İkinci</th><th class="l">Üçüncü</th><th class="l">Normal sezon lideri</th></tr></thead>
          <tbody>
            {h.seasons.map((s) => (
              <tr key={s.league_id}>
                <td class="l"><b>{s.label}</b><span class="hmgr">{s.size ? `${s.size} takım` : ""}</span></td>
                <td class="l"><Who w={s.champion} by={h.by} sub={s.champion ? `${s.champion.seed}. sıradan` : undefined} /></td>
                <td><b>{s.final ? `${s.final.W}-${s.final.L}${s.final.T ? "-" + s.final.T : ""}` : "–"}</b></td>
                <td class="l"><Who w={s.runner_up} by={h.by} /></td>
                <td class="l"><Who w={s.third} by={h.by} /></td>
                <td class="l"><Who w={s.leader} by={h.by} sub={s.leader?.place ? `playoff'u ${s.leader.place}. bitirdi` : undefined} /></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <div style="height:12px" />
        <TableWrap>
          <thead>
            <tr>
              <th class="l">{h.by === "manager" ? "Menajer" : "Takım"}</th><th>Şampiyonluk</th><th>Final</th><th>İlk 3</th><th>Playoff</th>
              <th>Maç rekoru</th><th>Kategori</th><th>En iyi</th>
              {h.seasons.map((s) => <th key={s.league_id}>{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {h.rows.map((row, i) => (
              <tr key={row.key} class={h.by === "manager" && mine && row.key === mine ? "me" : ""}>
                <td class="l"><RankPill n={i + 1} /> <b>{row.label}</b>{h.by === "manager" ? <span class="hmgr">{row.name}</span> : null}</td>
                <td><b class={row.titles ? "pos" : "muted"}>{row.titles || "–"}</b></td>
                <td>{row.finals || "–"}</td>
                <td>{row.podiums || "–"}</td>
                <td>{row.appearances}/{row.seasons}</td>
                <td>{row.games.some(Boolean) ? <>{rec(row.games)} <span class="muted small">{pct(recPct(row.games))}</span></> : "–"}</td>
                <td>{row.games.some(Boolean) ? rec(row.cats) : "–"}</td>
                <td>{row.best ? `${row.best}.` : "–"}</td>
                {h.seasons.map((s) => {
                  const x = row.by_season[s.league_id];
                  return (
                    <td key={s.league_id} class="heat" title={x?.name}>
                      {x ? <><span class={x.place === 1 ? "pos" : ""}>{x.place ? `${x.place}.` : "–"}</span><small>{x.playoff ? `${x.seed}. sıradan` : "playoff dışı"}</small></> : <span class="muted">–</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <p class="muted small note">
          {h.by === "manager" ? "Sezonlar menajer adına göre birleştirildi." : "Bazı sezonlarda menajer adı okunamadığı için sezonlar takım adına göre birleştirildi."}
          {" "}Playoff: playoff'a kaldığı sezon / okunmuş sezon. Maç ve kategori rekoru playoff takımları arasındaki maçlardan (3.lük, 5.lik maçları dahil).
          Sezon sütunu: playoff sonundaki sıra ve normal sezon sırası. Sıralama: şampiyonluk, final, ilk 3, playoff sayısı. Güncel sezon bu tabloda yok.
        </p>
      </>}
    </div>
  );
}
