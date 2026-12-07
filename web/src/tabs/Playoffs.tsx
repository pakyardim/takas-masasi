// "Playoff": the bracket, every playoff game category by category, and the final places.
// Before the playoffs start: today's table with the playoff line.
import { useState } from "preact/hooks";
import { bracketColumns } from "../engine/playoffs";
import { recPct } from "../engine/history";
import { PosterButton } from "../PosterButton";
import { playoffsPoster } from "../posters";
import { api, catByKey, dayLong, fmt, num, pct, rec, store } from "../store";
import type { PlayoffGame, PlayoffReport } from "../types";
import { Card, Empty, ErrorBox, PageHead, RankPill, TableWrap, TeamName, useLoad } from "../ui";
import { PlayoffHistoryCard } from "./PlayoffHistory";

const weeksText = (ws: number[]) => (ws.length > 1 ? `${ws[0]}–${ws[ws.length - 1]}. hafta` : `${ws[0]}. hafta`);
const scoreText = (g: PlayoffGame) => (g.score ? `${g.score.W}-${g.score.L}${g.score.T ? "-" + g.score.T : ""}` : "–");
const isFinal = (g: PlayoffGame) => g.kind === "winners" && g.places[0] === 1 && g.places[1] === 2;

/** The game shown in detail at first: the final when played, else the latest bracket game. */
function firstGame(r: PlayoffReport): PlayoffGame | null {
  const w = r.games.filter((g) => g.kind === "winners");
  return w.find(isFinal) ?? w[w.length - 1] ?? r.games[r.games.length - 1] ?? null;
}

export function Playoffs() {
  const { data: r, error } = useLoad(() => api<PlayoffReport>("/api/playoffs"));
  const [pick, setPick] = useState<string | null>(null);
  const game = r?.available ? r.games.find((g) => g.id === pick) ?? firstGame(r) : null;
  const choose = (id: string) => {
    setPick(id);
    document.getElementById("po-game")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  return (
    <section>
      <PageHead title="Playoff" sub="Eşleşme ağacı, her playoff maçının kategori skorları ve son sıralama.">
        {r?.available && <PosterButton name="playoff" make={() => playoffsPoster(r, game)} />}
      </PageHead>
      {error ? <ErrorBox msg={error} />
        : !r ? <Empty>Yükleniyor…</Empty>
        : !r.available ? (
          <Empty>{store.season.archived
            ? "Bu sezonun playoff haftaları henüz okunmamış. Eklentiyle bu sezonu okumayı tamamla (Geçmiş sezonu oku)."
            : "Lig ayarlarında playoff haftaları bulunamadı. Eklentiyle senkronize et."}</Empty>
        )
        : r.status === "upcoming" ? <Race r={r} />
        : <Played r={r} game={game} onPick={choose} />}
      <PlayoffHistoryCard />
    </section>
  );
}

// ---------------------------------------------------------------- before the playoffs
function Race({ r }: { r: PlayoffReport }) {
  const me = store.league.my_team;
  const ws = r.rounds.flatMap((x) => x.weeks);
  const left = r.regular.weeks - r.regular.done;
  const gap = (g: number | null) => (g === null ? "–" : <b class={g > 0 ? "pos" : g < 0 ? "neg" : ""}>{g > 0 ? "+" : g < 0 ? "−" : ""}{num(Math.abs(g), g % 1 ? 1 : 0)}</b>);
  return (
    <>
      <div class="summary">
        <div class="stat-card"><div class="k">Playoff haftaları</div><div class="v">{weeksText(ws)}</div><div class="muted small">{r.rounds.map((x) => x.label).join(" · ")}</div></div>
        <div class="stat-card"><div class="k">Normal sezonda kalan</div><div class="v">{left} hafta</div><div class="muted small">{r.regular.done}/{r.regular.weeks} hafta tamamlandı</div></div>
        <div class="stat-card"><div class="k">Playoff'a giren</div><div class="v">{r.size ? `${r.size} takım` : "?"}</div>
          <div class="muted small">{!r.size ? "lig ayarlarından henüz okunmadı" : r.byes ? `ilk ${r.byes} takım ilk turda bay geçer` : "ilk turda bay yok"}</div></div>
      </div>
      <Card title="Bugünkü sıralamayla">
        <TableWrap>
          <thead><tr><th>#</th><th class="l">Takım</th><th>Rekor</th><th>Oran</th>{r.size ? <th>Playoff hattına</th> : null}</tr></thead>
          <tbody>
            {r.teams.map((t) => (
              <tr key={t.team} class={[t.team === me ? "me" : "", r.size && t.seed === r.size + 1 ? "cutline" : ""].join(" ")}>
                <td><RankPill n={t.seed} /></td>
                <td class="l"><TeamName team={t.team} />{r.size && t.seed <= r.byes ? <span class="badge">bay</span> : null}</td>
                <td>{rec(t.record)}</td>
                <td>{pct(recPct(t.record))}</td>
                {r.size ? <td>{gap(t.line_gap)}</td> : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <p class="muted small note">
          Sıra: normal sezon H2H kategori oranı (Puan Durumu ile aynı); Yahoo eşitlikleri farklı bozabilir.
          {r.size
            ? ` Kesik çizginin üstü playoff'ta. Playoff hattına: hattın üstündekiler için ilk dışarıda kalan takımla, altındakiler için playoff'a giren son takımla aradaki kategori galibiyeti farkı.${r.size_from === "settings" ? "" : " Takım sayısı geçen playoff maçlarından çıkarıldı."}`
            : " Playoff'a kaç takımın gireceği lig ayarlarından henüz okunmadı: eklentiyi 0.11.2 sürümüne güncelleyip senkronize edince hat görünür."}
        </p>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- playoffs played (or under way)
function Played({ r, game, onPick }: { r: PlayoffReport; game: PlayoffGame | null; onPick: (id: string) => void }) {
  const others = r.games.filter((g) => g.kind !== "winners");
  return (
    <>
      <Summary r={r} />
      <Card title="Eşleşme ağacı">
        <Bracket r={r} sel={game?.id ?? null} onPick={onPick} />
        {others.length > 0 && <>
          <h3 style="margin:16px 0 8px">Sıralama maçları</h3>
          <TableWrap>
            <thead><tr><th class="l">Maç</th><th>Hafta</th><th class="l">Takım</th><th>Skor</th><th class="l">Takım</th></tr></thead>
            <tbody>
              {others.map((g) => (
                <tr key={g.id} class={`rowlink ${game?.id === g.id ? "selected" : ""}`} onClick={() => onPick(g.id)}>
                  <td class="l"><b>{g.label}</b>{g.kind === "consolation" ? <span class="hmgr">playoff dışı</span> : null}</td>
                  <td>{weeksText(g.weeks)}</td>
                  <td class={`l ${g.winner && g.winner !== g.a ? "loss" : ""}`}><TeamName team={g.a} /></td>
                  <td><b>{scoreText(g)}</b></td>
                  <td class={`l ${g.winner && g.winner !== g.b ? "loss" : ""}`}><TeamName team={g.b} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </>}
        <p class="muted small note">
          Sayı: normal sezon sırası (H2H kategori; playoff takımları önde, ilk turda bay geçenler en önde). Skor: kazanılan kategori sayısı, Yahoo'nun haftalık toplamlarından.
          Bir maça tıklayınca kategori ayrıntısı aşağıda açılır.
          {r.games.some((g) => g.tie) ? " Berabere biten maçta üst sıradaki takım tur atlamış sayıldı (Yahoo'nun eşitlik kuralı okunmuyor)." : ""}
        </p>
      </Card>
      {game && <GameCard r={r} g={game} onPick={onPick} />}
      <Places r={r} />
    </>
  );
}

function Summary({ r }: { r: PlayoffReport }) {
  const team = (k: string | null) => (k ? r.teams.find((t) => t.team === k) ?? null : null);
  const fin = r.games.find(isFinal);
  const leader = r.teams.find((t) => t.seed === 1);
  if (r.status === "done") {
    const ch = team(r.champion), ru = team(r.runner_up), th = team(r.third);
    const tile = (k: string, t: typeof ch, s: string) => (
      <div class="stat-card"><div class="k">{k}</div><div class="v" style="font-size:20px">{t ? <TeamName team={t.team} /> : "–"}</div><div class="muted small">{t ? s : ""}</div></div>
    );
    return (
      <div class="summary">
        {tile("Şampiyon", ch, ch ? `normal sezon ${ch.seed}.${fin?.score ? ` · final ${Math.max(fin.score.W, fin.score.L)}-${Math.min(fin.score.W, fin.score.L)}` : ""}` : "")}
        {tile("İkinci", ru, ru ? `normal sezon ${ru.seed}.` : "")}
        {tile("Üçüncü", th, th ? `normal sezon ${th.seed}.${th.by_seed ? " · 3.lük maçı yok" : ""}` : "")}
        {tile("Normal sezon lideri", leader ?? null, leader?.place ? `playoff'u ${leader.place}. bitirdi` : "")}
      </div>
    );
  }
  const cur = r.rounds.find((x) => x.started && !x.done) ?? r.rounds.find((x) => !x.started);
  // teams still playing for 1st
  const alive = r.teams.filter((t) => t.places[0] === 1 && t.place === null).length;
  return (
    <div class="summary">
      <div class="stat-card"><div class="k">Şu anki tur</div><div class="v">{cur?.label ?? "–"}</div><div class="muted small">{cur ? weeksText(cur.weeks) + (cur.start ? ` · ${dayLong(cur.start)} – ${dayLong(cur.end!)}` : "") : ""}</div></div>
      <div class="stat-card"><div class="k">Şampiyonluk için kalan</div><div class="v">{alive} takım</div><div class="muted small">{r.size} takımlı playoff</div></div>
      <div class="stat-card"><div class="k">Normal sezon lideri</div><div class="v" style="font-size:20px">{leader ? <TeamName team={leader.team} /> : "–"}</div><div class="muted small">{leader ? rec(leader.record) : ""}</div></div>
    </div>
  );
}

function Bracket({ r, sel, onPick }: { r: PlayoffReport; sel: string | null; onPick: (id: string) => void }) {
  const games = new Map(r.games.map((g) => [g.id, g]));
  const seed = Object.fromEntries(r.teams.map((t) => [t.team, t.seed]));
  const row = (g: PlayoffGame, t: string) => {
    const s = g.score ? (t === g.a ? g.score.W : g.score.L) : null;
    return (
      <div class={`bk-team ${g.winner ? (g.winner === t ? "win" : "lose") : ""}`}>
        <span class="seed">{seed[t]}</span><span class="nm"><TeamName team={t} /></span><span class="sc">{s ?? "–"}</span>
      </div>
    );
  };
  return (
    <div class="bracket">
      {bracketColumns(r).map(({ round, nodes }) => (
        <div class="bk-col" key={round.round}>
          <div class="bk-head">{round.label}<span>{weeksText(round.weeks)}{round.start ? ` · ${dayLong(round.start)} – ${dayLong(round.end!)}` : ""}</span></div>
          <div class="bk-slots">
            {nodes.map((x, i) => {
              const g = x?.game ? games.get(x.game) : undefined;
              return (
                <div class="bk-slot" key={i}>
                  {!x ? <div class="bk-tbd">belli değil</div>
                    : x.bye ? <div class="bk-bye"><span class="seed">{seed[x.bye]}</span><span class="nm"><TeamName team={x.bye} /></span><span class="tag">bay</span></div>
                    : g ? (
                      <div class={`bk-game ${sel === g.id ? "sel" : ""}`} role="button" tabIndex={0} title="Kategori ayrıntısı"
                        onClick={() => onPick(g.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(g.id); } }}>
                        {row(g, g.a)}{row(g, g.b)}
                        {!g.done ? <div class="bk-note">hafta sürüyor</div> : g.tie ? <div class="bk-note">berabere: üst sıradaki tur atladı</div> : null}
                      </div>
                    ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {r.status === "done" && r.champion && (
        <div class="bk-col champ">
          <div class="bk-head">Şampiyon<span>{store.season.label}</span></div>
          <div class="bk-slots"><div class="bk-slot"><div class="bk-bye bk-champ"><span class="seed">{seed[r.champion]}</span><span class="nm"><TeamName team={r.champion} /></span></div></div></div>
        </div>
      )}
    </div>
  );
}

function GameCard({ r, g, onPick }: { r: PlayoffReport; g: PlayoffGame; onPick: (id: string) => void }) {
  const name = (t: string) => store.teamName[t] ?? t;
  const round = r.rounds.find((x) => x.round === g.round);
  const a = g.score?.W ?? "–", b = g.score?.L ?? "–";
  const foot = !g.done ? "Hafta sürüyor: şu anki toplamlar"
    : g.tie ? `Berabere · ${name(g.winner!)} üst sırada olduğu için tur atlamış sayıldı`
    : `${name(g.winner!)} kazandı${isFinal(g) ? " · şampiyon" : ""}`;
  return (
    <div class="card" id="po-game">
      <div class="card-title-row">
        <h3 style="margin:0">Maç ayrıntısı</h3>
        <select value={g.id} onChange={(e) => onPick(e.currentTarget.value)} style="max-width:100%">
          {r.games.map((x) => <option value={x.id} key={x.id}>{x.label} ({weeksText(x.weeks)}): {name(x.a)} – {name(x.b)}</option>)}
        </select>
      </div>
      <div class="scoreboard" style="margin-top:10px">
        <div class="sb-title">{g.label} · {weeksText(g.weeks)}{round?.start ? ` · ${dayLong(round.start)} – ${dayLong(round.end!)}` : ""}</div>
        <div class="sb-row">
          <div class="sb-team"><TeamName team={g.a} /></div><div class="sb-score">{a}</div><div class="sb-vs">vs</div><div class="sb-score">{b}</div><div class="sb-team"><TeamName team={g.b} /></div>
        </div>
        <div class={`sb-foot ${g.done ? "W" : ""}`}>{foot}{g.score?.T ? ` · ${g.score.T} kategori berabere` : ""}</div>
      </div>
      {g.categories ? (
        <TableWrap>
          <thead><tr><th>Takım</th>{g.categories.map((c) => <th key={c.key}>{catByKey(c.key)?.label ?? c.key}</th>)}</tr></thead>
          <tbody>
            <tr><td><TeamName team={g.a} /></td>{g.categories.map((c) => <td key={c.key} class={c.result === "W" ? "win" : ""}>{fmt(c.key, c.a, "total")}</td>)}</tr>
            <tr><td><TeamName team={g.b} /></td>{g.categories.map((c) => <td key={c.key} class={c.result === "L" ? "win" : ""}>{fmt(c.key, c.b, "total")}</td>)}</tr>
          </tbody>
        </TableWrap>
      ) : <p class="muted">Bu haftanın toplamları kayıtlı değil.</p>}
      <p class="muted small note">Mavi: kategoriyi kazanan. Haftalık toplamlar Yahoo'nun maç sayfasından.</p>
    </div>
  );
}

function Places({ r }: { r: PlayoffReport }) {
  const me = store.league.my_team;
  const delta = (d: number) => (d > 0 ? <span class="delta pos">▲{d}</span> : d < 0 ? <span class="delta neg">▼{-d}</span> : <span class="muted">·</span>);
  const played = (x: [number, number, number]) => x[0] + x[1] + x[2] > 0;
  return (
    <Card title={r.status === "done" ? "Son sıralama" : "Sıralama (playoff sürüyor)"}>
      <TableWrap>
        <thead><tr><th>Sıra</th><th class="l">Takım</th><th>Normal sezon</th><th>Normal sezon rekoru</th><th>Playoff maçları</th><th>Playoff kategori</th><th>Değişim</th></tr></thead>
        <tbody>
          {r.teams.map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td>{t.place ? <><RankPill n={t.place} />{t.by_seed ? <span class="muted">*</span> : null}</> : <span class="muted">{t.places[0]}–{t.places[1]}</span>}</td>
              <td class="l"><TeamName team={t.team} />{!t.playoff ? <span class="hmgr">playoff dışı</span> : t.bye ? <span class="hmgr">ilk turda bay</span> : null}</td>
              <td>{t.seed}.</td>
              <td>{rec(t.record)}</td>
              <td>{played(t.games) ? rec(t.games) : "–"}</td>
              <td>{played(t.cats) ? rec(t.cats) : "–"}</td>
              <td>{t.place ? delta(t.seed - t.place) : ""}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        Sıra maçlarla belirlenir: kazanan üstteki, kaybeden alttaki sıralar için oynar.
        {r.teams.some((t) => t.by_seed) ? " *: bu sıra için maç oynanmadı, normal sezon sırası geçerli." : ""}
        {" "}Değişim: normal sezon sırasına göre. Playoff maçları ve kategori rekoru sıralama maçlarını da içerir.
        {r.size_from === "games" ? " Playoff takımları maçlardan çıkarıldı (lig ayarlarındaki takım sayısı okunmadı)." : ""}
      </p>
    </Card>
  );
}
