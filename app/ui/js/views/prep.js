// Getting ready for a set (1.5, captain mode): the opponent, the maps of the tournament, what to take and what to
// leave on each rule, and a sheet to keep for the match. The advice comes from set_prep.js.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText, modal, pct, tintPage } from "./common.js";
import { weaponIcon } from "../img.js";
import { oppName } from "./team.js";
import { prepColumns, prepSheet } from "../set_prep.js";
import { toneClass, vial } from "./vial.js";
import { emptyState } from "./states.js";
import { REL_MIN } from "../reliability.js";
import { nextCard, runCard } from "./set_run.js";
import { planLink } from "./map_note.js";

/** With no map chosen, only the ones that lean the most: a rule can have twenty. */
const PER_RULE = 4;

function mapCard(c, avg, met) {
  return h("section", { class: "pp-map" },
    h("span", { class: ["tag-pill", c.verdict === "take" ? "win" : c.verdict === "leave" ? "loss" : null] }, t(`prep.${c.verdict}`)),
    h("strong", { class: "pp-name" }, c.stageName, planLink(c.stageId, c.rule)),
    h("div", { class: "pp-body" },
      h("div", { class: "vial-box" }, vial({ w: 60, h: 86, rate: c.wr.rate, ref: c.wr.n ? avg : null, cls: toneClass(c.wr, avg) })),
      // Under 10 matches a percentage says nothing: the wins and losses themselves.
      h("div", {}, h("b", { class: ["num", c.wr.n ? null : "dim"] }, !c.wr.n ? "—" : c.wr.n < REL_MIN ? `${c.wr.wins} – ${c.wr.losses}` : pct(c.wr.rate)), h("span", { class: "muted num" }, t("common.matches", { n: c.wr.n })),
        met ? h("span", { class: "pp-vs num" }, c.vs.wins + c.vs.losses ? t("prep.vs", { w: c.vs.wins, l: c.vs.losses }) : t("prep.vsNone")) : null)));
}

const cellName = (c) => t("prep.mapRule", { map: c.stageName, rule: t(`rulesShort.${c.rule}`) });
const record = (c) => [c.wr.n ? t("prep.rec", { w: c.wr.wins, l: c.wr.losses }) : null, c.vs.wins + c.vs.losses ? t("prep.vs", { w: c.vs.wins, l: c.vs.losses }) : null].filter(Boolean).join(" · ");
const stepText = (s) => s.kind === "weapon"
  ? [t("prep.s.weapon", { weapon: s.weapon.weaponName }), t("prep.s.weaponWhy", { n: s.n, of: s.of })]
  : [t(`prep.s.${s.kind}`, { map: cellName(s.cell) }), record(s.cell)];

function sheetCard(d, steps, toAir) {
  const lines = steps.map(stepText);
  const btn = h("button", { type: "button", class: "btn-small primary", onClick: async () => {
    const head = [d.opponent ? t("opp.title", { opp: oppName(d.opponent) }) : t("prep.title"), `BO${d.bo}`].join(" · ");
    await copyText([head, ...lines.map(([a, b], i) => `${i + 1}. ${a}${b ? ` (${b})` : ""}`)].join("\n"));
    btn.textContent = t("xp.copied");
    setTimeout(() => (btn.textContent = t("prep.copy")), 1500);
  } }, t("prep.copy"));
  return h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, t("prep.sheet")), h("div", { class: "pp-do" }, toAir, lines.length ? btn : null)),
    lines.length
      ? h("ol", { class: "pp-steps" }, lines.map(([a, b], i) => h("li", {}, h("span", { class: "pp-num num" }, i + 1), h("div", {}, h("strong", {}, a), b ? h("span", { class: "muted num" }, b) : null))))
      : h("p", { class: "muted" }, t("prep.sheetNone")));
}

const guns = (list, of) => h("div", { class: "pp-weapons" }, list.map((w) => h("div", {}, weaponIcon(w.weaponImg, w.weaponName, 38), h("strong", {}, w.weaponName), h("span", { class: "num" }, t("state.of", { have: w.n, need: of })))));
/** What films showed of a team, to make use of (1.9.5). */
export const weakList = (found, films) => h("ul", { class: "pp-weak" }, found.map((f) => h("li", {}, h("strong", {}, t(`film.n.${f.id}`)), films > 1 ? h("span", { class: "muted num" }, t("report.of", { n: f.n, of: films })) : null, h("p", { class: "muted" }, t(`film.use.${f.id}`)))));
function theirCard(o) {
  const w = o.watched;
  return h("section", { class: "card" }, h("h2", {}, t("prep.play")), o.matches ? [h("p", { class: "muted set-help" }, t("prep.playHelp", { n: o.matches })), guns(o.weapons, o.matches)] : null,
    o.weak?.found.length ? [h("h3", { class: "pp-weak-h" }, t("report.theirs")), weakList(o.weak.found, o.weak.films)] : null,
    // The same, seen on a stream: their matches against others.
    w ? [h("h3", { class: "pp-weak-h" }, t("stream.seenOn", { n: w.films })), h("p", { class: "muted set-help" }, [t("stream.seenWins", { n: w.wins, of: w.films }), w.rules.map((r) => `${t(`rulesShort.${r.rule}`)} ${r.wins}/${r.n}`).join(" · ")].join(" · ")), guns(w.weapons, w.films), w.weak.length ? weakList(w.weak, w.films) : null] : null);
}

/** The maps of the tournament: a box per map and rule. */
function chooser(d, onSave) {
  const on = new Set(d.maps);
  modal((close) => {
    const count = h("span", { class: "muted num", role: "status" });
    const say = () => mount(count, t("prep.chosen", { n: on.size }));
    const boxes = [];
    const clear = h("button", { type: "button", class: "link-btn", onClick: () => {
      on.clear();
      for (const b of boxes) b.checked = false;
      say();
    } }, t("prep.none"));
    say();
    return h("section", { class: "card pp-pick" }, h("h2", {}, t("prep.maps")), h("p", { class: "muted set-help" }, t("prep.mapsHelp")),
      h("div", { class: "pp-grid" }, h("span", {}), d.rules.map((r) => h("span", { class: "tp-h" }, t(`rulesShort.${r}`))),
        d.stages.map((s) => [h("strong", {}, s.stageName), d.rules.map((r) => {
          const k = `${r}|${s.stageId}`;
          const b = h("input", { type: "checkbox", checked: on.has(k), "aria-label": `${s.stageName}, ${t(`rules.${r}`)}`, onChange: () => { b.checked ? on.add(k) : on.delete(k); say(); } });
          boxes.push(b);
          return h("label", { class: "pp-box" }, b);
        })])),
      h("div", { class: "pp-pick-foot" }, h("button", { type: "button", class: "btn-small primary", onClick: () => { close(); onSave([...on]); } }, t("team.save")), count, clear));
  }, { class: "modal-wide", label: t("prep.maps") });
}

export async function render(root, ctx, arg) {
  let opponent = arg || null;
  const url = () => {
    const p = new URLSearchParams();
    if (ctx.teamId) p.set("team", String(ctx.teamId));
    if (opponent) p.set("opponent", opponent);
    return `/api/team/prep?${p}`;
  };
  const draw = (d) => {
    tintPage("private");
    const readOnly = !!ctx.status?.readOnly, avg = d.avg.rate, met = !!d.opponent;
    const save = async (body) => draw(await ctx.api.post(url(), body));
    const opp = h("select", { class: "input", "aria-label": t("prep.opp") }, h("option", { value: "" }, t("prep.anyOpp")),
      d.opponents.map((o) => h("option", { value: o.id, selected: o.id === d.opponent?.id ? true : null }, oppName(o))));
    opp.addEventListener("change", async () => {
      opponent = opp.value || null;
      history.replaceState(null, "", `#/prep${opponent ? `/${encodeURIComponent(opponent)}` : ""}`);
      draw(await ctx.api.get(url()));
    });
    const bo = h("select", { class: "input", "aria-label": t("prep.format"), disabled: readOnly }, d.bestOf.map((n) => h("option", { value: n, selected: n === d.bo ? true : null }, `BO${n}`)));
    bo.addEventListener("change", () => save({ bo: Number(bo.value) }));
    // 1.6: this set in the OBS studio, with its opponent, its format and your team.
    const air = h("button", { type: "button", class: "btn-small", onClick: async () => {
      await ctx.api.post("/api/studio", { kind: "set", bo: d.bo, opponentId: d.opponent?.id ?? null, b: { name: d.opponent ? oppName(d.opponent) : "" }, own: "a", ...(ctx.teamId ? { teamId: ctx.teamId, a: { name: ctx.teamName ?? "" } } : {}) });
      ctx.studioSet = true;
      ctx.navigate("#/studio");
    } }, t("studio.toAir"));
    const cols = prepColumns(d.cells, avg).map((c) => ({ ...c, shown: d.maps.length ? c.cells : c.cells.filter((x) => [...c.cells].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, PER_RULE).includes(x)) }));
    mount(root,
      h("div", { class: "page-head" },
        h("div", {}, h("a", { href: "#/team", style: { fontWeight: 800 } }, `← ${t("team.title")}`), h("h1", { class: "page-title" }, t("prep.title"))),
        h("div", { class: "pp-choice" }, h("label", {}, h("span", {}, t("prep.opp")), opp), h("label", {}, h("span", {}, t("prep.format")), bo),
          readOnly ? null : h("button", { type: "button", class: "btn-small", onClick: () => chooser(d, (maps) => save({ maps })) }, d.maps.length ? t("prep.mapsN", { n: d.maps.length }) : t("prep.mapsPick")))),
      h("div", { class: "sr-row" }, runCard(d, save, readOnly), nextCard(d)),
      cols.length
        ? [h("div", { class: "pp-cols", style: { "--n": cols.length } }, cols.map((c) => h("div", { class: "pp-col" }, h("h2", {}, t(`rulesShort.${c.rule}`)), c.shown.map((x) => mapCard(x, avg, met))))),
          h("p", { class: "muted small-note pp-note" }, [d.maps.length ? null : t("prep.allMaps"), avg == null ? null : t("prep.legend", { rate: pct(avg) })].filter(Boolean).join(" "))]
        : h("section", { class: "card" }, emptyState({ title: t("prep.empty"), text: t("prep.emptyText") })),
      h("div", { class: ["pp-foot", met ? null : "one"] }, sheetCard(d, prepSheet(d.cells, avg, d.opponent), readOnly ? null : air), met ? theirCard(d.opponent) : null));
  };
  try {
    draw(await ctx.api.get(url()));
  } catch (e) {
    if (e.status !== 404) throw e;
    ctx.teamId = null; // the team was deleted meanwhile
    draw(await ctx.api.get(url()));
  }
}
