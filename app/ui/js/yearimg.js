// The picture of a year (1.9.9): upright, for a phone and a story. Only the player's own figures; their name can be hidden.
import { fmtMinutes, t } from "./i18n.js";
import { foot, loadImg, paper } from "./recapimg.js";

/** The months worth drawing: all of them, or from the first one played when SPLATS began during the year (five at least). */
export const monthsShown = (y) => (y.since ? Math.min(7, Math.max(0, y.months.findIndex((m) => m.n))) : 0);

const W = 1080, H = 1350, X = 60, WIDE = W - X * 2;

/** @param {any} w the review of the year, as /api/week gives it @param {{ name: string, hideName: boolean, num: (v: number, d?: number) => string }} o */
export async function drawYear(w, { name, hideName, num }) {
  const { c, g, font, lime, orange } = await paper(name, hideName, W, H), y = w.year, soft = "rgba(255,255,255,0.65)";
  const text = (s, x, at, size, weight, color, align = "left", max = undefined) => {
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, at, max);
    g.textAlign = "left";
  };
  const box = (x, at, wide, tall, fill, r = 26) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, at, wide, tall, r);
    g.fill();
  };
  text(t("year.mine").toUpperCase(), X, 196, 30, 800, soft);
  text(String(new Date(w.from).getFullYear()), X - 8, 380, 210, 900, lime);
  text(`${num(w.wr.wins)} – ${num(w.wr.losses)}`, W - X, 300, 74, 900, "#fff", "right", 460);
  text(w.wr.rate == null ? "" : t("year.rate", { p: `${num(w.wr.rate * 100)} %` }), W - X, 352, 32, 800, soft, "right", 460);

  const tiles = [[num(y.matches), t("analysis.matches")], [fmtMinutes(w.minutes), t("week.time")], [num(y.streak), t("year.streak")]], gap = 18, tw = (WIDE - gap * 2) / 3;
  tiles.forEach(([v, l], i) => {
    const x = X + i * (tw + gap);
    box(x, 430, tw, 150, "rgba(255,255,255,0.07)");
    text(v, x + 24, 500, 52, 900, "#fff", "left", tw - 48);
    text(l, x + 24, 548, 23, 700, soft, "left", tw - 48);
  });

  // One bar per month: wins from the ground, defeats on top of them.
  const top = Math.max(1, ...y.months.map((m) => m.wins + m.losses)), ground = 850, tall = 210, from = monthsShown(y), step = WIDE / (12 - from), bar = Math.min(96, step * 0.62);
  y.months.slice(from).forEach((m, i) => {
    const x = X + i * step + (step - bar) / 2, a = (m.wins / top) * tall, b = (m.losses / top) * tall;
    box(x, ground - 5, bar, 5, "rgba(255,255,255,0.16)", 2);
    if (a) box(x, ground - a, bar, a, lime, 6);
    if (b) box(x, ground - a - b - (a ? 4 : 0), bar, b, orange, 6);
    text(new Date(2024, i + from, 1).toLocaleDateString(document.documentElement.lang || undefined, { month: from > 2 ? "short" : "narrow" }), x + bar / 2, ground + 38, 24, 800, soft, "center");
  });

  const weapon = w.weapons[0], rows = [
    weapon ? [t("year.weapon"), weapon.weaponName, t("week.calN", { n: weapon.n }), weapon.weaponImg] : null,
    y.map ? [t("year.map"), y.map.stageName, `${num(y.map.wr.rate * 100)} %`] : null,
    y.session ? [t("year.session"), `${y.session.wins} – ${y.session.losses}`, new Date(y.session.start).toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "long" })] : null,
    y.xp ? [t("year.xp"), num(y.xp.value, 1), t(`rules.${y.xp.rule}`)] : null,
  ].filter(Boolean);
  let at = 912;
  for (const [label, value, side, src] of rows) {
    box(X, at, WIDE, 80, "rgba(255,255,255,0.07)", 24);
    const im = src ? await loadImg(src) : null;
    if (im) g.drawImage(im, X + 12, at + 7, 68, 68);
    text(label, X + (im ? 96 : 24), at + 51, 24, 700, soft, "left", 250);
    text(value, X + 370, at + 53, 32, 900, "#fff", "left", 350);
    text(side, W - X - 24, at + 51, 24, 800, soft, "right", 190);
    at += 90;
  }
  foot(g, font, W, H);
  return c;
}
