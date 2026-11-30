// "Tüm sezonlar": every old season side by side, one row per manager. Loads each season's file,
// so it waits for a click.
import { useState } from "preact/hooks";
import type { AllTime } from "../engine/history";
import { PosterButton } from "../PosterButton";
import { allTimePoster } from "../posters";
import { loadAllTime, pct, rec, signed, store } from "../store";
import { ErrorBox, RankPill, TableWrap } from "../ui";

const tone = (x: number, eps = 0.05) => (x > eps ? "pos" : x < -eps ? "neg" : "");
const norm = (s: string) => s.trim().toLocaleLowerCase("tr");

export function AllSeasonsCard() {
  const [a, setA] = useState<AllTime | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!store.history.length) return null;
  const load = () => {
    setBusy(true);
    loadAllTime().then(setA).catch((e) => setError(String(e.message || e))).finally(() => setBusy(false));
  };
  const mine = norm(store.league.teams.find((t) => t.key === store.league.my_team)?.manager ?? "");
  return (
    <div class="card">
      <div class="card-title-row">
        <h3 style="margin:0">Tüm sezonlar</h3>
        {a && a.rows.length > 0 && <PosterButton name="tum-sezonlar" make={() => allTimePoster(a)} />}
      </div>
      {error ? <ErrorBox msg={error} /> : !a ? (
        <p class="muted small" style="margin:6px 0 0">
          Okunmuş {store.history.length} eski sezon yan yana: her sezonun sırası, normal sezon rekoru, herkese karşı oranı ve şans, menajer bazında.
          {" "}<button class="primary" style="margin-left:8px;padding:6px 16px" onClick={load} disabled={busy}>{busy ? "Yükleniyor…" : "Göster"}</button>
        </p>
      ) : !a.rows.length ? <p class="muted small" style="margin:6px 0 0">Eski sezonların haftaları henüz okunmamış.</p> : <>
        <TableWrap>
          <thead>
            <tr>
              <th class="l">{a.by === "manager" ? "Menajer" : "Takım"}</th>
              {a.seasons.map((s) => <th key={s.league_id}>{s.label}</th>)}
              <th>Rekor</th><th>Herkese karşı</th><th>Şans</th><th>1.lik</th><th>En iyi</th>
            </tr>
          </thead>
          <tbody>
            {a.rows.map((row, i) => (
              <tr key={row.key} class={a.by === "manager" && mine && row.key === mine ? "me" : ""}>
                <td class="l"><RankPill n={i + 1} /> <b>{row.label}</b>{a.by === "manager" ? <span class="hmgr">{row.seasons[0].name}</span> : null}</td>
                {a.seasons.map((s) => {
                  const x = row.seasons.find((y) => y.league_id === s.league_id);
                  return (
                    <td key={s.league_id} class="heat" title={x ? `${x.name}: ${x.place_from === "yahoo" ? "Yahoo sırası" : "normal sezon sırası"}` : undefined}>
                      {x ? <>{x.place}.<small>{rec(x.record)}</small></> : <span class="muted">–</span>}
                    </td>
                  );
                })}
                <td>{rec(row.record)} <span class="muted small">{pct(row.pct)}</span></td>
                <td><b>{pct(row.allplay_pct)}</b></td>
                <td><b class={tone(row.luck)}>{signed(row.luck, 1)}</b></td>
                <td>{row.firsts || "–"}</td>
                <td>{Number.isFinite(row.best) ? `${row.best}.` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <p class="muted small note">
          {a.by === "manager" ? "Sezonlar menajer adına göre birleştirildi." : "Bazı sezonlarda menajer adı okunamadığı için sezonlar takım adına göre birleştirildi; adını değiştiren takım ayrı satırda görünür."}
          {" "}Sezon sütunu: sıra (Yahoo'nun sezon sonu puan durumu, playoff dahil; okunamadıysa normal sezon H2H sırası) ve altında normal sezon kategori rekoru.
          Rekor ve herkese karşı oranı biten sezonların normal sezonları toplamı; sıralama herkese karşı orana göre. Güncel sezon bu tabloda yok.
        </p>
      </>}
    </div>
  );
}
