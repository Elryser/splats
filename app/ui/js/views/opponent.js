// Opponent sheet (captain mode): before playing a team again, what they play, where you beat them, who does well.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L, num, pct } from "./common.js";
import { img, weaponIcon } from "../img.js";
import { oppName } from "./team.js";
import { rateClass } from "../reliability.js";

const wr = (w) => h("span", { class: "num" }, h("strong", { class: rateClass(w.rate) }, w.n ? pct(w.rate) : "—"),
  h("span", { class: "dim" }, ` ${w.wins}–${w.losses}`));

export async function render(root, ctx, id) {
  const o = await ctx.api.get(`/api/team/opponents/${encodeURIComponent(id ?? "")}`);
  const per = (v) => (v == null ? "—" : num(v, 2));
  const best = o.maps.filter((m) => m.wr.n >= 2).sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0));
  mount(root,
    h("a", { href: "#/team", style: { fontWeight: 800 } }, `← ${t("team.title")}`),
    h("div", { class: "between" },
      h("h1", { class: "page-title" }, t("opp.title", { opp: oppName(o) })),
      h("div", { class: "stats-line num" },
        h("span", {}, `${t("team.sets")} `, h("strong", {}, `${o.sets.filter((s) => s.result === "win").length} – ${o.sets.filter((s) => s.result === "loss").length}`)),
        h("span", {}, `${t("team.matches")} `, h("strong", {}, `${o.matches.wins} – ${o.matches.losses}`)))),
    h("div", {}, h("a", { class: "btn-small primary pp-go", href: `#/prep/${encodeURIComponent(o.id)}` }, t("prep.title"))),
    h("p", { class: "muted" }, o.theirPlayers.slice(0, 8).map((p) => `${p.name} (${p.matches})`).join(" · ")),
    h("div", { class: "grid-2" },
      h("section", { class: "card" },
        h("h2", {}, t("opp.weapons")),
        h("p", { class: "muted set-help" }, t("opp.weaponsHelp")),
        h("ul", { class: "weapon-list" }, o.weapons.map((w) => h("li", {}, weaponIcon(w.weaponImg, w.weaponName, 30),
          h("span", { class: "grow-text" }, w.weaponName, h("span", { class: "dim", style: { display: "block", fontSize: "12px" } }, w.players.join(", "))),
          h("span", { class: "num" }, `×${w.n}`))))),
      h("section", { class: "card" },
        h("h2", {}, t("opp.maps")),
        h("p", { class: "muted set-help" }, t("opp.mapsHelp")),
        o.maps.length
          ? h("ul", { class: "rank-list" }, o.maps.map((m) => h("li", {},
            h("span", { class: "grow-text" }, h("span", { class: "with-thumb" }, img(m.stageImg, "", "", "stage-thumb"), `${m.stageName} · ${t(`rulesShort.${m.rule}`)}`)), wr(m.wr))))
          : h("p", { class: "muted" }, t("common.noData")),
        best.length >= 2
          ? h("p", { class: "muted", style: { fontSize: "13px" } }, t("opp.pick", { best: best[0].stageName, worst: best.at(-1).stageName }))
          : null)),
    h("section", { class: "card" },
      h("h2", {}, t("opp.players")),
      h("p", { class: "muted set-help" }, t("opp.playersHelp")),
      h("div", { class: "table-wrap" }, h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, [t("team.player"), t("team.matches"), t("opp.wr"), t("team.killsPerMin"), t("team.deathsPerMin"), t("analysis.specials")].map((c) => h("th", {}, c)))),
        h("tbody", {}, o.players.map((p) => h("tr", { class: p.isSelf ? "self" : "" },
          h("td", {}, p.isSelf ? h("strong", {}, p.name) : h("a", { href: `#/player/${encodeURIComponent(p.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, p.name)),
          h("td", {}, p.wr.n), h("td", {}, wr(p.wr)), h("td", {}, per(p.perMin.kills + p.perMin.assists)), h("td", {}, per(p.perMin.deaths)),
          h("td", {}, per(p.perMin.specials)))))))),
    h("section", { class: "card" },
      h("h2", {}, t("opp.sets")),
      h("div", { class: "chip-group" }, o.sets.map((s) =>
        h("a", { class: "btn-small", href: `#/set/${encodeURIComponent(s.id)}` }, `${fmtDateTime(s.start, L())} · ${s.wins}-${s.losses}`)))));
}
