// Captain mode: private battles grouped into sets, the roster, opposing teams, maps and modes.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { chips, L, num, pct } from "./common.js";
import { weaponIcon } from "../img.js";
import { heatGrid } from "./maps.js";

let tab = "sets";

export const oppName = (o) => o.name ?? t("team.teamOf", { name: o.lead });

/** A name with a pencil: click to edit inline, Enter or the button saves, an empty name clears it. */
export function editableName(text, placeholder, onSave, cls = "") {
  const wrap = h("span", { class: `rename ${cls}` });
  const show = () => {
    wrap.replaceChildren(
      h("span", {}, text),
      h("button", { type: "button", class: "link-btn rename-btn", title: t("team.rename"), "aria-label": t("team.rename"), onClick: edit }, "✎"),
    );
  };
  const edit = () => {
    const input = h("input", { class: "input small", value: text === placeholder ? "" : text, placeholder, maxlength: 40, style: { width: "200px" } });
    const save = async () => {
      await onSave(input.value.trim());
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") save();
      if (e.key === "Escape") show();
    });
    wrap.replaceChildren(input, h("button", { type: "button", class: "btn-small", onClick: save }, t("team.save")));
    input.focus();
  };
  show();
  return wrap;
}

const score = (s) => h("span", { class: `set-score num ${s.result}` }, `${s.wins} – ${s.losses}`);

function setsTab(d) {
  if (!d.sets.length) return h("section", { class: "card" }, h("p", { class: "muted" }, t("team.noSets")));
  return h("section", { class: "card" },
    h("p", { class: "muted set-help" }, t("team.setsHelp")),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("team.when"), t("team.opponent"), t("team.format"), t("team.score"), t("team.rules")].map((c) => h("th", {}, c)))),
      h("tbody", {}, d.sets.map((s) =>
        h("tr", { class: "clickable", onClick: () => (location.hash = `#/set/${encodeURIComponent(s.id)}`) },
          h("td", {}, fmtDateTime(s.start, L())),
          h("td", {}, h("strong", {}, oppName(s.opponent))),
          h("td", {}, s.format ?? t("team.scrim", { n: s.matches.length })),
          h("td", {}, score(s)),
          h("td", { class: "muted" }, [...new Set(s.matches.map((m) => t(`rulesShort.${m.rule}`)))].join(" · "))))))));
}

function rosterTab(d) {
  const per = (v, digits = 2) => (v == null ? "—" : num(v, digits));
  return h("section", { class: "card" },
    h("p", { class: "muted set-help" }, t("team.rosterHelp")),
    h("div", { class: "table-wrap" }, h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, [t("team.player"), t("team.matches"), t("analysis.wr"), t("analysis.kills"), t("analysis.assists"), t("analysis.deaths"), t("analysis.specials"), t("analysis.paint"), t("team.weapons")]
        .map((c, i) => h("th", { title: i >= 3 && i <= 7 ? t("analysis.perMinUnit") : null }, c)))),
      h("tbody", {}, d.roster.map((p) =>
        h("tr", { class: p.isSelf ? "self" : "" },
          h("td", {}, p.isSelf ? h("strong", {}, p.name) : h("a", { href: `#/player/${encodeURIComponent(p.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, p.name),
            p.nameId ? h("span", { class: "dim" }, ` #${p.nameId}`) : null),
          h("td", {}, p.matches),
          h("td", { title: t("common.ci", { lo: pct(p.wr.ci.lo), hi: pct(p.wr.ci.hi) }) }, p.wr.n ? pct(p.wr.rate) : "—"),
          h("td", {}, per(p.perMin.kills)), h("td", {}, per(p.perMin.assists)), h("td", {}, per(p.perMin.deaths)),
          h("td", {}, per(p.perMin.specials)), h("td", {}, per(p.perMin.paint, 0)),
          h("td", {}, h("span", { class: "icon-row" }, p.weapons.map((w) => weaponIcon(w.weaponImg, w.weaponName, 26))))))))),
    h("p", { class: "dim", style: { fontSize: "12px", margin: 0 } }, t("team.perMinNote")));
}

function opponentsTab(d, ctx, redraw) {
  if (!d.opponents.length) return h("section", { class: "card" }, h("p", { class: "muted" }, t("team.noSets")));
  return h("div", { class: "opp-grid" }, d.opponents.map((o) =>
    h("section", { class: "card" },
      h("h2", {}, editableName(oppName(o), t("team.teamOf", { name: o.lead }), async (name) => {
        await ctx.api.post("/api/team/opponents", { id: o.id, name });
        redraw();
      })),
      h("div", { class: "stats-line num" },
        h("span", {}, `${t("team.sets")} `, h("strong", { class: o.setWins > o.setLosses ? "pos" : o.setWins < o.setLosses ? "neg" : "" }, `${o.setWins} – ${o.setLosses}`)),
        h("span", {}, `${t("team.matches")} `, h("strong", {}, `${o.matchWins} – ${o.matchLosses}`)),
        h("span", { class: "muted" }, t("team.lastMet", { d: fmtDateTime(o.last, L()) }))),
      h("p", { class: "muted", style: { margin: 0, fontSize: "13px" } }, o.players.slice(0, 6).map((p) => `${p.name} (${p.matches})`).join(" · ")),
      h("div", { class: "chip-group" }, d.sets.filter((s) => o.sets.includes(s.id)).map((s) =>
        h("a", { class: "btn-small", href: `#/set/${encodeURIComponent(s.id)}` }, `${fmtDateTime(s.start, L())} · ${s.wins}-${s.losses}`))))));
}

export async function render(root, ctx) {
  const draw = async () => {
    const d = await ctx.api.get("/api/team");
    let body;
    if (tab === "roster") body = rosterTab(d);
    else if (tab === "opponents") body = opponentsTab(d, ctx, draw);
    else if (tab === "maps") {
      body = h("section", { class: "card" },
        h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t("team.mapsHelp")),
        heatGrid(await ctx.api.get("/api/heatmap?group=private")));
    } else body = setsTab(d);
    const ts = d.totals;
    mount(root,
      h("div", { class: "between" },
        h("h1", { class: "page-title" }, editableName(d.name ?? t("team.title"), t("team.title"), async (name) => {
          await ctx.api.post("/api/team/name", { name });
          draw();
        })),
        h("div", { class: "stats-line num" },
          h("span", {}, `${t("team.sets")} `, h("strong", {}, `${ts.sets.wins} – ${ts.sets.losses}`)),
          h("span", {}, `${t("team.matches")} `, h("strong", {}, `${ts.matches.wins} – ${ts.matches.losses}`)))),
      h("div", { style: { marginBottom: "16px" } },
        chips([{ id: "sets", label: t("team.tabSets") }, { id: "roster", label: t("team.tabRoster") }, { id: "opponents", label: t("team.tabOpponents") }, { id: "maps", label: t("team.tabMaps") }],
          tab, (x) => { tab = x; draw(); }, t("analysis.tabs"))),
      body);
  };
  await draw();
}
