// Your ghost (1.9.1), on the Match X page: your XP of the season against yours a season earlier, day for day.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { num } from "./common.js";

const xp = (v) => num(v, 1);

function chart(d, r) {
  const phone = globalThis.matchMedia?.("(max-width: 720px)").matches, W = phone ? 400 : 1000, H = phone ? 250 : 300, top = 34, bottom = 34, f = phone ? 14 : 16;
  const all = [...r.mine, ...r.past].map((p) => p.xp), lo = Math.min(...all), hi = Math.max(...all), room = Math.max(12, hi - lo);
  const x = (v) => 8 + v / d.days * (W - 16), y = (v) => H - bottom - (v - lo) / room * (H - top - bottom);
  const line = (l) => l.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)} ${y(p.xp).toFixed(1)}`).join("");
  const now = x(Math.min(d.days, d.day - 0.5)), me = r.now == null ? null : y(r.now), it = r.ghost == null ? null : y(r.ghost), side = now > W * 0.62;
  // The two names stay apart, whoever is ahead, and inside the drawing.
  const up = me != null && it != null && me <= it, at = (v, over) => Math.min(H - bottom - 4, Math.max(16, v + (over ? -12 : f + 12)));
  let ya = me == null ? null : at(me, it == null || up), yb = it == null ? null : at(it, me != null && !up);
  if (ya != null && yb != null && Math.abs(ya - yb) < f + 4) up ? (yb = Math.min(H - bottom - 4, ya + f + 6)) : (ya = Math.min(H - bottom - 4, yb + f + 6));
  const name = (yy, cls, text) => h("text", { x: side ? now - 16 : now + 16, y: yy, "text-anchor": side ? "end" : "start", "font-size": f, fill: cls }, text);
  return h("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("ghost.alt", { rule: t(`rules.${r.rule}`) }) },
    h("path", { d: `M8 ${H - bottom + 6}H${W - 8}`, stroke: "var(--border-strong)", "stroke-width": 2 }),
    r.past.length ? h("path", { d: line(r.past), fill: "none", stroke: "var(--dim)", "stroke-width": 4, "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-dasharray": "0.1 9" }) : null,
    r.mine.length ? h("path", { d: line([...r.mine, { d: Math.max(r.mine[r.mine.length - 1].d, d.day - 0.5), xp: r.now }]), fill: "none", stroke: "var(--win)", "stroke-width": 6, "stroke-linejoin": "round", "stroke-linecap": "round" }) : null,
    me != null && it != null && Math.abs(me - it) > 26 ? h("path", { d: `M${now} ${Math.min(me, it) + 12}V${Math.max(me, it) - 12}`, stroke: "var(--text)", "stroke-width": 2.5 }) : null,
    it != null ? [h("circle", { cx: now, cy: it, r: 8, fill: "var(--dim)" }), name(yb, "var(--muted)", t("ghost.it", { xp: xp(r.ghost) }))] : null,
    me != null ? [h("circle", { cx: now, cy: me, r: 10, fill: "var(--win)" }), name(ya, "var(--text)", t("ghost.you", { xp: xp(r.now) }))] : null,
    h("text", { x: 8, y: H - 6, "font-size": f - 1, fill: "var(--dim)" }, t("hub.season")), h("text", { x: W - 8, y: H - 6, "text-anchor": "end", "font-size": f - 1, fill: "var(--dim)" }, r.end == null || d.day > d.days - 12 ? "" : t("ghost.end", { xp: xp(r.end) })));
}

/** `rule`: the mode chosen on the page. */
export function ghostCard(d, rule) {
  const r = d?.rules.find((x) => x.rule === rule);
  if (!r || !r.from && r.now == null) return null; // never played in X
  const gap = r.gap == null ? null : Math.round(Math.abs(r.gap));
  const say = !r.from ? null : r.ghost == null ? t("ghost.notYet", { n: r.starts }) : r.now == null ? t("ghost.noMine", { xp: xp(r.ghost) }) : gap ? t(r.gap > 0 ? "ghost.ahead" : "ghost.behind", { n: gap }) : t("ghost.even");
  return h("section", { class: "card ghost" }, h("h2", {}, t("ghost.title")),
    r.from ? [h("strong", { class: gap == null ? null : "ghost-big" }, say), h("p", { class: "muted" }, t("ghost.help", { season: r.from.name })), chart(d, r)] : h("p", { class: "muted" }, t("ghost.none")));
}
