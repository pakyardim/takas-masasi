// "Hamle Etkisi": every week replayed with the rosters the teams started it with.
import { useState } from "preact/hooks";
import type { NmGame, NmPlayer, NmTeamWeek, NoMovesReport, NoMovesWeek } from "../engine/nomoves";
import { PosterButton } from "../PosterButton";
import { half, nmShade, nmStat, nmWinner, noMovesPoster } from "../posters";
import { api, catByKey, dayLong, fmt, num, rec, registerPlayers, scoreText, store } from "../store";
import { Card, Empty, ErrorBox, PageHead, PlayerName, RankPill, TableWrap, TeamName, useLoad } from "../ui";

const tone = (v: number) => (v > 0.001 ? "pos" : v < -0.001 ? "neg" : "");
const Half = ({ x }: { x: number }) => <b class={tone(x)}>{half(x)}</b>;
const weekLabel = (w: NoMovesWeek) => `${w.week}. hafta · ${dayLong(w.start)} – ${dayLong(w.end)}${w.complete ? "" : " (sürüyor)"}`;

export function NoMoves() {
  const { data: r, error } = useLoad(() => api<NoMovesReport>("/api/nomoves").then((d) => { registerPlayers(d.info); return d; }));
  const [picked, setPicked] = useState<number | null>(null);
  const wk = r?.weeks.find((w) => w.week === picked) ?? [...(r?.weeks ?? [])].reverse().find((w) => w.complete) ?? r?.weeks[r.weeks.length - 1];
  return (
    <section>
      <PageHead title="Hamle Etkisi" sub="Hafta içinde hiç add/drop yapılmasaydı: herkes haftaya başladığı kadroyla oynasaydı maçlar kaç kaç biterdi?">
        {r?.available && wk && <PosterButton name="hamle-etkisi" make={() => noMovesPoster(r, wk)} />}
      </PageHead>
      {error ? <ErrorBox msg={error} />
        : !r ? <Empty>Yükleniyor…</Empty>
        : !r.available || !wk ? <Empty>Henüz okunmuş bir hafta yok.</Empty>
        : <>
          {r.missing > 0 && (
            <div class="warn">
              ⚠ Bırakılan oyuncuların <b>{num(r.missing)}</b> gününün kutu skoru henüz okunmadı; bu günlerdeki maçlar hamlesiz skorlara girmedi.
              Senkron uygulaması açıkken eklentiyle senkronize et ya da <code>.venv/bin/python -m backend.gamelogs</code> komutunu çalıştır.
            </div>
          )}
          {r.done.length > 0 && <>
            <Summary r={r} />
            <Own r={r} />
            <Cats r={r} />
            <League r={r} />
          </>}
          <Weeks r={r} wk={wk} onPick={setPicked} />
          <How r={r} />
        </>}
    </section>
  );
}

function Summary({ r }: { r: NoMovesReport }) {
  const best = r.teams[0], worst = r.teams[r.teams.length - 1];
  const leader = [...r.teams].sort((a, b) => a.frozen.rank - b.frozen.rank)[0];
  const games = r.weeks.filter((w) => w.complete).flatMap((w) => w.games);
  const flipped = games.filter((g) => g.flipped).length;
  return (
    <div class="facts" style="margin-bottom:14px">
      <div class="fact"><div class="k">Hamleleri en çok yarayan</div><div class="v"><TeamName team={best.team} /></div>
        <div class="s"><Half x={best.own.net} /> kategori · {best.adds} ekleme</div></div>
      <div class="fact"><div class="k">{worst.own.net < 0 ? "Hamleleri zarar veren" : "Hamleleri en az yarayan"}</div><div class="v"><TeamName team={worst.team} /></div>
        <div class="s"><Half x={worst.own.net} /> kategori · {worst.adds} ekleme</div></div>
      <div class="fact"><div class="k">Hamlesiz ligin lideri</div><div class="v"><TeamName team={leader.team} /></div>
        <div class="s">{rec(leader.frozen.record)} · gerçekte {leader.real.rank}. ({rec(leader.real.record)})</div></div>
      <div class="fact"><div class="k">Sonucu değişen maç</div><div class="v">{flipped} / {games.length}</div>
        <div class="s">hamleler olmasa galibi ya da beraberliği değişecek maçlar</div></div>
    </div>
  );
}

/** Each team's own moves, with the opponents as they really were. */
function Own({ r }: { r: NoMovesReport }) {
  const me = store.league.my_team;
  return (
    <Card title="Hamleler kime yaradı?">
      <p class="muted small" style="margin:-4px 0 10px">
        Her takımın yalnızca kendi hafta içi hamleleri geri alındı; rakipleri gerçekte oynadıkları gibi bırakıldı. {r.done.length} tamamlanmış hafta. En çok kazanan en üstte.
      </p>
      <TableWrap>
        <thead><tr><th class="l">Takım</th><th>Ekleme</th><th>Gerçek rekor</th><th>Hamleleri olmasa</th><th>Kazanç</th><th>Kazandırdığı</th><th>Kaybettirdiği</th><th>Çevirdiği hafta</th><th>Herkese karşı</th></tr></thead>
        <tbody>
          {r.teams.map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td class="l"><TeamName team={t.team} /></td>
              <td>{t.adds}</td>
              <td>{rec(t.real.record)}</td>
              <td>{rec(t.own.record)}</td>
              <td><Half x={t.own.net} /></td>
              <td>{t.own.won ? <span class="pos">{half(t.own.won)}</span> : <span class="muted">–</span>}</td>
              <td>{t.own.lost ? <span class="neg">{half(-t.own.lost)}</span> : <span class="muted">–</span>}</td>
              <td>{t.own.weeks_won || t.own.weeks_lost
                ? <>{t.own.weeks_won > 0 && <b class="pos">+{t.own.weeks_won}</b>}{t.own.weeks_won > 0 && t.own.weeks_lost > 0 && " / "}{t.own.weeks_lost > 0 && <b class="neg">−{t.own.weeks_lost}</b>}</>
                : <span class="muted">–</span>}</td>
              <td><b class={tone(t.allplay)}>{half(t.allplay, 2)}</b> <span class="muted small">/ hafta</span></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        <b>Ekleme:</b> haftanın ilk maçından sonra kadroya alınan oyuncu sayısı.<br />
        <b>Kazanç:</b> gerçekte alınan kategori eksi kendi hamleleri olmasa alınacak kategori (beraberlik yarım). Kazandırdığı ve kaybettirdiği kategoriler ayrı ayrı yanında.<br />
        <b>Çevirdiği hafta:</b> hamleleri sayesinde sonucu iyileşen (+) ya da hamleleri yüzünden kötüleşen (−) hafta sayısı.<br />
        <b>Herkese karşı:</b> aynı hesap, o hafta ligdeki bütün takımlara karşı yapılır ve rakip başına ortalaması alınır. Fikstüre bağlı değildir: hamlelerin takımı bir haftada kaç kategori güçlendirdiğini gösterir.
      </p>
    </Card>
  );
}

/** Where the moves paid off: category by category. */
function Cats({ r }: { r: NoMovesReport }) {
  const me = store.league.my_team, cats = store.league.categories;
  const max = Math.max(1, ...r.teams.flatMap((t) => cats.map((c) => Math.abs(t.own.cats[c.key] ?? 0))));
  return (
    <Card title="Hangi kategoride?">
      <p class="muted small" style="margin:-4px 0 10px">
        Büyük sayı: kendi hamlelerinin o kategoride gerçek rakiplere karşı kazandırdığı (+) ya da kaybettirdiği (−) hafta sayısı. Küçük sayı: hamlelerle sezon toplamının ne kadar değiştiği.
      </p>
      <TableWrap class="vs-table">
        <thead><tr><th class="l">Takım</th>{cats.map((c) => <th key={c.key} class="vs-head">{c.label}</th>)}<th>Toplam</th></tr></thead>
        <tbody>
          {r.teams.map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td class="l"><TeamName team={t.team} /></td>
              {cats.map((c) => {
                const v = t.own.cats[c.key] ?? 0, s = t.stat[c.key];
                return <td key={c.key} class="vs-cell heat" style={{ background: nmShade(v, max) }}>{half(v)}<small>{nmStat(c, s.real, s.frozen)}</small></td>;
              })}
              <td><Half x={t.own.net} /></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </Card>
  );
}

/** The league table had nobody made a move. */
function League({ r }: { r: NoMovesReport }) {
  const me = store.league.my_team;
  const order = [...r.teams].sort((a, b) => a.frozen.rank - b.frozen.rank || b.frozen.pct - a.frozen.pct);
  return (
    <Card title="Kimse hamle yapmasaydı puan durumu">
      <p class="muted small" style="margin:-4px 0 10px">
        Burada bütün takımların hamleleri birlikte geri alındı: rakibinin hamleleri de sayılmaz. Aşağıdaki hafta hafta skorların toplamıdır.
      </p>
      <TableWrap>
        <thead><tr><th>#</th><th class="l">Takım</th><th>Hamlesiz rekor</th><th>Hafta</th><th>Gerçek sıra</th><th>Gerçek rekor</th><th>Hafta</th><th>Sıra farkı</th><th>Kategori farkı</th></tr></thead>
        <tbody>
          {order.map((t) => {
            const d = t.frozen.rank - t.real.rank, won = t.real.record[0] + t.real.record[2] / 2 - (t.frozen.record[0] + t.frozen.record[2] / 2);
            return (
              <tr key={t.team} class={t.team === me ? "me" : ""}>
                <td><RankPill n={t.frozen.rank} /></td>
                <td class="l"><TeamName team={t.team} /></td>
                <td><b>{rec(t.frozen.record)}</b></td><td>{rec(t.frozen.weeks)}</td>
                <td>{t.real.rank}.</td><td>{rec(t.real.record)}</td><td>{rec(t.real.weeks)}</td>
                <td>{d > 0 ? <b class="pos">▲{d}</b> : d < 0 ? <b class="neg">▼{-d}</b> : <span class="muted">·</span>}</td>
                <td><Half x={won} /></td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        <b>Sıra farkı:</b> gerçek sıra, hamlesiz sıraya göre kaç basamak yukarıda (▲) ya da aşağıda (▼). <b>Kategori farkı:</b> gerçekte alınan kategori eksi hamlesiz ligde alınacak kategori; içinde rakiplerin hamleleri de var.
      </p>
    </Card>
  );
}

/** Week by week: what each team's moves were worth, and the selected week's scores. */
function Weeks({ r, wk, onPick }: { r: NoMovesReport; wk: NoMovesWeek; onPick: (w: number) => void }) {
  const me = store.league.my_team;
  const max = Math.max(1, ...r.weeks.flatMap((w) => Object.values(w.teams).map((t) => Math.abs(t.own?.net ?? 0))));
  return (
    <Card title="Hafta hafta">
      <p class="muted small" style="margin:-4px 0 10px">
        Tablo: her takımın kendi hamlelerinin o hafta gerçek rakibine karşı kazandırdığı kategori. Bir haftaya tıklayınca o haftanın maçları açılır.
      </p>
      <TableWrap class="vs-table fx-grid">
        <thead><tr><th class="l">Takım</th>
          {r.weeks.map((w) => (
            <th key={w.week} class={`vs-head nm-week${w.week === wk.week ? " on" : ""}`}>
              <button class="linkish" onClick={() => onPick(w.week)} title={weekLabel(w)}>{w.week}{w.complete ? "" : "*"}</button>
            </th>
          ))}
          <th>Toplam</th></tr></thead>
        <tbody>
          {r.teams.map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td class="l"><TeamName team={t.team} /></td>
              {r.weeks.map((w) => {
                const x = w.teams[t.team], v = x?.own?.net;
                return v == null ? <td key={w.week} class="vs-cell muted">–</td>
                  : <td key={w.week} class={`vs-cell${w.week === wk.week ? " nm-on" : ""}`} style={{ background: nmShade(v, max) }}
                      title={`${w.week}. hafta, ${store.teamName[x.opponent!]}: gerçekte ${scoreText(realOf(w, t.team))}, hamleleri olmasa ${scoreText(x.own!.without)}`}>{v ? half(v) : "·"}</td>;
              })}
              <td><Half x={t.own.net} /></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {r.weeks.some((w) => !w.complete) && <p class="muted small note">* süren hafta: toplamlara ve yukarıdaki tablolara girmez.</p>}

      <div class="toolbar" style="margin-top:18px">
        <label>Hafta
          <select value={wk.week} onChange={(e) => onPick(+e.currentTarget.value)}>
            {r.weeks.map((w) => <option value={w.week} key={w.week}>{weekLabel(w)}</option>)}
          </select>
        </label>
      </div>
      <div class="nm-games">
        {wk.games.map((g) => <Game key={g.a} wk={wk} g={g} open={g.a === me || g.b === me} />)}
      </div>
      <div class="legend"><span>Mavi hücre: hamlesiz haftada kategoriyi kazanan</span><span>Sarı satır: sonucu değişen kategori</span><span>K = soldaki takım kazanır, M = kaybeder, B = berabere</span></div>
    </Card>
  );
}

/** the real score of a team's game in a week, from that team's side */
function realOf(w: NoMovesWeek, team: string) {
  const g = w.games.find((x) => x.a === team || x.b === team)!;
  const s = g.real.score!;
  return g.a === team ? g.real : { ...g.real, score: { W: s.L, L: s.W, T: s.T } };
}

function Game({ wk, g, open }: { wk: NoMovesWeek; g: NmGame; open: boolean }) {
  const A = store.teamName[g.a], B = store.teamName[g.b];
  const tag = (res: string) => (res === "W" ? "K" : res === "L" ? "M" : "B");
  const same = scoreText(g.real) === scoreText(g.frozen);
  return (
    <details class={`nm-game${g.flipped ? " flip" : ""}`} open={open}>
      <summary>
        <span class="nm-team"><TeamName team={g.a} plain /></span>
        <span class="nm-score">
          <span class="muted small">gerçek</span> <b>{scoreText(g.real)}</b>
          <span class="nm-arrow">→</span>
          <span class="muted small">hamlesiz</span> <b class={same ? "" : "nm-new"}>{scoreText(g.frozen)}</b>
        </span>
        <span class="nm-team r"><TeamName team={g.b} plain /></span>
        <span class="nm-tag">{g.flipped ? `sonuç değişirdi: ${nmWinner(g)}` : same ? "aynı skor" : "sonuç değişmezdi"}</span>
      </summary>
      <TableWrap>
        <thead><tr><th class="l">Kategori</th><th>{A} gerçek</th><th>{A} hamlesiz</th><th>{B} gerçek</th><th>{B} hamlesiz</th><th>Gerçek</th><th>Hamlesiz</th></tr></thead>
        <tbody>
          {g.frozen.categories!.map((c, i) => {
            const c0 = g.real.categories![i];
            return (
              <tr key={c.key} class={c.changed ? "changed" : ""}>
                <td class="l"><b>{catByKey(c.key)?.label ?? c.key}</b></td>
                <td class="faded">{fmt(c.key, c0.a, "total")}</td><td class={c.result === "W" ? "win" : ""}>{fmt(c.key, c.a, "total")}</td>
                <td class="faded">{fmt(c.key, c0.b, "total")}</td><td class={c.result === "L" ? "win" : ""}>{fmt(c.key, c.b, "total")}</td>
                <td class="faded">{tag(c0.result)}</td><td><b>{tag(c.result)}</b></td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      <div class="nm-sides">
        <Side t={wk.teams[g.a]} />
        <Side t={wk.teams[g.b]} />
      </div>
    </details>
  );
}

const games = (n: number) => `${n} maç`;
function People({ k, list, note }: { k: string; list: NmPlayer[]; note?: (p: NmPlayer) => string }) {
  if (!list.length) return null;
  return (
    <div class="nm-row"><span class="k">{k}</span>
      <span class="v">{list.map((p) => <span key={p.player} class="nm-p"><PlayerName k={p.player} /> <span class="muted small">{note ? note(p) : games(p.games)}</span></span>)}</span>
    </div>
  );
}

/** One team's week: who was taken out, who was put in. */
function Side({ t }: { t: NmTeamWeek }) {
  const moved = t.came.length || t.left.length || t.stepped.length;
  const leftNote = (p: NmPlayer) => [p.games ? games(p.games) : "", p.sat ? `${p.sat} maçta kadroda yer yoktu` : "", p.unknown ? `${p.unknown} gün okunmadı` : ""]
    .filter(Boolean).join(" · ") || "maçı yoktu";
  return (
    <div class="nm-side">
      <div class="nm-side-head"><TeamName team={t.team} />
        {t.own && <span class="muted small">kendi hamleleri: <Half x={t.own.net} /> kategori · hamleleri olmasa {scoreText(t.own.without)}</span>}</div>
      {!moved ? <p class="muted small" style="margin:4px 0 0">Haftanın ilk maçından sonra kadro değişmedi.</p> : <>
        <People k="Sonradan gelen (sayılmaz)" list={t.came} />
        <People k="Bırakılan (sayılır)" list={t.left} note={leftNote} />
        <People k="Yedekten giren" list={t.stepped} />
      </>}
    </div>
  );
}

function How({ r }: { r: NoMovesReport }) {
  return (
    <Card title="Nasıl hesaplanıyor?">
      <ul class="nm-how">
        <li><b>Kadro, haftanın ilk maçı başlarken dondurulur.</b> {r.timed
          ? "O ana kadar yapılan add/drop geçerlidir, sonrası o hafta için yok sayılır. İlk maçın saati ABD Doğu saatiyle 19.00 (Türkiye saatiyle 03.00, yaz saatinde 02.00) kabul edilir."
          : "Bu sezonun işlem saatleri okunamadığı için ilk günün kadro sayfası olduğu gibi alınır."}</li>
        <li><b>Sonradan gelen oyuncuların maçları çıkarılır.</b> Yalnızca aktif kadroda oynadıkları maçlar; yedekte geçenler zaten sayılmıyordu.</li>
        <li><b>Boşalan yere önce yedek, sonra bırakılan oyuncu girer.</b> O gün maçı olup yedekte kalan oyuncu, çıkarılan her oyuncunun yerine oynar. Bırakılan oyuncular da maçları olan günlerde, aktif kadroda yer ve uygun pozisyon varsa oynatılır.</li>
        <li><b>Menajerin diğer kararları değişmez:</b> kimi oynattığı, kimi yedekte ya da IL'de bıraktığı gerçekteki gibidir. Hamle yapılmayan hafta gerçek skoruyla aynı çıkar.</li>
        <li><b>Bırakılan oyuncunun maçları gerçek kutu skorlarıdır:</b> başka bir takım aldıysa o takımın kadro sayfasından, kimse almadıysa Yahoo'nun maç kayıtlarından okunur. Tahmin ya da ortalama kullanılmaz.</li>
        <li>Hafta içinde yapılan takaslar da o hafta için geri alınır. Sezon tabloları yalnızca biten normal sezon haftalarını sayar.</li>
      </ul>
    </Card>
  );
}
