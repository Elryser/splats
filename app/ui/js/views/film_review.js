// What all the recordings say together (1.9.5), in Analysis > Review: how you do in each phase, which of your team's specials go well
// together, and what keeps coming back from one film to the next. And the way to the page that reads any recording.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { num, pct } from "./common.js";
import { weaponIcon } from "../img.js";
import { figures, phaseRows } from "./film_parts.js";

/** @param {string} q the filters of the page */
export function filmsCard(ctx, q) {
  const box = h("section", { class: "card fm fr" });
  const link = ctx.status?.readOnly ? null : h("a", { class: "btn-small", href: "#/watch" }, t("watch.any"));
  mount(box, h("div", { class: "between" }, h("h2", {}, t("watch.title")), link), h("p", { class: "muted" }, t("film.reviewNone")));
  ctx.api.get(`/api/films?${q}`).then((d) => {
    if (!d.matches) return;
    const often = d.found.filter((x) => !x.good).slice(0, 6), well = d.found.filter((x) => x.good).slice(0, 4), most = Math.max(1, ...d.found.map((x) => x.n));
    /** How often it comes back, and whether it comes with defeats. */
    const line = (x) => h("div", { class: ["fr-line", x.good ? "good" : null] }, h("span", {}, t(`film.n.${x.id}`)), h("i", { style: { width: `${(x.n / most) * 100}%` } }), h("b", { class: "num" }, t("film.of", { n: x.n, of: d.matches })));
    const pairs = d.pairs.slice(0, 6), guns = d.killers.list.slice(0, 6);
    mount(box, h("div", { class: "between" }, h("h2", {}, t("film.reviewTitle", { n: d.matches })), link),
      often.length || well.length ? h("div", { class: "fm-coach" },
        h("div", {}, often.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.often")), h("div", { class: "fr-lines" }, often.map(line))) : null),
        h("div", {}, well.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.oftenWell")), h("div", { class: "fr-lines" }, well.map(line))) : null)) : null,
      phaseRows(d.phases),
      figures(d),
      guns.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.killers")), h("p", { class: "muted" }, t("film.killersHelp", { n: d.killers.of, matches: d.killers.matches })), h("div", { class: "fr-pairs" }, guns.map((w) => h("div", { class: "fr-pair" },
        h("span", { class: "fr-sp" }, weaponIcon(w.img, w.name, 38)),
        h("div", {}, h("strong", {}, w.name), h("span", { class: "muted" }, t("film.killersMet", { n: w.met }))),
        h("b", { class: "num", title: t("film.killersPer") }, num(w.n / w.met, 1))))), d.killers.other ? h("p", { class: "muted" }, t("film.killersOther", { n: d.killers.other })) : null) : null,
      pairs.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.pairs")), h("p", { class: "muted" }, t("film.pairsHelp")), h("div", { class: "fr-pairs" }, pairs.map((p) => h("div", { class: "fr-pair" },
        h("span", { class: "fr-sp" }, weaponIcon(p.aImg, p.aName, 34), p.b ? weaponIcon(p.bImg, p.bName, 34) : null),
        h("div", {}, h("strong", {}, p.b ? `${p.aName} + ${p.bName}` : `${p.aName}, ${t("film.pairAlone")}`), h("span", { class: "muted" }, t("film.wonOf", { n: p.won, of: p.won + p.lost }))),
        h("b", { class: ["num", p.won / (p.won + p.lost) >= 0.5 ? "win-text" : "loss-text"] }, pct(p.won / (p.won + p.lost))))))) : null);
  }).catch(() => {});
  return box;
}
