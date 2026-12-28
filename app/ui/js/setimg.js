// The report of a scrim as one image (1.9.5), for the coach: the maps, each player next to what they usually do, two matches to look at
// again with their replay codes, and what the films keep showing. Tall, and in letters a phone can show. The other team's players are
// never named on it; yours can be hidden too.
import { t } from "./i18n.js";
import { fmtDateTime, fmtDuration, fmtReplay } from "./format.js";
import { foot, loadImg, paper } from "./recapimg.js";

const W = 1080, X = 56, WIDE = W - X * 2;
const HEAD = 300, MAP = 62, PLAYER = 104, CARD = 208, FOUND = 50, GAP = 64;
const SHOWN = ["kills", "deaths", "specials"];

/** Why a match is worth looking at again. @param {any} why @param {(v: number, d?: number) => string} num */
export function reason(why, num) {
  if (why.id === "film") return t(`film.n.${why.found}`);
  return t(`report.${why.id}`, { n: num(why.n ?? 0), p: why.p ?? 0, time: fmtDuration(why.sec ?? 0) });
}

/**
 * @param {any} s what /api/team/sets/<id> gives
 * @param {{ lang: string, num: (v: number, d?: number) => string, hideNames: boolean, side: string, opp: string }} o
 */
export async function drawSet(s, { lang, num, hideNames, side, opp }) {
  const r = s.report, mine = s.players.filter((p) => p.team === "mine"), found = [["work", r.work], ["well", r.well], ["theirs", r.theirs]].filter(([, l]) => l.length), rows = found.reduce((n, [, l]) => n + l.length, 0);
  const tall = HEAD - 26 + s.matches.length * MAP + 66 + mine.length * PLAYER + (r.review.length ? 70 + CARD : 0) + (rows ? GAP - 20 + found.length * 58 + rows * FOUND : 0) + 90;
  const { c, g, font, lime, orange } = await paper(null, true, W, tall), soft = "rgba(255,255,255,0.62)", faint = "rgba(255,255,255,0.08)";
  const text = (v, x, y, size, weight, color, align = "left", max = undefined) => {
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(v, x, y, max);
    const w = g.measureText(v).width;
    g.textAlign = "left";
    return Math.min(w, max ?? w);
  };
  const box = (x, y, w, hgt, color, round = 18) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, hgt, round);
    g.fill();
  };
  text(`${s.format ?? t("team.scrim", { n: s.matches.length })} · ${fmtDateTime(s.start, lang)}`, W - X, 84, 26, 700, soft, "right");
  // The two teams and the score between them, all on one line whatever their names are.
  const score = `${s.wins} – ${s.losses}`, tone = s.wins > s.losses ? lime : s.wins < s.losses ? orange : "#fff";
  g.font = `900 92px ${font}`;
  const mid = g.measureText(score).width, room = (WIDE - mid - 60) / 2;
  text(score, W / 2, 216, 92, 900, tone, "center");
  text(side, X, 206, 46, 900, "#fff", "left", room);
  text(opp, W - X, 206, 46, 900, "#fff", "right", room);
  let y = HEAD - 26;

  for (const [i, m] of s.matches.entries()) {
    const won = m.outcome === "win", lost = m.outcome === "loss", again = r.review.some((x) => x.key === m.key);
    box(X, y, WIDE, MAP - 8, faint, 15);
    box(X, y, 8, MAP - 8, won ? lime : lost ? orange : soft, 4);
    text(String(i + 1), X + 44, y + 36, 24, 800, soft, "center");
    text(t(`rulesShort.${m.rule}`), X + 76, y + 36, 24, 700, soft, "left", 160);
    text(m.stageName, X + 246, y + 36, 27, 800, "#fff", "left", 392);
    if (again) text("↺", X + WIDE - 306, y + 37, 28, 900, "#fff", "center");
    text(m.knockout ? t("outcome.ko") : m.myScore != null ? `${num(m.myScore)} – ${num(m.theirScore)}` : "", X + WIDE - 116, y + 36, 26, 800, won ? lime : lost ? orange : "#fff", "right", 170);
    text(fmtDuration(m.durationSec), X + WIDE - 20, y + 36, 24, 700, soft, "right");
    y += MAP;
  }

  y += GAP - 20;
  const at = [X + WIDE - 494, X + WIDE - 294, X + WIDE - 94];
  text(t("report.each"), X, y, 30, 900, "#fff", "left", 400);
  SHOWN.forEach((k, i) => text(t(`report.${k}`), at[i], y, 22, 700, soft, "center", 190));
  y += 22;
  for (const p of mine) {
    const u = r.usual[p.id];
    box(X, y, WIDE, PLAYER - 12, faint, 22);
    let x = X + 18;
    for (const w of p.weapons.slice(0, 2)) {
      const im = await loadImg(w.weaponImg);
      if (im) g.drawImage(im, x, y + 13, 66, 66);
      else box(x, y + 13, 66, 66, faint, 33);
      x += 72;
    }
    text(hideNames ? p.weapons[0]?.weaponName ?? "" : p.name, x + 12, y + 57, 30, 800, "#fff", "left", at[0] - 104 - x);
    SHOWN.forEach((k, i) => {
      const v = u?.[k];
      if (!v) return void text("–", at[i], y + 46, 34, 900, soft, "center");
      const good = v.way && (k === "deaths" ? v.way === "down" : v.way === "up"), color = !v.way ? "#fff" : good ? lime : orange;
      text(`${num(v.now, 1)}${v.way ? (v.way === "up" ? " ↑" : " ↓") : ""}`, at[i], y + 46, 34, 900, color, "center");
      text(v.usual === null ? t("report.new") : t("report.usual", { n: num(v.usual, 1) }), at[i], y + 76, 20, 700, soft, "center", 190);
    });
    y += PLAYER;
  }

  if (r.review.length) {
    y += GAP - 20;
    text(`↺ ${t("report.review")}`, X, y, 30, 900, "#fff");
    y += 26;
    const w = (WIDE - 24) / 2;
    r.review.forEach((x, i) => {
      const m = s.matches.find((q) => q.key === x.key), left = X + i * (w + 24), n = s.matches.indexOf(m) + 1, code = m.replayCode && m.replay?.state !== "gone" ? fmtReplay(m.replayCode) : null;
      box(left, y, w, CARD, faint, 24);
      text(`${n} · ${t(`rulesShort.${m.rule}`)}`, left + 26, y + 44, 23, 700, soft, "left", w - 52);
      text(m.stageName, left + 26, y + 84, 31, 900, "#fff", "left", w - 52);
      text(reason(x.why, num), left + 26, y + 124, 24, 700, m.outcome === "win" ? lime : orange, "left", w - 52);
      text(code ?? t("report.noCode"), left + 26, y + 178, code ? 30 : 22, code ? 900 : 700, code ? "#fff" : soft, "left", w - 52);
    });
    y += CARD;
  }

  if (rows) {
    y += GAP;
    for (const [k, l] of found) {
      text(t(`report.${k}`), X, y, 30, 900, "#fff", "left", WIDE);
      y += 14;
      for (const f of l) {
        box(X, y + 17, 12, 12, k === "work" ? orange : lime, 6);
        text(t(`film.n.${f.id}`), X + 30, y + 32, 26, 700, "#fff", "left", WIDE - 260);
        text(r.films > 1 ? t("report.of", { n: f.n, of: r.films }) : "", W - X, y + 32, 24, 700, soft, "right", 220);
        y += FOUND;
      }
      y += 44;
    }
  }
  foot(g, font, W, tall);
  return c;
}
