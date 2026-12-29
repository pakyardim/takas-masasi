// Words for "Paketlenmiş": Turkish dates, scores and category names, shared by the stories and
// both images, so they always say the same thing.
import type { WArrival, WAwardId, WAwardRow, WCat, WPlayer, WrappedReport } from "../engine/wrapped";
import { num } from "../store";
import type { Res, Score, StatLine } from "../types";

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MONTHS_IN = ["Ocak'ta", "Şubat'ta", "Mart'ta", "Nisan'da", "Mayıs'ta", "Haziran'da", "Temmuz'da", "Ağustos'ta", "Eylül'de", "Ekim'de", "Kasım'da", "Aralık'ta"];
const d = (iso: string) => +iso.slice(8, 10), m = (iso: string) => +iso.slice(5, 7) - 1;

/** "12 Mart" */
/** Monday first, as the engine counts weekdays; plural for "on Mondays" */
export const WEEKDAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const WEEKDAYS_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
export const WEEKDAYS_ON = ["pazartesileri", "salıları", "çarşambaları", "perşembeleri", "cumaları", "cumartesileri", "pazarları"];
export const day = (iso: string) => `${d(iso)} ${MONTHS[m(iso)]}`;
/** "12 Mart'ta" */
export const dayIn = (iso: string) => `${d(iso)} ${MONTHS_IN[m(iso)]}`;
/** "12–18 Ocak", "29 Aralık – 4 Ocak"; with the year being told, a start outside it gets its
 *  year ("29 Aralık 2025 – 4 Ocak") */
export const span = (a: string, b: string, year?: number) => (a.slice(0, 7) === b.slice(0, 7) ? `${d(a)}–${day(b)}`
  : `${year && +a.slice(0, 4) !== year ? dayOf(a, year) : day(a)} – ${day(b)}`);
/** "12 Mart", or "29 Aralık 2025" for a day outside the year being told (a matchup that ends
 *  in the year can start in the one before) */
export const dayOf = (iso: string, year: number) => (+iso.slice(0, 4) === year ? day(iso) : `${day(iso)} ${iso.slice(0, 4)}`);
/** "12 Mart'ta", or "29 Aralık 2025'te" */
export const dayInOf = (iso: string, year: number) => (+iso.slice(0, 4) === year ? dayIn(iso) : `${day(iso)} ${yearIn(+iso.slice(0, 4))}`);

/** "2026'da": the locative ending after a year, by how the year is read out */
export function yearIn(y: number): string {
  const ONES = ["", "de", "de", "te", "te", "te", "da", "de", "de", "da"];
  const TENS = ["", "da", "de", "da", "ta", "de", "ta", "te", "de", "da"];
  const one = y % 10, ten = Math.floor(y / 10) % 10;
  return `${y}'${one ? ONES[one] : ten ? TENS[ten] : "de"}`;
}

export const score = (s: Score) => `${s.W}–${s.L}${s.T ? `–${s.T}` : ""}`;
export const rec = (r: [number, number, number]) => `${r[0]}–${r[1]}${r[2] ? `–${r[2]}` : ""}`;
export const RESULT: Record<Res, string> = { W: "galibiyet", L: "mağlubiyet", T: "beraberlik" };
export const signedNum = (x: number, dd = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + num(Math.abs(x), dd);
export const pctText = (x: number) => `%${num(x * 100, 0)}`;

// ---------------------------------------------------------------- categories

interface CatWords { name: string; title: string; unit: string }
const CATS: Record<string, CatWords> = {
  PTS: { name: "Sayı", title: "Sayı makinesi", unit: "sayı" },
  REB: { name: "Ribaund", title: "Ribaund canavarı", unit: "ribaund" },
  AST: { name: "Asist", title: "Pas ustası", unit: "asist" },
  ST: { name: "Top çalma", title: "Top hırsızı", unit: "top çalma" },
  BLK: { name: "Blok", title: "Blok duvarı", unit: "blok" },
  "3PTM": { name: "Üçlük", title: "Üçlük yağmuru", unit: "üçlük" },
  TO: { name: "Top kaybı", title: "Topu kaptırmayan", unit: "top kaybı" },
  "FG%": { name: "Saha içi yüzdesi", title: "İsabet ustası", unit: "puan" },
  "FT%": { name: "Serbest atış yüzdesi", title: "Çizginin efendisi", unit: "puan" },
  "3PT%": { name: "Üçlük yüzdesi", title: "Uzak mesafe ustası", unit: "puan" },
};
export const catWords = (key: string, label = key): CatWords => CATS[key] ?? { name: label, title: `${label} uzmanı`, unit: label };
const isRatio = (key: string) => key.endsWith("%");

/** A category's value: "%46,2" for a percentage, "1.234" for a count */
export const catValue = (key: string, v: number | null) => (v == null ? "–" : isRatio(key) ? `%${num(v * 100, 1)}` : num(v, Number.isInteger(v) ? 0 : 1));

/** How far apart a category was: "2 ribaund", "0,2 puan" (percentage points) */
export function gapText(c: WCat): string {
  if (c.mine == null || c.theirs == null) return "";
  const g = Math.abs(c.mine - c.theirs), w = catWords(c.key, c.label);
  if (!isRatio(c.key)) return `${num(g, Number.isInteger(g) ? 0 : 1)} ${w.unit}`;
  const pp = g * 100;
  return `${num(pp, pp < 0.1 ? 2 : 1)} ${w.unit}`;
}

// ---------------------------------------------------------------- the league's awards

/** roast: an award nobody wants */
export const AWARDS: Record<WAwardId, { title: string; what: string; roast: boolean }> = {
  dolsuz: { title: "Yılın Dölsüzü", what: "Kaybettiği kategorileri en büyük farkla kaybeden.", roast: true },
  kasap: { title: "Yılın Kasabı", what: "Kazandığı kategorileri en büyük farkla kazanan.", roast: false },
  aglak: { title: "Yılın Ağlağı", what: "Kaybettiği kategorileri en küçük farkla kaybeden.", roast: true },
  balli: { title: "Yılın Ballısı", what: "Fikstürün en çok galibiyet hediye ettiği.", roast: true },
  bahtsiz: { title: "Yılın Bahtsızı", what: "Fikstürün en çok galibiyet çaldığı.", roast: true },
  essek: { title: "Yılın Eşşeği", what: "Eşleşme başına kulübede en çok sayı çürüten.", roast: true },
  amele: { title: "Yılın Amelesi", what: "Eşleşme başına aktif kadroda en çok maç oynatan.", roast: false },
  hoca: { title: "Yılın Hocası", what: "Hafta içi hamleleri en çok kategori kazandıran.", roast: false },
  tursucu: { title: "Yılın Turşucusu", what: "Eşleşme başına en az oyuncu ekleyen.", roast: true },
  kazikci: { title: "Yılın Kazıkçısı", what: "Takaslarından en kârlı çıkan.", roast: false },
};
const halves = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + num(Math.abs(x), Math.abs(x % 1) > 1e-9 ? 1 : 0);
/** An award's number: the figure, what it counts, and what it rests on. */
export function awardValue(id: WAwardId, x: WAwardRow): { v: string; u: string; n: string } {
  switch (id) {
    case "dolsuz": case "aglak": return { v: `%${num(x.value * 100, 1)}`, u: "ortalama fark", n: `kaybettiği ${x.n} kategoride` };
    case "kasap": return { v: `%${num(x.value * 100, 1)}`, u: "ortalama fark", n: `kazandığı ${x.n} kategoride` };
    case "balli": case "bahtsiz": return { v: signedNum(x.value), u: "galibiyet", n: `${x.n} normal sezon haftasında` };
    case "essek": return { v: num(x.value, 1), u: "sayı / eşleşme", n: `kulübede toplam ${num(x.n)} sayı` };
    case "amele": return { v: num(x.value, 1), u: "maç / eşleşme", n: `aktif kadroda ${num(x.n)} maç` };
    case "hoca": return { v: halves(x.value), u: "kategori", n: `${x.n} eklemeyle` };
    case "tursucu": return { v: num(x.value, 1), u: "ekleme / eşleşme", n: `yıl boyunca ${x.n} ekleme` };
    case "kazikci": return { v: signedNum(x.value), u: "değer", n: `${x.n} takasta` };
  }
}

/** "Yılın Bahtsızı", "Yılın Bahtsızı ve Yılın Ağlağı", "A, B ve C" */
export const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ve ${xs[xs.length - 1]}`);
/** The awards this team won, by title. */
export const wonAwards = (r: WrappedReport): string[] => r.awards.filter((a) => a.rows[0].person === r.me.key).map((a) => AWARDS[a.id].title);

// ---------------------------------------------------------------- players and games

/** The parts of a box score worth saying, points first: [{ v: 41, u: "sayı" }, ...] */
export function lineParts(l: StatLine): { v: number; u: string }[] {
  const parts: [string, string][] = [["PTS", "sayı"], ["REB", "ribaund"], ["AST", "asist"], ["3PTM", "üçlük"], ["ST", "top çalma"], ["BLK", "blok"]];
  return parts.filter(([k]) => k === "PTS" || (l[k] ?? 0) > 0).map(([k, u]) => ({ v: l[k] ?? 0, u }));
}
/** "41 sayı, 11 ribaund, 7 asist" */
export const lineText = (l: StatLine, max = 4) => lineParts(l).slice(0, max).map((p) => `${p.v} ${p.u}`).join(", ");

export const playerSub = (p: WPlayer) => [p.nba_team, p.positions.join(",")].filter(Boolean).join(" · ");

/** How a player came: "serbest oyunculardan", "waiver'dan", "takasla" */
export const arrivalFrom = (a: WArrival) => (a.kind === "trade" ? "takasla" : /waiver/i.test(a.source) ? "waiver'dan" : "serbest oyunculardan");

/** What the year covers, in one line (the last story, the page and the summary image). */
export function coverage(r: WrappedReport): string {
  if (!r.first || !r.last) return "";
  return `Kapsam: ${day(r.first)} ${r.first.slice(0, 4)} – ${day(r.last)} ${r.last.slice(0, 4)} arasında oynanan eşleşmeler.`
    + (r.days_missing ? ` Günlük kutu skoru olmayan ${r.days_missing} playoff maçı oyuncu sayılarına girmedi.` : "");
}
