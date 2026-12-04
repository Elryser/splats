// One set of private battles: the result, each match, and the 8 players' totals over the set.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, num, resultPill } from "./common.js";
import { img, weaponIcon } from "../img.js";
import { oppName } from "./team.js";

function playersTable(title, players) {
  const per = (v, d = 2) => (v == null ? "—" : num(v, d));
  return h("section", { class: "card" },
    h("h2", {}, title),
    h("div", { class: "table-wrap" }, h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, [t("team.player"), t("team.weapons"), t("team.matches"), t("analysis.kills"), t("analysis.assists"), t("analysis.deaths"), t("analysis.specials"), t("analysis.paint"), t("team.killsPerMin"), t("team.deathsPerMin")]
        .map((c) => h("th", {}, c)))),
      h("tbody", {}, players.map((p) =>
        h("tr", { class: p.isSelf ? "self" : "" },
          h("td", {}, p.isSelf ? h("strong", {}, p.name) : h("a", { href: `#/player/${encodeURIComponent(p.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, p.name)),
          h("td", {}, h("span", { class: "icon-row" }, p.weapons.map((w) => weaponIcon(w.weaponImg, w.weaponName, 26)))),
          h("td", {}, p.matches), h("td", {}, p.kills), h("td", {}, p.assists), h("td", {}, p.deaths), h("td", {}, p.specials), h("td", {}, num(p.paint)),
          h("td", {}, per(p.perMin.kills)), h("td", {}, per(p.perMin.deaths))))))));
}

export async function render(root, ctx, id) {
  const s = await ctx.api.get(`/api/team/sets/${encodeURIComponent(id ?? "")}`);
  mount(root,
    h("a", { href: "#/team", style: { fontWeight: 800 } }, `← ${t("team.title")}`),
    h("div", { class: "between" },
      h("h1", { class: "page-title" }, t("team.setTitle", { opp: oppName(s.opponent) })),
      h("div", { class: "stats-line num" },
        h("span", { class: `set-score big ${s.result}` }, `${s.wins} – ${s.losses}`),
        h("span", {}, s.format ?? t("team.scrim", { n: s.matches.length })),
        h("span", { class: "muted" }, fmtDateTime(s.start, L())))),
    h("section", { class: "card" },
      h("h2", {}, t("team.matchesTitle")),
      h("div", { class: "table-wrap" }, h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, ["#", t("xp.map"), t("common.rule"), t("xp.result"), t("team.score"), t("team.duration")].map((c) => h("th", {}, c)))),
        h("tbody", {}, s.matches.map((m, i) =>
          h("tr", { class: "clickable", onClick: () => (location.hash = `#/match/${encodeURIComponent(m.key)}`) },
            h("td", {}, i + 1),
            h("td", {}, h("span", { class: "icon-row" }, img(m.stageImg, "", "", "stage-thumb"), m.stageName)),
            h("td", {}, t(`rules.${m.rule}`)),
            h("td", {}, resultPill(m)),
            h("td", {}, m.myScore != null ? `${m.myScore} – ${m.theirScore}` : "—"),
            h("td", {}, fmtDuration(m.durationSec)))))))),
    playersTable(t("team.yourTeam"), s.players.filter((p) => p.team === "mine")),
    playersTable(oppName(s.opponent), s.players.filter((p) => p.team === "theirs")));
}
