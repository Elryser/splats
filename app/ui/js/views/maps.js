import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { heatColor } from "../charts.js";
import { L, pct, tintPage } from "./common.js";
import { barQuery, filterBar, filterState, openAll, pageHead, remembered, viewSwitch } from "./filterbar.js";
import { emptyState, noMatch } from "./states.js";
import { toneClass, vial } from "./vial.js";
import { img } from "../img.js";
import { mapCards, ruleRefs } from "../map_cards.js";
import { isSure, levelClass, LEVELS, REL_MIN, relVerdict, relWordKey, sureCut } from "../reliability.js";
import { fmtDateTimeShort } from "../format.js";
import { why } from "./why.js";
import { whyQuery } from "../why_rules.js";
import { weaponMapCard } from "./weapon_map.js";
import { notePen, notesOn, noteWords, planLink } from "./map_note.js";
import { glyph } from "../glyphs.js";

const filter = filterState();
let source = "splats";
/** Cards, the table or the weapons (1.9.5), kept on this device (1.4). */
const view = remembered("mapsView", ["cards", "table", "weapons"], "cards");

export async function render(root, ctx) {
  const draw = () => (source === "nintendo" ? drawNintendo() : drawSplats());
  const sourceSel = () => {
    const sel = h("select", { class: "input small season-select", "data-k": "source", "aria-label": t("maps.source") },
      [["splats", "maps.sourceSplats"], ["nintendo", "maps.sourceNintendo"]].map(([id, key]) => h("option", { value: id, selected: id === source ? true : null }, t(key))));
    sel.addEventListener("change", () => {
      source = sel.value;
      draw();
    });
    return sel;
  };
  const drawNintendo = async () => {
    const d = await ctx.api.get("/api/stage-records");
    tintPage(null);
    mount(root,
      pageHead(t("maps.title")),
      // Nintendo's figures cannot be filtered: the bar holds the source only.
      h("div", { class: "fbar", role: "group", "aria-label": t("fbar.label"), style: { "--fc": "var(--text)" } }, h("div", { class: "fbar-drops alone" }, sourceSel())),
      h("section", { class: "card" },
        h("div", { class: "between" },
          h("p", { class: "muted", style: { margin: 0, fontSize: "12px", maxWidth: "820px" } }, t("maps.nintendoLegend")),
          d.at ? h("span", { class: "muted small-note" }, t("maps.updated", { when: fmtDateTimeShort(d.at, L()) })) : null),
        nintendoGrid(d)));
  };
  const drawSplats = async () => {
    // Every rule is on screen, side by side: the bar offers no rule.
    const arms = view.get() === "weapons", bar = await filterBar(ctx, filter, draw, { rule: false, weapon: !arms, extra: arms ? [] : [sourceSel()] });
    const base = barQuery(ctx, filter, { rule: false }), head = pageHead(t("maps.title"), h("a", { class: "btn-small mp-plans", href: "#/plan" }, glyph("plan", 16), t("plan.title")), viewSwitch([{ id: "cards", label: t("maps.viewCards") }, { id: "table", label: t("maps.viewTable") }, { id: "weapons", label: t("maps.viewWeapons") }], view.get(),
      (v) => { view.set(v); draw(); }, t("maps.view")));
    tintPage(filter.group);
    if (arms) return mount(root, head, bar, await weaponMapCard(ctx, filter.group, barQuery(ctx, filter, { rule: false, weapon: false })));
    const [heat, book] = await Promise.all([ctx.api.get(`/api/heatmap?${base}`), ctx.api.get("/api/map-book").catch(() => ({ notes: {} }))]);
    mount(root,
      head,
      bar,
      !heat.rows.length
        ? h("section", { class: "card" }, noMatch(() => { openAll(ctx, filter); draw(); }))
        : view.get() === "cards" ? cardsView(ctx, heat, base, book.notes, draw) : h("section", { class: "card" },
          h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t("maps.legend")),
          heatGrid(heat, base)));
  };
  await draw();
}

const legendItem = (label, ...swatches) => h("span", { class: "leg" }, swatches, label);
const swatch = (...cls) => h("i", { class: ["leg-sw", ...cls], "aria-hidden": "true" });

/** What the colours of the vials mean, the same on every page that has some. */
export function inkLegend(refText) {
  return h("p", { class: "ink-legend" },
    LEVELS.map((l) => legendItem(t(`rel.${l}`), swatch("ink-tone", l, "solid"))),
    legendItem(t("sessions.fat.legendPale"), LEVELS.map((l) => swatch("ink-tone", l))),
    legendItem(t("sessions.fat.legendFew"), swatch("ink-tone", "few")),
    refText ? legendItem(refText, h("i", { class: "leg-dash", "aria-hidden": "true" })) : null,
    legendItem(t("rel.legendSure"), swatch("ring")));
}

/** What a map × rule must beat to be sure: they are all looked at together. */
const cellsCut = (cells, refs) => sureCut(cells.map((c) => [c.wr, refs[c.rule]]));

/** One vial per rule: the ink is your win % there, the dashed line your win % in that rule over all the maps. */
function mapCard(ctx, m, refs, cut, mapCut, base, notes, redraw) {
  return h("article", { class: "card map-card wave-on" },
    m.img ? h("div", { class: "map-pic" }, img(m.img, "", "", "map-img")) : null,
    h("div", { class: "map-head" },
      h("h3", {}, m.name),
      h("strong", { class: ["num", levelClass(m.wr)], ...why(whyQuery(base, { stage: m.id }), m.name, m.wr.n), title: `${t("common.wins", { w: m.wr.wins, l: m.wr.losses })} · ${t(relWordKey(m.wr, m.ref, mapCut))}` }, pct(m.wr.rate)), h("span", { class: "mn-two" }, notePen(ctx, { stageId: m.id, stageName: m.name }, redraw), planLink(m.id, "zones"))),
    noteWords(notesOn(notes, m.id)),
    h("div", { class: "map-vials", style: { "--n": m.cells.length } }, m.cells.map((c) => {
      const ref = refs[c.rule];
      const tip = [`${m.name} · ${t(`rules.${c.rule}`)}`,
        ...(c.wr.n ? [t("common.wins", { w: c.wr.wins, l: c.wr.losses }), pct(c.wr.rate), ref != null ? t("rel.vsRef", { rate: pct(ref) }) : null, t(relWordKey(c.wr, ref, cut))] : [t("home.notPlayed")])]
        .filter(Boolean).join(" · ");
      return h("div", { class: "map-vial", role: "img", title: tip, "aria-label": tip },
        h("div", { class: "vial-box" }, vial({ w: Math.max(60, 250 / m.cells.length), h: 80, rate: c.wr.n ? c.wr.rate : null, ref: c.wr.n ? ref : null, cls: toneClass(c.wr, ref, cut) })),
        h("strong", { class: ["num", levelClass(c.wr)], ...why(whyQuery(base, { rule: c.rule, stage: m.id }), `${m.name} · ${t(`rules.${c.rule}`)}`, c.wr.n) }, c.wr.n ? pct(c.wr.rate) : "—"),
        h("span", { class: "mv-rule" }, t(`rulesShort.${c.rule}`)),
        h("span", { class: "mv-n num" }, t("common.n", { n: c.wr.n })));
    })));
}

function cardsView(ctx, heat, base, notes, redraw) {
  const g = mapCards(heat), cut = cellsCut(heat.rows.flatMap((r) => r.cells), g.refs), mapCut = sureCut([...g.good, ...g.work].map((m) => [m.wr, m.ref]));
  const group = (title, help, maps) => maps.length
    ? h("section", { class: "map-group" }, h("div", {}, h("h2", { class: "section-title" }, title), h("p", { class: "muted small-note" }, help)),
      h("div", { class: "map-grid" }, maps.map((m) => mapCard(ctx, m, g.refs, cut, mapCut, base, notes, redraw))))
    : null;
  const top = g.few[0];
  return h("div", { class: "stack map-cards" },
    inkLegend(t("maps.refLine")),
    g.good.length || g.work.length ? null : h("section", { class: "card" }, emptyState({
      title: t("state.more", { n: REL_MIN - top.n }), text: t("maps.fewText", { map: top.name, n: REL_MIN }), have: top.n, need: REL_MIN,
    })),
    group(t("maps.good"), t("maps.goodHelp"), g.good),
    group(t("maps.work"), t("maps.workHelp"), g.work),
    g.few.length
      ? h("section", { class: "card map-few" }, h("h2", {}, t("maps.few")),
        h("div", { class: "map-few-list" }, g.few.map((m) => h("span", { class: "few-chip num" }, m.name, h("span", { class: "dim" }, ` · ${t("common.matches", { n: m.n })}`)))))
      : null);
}

/** Nintendo's lifetime win % per map and rule: no match counts, so no dashed "small sample" cells. */
function nintendoGrid(d) {
  if (!d.rows.length) return h("p", { class: "muted" }, t("maps.nintendoEmpty"));
  return h("div", { class: "table-wrap" },
    h("div", { class: ["heat", d.rules.length > 4 ? "wide" : null], style: heatColumns(d.rules.length) },
      h("div", {}),
      d.rules.map((r) => h("div", { class: "hd" }, t(`rulesShort.${r}`))),
      d.rows.map((row) => [
        h("div", { class: "stage", title: row.lastPlayed ? t("maps.lastPlayed", { when: new Date(row.lastPlayed).toLocaleDateString(L()) }) : "" },
          img(row.img, "", "", "stage-thumb"), row.name),
        d.rules.map((rule) => {
          const v = row.rates[rule];
          if (typeof v !== "number") return h("div", { class: "cell empty", "aria-label": `${row.name} · ${t(`rules.${rule}`)} : —` }, "—");
          const col = heatColor(v);
          const tip = `${row.name} · ${t(`rules.${rule}`)} · ${pct(v)}`;
          return h("div", { class: "cell num", title: tip, "aria-label": tip, style: { background: col.bg, color: col.fg } }, h("span", { class: "p" }, pct(v)));
        }),
      ])));
}

/** The grid's columns: the map, then one per rule. `--n` lets a phone (app.css) fit every rule on screen. */
const heatColumns = (n) => `grid-template-columns: minmax(170px, 1.5fr) repeat(${Math.max(1, n)}, minmax(0, 1fr)); --n: ${Math.max(1, n)}`;

/**
 * Win % per map (rows) and rule (columns), small samples dashed, and a ring when the gap with your win % in the
 * rule (all maps) is sure (1.3.25). Also used by the Team page.
 */
export function heatGrid(heat, base = null) {
  const refs = ruleRefs(heat), cut = cellsCut(heat.rows.flatMap((r) => r.cells), refs);
  return heat.rows.length
    ? h("div", { class: "table-wrap" },
      h("div", { class: ["heat", heat.rules.length > 4 ? "wide" : null], style: heatColumns(heat.rules.length) },
        h("div", {}),
        heat.rules.map((r) => h("div", { class: "hd" }, t(`rulesShort.${r}`))),
        heat.rows.map((row) => [
          h("div", { class: "stage" }, img(row.stageImg, "", "", "stage-thumb"), row.stageName),
          row.cells.map((c) => {
            if (!c.wr.n) return h("div", { class: "cell empty", "aria-label": `${row.stageName} · ${t(`rules.${c.rule}`)} : —` }, "—");
            const col = heatColor(c.wr.rate);
            const ref = refs[c.rule], sure = isSure(relVerdict(c.wr, ref, cut));
            const tip = [`${row.stageName} · ${t(`rules.${c.rule}`)}`, t("common.wins", { w: c.wr.wins, l: c.wr.losses }),
              t("common.ci", { lo: pct(c.wr.ci.lo), hi: pct(c.wr.ci.hi) }), ref != null ? t("rel.vsRef", { rate: pct(ref) }) : null,
              t(relWordKey(c.wr, ref, cut))].filter(Boolean).join(" · ");
            return h("div", { class: ["cell", "num", c.low ? "low" : null, sure ? "sure" : null], ...(base == null ? {} : why(whyQuery(base, { rule: c.rule, stage: row.stageId }), `${row.stageName} · ${t(`rules.${c.rule}`)}`)), title: tip, "aria-label": tip, style: { background: col.bg, color: col.fg } },
              h("span", { class: "p" }, pct(c.wr.rate)),
              h("span", { class: "n" }, t("common.n", { n: c.wr.n })));
          }),
        ])))
    : h("p", { class: "muted" }, t("maps.empty"));
}
