import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, medalIcon, num, replayChip, replayNote, resultPill } from "./common.js";
import { img, initials, weaponIcon } from "../img.js";
import { nameplate } from "./nameplate.js";
import { journalWidget } from "./journal.js";

function power(pw, main) {
  if (!pw?.name) return null;
  return h("span", { class: main ? "ability main" : "ability", title: pw.name }, img(pw.img, pw.name, initials(pw.name)));
}

function gearCell(p) {
  return h("div", { class: "gear" }, [p.gear.head, p.gear.clothes, p.gear.shoes].map((g) =>
    h("div", { class: "gear-row", title: [g.name, g.brand].filter(Boolean).join(" · ") },
      power(g.main, true), g.subs.map((s) => power(s, false)))));
}

function teamTable(title, players, ctx) {
  return h("section", { class: "card" },
    h("h2", {}, title),
    h("div", { class: "table-wrap" },
      h("table", { class: "data num match-table" },
        h("thead", {}, h("tr", {}, [t("match.player"), t("match.weapon"), t("match.kam"), t("match.specials"), t("match.paint"), t("match.gear")].map((c) => h("th", {}, c)))),
        h("tbody", {}, players.map((p) => {
          const open = p.isSelf || !p.uid ? null : () => ctx.navigate(`#/player/${encodeURIComponent(p.uid)}`);
          return h("tr", { class: [p.isSelf ? "self" : null, open ? "clickable" : null], onClick: open, tabindex: open ? "0" : null, onKeydown: open ? (e) => e.key === "Enter" && open() : null },
            h("td", {}, nameplate(p, { size: "sm" }), p.isSelf ? h("div", { class: "ok", style: { fontSize: "11px", marginTop: "4px" } }, t("match.you")) : null),
            h("td", {}, h("div", { class: "kit" },
              weaponIcon(p.weaponImg, p.weaponName, 40),
              h("div", {}, h("strong", {}, p.weaponName),
                h("div", { class: "kit-sub" },
                  h("span", { class: "with-thumb" }, img(p.subImg, "", "", "kit-icon"), p.subName),
                  p.specialName ? h("span", { class: "with-thumb" }, img(p.specialImg, "", "", "kit-icon"), p.specialName) : null)))),
            h("td", {}, p.kills === null ? h("span", { class: "dim" }, t("match.disconnected")) : `${p.kills} / ${p.assists} / ${p.deaths}`),
            h("td", {}, p.specials ?? "–"),
            h("td", {}, num(p.paint)),
            h("td", {}, gearCell(p)));
        })))));
}

export async function render(root, ctx, key) {
  const m = await ctx.api.get(`/api/matches/${encodeURIComponent(key ?? "")}`);
  const teams = [["mine", t("match.myTeam")], ["other1", t("match.enemy")], ["other2", t("match.enemy2")]];
  mount(root,
    h("a", { href: "#/history", style: { fontWeight: 800 } }, t("match.back")),
    h("section", { class: "card" },
      m.stageImg ? img(m.stageImg, "", null, "match-banner") : null,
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
      h("div", { class: "medal-line" },
        h("span", { class: "muted" }, `${t("medals.title")} : `),
        m.awards?.length
          ? m.awards.map((x) => h("span", { class: ["medal-chip", x.gold ? "gold" : "silver", x.kind] }, x.kind ? medalIcon(x.kind) : null, x.name))
          : h("span", { class: "dim" }, t("medals.none"))),
      h("div", { class: "between" },
        h("span", {}, `${t("match.replayCode")} : `, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim" }, t("match.noReplayCode")), " ", replayNote(m.replay))),
      journalWidget(ctx, `match:${m.key}`, m.journal)),
    teams.map(([id, title]) => {
      const ps = m.players.filter((p) => p.team === id);
      return ps.length ? teamTable(title, ps, ctx) : null;
    }));
}
