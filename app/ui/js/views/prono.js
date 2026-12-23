// The forecast (1.9.1), at the top of Sessions: how many of your next ten matches SPLATS expects you to win, and the
// score between you and it over your past sessions.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { L, num } from "./common.js";

/** One bar per session: up when you did better than the forecast, down when you did worse. */
function bars(list) {
  const top = Math.max(2, ...list.map((x) => Math.abs(x.wins - x.call)));
  return h("div", { class: "prono-bars", role: "group", "aria-label": t("prono.chart") }, list.map((x) => {
    const d = x.wins - x.call, label = `${new Date(x.at).toLocaleDateString(L(), { day: "numeric", month: "short" })} · ${t("prono.notifyBody", { a: x.wins, n: x.n, b: x.call })}`;
    return h("a", { href: `#/session/${x.id}`, title: label, "aria-label": label }, d ? h("i", { class: d > 0 ? "up" : "down", style: { height: `${Math.abs(d) / top * 48}%` } }) : null);
  }));
}

export function pronoCard(d) {
  if (!d) return null;
  const said = d.live ?? d.next, last = d.judged[d.judged.length - 1];
  if (!said) return d.need ? h("section", { class: "card prono" }, h("h2", {}, t("prono.title")), h("p", { class: "muted" }, t("prono.need", { n: d.need }))) : null;
  return h("section", { class: "card prono" },
    h("h2", {}, t("prono.title")),
    h("div", { class: "prono-row" },
      h("div", { class: "prono-say" }, h("strong", {}, t("prono.said", { n: said.call })), h("p", {}, d.live ? d.live.what : t("prono.ifNow", { what: d.next.what })),
        d.live ? h("span", { class: "prono-you num" }, t("prono.live", { a: d.live.wins, b: d.live.n })) : last ? h("span", { class: "prono-you num" }, t("prono.last", { a: last.wins, n: last.n, b: last.call })) : null),
      d.judged.length > 2 ? h("div", { class: "prono-side" }, h("span", { class: "prono-score num" }, t("prono.score", { a: d.you, b: d.splats })), bars(d.judged)) : null),
    h("p", { class: "dim small-note" }, t("prono.help"), d.sessions >= 10 && d.off != null ? ` ${t("prono.off", { v: num(d.off, 1) })}.` : ""));
}
