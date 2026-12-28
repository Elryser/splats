// Two things of the Team page (1.9.5): which players are in the X Ranking's top 500, and what the team wins against each kind of team.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTimeShort } from "../format.js";
import { L, num, pct } from "./common.js";
import { weaponIcon } from "../img.js";
import { isSure, levelClass, REL_MIN, relVerdict, relWordKey, sureCut } from "../reliability.js";

/** Better, worse, or just in: three figures are enough to say where somebody is going. */
const move = (r) => (r.was === null ? h("em", { class: "tt-new" }, t("ttop.new")) : r.was === r.r ? null : h("em", { class: r.r < r.was ? "pos" : "neg" }, `${r.r < r.was ? "▲" : "▼"} ${Math.abs(r.was - r.r)}`));

export function topCard(d) {
  if (!d.top || (!d.top.list.length && !d.team)) return null;
  const when = h("span", { class: "dim small-note" }, t("ttop.at", { when: fmtDateTimeShort(d.top.at, L()) }));
  return h("section", { class: "card tt" }, h("div", { class: "between" }, h("h2", {}, t("ttop.title")), when),
    d.top.list.length
      ? h("ul", {}, d.top.list.map((p) => h("li", {}, h("strong", {}, p.name), h("div", {}, p.ranks.map((r) => h("span", { class: "tt-rank num", title: r.best < r.r ? t("ttop.best", { n: r.best }) : null },
        t(`rulesShort.${r.rule}`), " ", h("b", {}, t("ttop.rank", { n: r.r })), move(r), r.p === null ? null : h("small", {}, `${num(r.p, 1)} XP`)))))))
      : h("p", { class: "muted" }, t("ttop.none")));
}

/** How many of the worst weapons to face are shown. */
const WORST = 4;
export function facingCard(d) {
  const f = d.against;
  if (!f?.kinds.length) return null;
  // Each line against the team's own average: the kinds are looked at together, so are the weapons.
  const ref = f.all.rate, cut = sureCut(f.kinds.map((k) => [k.wr, ref])), bad = f.weapons.filter((w) => w.wr.n >= 5 && w.wr.rate < ref).sort((a, b) => (a.wr.rate - ref) * a.wr.n - (b.wr.rate - ref) * b.wr.n).slice(0, WORST);
  const wide = Math.max(...f.kinds.map((k) => k.wr.n)), line = (wr, name, sure) => h("div", { class: ["fc-line", sure ? "sure" : null] }, h("div", { class: "fc-name" }, name), h("div", { class: "fc-bar", "aria-hidden": "true" }, wr.wins ? h("i", { class: "fc-w", style: { width: `${(wr.wins / wide) * 100}%` } }) : null, wr.losses ? h("i", { class: "fc-l", style: { width: `${(wr.losses / wide) * 100}%` } }) : null),
    h("span", { class: "num muted" }, `${wr.wins} – ${wr.losses}`), h("b", { class: ["num", levelClass(wr)] }, wr.n >= REL_MIN ? pct(wr.rate) : "·"));
  return h("section", { class: "card fc" }, h("div", { class: "between" }, h("h2", {}, t("facing.title")), h("span", { class: "dim small-note" }, t("facing.avg", { rate: pct(ref), n: f.n }))),
    h("p", { class: "muted set-help" }, t("facing.help")),
    h("div", { class: "fc-list" }, f.kinds.map((k) => {
      const sure = isSure(relVerdict(k.wr, ref, cut));
      return line(k.wr, [h("strong", {}, t(`facing.k.${k.id}`)), h("small", {}, t(relWordKey(k.wr, ref, cut)))], sure);
    })),
    bad.length ? [h("h3", {}, t("facing.hard")), h("div", { class: "fc-weapons" }, bad.map((w) => h("div", {}, weaponIcon(w.weaponImg, w.weaponName, 40), h("span", {}, h("strong", {}, w.weaponName), h("small", { class: "num" }, `${w.wr.wins} – ${w.wr.losses}`)))))] : null);
}
