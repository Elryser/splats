import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { heatColor } from "../charts.js";
import { chips, pct } from "./common.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";
import { img } from "../img.js";

let group = "x";
let period = "all";

function fromFor(p) {
  const now = new Date();
  if (p === "30d") return new Date(now.getTime() - 30 * 86400000).toISOString();
  if (p === "season") {
    const m = now.getUTCMonth(), y = now.getUTCFullYear();
    const start = m === 11 ? new Date(Date.UTC(y, 11, 1)) : m <= 1 ? new Date(Date.UTC(y - 1, 11, 1)) : new Date(Date.UTC(y, [2, 2, 2, 5, 5, 5, 8, 8, 8][m - 2], 1));
    return start.toISOString();
  }
  return null;
}

export async function render(root, ctx) {
  const draw = async () => {
    const from = fromFor(period);
    const q = `${group === "all" ? "" : `group=${group}`}${from ? `&from=${encodeURIComponent(from)}` : ""}${weaponQuery(ctx)}`;
    const picker = await weaponPicker(ctx, draw);
    const heat = await ctx.api.get(`/api/heatmap?${q}`);
    const cols = `minmax(170px, 1.5fr) repeat(${Math.max(1, heat.rules.length)}, minmax(0, 1fr))`;
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("maps.title")),
        h("div", { class: "filters" },
          picker,
          chips([{ id: "x", label: t("modes.x") }, { id: "anarchy", label: t("modes.anarchy") }, { id: "turf", label: t("modes.turf") }, { id: "private", label: t("modes.private") }, { id: "all", label: t("common.all") }],
            group, (g) => { group = g; draw(); }, t("common.mode")),
          chips([{ id: "season", label: t("common.season") }, { id: "30d", label: t("common.last30") }, { id: "all", label: t("common.allTime") }],
            period, (p) => { period = p; draw(); }, t("common.period")))),
      h("section", { class: "card" },
        h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t("maps.legend")),
        heat.rows.length
          ? h("div", { class: "table-wrap" },
            h("div", { class: "heat", style: { gridTemplateColumns: cols } },
              h("div", {}),
              heat.rules.map((r) => h("div", { class: "hd" }, t(`rulesShort.${r}`))),
              heat.rows.map((row) => [
                h("div", { class: "stage" }, img(row.stageImg, "", "", "stage-thumb"), row.stageName),
                row.cells.map((c) => {
                  if (!c.wr.n) return h("div", { class: "cell empty", "aria-label": `${row.stageName} · ${t(`rules.${c.rule}`)} : —` }, "—");
                  const col = heatColor(c.wr.rate);
                  const tip = `${row.stageName} · ${t(`rules.${c.rule}`)} · ${t("common.wins", { w: c.wr.wins, l: c.wr.losses })} · ${t("common.ci", { lo: pct(c.wr.ci.lo), hi: pct(c.wr.ci.hi) })}`;
                  return h("div", { class: `cell num${c.low ? " low" : ""}`, title: tip, "aria-label": tip, style: { background: col.bg, color: col.fg } },
                    h("span", { class: "p" }, pct(c.wr.rate)), h("span", { class: "n" }, c.low ? `${t("common.n", { n: c.wr.n })} · ${t("common.lowSample")}` : t("common.n", { n: c.wr.n })));
                }),
              ])))
          : h("p", { class: "muted" }, t("maps.empty"))));
  };
  await draw();
}
