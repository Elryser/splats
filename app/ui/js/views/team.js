// Captain mode: private battles grouped into sets, the roster, opposing teams, maps and modes.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { chips, L, num, pager, pageSize, pct } from "./common.js";
import { img, weaponIcon } from "../img.js";
import { heatGrid } from "./maps.js";

let tab = "sets";
/** Pages of the sets list, the opponents and the compos (10, 20 or 50 a page). */
let setsPage = 0, oppPage = 0, compsPage = 0;
/** The mode the roster and the compos are narrowed to; null for all (1.3.8). */
let rule = null;
/** null: all private battles; else the id of one of your teams. */
let teamId = null;
/** The team form: null (closed), "new", or the team being edited. */
let editing = null;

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

/** The page of `list` to show, page reset when the list got shorter. */
function pageOf(list, key, at) {
  const size = pageSize(key);
  const p = at * size >= list.length ? 0 : at;
  return { p, size, shown: list.slice(p * size, (p + 1) * size) };
}

function setsTab(d, redraw) {
  const showTeam = !d.team && d.teams.length > 0;
  if (!d.sets.length) return h("section", { class: "card" }, h("p", { class: "muted" }, t("team.noSets")));
  const { p, size, shown } = pageOf(d.sets, "teamSets", setsPage);
  setsPage = p;
  return h("section", { class: "card" },
    h("p", { class: "muted set-help" }, t("team.setsHelp")),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("team.when"), showTeam ? t("team.pick") : null, t("team.opponent"), t("team.format"), t("team.score"), t("team.rules")]
        .filter((c) => c != null).map((c) => h("th", {}, c)))),
      h("tbody", {}, shown.map((s) =>
        h("tr", { class: "clickable", onClick: () => (location.hash = `#/set/${encodeURIComponent(s.id)}`) },
          h("td", {}, fmtDateTime(s.start, L())),
          showTeam ? h("td", { class: "muted" }, d.teams.find((x) => x.id === s.team)?.name ?? "—") : null,
          h("td", {}, h("strong", {}, oppName(s.opponent))),
          h("td", {}, s.format ?? t("team.scrim", { n: s.matches.length })),
          h("td", {}, score(s)),
          h("td", { class: "muted" }, [...new Set(s.matches.map((m) => t(`rulesShort.${m.rule}`)))].join(" · "))))))),
    d.sets.length > 10
      ? pager({ list: "teamSets", page: setsPage, size, total: d.sets.length, onPage: (x) => { setsPage = x; redraw(); }, onSize: () => { setsPage = 0; redraw(); } })
      : null);
}

/** All modes or one: narrows the roster and the compos. Hidden when the matches have a single mode. */
function ruleChips(d, redraw) {
  if (d.rules.length < 2) return null;
  return h("div", { style: { margin: "0 0 12px" } },
    chips([{ id: "all", label: t("team.allModes") }, ...d.rules.map((r) => ({ id: r, label: t(`rules.${r}`) }))],
      d.rule ?? "all", (x) => { rule = x === "all" ? null : x; compsPage = 0; redraw(); }, t("common.rule")));
}

function rosterTab(d, redraw) {
  const per = (v, digits = 2) => (v == null ? "—" : num(v, digits));
  return h("section", { class: "card" },
    ruleChips(d, redraw),
    h("p", { class: "muted set-help" }, d.team ? t("team.rosterHelpTeam") : t("team.rosterHelp")),
    h("div", { class: "table-wrap" }, h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, [t("team.player"), t("team.matches"), t("analysis.wr"), t("analysis.kills"), t("analysis.assists"), t("analysis.deaths"), t("analysis.specials"), t("analysis.paint"), t("team.weapons")]
        .map((c, i) => h("th", { title: i >= 3 && i <= 7 ? t("analysis.perMinUnit") : null }, c)))),
      h("tbody", {}, d.roster.map((p) =>
        h("tr", { class: p.isSelf ? "self" : "" },
          h("td", {}, p.isSelf ? h("strong", {}, p.name) : h("a", { href: `#/player/${encodeURIComponent(p.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, p.name),
            p.nameId ? h("span", { class: "dim" }, ` #${p.nameId}`) : null,
            p.sub ? h("span", { class: "sub-tag" }, t("team.sub")) : null),
          h("td", {}, p.matches),
          h("td", { title: t("common.ci", { lo: pct(p.wr.ci.lo), hi: pct(p.wr.ci.hi) }) }, p.wr.n ? pct(p.wr.rate) : "—"),
          h("td", {}, per(p.perMin.kills)), h("td", {}, per(p.perMin.assists)), h("td", {}, per(p.perMin.deaths)),
          h("td", {}, per(p.perMin.specials)), h("td", {}, per(p.perMin.paint, 0)),
          h("td", {}, h("span", { class: "icon-row" }, p.weapons.map((w) => weaponIcon(w.weaponImg, w.weaponName, 26))))))))),
    h("p", { class: "dim", style: { fontSize: "12px", margin: 0 } }, t("team.perMinNote")));
}

/** Your side's profile by map and mode in the scrims, with the results (1.3.8): never exact lineups. */
function compsTab(d, redraw) {
  const head = [ruleChips(d, redraw), h("p", { class: "muted set-help" }, t("team.compsHelp"))];
  if (!d.comps.length) return h("section", { class: "card" }, ...head, h("p", { class: "muted" }, t("team.noComps")));
  const { p, size, shown } = pageOf(d.comps, "teamComps", compsPage);
  compsPage = p;
  return h("section", { class: "card" }, ...head,
    h("div", { class: "table-wrap" }, h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, [t("xp.map"), t("common.rule"), t("team.comp"), t("team.record"), t("analysis.wr")].map((c) => h("th", {}, c)))),
      h("tbody", {}, shown.map((c) =>
        h("tr", {},
          h("td", {}, h("span", { class: "with-thumb" }, img(c.stageImg, "", "", "stage-thumb"), c.stageName)),
          h("td", {}, t(`rules.${c.rule}`)),
          h("td", {}, t("comp.profile", { long: c.long, short: c.short }), c.charger ? ` · ${t("comp.withCharger")}` : ""),
          h("td", {}, `${c.wr.wins} – ${c.wr.losses}`),
          h("td", {}, c.enough ? pct(c.wr.rate) : h("span", { class: "dim" }, t("comp.few", { n: c.wr.n })))))))),
    d.comps.length > 10
      ? pager({ list: "teamComps", page: compsPage, size, total: d.comps.length, onPage: (x) => { compsPage = x; redraw(); }, onSize: () => { compsPage = 0; redraw(); } })
      : null);
}

function opponentsTab(d, ctx, redraw) {
  if (!d.opponents.length) return h("section", { class: "card" }, h("p", { class: "muted" }, t("team.noSets")));
  const { p, size, shown } = pageOf(d.opponents, "teamOpponents", oppPage);
  oppPage = p;
  const pages = d.opponents.length > 10
    ? h("section", { class: "card pager-card" }, pager({ list: "teamOpponents", page: oppPage, size, total: d.opponents.length,
      onPage: (x) => { oppPage = x; redraw(); }, onSize: () => { oppPage = 0; redraw(); } }))
    : null;
  return [h("div", { class: "opp-grid" }, shown.map((o) =>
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
      h("a", { class: "btn-small primary", href: `#/opponent/${encodeURIComponent(o.id)}`, style: { alignSelf: "flex-start" } }, t("opp.open")),
      h("div", { class: "chip-group" }, d.sets.filter((s) => o.sets.includes(s.id)).map((s) =>
        h("a", { class: "btn-small", href: `#/set/${encodeURIComponent(s.id)}` }, `${fmtDateTime(s.start, L())} · ${s.wins}-${s.losses}`)))))), pages];
}

/** Create or edit a team: a name, the tournament or league, and its players (from your roster or a search). */
function teamForm(d, ctx, done) {
  const cur = editing === "new" ? null : editing;
  const picked = new Map((cur?.members ?? []).map((m) => [m.id, m]));
  const subs = new Set((cur?.members ?? []).filter((m) => m.sub).map((m) => m.id));
  const name = h("input", { class: "input", value: cur?.name ?? "", placeholder: t("team.namePh"), maxlength: 40, "aria-label": t("team.name") });
  const event = h("input", { class: "input", value: cur?.event ?? "", placeholder: t("team.eventPh"), maxlength: 60, "aria-label": t("team.event") });
  const list = h("div", { class: "pick-list" });
  const msg = h("p", { class: "error", "aria-live": "polite", style: { margin: 0 } });
  const pool = [...d.pool];
  for (const m of picked.values()) if (!pool.some((p) => p.id === m.id)) pool.unshift({ ...m, matches: 0 });
  const drawList = () => {
    list.replaceChildren(...pool.map((p) =>
      h("label", { class: `pick${picked.has(p.id) ? " on" : ""}` },
        h("input", { type: "checkbox", checked: picked.has(p.id), onChange: (e) => {
          if (e.target.checked) picked.set(p.id, p);
          else {
            picked.delete(p.id);
            subs.delete(p.id);
          }
          drawList();
        } }),
        h("span", { class: "pick-name" }, p.name, p.nameId ? h("span", { class: "dim" }, ` #${p.nameId}`) : null),
        p.matches ? h("span", { class: "dim num" }, t("team.withYou", { n: p.matches })) : null,
        picked.has(p.id)
          ? h("button", {
            type: "button", class: `btn-small sub-toggle${subs.has(p.id) ? " on" : ""}`, "aria-pressed": subs.has(p.id) ? "true" : "false",
            title: t("team.subHelp"),
            onClick: (e) => {
              e.preventDefault();
              if (subs.has(p.id)) subs.delete(p.id);
              else subs.add(p.id);
              drawList();
            },
          }, t("team.sub"))
          : null)));
  };
  drawList();
  // Players met elsewhere (ranked, other modes): the same search as the header.
  const search = h("input", { class: "input small", placeholder: t("team.searchPh"), "aria-label": t("team.searchPh"), style: { width: "240px" } });
  const hits = h("div", { class: "chip-group" });
  let timer = 0;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = search.value.trim();
      if (q.length < 2) return hits.replaceChildren();
      const found = await ctx.api.get(`/api/players?q=${encodeURIComponent(q)}`).catch(() => []);
      hits.replaceChildren(...found.slice(0, 8).map((p) =>
        h("button", { type: "button", class: "btn-small", onClick: () => {
          if (!pool.some((x) => x.id === p.id)) pool.unshift({ id: p.id, name: p.name, nameId: p.nameId, matches: 0 });
          picked.set(p.id, p);
          hits.replaceChildren();
          search.value = "";
          drawList();
        } }, `+ ${p.name}${p.nameId ? ` #${p.nameId}` : ""}`)));
    }, 250);
  });
  const save = async () => {
    if (!name.value.trim()) {
      msg.textContent = t("team.nameNeeded");
      return;
    }
    const payload = { name: name.value, event: event.value, members: [...picked.keys()], subs: [...subs].filter((id) => picked.has(id)) };
    const res = cur ? await ctx.api.put(`/api/teams/${cur.id}`, payload) : await ctx.api.post("/api/teams", payload);
    teamId = cur ? cur.id : res.id;
    editing = null;
    done();
  };
  return h("section", { class: "card team-form" },
    h("h2", {}, cur ? t("team.edit") : t("team.create")),
    h("div", { class: "form-row" }, h("label", {}, t("team.name"), name), h("label", {}, t("team.event"), event)),
    h("div", {}, h("strong", {}, t("team.members")), h("p", { class: "muted set-help" }, t("team.membersHelp"))),
    list,
    h("div", { class: "patch-row" }, search),
    hits,
    msg,
    h("div", { class: "patch-row" },
      h("button", { type: "button", class: "btn-small primary", onClick: save }, t("team.save")),
      h("button", { type: "button", class: "btn-small", onClick: () => { editing = null; done(); } }, t("team.cancel"))));
}

function teamBar(d, ctx, draw) {
  let armed = false;
  const del = h("button", { type: "button", class: "btn-small danger", onClick: async () => {
    if (!armed) {
      armed = true;
      del.textContent = t("team.deleteConfirm");
      return;
    }
    await ctx.api.del(`/api/teams/${d.team.id}`);
    teamId = null;
    draw();
  } }, t("team.delete"));
  return h("div", { class: "team-bar" },
    chips([{ id: "all", label: t("team.allPrivate") }, ...d.teams.map((x) => ({ id: String(x.id), label: x.event ? `${x.name} · ${x.event}` : x.name }))],
      teamId == null ? "all" : String(teamId), (x) => { teamId = x === "all" ? null : Number(x); draw(); }, t("team.pick")),
    h("button", { type: "button", class: "btn-small", onClick: () => { editing = "new"; draw(); } }, `+ ${t("team.create")}`),
    d.team
      ? [h("button", { type: "button", class: "btn-small", onClick: () => { editing = d.team; draw(); } }, t("team.edit")), del]
      : null);
}

export async function render(root, ctx) {
  const draw = async () => {
    const q = (id) => {
      const ps = new URLSearchParams();
      if (id != null) ps.set("team", String(id));
      if (rule) ps.set("rule", rule);
      const s = ps.toString();
      return `/api/team${s ? `?${s}` : ""}`;
    };
    let d;
    try {
      d = await ctx.api.get(q(teamId));
    } catch (e) {
      if (e.status !== 404) throw e;
      teamId = null; // deleted meanwhile
      d = await ctx.api.get(q(null));
    }
    let body;
    if (tab === "roster") body = rosterTab(d, draw);
    else if (tab === "comps") body = compsTab(d, draw);
    else if (tab === "opponents") body = opponentsTab(d, ctx, draw);
    else if (tab === "maps") {
      body = h("section", { class: "card" },
        h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t(d.team ? "team.mapsHelpTeam" : "team.mapsHelp")),
        heatGrid(await ctx.api.get(`/api/heatmap?group=private${d.team ? `&team=${d.team.id}` : ""}`)));
    } else body = setsTab(d, draw);
    const ts = d.totals;
    mount(root,
      h("div", { class: "between" },
        h("h1", { class: "page-title" }, d.team ? d.team.name : t("team.title"),
          d.team?.event ? h("span", { class: "muted page-sub" }, ` · ${d.team.event}`) : null),
        h("div", { class: "stats-line num" },
          h("span", {}, `${t("team.sets")} `, h("strong", {}, `${ts.sets.wins} – ${ts.sets.losses}`)),
          h("span", {}, `${t("team.matches")} `, h("strong", {}, `${ts.matches.wins} – ${ts.matches.losses}`)))),
      teamBar(d, ctx, draw),
      d.team?.members.length
        ? h("p", { class: "muted", style: { margin: "0 0 12px" } }, `${t("team.members")} : `, d.team.members.map((m) => m.name).join(" · "))
        : null,
      editing ? teamForm(d, ctx, draw) : null,
      h("div", { style: { marginBottom: "16px" } },
        chips([{ id: "sets", label: t("team.tabSets") }, { id: "roster", label: t("team.tabRoster") }, { id: "comps", label: t("team.tabComps") }, { id: "opponents", label: t("team.tabOpponents") }, { id: "maps", label: t("team.tabMaps") }],
          tab, (x) => { tab = x; draw(); }, t("analysis.tabs"))),
      body);
  };
  await draw();
}
