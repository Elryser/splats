import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { chips, delta, L, modeBadge, num, resultPill, xpDelta } from "./common.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { img, weaponIcon } from "../img.js";

let group = "all";
let page = 0;
const SIZE = 50;

export async function render(root, ctx) {
  const draw = async () => {
    const q = `${group === "all" ? "" : `group=${group}&`}limit=${SIZE}&offset=${page * SIZE}${seasonQuery(ctx)}${patchQuery(ctx)}${weaponQuery(ctx)}`;
    const seasons = await seasonPicker(ctx, () => { page = 0; draw(); });
    const patches = await patchPicker(ctx, () => { page = 0; draw(); });
    const picker = await weaponPicker(ctx, () => { page = 0; draw(); });
    const list = await ctx.api.get(`/api/matches?${q}`);
    const pages = Math.max(1, Math.ceil(list.total / SIZE));
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("history.title")),
        h("div", { class: "filters" }, seasons, patches, picker, chips([{ id: "all", label: t("common.all") }, { id: "x", label: t("modes.x") }, { id: "anarchy", label: t("modes.anarchy") }, { id: "turf", label: t("modes.turf") }, { id: "private", label: t("modes.private") }],
          group, (g) => { group = g; page = 0; draw(); }, t("common.mode")))),
      h("section", { class: "card" },
        h("div", { class: "muted num" }, t("history.count", { n: list.total })),
        h("div", { class: "table-wrap" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, [t("history.date"), t("history.mode"), t("history.map"), t("history.result"), t("history.score"), t("history.kam"), t("history.specials"), t("history.paint"), t("history.weapon"), t("history.xp")].map((c) => h("th", {}, c)))),
            h("tbody", {}, list.items.map((m) => {
              const d = xpDelta(m);
              const open = () => ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
              return h("tr", { class: "clickable", tabindex: "0", onClick: open, onKeydown: (e) => e.key === "Enter" && open() },
                h("td", {}, fmtDateTime(m.playedAt, L())),
                h("td", {}, h("span", { class: "with-thumb" }, modeBadge(m.mode, 22), `${t(`modes.${m.mode}`)} · ${t(`rulesShort.${m.rule}`)}`)),
                h("td", {}, h("span", { class: "with-thumb" }, img(m.stageImg, "", "", "stage-thumb"), m.stageName)),
                h("td", {}, resultPill(m)),
                h("td", {}, m.myScore != null ? `${m.myScore} – ${m.theirScore ?? "?"}` : "—"),
                h("td", {}, `${m.kills ?? "–"} / ${m.assists ?? "–"} / ${m.deaths ?? "–"}`),
                h("td", {}, m.specials ?? "–"),
                h("td", {}, num(m.paint)),
                h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(m.weaponImg, m.weaponName, 26), m.weaponName)),
                h("td", {}, d == null ? "" : h("span", { class: d >= 0 ? "pos" : "neg" }, delta(d))));
            })))),
        h("div", { class: "between" },
          h("button", { type: "button", class: "btn-small", disabled: page === 0, onClick: () => { page--; draw(); } }, t("common.prev")),
          h("span", { class: "muted" }, t("common.page", { p: page + 1, n: pages })),
          h("button", { type: "button", class: "btn-small", disabled: page + 1 >= pages, onClick: () => { page++; draw(); } }, t("common.next")))));
  };
  await draw();
}
