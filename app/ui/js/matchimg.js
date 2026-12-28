// The image of one match, to send (1.9.5): the map, the score between two inks, the four weapons of each side with their figures, and
// the film of the match in one strip when there is one. Nobody's name but the player's own is ever on it, and that one can be hidden.
import { t } from "./i18n.js";
import { fmtDateTime, fmtDuration } from "./format.js";
import { foot, loadImg, paper, W } from "./recapimg.js";
import { scoresOf, territory } from "./duel.js";
import { aliveSteps, deathsOf } from "./vision/facts.js";

const X = 60, WIDE = W - X * 2;
const ink = (hex) => (/^#[0-9a-f]{6}$/i.test(hex) && (parseInt(hex.slice(1, 3), 16) * 299 + parseInt(hex.slice(3, 5), 16) * 587 + parseInt(hex.slice(5, 7), 16) * 114) / 1000 > 140 ? "#121019" : "#fff");

/**
 * @param {any} m the match, as /api/matches/<key> gives it @param {any} film its film (/api/film/<key>), or null
 * @param {{ name: string, hideName: boolean, lang: string, num: (v: number, d?: number) => string }} o
 */
export async function drawMatch(m, film, { name, hideName, lang, num }) {
  const { c, g, font, lime, orange } = await paper(name, hideName), text = (s, x, y, size, weight, color, align = "left", max = undefined) => {
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, y, max);
    g.textAlign = "left";
  };
  const soft = "rgba(255,255,255,0.65)", d = m.xpBefore != null && m.xpAfter != null ? m.xpAfter - m.xpBefore : null;
  text(`${t(`modes.${m.mode}`)} · ${t(`rules.${m.rule}`)}`.toUpperCase(), X, 140, 20, 800, soft);
  text(m.stageName, X, 194, 50, 900, "#fff", "left", 720);
  text(`${fmtDateTime(m.playedAt, lang)} · ${fmtDuration(m.durationSec)}`, W - X, 140, 20, 700, soft, "right");
  // The XP only moves when a set ends: in between, where it stands.
  if (d === 0) text(`${num(m.xpAfter, 1)} XP`, W - X, 192, 36, 900, "#fff", "right");
  else if (d !== null) text(`${d >= 0 ? "+" : "−"}${num(Math.abs(d), 1)} XP`, W - X, 192, 36, 900, d >= 0 ? lime : orange, "right");
  else if (m.anarchyRank) text(m.anarchyRank, W - X, 192, 36, 900, "#fff", "right");

  // Two inks over one band, each over its share of the score.
  const top = 222, tall = 132, three = m.players.some((p) => p.team === "other2"), [mine] = territory(m), cut = X + WIDE * Math.min(0.82, Math.max(0.18, three ? 0.5 : mine));
  g.save();
  g.beginPath();
  g.roundRect(X, top, WIDE, tall, 28);
  g.clip();
  g.fillStyle = orange;
  g.fillRect(X, top, WIDE, tall);
  g.fillStyle = lime;
  const y = (k) => top + tall * k;
  g.beginPath();
  g.moveTo(X, top);
  g.lineTo(cut - 14, top);
  g.bezierCurveTo(cut + 26, y(0.09), cut + 32, y(0.23), cut + 8, y(0.33));
  g.bezierCurveTo(cut - 16, y(0.44), cut - 20, y(0.55), cut + 12, y(0.64));
  g.bezierCurveTo(cut + 46, y(0.74), cut + 36, y(0.89), cut + 2, y(1));
  g.lineTo(X, y(1));
  g.fill();
  g.restore();
  const [a, b] = scoresOf(m), score = (s) => (s == null ? "" : `${num(s.v, s.unit ? 1 : 0)}${s.unit ? ` ${s.unit}` : ""}`), result = t(`outcome.${m.outcome === "win" || m.outcome === "loss" ? `${m.outcome}Long` : "excludedLong"}`);
  const won = m.outcome === "win", how = m.knockout ? t("outcome.ko") : "";
  text(score(a) || result, X + 34, top + 94, a?.unit ? 58 : 80, 900, ink(lime));
  text(score(b), W - X - 34, top + 94, b?.unit ? 58 : 80, 900, ink(orange), "right");
  if (a) {
    g.font = `900 ${a.unit ? 58 : 80}px ${font}`;
    const at = won ? X + 58 + g.measureText(score(a)).width : W - X - 58 - g.measureText(score(b)).width;
    text(result, at, top + 60, 26, 900, ink(won ? lime : orange), won ? "left" : "right");
    if (how) text(how, at, top + 92, 24, 800, ink(won ? lime : orange), won ? "left" : "right");
  }

  // The film in one strip: who was more numerous, second by second, and the player's own deaths and splats.
  let low = top + tall + 30;
  if (film) {
    const f = film.film, mid = low + 34, sec = (s) => X + (s / f.len) * WIDE, steps = aliveSteps(f), me = film.players.find((p) => p.isSelf)?.ord ?? null;
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(X, mid - 1, WIDE, 2);
    steps.forEach(([s, us, them], i) => {
      const n = us - them, to = steps[i + 1]?.[0] ?? f.len;
      if (!n) return;
      g.fillStyle = n > 0 ? lime : orange;
      g.fillRect(sec(s), n > 0 ? mid - 3 - n * 7 : mid + 3, Math.max(1.5, sec(to) - sec(s) - 1), Math.abs(n) * 7);
    });
    for (const x of me === null ? [] : deathsOf(f, me)) text("×", sec(x.t), mid + 9, 28, 900, "#fff", "center");
    g.fillStyle = "#fff";
    for (const [s] of f.eyes?.kills ?? []) {
      g.beginPath();
      g.arc(sec(s), mid, 5, 0, 7);
      g.fill();
    }
    low += 84;
  }

  // The eight, by their weapon alone. The player's own wears a ring.
  const sides = ["mine", "other1"].map((team) => m.players.filter((p) => p.team === team)), size = film ? 84 : 100, gap = (WIDE - 60) / 8, rowY = film ? low : low + 24;
  for (const [s, list] of sides.entries()) {
    for (const [i, p] of list.slice(0, 4).entries()) {
      const cx = s ? X + WIDE - gap * (list.length - 1 - i) - gap / 2 : X + gap * i + gap / 2, im = await loadImg(p.weaponImg);
      g.fillStyle = s ? orange : lime;
      g.globalAlpha = p.isSelf ? 1 : 0.22;
      g.beginPath();
      g.roundRect(cx - size / 2 - 5, rowY - 5, size + 10, size + 10, 24);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = "#1b1825";
      g.beginPath();
      g.roundRect(cx - size / 2, rowY, size, size, 20);
      g.fill();
      if (im) g.drawImage(im, cx - size / 2 + 6, rowY + 6, size - 12, size - 12);
      text(p.kills == null ? "–" : `${p.kills} / ${p.assists ?? "–"} / ${p.deaths ?? "–"}`, cx, rowY + size + 32, 19, 800, p.isSelf ? "#fff" : soft, "center");
    }
  }
  foot(g, font);
  return c;
}
