import { h } from "../dom.js";
import { linePath } from "../charts.js";
import { t } from "../i18n.js";

/** XP line (one point per X match of the rule) with MMR dots placed on the same matches. */
export function xpChart(series, { w = 800, hgt = 230 } = {}) {
  const pts = series.points.map((p, i) => ({ x: i, y: p.xpAfter ?? p.xpBefore, key: p.key }));
  const idx = new Map(pts.map((p) => [p.key, p.x]));
  const mmr = series.mmr.filter((m) => idx.has(m.key)).map((m) => ({ x: idx.get(m.key), y: m.value }));
  const ys = [...pts.map((p) => p.y), ...mmr.map((m) => m.y)].filter((v) => v != null);
  if (!ys.length) return h("p", { class: "muted" }, t("home.noXp"));
  const box = { w, h: hgt, pad: 14 };
  const base = linePath(ys.map((y, i) => ({ x: i, y })), box); // y domain from both series
  const dom = { x: [0, Math.max(1, pts.length - 1)], y: [base.yTicks[0].label, base.yTicks[base.yTicks.length - 1].label] };
  const xp = linePath(pts, { ...box, pad: 14 }, dom);
  const mm = linePath(mmr, { ...box, pad: 14 }, dom);
  const last = pts.filter((p) => p.y != null).pop();
  const area = xp.d ? `${xp.d} L${xp.x(last.x).toFixed(1)},${hgt} L${xp.x(pts.find((p) => p.y != null).x).toFixed(1)},${hgt} Z` : "";
  return h("svg", { viewBox: `0 0 ${w} ${hgt + 4}`, width: "100%", role: "img", "aria-label": t("home.xpTitle"), style: { display: "block" } },
    xp.yTicks.map((tk) => [
      h("line", { x1: 0, x2: w, y1: tk.y, y2: tk.y, stroke: "#2A2236" }),
      h("text", { x: 4, y: tk.y - 4, fill: "#9A90AB", "font-size": 11 }, String(tk.label)),
    ]),
    area ? h("path", { d: area, fill: "#D6F53D", "fill-opacity": 0.09 }) : null,
    h("path", { d: xp.d, fill: "none", stroke: "#D6F53D", "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" }),
    mm.d ? h("path", { d: mm.d, fill: "none", stroke: "#B49CFF", "stroke-width": 1.6, "stroke-dasharray": "4 5" }) : null,
    mmr.map((m) => h("circle", { cx: xp.x(m.x), cy: xp.y(m.y), r: 4.5, fill: "#B49CFF", stroke: "#1C1726", "stroke-width": 1.5 })),
    last ? h("circle", { cx: xp.x(last.x), cy: xp.y(last.y), r: 6, fill: "#D6F53D", stroke: "#1C1726", "stroke-width": 2.5 }) : null);
}
