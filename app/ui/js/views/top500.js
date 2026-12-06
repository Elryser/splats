// Top 500 (profile page, under the X Ranking): the power to beat and your gap through the season, and the meta.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L, num, pct } from "./common.js";
import { weaponIcon } from "../img.js";

/** Two lines over the season's days: the 500th player's power and yours. */
function spark(history, mine) {
  const pts = [...history, ...mine];
  if (history.length < 2) return null;
  const W = 520, H = 120, P = 6;
  const days = [...new Set(pts.map((p) => p.date))].sort();
  const lo = Math.min(...pts.map((p) => p.power)), hi = Math.max(...pts.map((p) => p.power));
  const x = (d) => P + (days.indexOf(d) / Math.max(1, days.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
  const line = (list, cls) => list.length > 1
    ? h("polyline", { class: cls, fill: "none", points: list.map((p) => `${x(p.date)},${y(p.power)}`).join(" ") })
    : null;
  return h("svg", { class: "top500-spark", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("top500.chart") },
    line(history, "line-500"), line(mine, "line-me"));
}

export async function drawTop500(card, ctx, rule) {
  mount(card, h("h2", {}, t("top500.title")), h("p", { class: "muted" }, t("common.loading")));
  const [g, m] = await Promise.all([
    ctx.api.get(`/api/top500?rule=${rule}`).catch(() => null),
    ctx.api.get(`/api/top500/meta?rule=${rule}`).catch(() => null),
  ]);
  const gapLine = !g
    ? h("p", { class: "muted" }, t("top500.unavailable"))
    : h("div", {},
      h("div", { class: "stat-grid" },
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("top500.cut")), h("span", { class: "stat-value num" }, g.power500 == null ? "—" : num(g.power500, 1))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("top500.you")), h("span", { class: "stat-value num" }, g.mine == null ? "—" : num(g.mine, 1))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("top500.gap")),
          h("span", { class: ["stat-value", "num", g.gap != null && g.gap <= 0 ? "pos" : null] }, g.gap == null ? "—" : g.gap <= 0 ? t("top500.in") : num(g.gap, 1)))),
      spark(g.history, g.mineHistory),
      h("p", { class: "muted small-note" }, h("span", { class: "legend-500" }, "■ "), t("top500.legend500"), "  ", h("span", { class: "legend-me" }, "■ "), t("top500.legendMe"),
        ` · ${t("top500.daily")}`));
  const delta = (w) => {
    if (w.prevShare == null) return null;
    const d = (w.share - w.prevShare) * 100;
    if (Math.abs(d) < 0.5) return h("span", { class: "dim num" }, "=");
    return h("span", { class: ["num", d > 0 ? "pos" : "neg"] }, `${d > 0 ? "+" : "−"}${num(Math.abs(d), 1)} ${t("top500.pts")}`);
  };
  const meta = !m
    ? h("p", { class: "muted" }, t("top500.unavailable"))
    : h("div", {},
      h("p", { class: "muted small-note" }, m.previous
        ? (m.previous.sameSeason
          ? t("top500.vsDate", { d: new Date(m.previous.at).toLocaleDateString(L(), { day: "numeric", month: "long" }) })
          : t("top500.vsSeason", { s: m.previous.seasonName }))
        : t("top500.noCompare")),
      h("ul", { class: "weapon-list top500-meta" }, m.weapons.slice(0, 15).map((w) => h("li", {},
        weaponIcon(w.weaponImg, w.weaponName, 28), h("span", { class: "grow-text" }, w.weaponName),
        h("span", { class: "meta-bar" }, h("span", { style: { width: `${Math.min(100, w.share * 100 * 4)}%` } })),
        h("strong", { class: "num" }, pct(w.share)), delta(w)))));
  mount(card,
    h("h2", {}, t("top500.title")),
    h("p", { class: "muted set-help" }, t("top500.help")),
    gapLine,
    h("h3", {}, t("top500.metaTitle")),
    meta);
}
