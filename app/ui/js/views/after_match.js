// What a match that has just ended says about both teams (1.9.8): for each of them what to work on, with what to do about it, and what went well. The same findings as under a film.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { findings, flip, pick } from "../vision/coach.js";
import { told } from "./film_parts.js";

/** How much is said of each team. */
const WORK = 2, WELL = 1;
const OTHER = { win: "loss", loss: "win" };

/** What is worth saying of one of the two teams. @param {any} d what /api/film/<match> gives @param {0 | 1} side */
export function teamFinds(d, side) {
  const film = side ? flip(d.film) : { ...d.film, eyes: null }, outcome = side ? OTHER[d.outcome] ?? d.outcome : d.outcome, all = findings(film, -1, outcome, { players: d.players, norms: d.norms }).filter((x) => x.who === "team");
  const { work } = pick(all, WORK, 0), { well } = pick(all.filter((x) => !work.some((w) => w.theme === x.theme)), 0, WELL);
  return [...work, ...well];
}
/** The same in words. @param {any} d @param {0 | 1} side */
export function teamSays(d, side) {
  const name = (ord) => {
    const p = d.players.find((x) => x.ord === ord);
    return p?.name || p?.weaponName || t("stream.someone");
  };
  return teamFinds(d, side).map((x) => ({ good: x.good, ...told(x, d.key, name) }));
}
/** @param {any} d @param {[string, string]} names of the two teams, the one of the places 0 to 3 first */
export function afterMatch(d, names) {
  return h("section", { class: "card af" }, h("div", { class: "between" }, h("h2", {}, t("order.after")), h("a", { class: "btn-small", href: `#/watch/${d.key}` }, t("order.open"))), h("div", { class: "af-two" }, [0, 1].map((side) => {
    const list = teamSays(d, /** @type {0 | 1} */ (side)), part = (/** @type {boolean} */ good) => {
      const l = list.filter((x) => x.good === good);
      return l.length ? [h("h4", {}, t(good ? "film.well" : "film.work")), h("ul", {}, l.map((x) => h("li", {}, h("div", {}, h("strong", {}, x.fact), x.advice ? h("p", { class: "muted" }, x.advice) : null))))] : [];
    };
    return h("section", { class: side ? "fm-work them" : "fm-work us" }, h("h3", {}, names[side]), list.length ? [...part(false), ...part(true)] : h("p", { class: "muted" }, t("order.nothing")));
  })));
}
