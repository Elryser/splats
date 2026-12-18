import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { heatColor } from "../charts.js";
import { chips, L, pct } from "./common.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { img } from "../img.js";
import { relVerdict, relWordKey, sumWr } from "../reliability.js";

let group = "x";
let source = "splats";
export async function render(root, ctx) {
  const sourcePick = (draw) =>
    chips([{ id: "splats", label: t("maps.sourceSplats") }, { id: "nintendo", label: t("maps.sourceNintendo") }], source,
      (s) => { source = s; draw(); }, t("maps.source"));
  const drawNintendo = async () => {
    const d = await ctx.api.get("/api/stage-records");
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("maps.title")), h("div", { class: "filters" }, sourcePick(draw))),
      h("section", { class: "card" },
        h("div", { class: "between" },
          h("p", { class: "muted", style: { margin: 0, fontSize: "12px", maxWidth: "820px" } }, t("maps.nintendoLegend")),
          d.at ? h("span", { class: "muted small-note" }, t("maps.updated", { when: new Date(d.at).toLocaleString(L(), { dateStyle: "short", timeStyle: "short" }) })) : null),
        nintendoGrid(d)));
  };
  const draw = () => (source === "nintendo" ? drawNintendo() : drawSplats());
  const drawSplats = async () => {
    const seasons = await seasonPicker(ctx, draw);
    const patches = await patchPicker(ctx, draw);
    const q = `${group === "all" ? "" : `group=${group}`}${seasonQuery(ctx)}${patchQuery(ctx)}${weaponQuery(ctx)}`;
    const picker = await weaponPicker(ctx, draw);
    const heat = await ctx.api.get(`/api/heatmap?${q}`);
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("maps.title")),
        h("div", { class: "filters" },
          sourcePick(draw),
          seasons,
          patches,
          picker,
          chips([{ id: "x", label: t("modes.x") }, { id: "anarchy", label: t("modes.anarchy") }, { id: "turf", label: t("modes.turf") }, { id: "private", label: t("modes.private") }, { id: "all", label: t("common.all") }],
            group, (g) => { group = g; draw(); }, t("common.mode")))),
      h("section", { class: "card" },
        h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t("maps.legend")),
        heatGrid(heat)));
  };
  await draw();
}

/** Nintendo's lifetime win % per map and rule: no match counts, so no dashed "small sample" cells. */
function nintendoGrid(d) {
  if (!d.rows.length) return h("p", { class: "muted" }, t("maps.nintendoEmpty"));
  return h("div", { class: "table-wrap" },
    h("div", { class: "heat", style: heatColumns(d.rules.length) },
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
export function heatGrid(heat) {
  const refs = Object.fromEntries(heat.rules.map((r) => [r, sumWr(heat.rows.map((row) => row.cells.find((c) => c.rule === r)?.wr)).rate]));
  return heat.rows.length
    ? h("div", { class: "table-wrap" },
      h("div", { class: "heat", style: heatColumns(heat.rules.length) },
        h("div", {}),
        heat.rules.map((r) => h("div", { class: "hd" }, t(`rulesShort.${r}`))),
        heat.rows.map((row) => [
          h("div", { class: "stage" }, img(row.stageImg, "", "", "stage-thumb"), row.stageName),
          row.cells.map((c) => {
            if (!c.wr.n) return h("div", { class: "cell empty", "aria-label": `${row.stageName} · ${t(`rules.${c.rule}`)} : —` }, "—");
            const col = heatColor(c.wr.rate);
            const ref = refs[c.rule], v = relVerdict(c.wr, ref);
            const tip = [`${row.stageName} · ${t(`rules.${c.rule}`)}`, t("common.wins", { w: c.wr.wins, l: c.wr.losses }),
              t("common.ci", { lo: pct(c.wr.ci.lo), hi: pct(c.wr.ci.hi) }), ref != null ? t("rel.vsRef", { rate: pct(ref) }) : null,
              t(relWordKey(c.wr, ref))].filter(Boolean).join(" · ");
            return h("div", { class: ["cell", "num", c.low ? "low" : null, v === "better" || v === "worse" ? "sure" : null], title: tip, "aria-label": tip, style: { background: col.bg, color: col.fg } },
              h("span", { class: "p" }, pct(c.wr.rate)),
              h("span", { class: "n" }, t("common.n", { n: c.wr.n })));
          }),
        ])))
    : h("p", { class: "muted" }, t("maps.empty"));
}
