// One set of private battles: the result, each match (with its replay code), the 8 players' totals over the set,
// and the whole set as text to paste in Discord.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { backLink, casterButton, copyText, L, num, replayChip, resultPill } from "./common.js";
import { setText } from "../set_text.js";
import { img, weaponIcon } from "../img.js";
import { oppName } from "./team.js";
import { reportButton } from "./set_report.js";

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

/** Copies the set for Discord; the button says so for 2 s. */
function discordButton(s) {
  const label = t("team.copyDiscord");
  const btn = h("button", {
    type: "button", class: "btn-small",
    onClick: async () => {
      const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long" });
      await copyText(setText(s, { t, side: s.team?.name ?? t("team.yourTeam"), opp: oppName(s.opponent), date: (iso) => fmtDateTime(iso, L()), until: day }));
      btn.textContent = t("team.copiedDiscord");
      setTimeout(() => (btn.textContent = label), 2000);
    },
  }, label);
  return btn;
}

export async function render(root, ctx, id) {
  const s = await ctx.api.get(`/api/team/sets/${encodeURIComponent(id ?? "")}`);
  ctx.matchList({ items: s.matches });
  mount(root,
    backLink(ctx, "#/team"),
    h("div", { class: "between" },
      h("h1", { class: "page-title" }, t("team.setTitle", { opp: oppName(s.opponent) })),
      h("div", { class: "stats-line num" },
        h("span", { class: `set-score big ${s.result}` }, `${s.wins} – ${s.losses}`),
        h("span", {}, s.format ?? t("team.scrim", { n: s.matches.length })),
        h("span", { class: "muted" }, fmtDateTime(s.start, L())),
        discordButton(s), reportButton(ctx, s), casterButton(ctx, s.matches.map((m) => m.key)))),
    h("section", { class: "card" },
      h("h2", {}, t("team.matchesTitle")),
      h("div", { class: "table-wrap" }, h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, ["#", t("xp.map"), t("common.rule"), t("xp.result"), t("team.score"), t("team.duration"), t("xp.replay")].map((c) => h("th", {}, c)))),
        h("tbody", {}, s.matches.map((m, i) =>
          h("tr", { class: "clickable", onClick: () => (location.hash = `#/match/${encodeURIComponent(m.key)}`) },
            h("td", {}, i + 1),
            h("td", {}, h("span", { class: "icon-row" }, img(m.stageImg, "", "", "stage-thumb"), m.stageName)),
            h("td", {}, t(`rules.${m.rule}`)),
            h("td", {}, resultPill(m)),
            h("td", {}, m.myScore != null ? `${m.myScore} – ${m.theirScore}` : "—"),
            h("td", {}, fmtDuration(m.durationSec)),
            h("td", {}, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim" }, "—")))))))),
    playersTable(t("team.yourTeam"), s.players.filter((p) => p.team === "mine")),
    playersTable(oppName(s.opponent), s.players.filter((p) => p.team === "theirs")));
}
