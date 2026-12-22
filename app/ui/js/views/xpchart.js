import { h } from "../dom.js";
import { linePath } from "../charts.js";
import { t } from "../i18n.js";
import { num } from "./common.js";

/** Room kept on the left for the y labels. */
const GUTTER = 48;

/** XP line, one point per X match of the rule. */
export function xpChart(series, { w = 800, hgt = 230 } = {}) {
  // On a phone, a narrower drawing: its labels keep their size instead of shrinking with the screen (1.4).
  if (globalThis.matchMedia?.("(max-width: 720px)").matches) [w, hgt] = [400, 220];
  const pts = series.points.map((p, i) => ({ x: i, y: p.xpAfter ?? p.xpBefore, key: p.key }));
  const ys = pts.map((p) => p.y).filter((v) => v != null);
  if (!ys.length) return h("p", { class: "muted" }, t("home.noXp"));
  const box = { w, h: hgt, pad: 14, left: GUTTER };
  const base = linePath(ys.map((y, i) => ({ x: i, y })), box);
  const dom = { x: [0, Math.max(1, pts.length - 1)], y: [base.yTicks[0].label, base.yTicks[base.yTicks.length - 1].label] };
  const xp = linePath(pts, box, dom);
  const last = pts.filter((p) => p.y != null).pop();
  const area = xp.d ? `${xp.d} L${xp.x(last.x).toFixed(1)},${hgt} L${xp.x(pts.find((p) => p.y != null).x).toFixed(1)},${hgt} Z` : "";
  return h("svg", { viewBox: `0 0 ${w} ${hgt + 4}`, width: "100%", role: "img", "aria-label": t("home.xpTitle"), style: { display: "block" } },
    xp.yTicks.map((tk) => [
      h("line", { class: "ax-line", x1: GUTTER, x2: w, y1: tk.y, y2: tk.y }),
      h("text", { class: "ax-label", x: GUTTER - 8, y: tk.y + 4, "text-anchor": "end" }, num(tk.label)),
    ]),
    area ? h("path", { d: area, fill: "var(--win)", "fill-opacity": 0.09 }) : null,
    h("path", { d: xp.d, fill: "none", stroke: "var(--win)", "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" }),
    last ? h("circle", { cx: xp.x(last.x), cy: xp.y(last.y), r: 6, fill: "var(--win)", stroke: "var(--surface)", "stroke-width": 2.5 }) : null);
}
