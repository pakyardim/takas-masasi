// "Kim kimi yenerdi?": every team against every other team, had they met every week.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { recPct } from "../engine/history";
import { recShade } from "../posters";
import { pct, rec, store } from "../store";
import type { Versus } from "../types";
import { TableWrap, TeamLogo, TeamName } from "../ui";

const shortName = (s: string) => (s.length > 9 ? s.slice(0, 8).trimEnd() + "…" : s);

export function VersusCard({ v }: { v: Versus }) {
  const [mode, setMode] = useState("weeks");          // "weeks" | "cats" | a week number
  const week = /^\d+$/.test(mode) ? +mode : null;
  const me = store.league.my_team;
  const order = v.teams.map((a) => a.team);
  const score = (a: string, b: string) => (week !== null ? v.byWeek[week]?.[a]?.[b] : undefined);
  const cell = (a: string, b: string): ComponentChildren => {
    if (a === b) return <span class="muted">·</span>;
    if (week !== null) {
      const sc = score(a, b);
      return sc ? `${sc.W}-${sc.L}${sc.T ? "-" + sc.T : ""}` : "–";
    }
    return rec(mode === "cats" ? v.vs[a][b].cats : v.vs[a][b].weeks);
  };
  const bg = (a: string, b: string) => {
    if (a === b) return undefined;
    if (week !== null) {
      const sc = score(a, b);
      return sc ? recShade(sc.W > sc.L ? 1 : sc.W < sc.L ? 0 : 0.5) : undefined;
    }
    return recShade(recPct(mode === "cats" ? v.vs[a][b].cats : v.vs[a][b].weeks));
  };
  const total = (t: string): ComponentChildren => {
    const row = v.teams.find((x) => x.team === t)!;
    if (week === null) {
      return mode === "cats" ? <>{rec(row.cats)} <span class="muted small">{pct(row.pct)}</span></> : <>{rec(row.weeks)} <span class="muted small">{pct(row.week_pct)}</span></>;
    }
    const beat = order.filter((o) => o !== t && (score(t, o)?.W ?? 0) > (score(t, o)?.L ?? 0)).length;
    return <>{beat}/{order.length - 1}</>;
  };
  return (
    <div class="card">
      <div class="card-title-row">
        <h3 style="margin:0">Kim kimi yenerdi?</h3>
        <select value={mode} onChange={(e) => setMode(e.currentTarget.value)} style="min-width:0">
          <option value="weeks">Sezon boyu: hafta rekoru</option>
          <option value="cats">Sezon boyu: kategori rekoru</option>
          {[...v.weeks].reverse().map((w) => <option value={String(w)} key={w}>{w}. hafta: kategori skoru</option>)}
        </select>
      </div>
      <p class="muted small" style="margin:4px 0 10px">
        Satırdaki takımın sütundaki takıma karşı sonucu, iki takım {week === null ? `${v.weeks.length} haftanın her birinde karşılaşsaydı` : `${week}. hafta karşılaşsaydı`}.
        {week === null ? (mode === "cats" ? " Kategori rekoru: kazanılan, kaybedilen ve berabere kategoriler." : " Hafta rekoru: o haftayı daha çok kategori alan kazanır.") : " Skor: kazanılan-kaybedilen kategori."}
        {" "}Yeşil: satırdaki takım önde, kırmızı: geride. Sıra: herkese karşı kategori oranı.
      </p>
      <TableWrap class="vs-table">
        <thead>
          <tr>
            <th class="l">Takım</th>
            {order.map((t) => (
              <th key={t} title={store.teamName[t]} class="vs-head">
                <TeamLogo team={t} size={22} /><span>{shortName(store.teamName[t] ?? t)}</span>
              </th>
            ))}
            <th>{week === null ? "Toplam" : "Yendiği"}</th>
          </tr>
        </thead>
        <tbody>
          {order.map((a) => (
            <tr key={a} class={a === me ? "me" : ""}>
              <td class="l"><TeamName team={a} /></td>
              {order.map((b) => (
                <td key={b} class="vs-cell" style={{ background: bg(a, b) }} title={a !== b ? `${store.teamName[a]} – ${store.teamName[b]}` : undefined}>{cell(a, b)}</td>
              ))}
              <td><b>{total(a)}</b></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </div>
  );
}
