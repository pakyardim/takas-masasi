// The story-sized picture (1080×1920) behind the last story's "Hikâye görseli" button: the year
// on one image, for Instagram or WhatsApp stories. Drawn from the same report as the stories.
import type { WrappedReport } from "../engine/wrapped";
import { circleLogo, fit, FONT, loadLogoUrls, loadPhotos, photoKey, rr, type Ctx } from "../share";
import { num, store } from "../store";
import { catWords, rec, score, signedNum, wonAwards } from "./text";

const W = 1080, H = 1920, M = 80;
const LIME = "#c6ff3d", PINK = "#ff4fa3", INK = "#14002e", GLASS = "rgba(255,255,255,.12)";

/** the league's name without the season: the year spans two of them */
export const leagueName = () => store.league.name.replace(/ · \d{4}-\d{2} sezonu$/, "");

function text(ctx: Ctx, s: string, x: number, y: number, color: string, align: CanvasTextAlign = "left") {
  ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
}
function orb(ctx: Ctx, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}
/** half a court, its baseline on the picture's bottom edge */
function court(ctx: Ctx) {
  const s = 2.3, x0 = (W - 500 * s) / 2, y0 = H + 30;
  const X = (x: number) => x0 + x * s, Y = (y: number) => y0 - y * s;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,.07)"; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(X(33), Y(3)); ctx.lineTo(X(33), Y(140)); ctx.arc(X(250), Y(140), 217 * s, Math.PI, 0); ctx.lineTo(X(467), Y(3)); ctx.stroke();
  ctx.strokeRect(X(170), Y(193), 160 * s, 190 * s);
  ctx.beginPath(); ctx.arc(X(250), Y(193), 60 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(X(250), Y(52), 9 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
/** a small upper-case label */
function label(ctx: Ctx, s: string, x: number, y: number, color = LIME) {
  ctx.font = `800 26px ${FONT}`;
  text(ctx, s.toLocaleUpperCase("tr"), x, y, color);
}

export async function drawWrappedCard(r: WrappedReport): Promise<HTMLCanvasElement> {
  const top5 = r.players.filter((p) => p.games > 0).slice(0, 5);
  const [teamLogo, faces] = await Promise.all([loadLogoUrls({ me: r.me.logo }), loadPhotos([r.mvp, r.most_used, ...top5.map((p) => p.key)])]);
  const logos = { ...teamLogo, ...faces };
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "alphabetic";
  const inner = W - 2 * M;
  const player = (k: string | null) => (k ? r.players.find((p) => p.key === k) : undefined);

  // ---- background
  const g = ctx.createLinearGradient(0, 0, W * 0.45, H);
  g.addColorStop(0, "#3d00a8"); g.addColorStop(0.45, "#6001d2"); g.addColorStop(1, "#1a0040");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  orb(ctx, W - 60, 180, 620, "rgba(198,255,61,.32)");
  orb(ctx, 40, H - 260, 640, "rgba(255,79,163,.36)");
  court(ctx);

  // ---- brand + league
  ctx.font = `italic 900 40px ${FONT}`;
  text(ctx, "takas", M, 118, "#fff");
  const tw = ctx.measureText("takas").width;
  ctx.font = `900 40px ${FONT}`;
  ctx.globalAlpha = 0.75; text(ctx, "masası", M + tw, 118, "#fff"); ctx.globalAlpha = 1;
  ctx.globalAlpha = 0.8;
  text(ctx, fit(ctx, leagueName(), 520, 26, 600, 16), W - M, 116, "#fff", "right");
  ctx.globalAlpha = 1;

  // ---- the year
  ctx.font = `900 290px ${FONT}`;
  text(ctx, String(r.year), M - 12, 420, LIME);
  ctx.font = `900 92px ${FONT}`;
  text(ctx, fit(ctx, "PAKETLENMİŞ", inner, 92, 900, 50), M, 530, "#fff");

  // ---- the team
  let y = 610;
  const lx = logos.me ? M + 132 : M;
  if (logos.me) circleLogo(ctx, logos.me, M + 54, y + 54, 54, LIME, 6);
  text(ctx, fit(ctx, r.me.name, W - M - lx, 52, 900, 28), lx, y + 52, "#fff");
  ctx.globalAlpha = 0.85;
  text(ctx, fit(ctx, [r.me.manager, r.seasons.map((s) => s.season).join(" + ")].filter(Boolean).join(" · "), W - M - lx, 28, 600, 18), lx, y + 96, "#fff");
  ctx.globalAlpha = 1;

  // ---- the league's awards this team won: pills under the team; what follows moves down and
  // the five players get tighter rows, so the picture ends where it always does
  const won = wonAwards(r), down = won.length ? 52 : 0, rowH = won.length ? 62 : 72;
  if (won.length) {
    const pad = 22, gap = 12;
    let size = 26;
    const width = () => { ctx.font = `900 ${size}px ${FONT}`; return won.reduce((a, t) => a + ctx.measureText(t).width + 2 * pad, 0) + gap * (won.length - 1); };
    while (width() > inner && size > 14) size -= 1;
    let x = M;
    for (const t of won) {
      const w = ctx.measureText(t).width + 2 * pad;
      rr(ctx, x, 726, w, 44, 22, LIME);
      text(ctx, t, x + pad, 726 + 22 + size * 0.35, INK);
      x += w + gap;
    }
  }

  // ---- record
  y = 760 + down;
  rr(ctx, M, y, inner, 240, 36, GLASS);
  label(ctx, "Yılın karnesi", M + 44, y + 60);
  text(ctx, fit(ctx, rec(r.record), 470, 150, 900, 80), M + 36, y + 205, "#fff");
  const right = W - M - 44;
  ctx.font = `600 28px ${FONT}`;
  ctx.globalAlpha = 0.85;
  text(ctx, `${r.matches.length} eşleşme`, right, y + 105, "#fff", "right");
  text(ctx, `kategoride ${rec(r.cats)}`, right, y + 149, "#fff", "right");
  if (r.streak) text(ctx, `en uzun seri: ${r.streak.n} galibiyet`, right, y + 193, "#fff", "right");
  ctx.globalAlpha = 1;

  // ---- MVP and the most used player
  y = 1030 + down;
  const half = (inner - 24) / 2;
  const box = (x: number, head: string, who: string | null, name: string, sub: string, accent: boolean) => {
    rr(ctx, x, y, half, 190, 32, accent ? LIME : GLASS);
    // his picture at the top right; the name keeps the width it leaves
    const face = who ? logos[photoKey(who)] : undefined, room = face ? 108 : 0;
    if (face) circleLogo(ctx, face, x + half - 34 - 46, y + 62, 46, accent ? INK : LIME, 4);
    label(ctx, head, x + 34, y + 54, accent ? INK : LIME);
    text(ctx, fit(ctx, name, half - 68 - room, 46, 900, 24), x + 34, y + 114, accent ? INK : "#fff");
    ctx.globalAlpha = accent ? 0.8 : 0.85;
    text(ctx, fit(ctx, sub, half - 68, 26, 600, 16), x + 34, y + 158, accent ? INK : "#fff");
    ctx.globalAlpha = 1;
  };
  const mvp = player(r.mvp), used = player(r.most_used);
  box(M, "MVP", r.mvp, mvp?.name ?? "–", mvp ? `${num(mvp.totals.PTS ?? 0)} sayı · ${mvp.games} maç` : "", true);
  box(M + half + 24, "En çok oynayan", r.most_used, used?.name ?? "–", used ? `${used.games} maç · ${num(Math.round(used.minutes))} dakika` : "", false);

  // ---- the top five: rank, name, games and points, value
  y = 1290 + down;
  const top = top5, k = rowH / 72;
  if (top.length) {
    label(ctx, "Yılın beşlisi", M, y);
    top.forEach((p, i) => {
      const ry = y + 20 + i * rowH;
      ctx.font = `900 ${Math.round(44 * k)}px ${FONT}`;
      text(ctx, String(i + 1), M, ry + 50 * k, i === 0 ? LIME : "rgba(255,255,255,.6)");
      const face = logos[photoKey(p.key)], nx = M + (face ? 128 : 64);
      if (face) circleLogo(ctx, face, M + 92, ry + 40 * k, 28 * k, i === 0 ? LIME : "rgba(255,255,255,.5)", 3);
      text(ctx, fit(ctx, p.name, inner - (nx - M) - 170, Math.round(34 * k), 800, 20), nx, ry + 36 * k, "#fff");
      ctx.font = `600 ${Math.round(22 * k)}px ${FONT}`;
      ctx.globalAlpha = 0.75;
      text(ctx, `${p.games} maç · ${num(p.totals.PTS ?? 0)} sayı`, nx, ry + 64 * k, "#fff");
      ctx.globalAlpha = 1;
      ctx.font = `900 ${Math.round(32 * k)}px ${FONT}`;
      text(ctx, signedNum(p.value), W - M, ry + 48 * k, i === 0 ? LIME : "#fff", "right");
    });
  }

  // ---- three highlights
  y = 1700;
  const big = r.biggest_win != null ? r.matches[r.biggest_win] : null;
  const best = r.categories[0];
  const arrived = r.moves.best ? player(r.moves.best.player) : undefined;
  const chips: [string, string][] = [
    ["En fark", big ? score(big.score) : "–"],
    ["Kimlik", best ? catWords(best.key, best.label).title : "–"],
    arrived ? ["Yılın transferi", arrived.name] : ["Fikstür şansı", r.luck ? signedNum(r.luck.value) : "–"],
  ];
  const cw = (inner - 2 * 18) / 3;
  chips.forEach(([k, v], i) => {
    const x = M + i * (cw + 18);
    rr(ctx, x, y, cw, 110, 28, GLASS);
    ctx.font = `800 22px ${FONT}`;
    ctx.globalAlpha = 0.75; text(ctx, k.toLocaleUpperCase("tr"), x + 26, y + 42, "#fff"); ctx.globalAlpha = 1;
    text(ctx, fit(ctx, v, cw - 52, 34, 900, 18), x + 26, y + 88, i === 0 ? LIME : i === 1 ? "#fff" : PINK);
  });

  // ---- foot
  ctx.font = `600 22px ${FONT}`;
  ctx.globalAlpha = 0.7;
  text(ctx, `${r.year} Paketlenmiş · ${r.matches.length} eşleşme, ${r.seasons.length > 1 ? "iki sezon" : "bir sezon"}`, M, H - 52, "#fff");
  text(ctx, "Takas Masası", W - M, H - 52, "#fff", "right");
  ctx.globalAlpha = 1;
  return canvas;
}
