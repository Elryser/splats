import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, mmrForm, num, resultPill } from "./common.js";

function teamTable(title, players) {
  return h("section", { class: "card" },
    h("h2", {}, title),
    h("div", { class: "table-wrap" },
      h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, [t("match.player"), t("match.weapon"), t("match.kam"), t("match.specials"), t("match.paint"), t("match.gear")].map((c) => h("th", {}, c)))),
        h("tbody", {}, players.map((p) =>
          h("tr", { class: p.isSelf ? "self" : null },
            h("td", {}, h("strong", {}, p.name), p.nameId ? h("span", { class: "dim" }, ` #${p.nameId}`) : null, p.isSelf ? h("span", { class: "ok" }, ` · ${t("match.you")}`) : null),
            h("td", {}, p.weaponName, h("div", { class: "dim", style: { fontSize: "11px" } }, [p.subName, p.specialName].filter(Boolean).join(" · "))),
            h("td", {}, p.kills === null ? h("span", { class: "dim" }, t("match.disconnected")) : `${p.kills} / ${p.assists} / ${p.deaths}`),
            h("td", {}, p.specials ?? "–"),
            h("td", {}, num(p.paint)),
            h("td", { class: "dim", style: { fontSize: "11px", whiteSpace: "normal", minWidth: "220px" } },
              [p.gear.head, p.gear.clothes, p.gear.shoes].map((g) => g.join(", ")).join(" | "))))))));
}

export async function render(root, ctx, key) {
  const m = await ctx.api.get(`/api/matches/${encodeURIComponent(key ?? "")}`);
  const teams = [["mine", t("match.myTeam")], ["other1", t("match.enemy")], ["other2", t("match.enemy2")]];
  mount(root,
    h("a", { href: "#/history", style: { fontWeight: 800 } }, t("match.back")),
    h("section", { class: "card" },
      h("div", { class: "between" },
        h("div", {},
          h("h1", { class: "page-title" }, m.stageName),
          h("div", { class: "muted" }, `${t(`modes.${m.mode}`)} · ${t(`rules.${m.rule}`)} · ${fmtDateTime(m.playedAt, L())}`)),
        h("div", { style: { fontSize: "20px" } }, resultPill(m))),
      h("div", { class: "stats-line num" },
        h("span", {}, `${t("match.score")} `, h("strong", {}, m.myScore != null ? `${m.myScore} – ${m.theirScore ?? "?"}` : "—")),
        h("span", {}, `${t("match.duration")} `, h("strong", {}, fmtDuration(m.durationSec))),
        m.xpBefore != null ? h("span", {}, "XP ", h("strong", {}, `${num(m.xpBefore, 1)} → ${num(m.xpAfter, 1)}`)) : null,
        m.anarchyRank ? h("span", {}, h("strong", {}, m.anarchyRank)) : null),
      h("div", { class: "between" },
        h("span", {}, `${t("match.replayCode")} : `, m.replayCode ? h("code", {}, m.replayCode) : h("span", { class: "dim" }, t("match.noReplayCode"))),
        h("span", {}, `${t("xp.mmr")} `, mmrForm(ctx.api, m.key, m.mmr)))),
    teams.map(([id, title]) => {
      const ps = m.players.filter((p) => p.team === id);
      return ps.length ? teamTable(title, ps) : null;
    }));
}
