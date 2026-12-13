import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { chips, delta, L, modeBadge, num, pager, pageSize, replayChip, resultPill, xpDelta } from "./common.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { img, weaponIcon } from "../img.js";

let group = "all";
let page = 0;
/** Only the matches with a replay code (1.3.7), to find a code again. */
let replayOnly = false;

/**
 * 1.3.15: matches SplatNet no longer had at the next sync (each of its lists keeps the latest 50): the stats over
 * those stretches are incomplete. The last 90 days.
 */
function missedNote(items) {
  if (!items?.length) return null;
  const when = (iso) => fmtDateTime(iso, L());
  return h("section", { class: "card missed-note", role: "note" },
    h("strong", {}, t("missed.title")),
    h("ul", {}, items.slice(0, 5).map((g) => h("li", {}, t("missed.line", { mode: t(`modes.${g.group}`), from: when(g.from), to: when(g.to) })))),
    h("p", { class: "muted small-note" }, t("missed.help", { n: 50 })));
}

export async function render(root, ctx) {
  const draw = async () => {
    const size = pageSize("history");
    const q = `${group === "all" ? "" : `group=${group}&`}${replayOnly ? "replay=1&" : ""}limit=${size}&offset=${page * size}${seasonQuery(ctx)}${patchQuery(ctx)}${weaponQuery(ctx)}`;
    const seasons = await seasonPicker(ctx, () => { page = 0; draw(); });
    const patches = await patchPicker(ctx, () => { page = 0; draw(); });
    const picker = await weaponPicker(ctx, () => { page = 0; draw(); });
    const list = await ctx.api.get(`/api/matches?${q}`);
    const missed = (await ctx.api.get("/api/missed").catch(() => ({ items: [] }))).items;
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("history.title")),
        h("div", { class: "filters" }, seasons, patches, picker,
          h("button", { type: "button", class: "btn-small", "aria-pressed": replayOnly ? "true" : "false", onClick: () => { replayOnly = !replayOnly; page = 0; draw(); } }, t("history.withReplay")),
          chips([{ id: "all", label: t("common.all") }, { id: "x", label: t("modes.x") }, { id: "anarchy", label: t("modes.anarchy") }, { id: "turf", label: t("modes.turf") }, { id: "private", label: t("modes.private") }],
          group, (g) => { group = g; page = 0; draw(); }, t("common.mode")))),
      missedNote(missed),
      h("section", { class: "card" },
        h("div", { class: "muted num" }, t("history.count", { n: list.total })),
        // On a phone (720 px and below) a compact list replaces the 11-column table.
        h("ul", { class: "hist-cards" }, list.items.map((m) => {
          const d = xpDelta(m);
          return h("li", {},
            h("a", { href: `#/match/${encodeURIComponent(m.key)}` },
              h("span", { class: "hc-top" },
                img(m.stageImg, "", "", "stage-thumb"),
                h("strong", { class: "hc-map" }, m.stageName),
                resultPill(m)),
              h("span", { class: "hc-sub muted" },
                modeBadge(m.mode, 16), `${t(`modes.${m.mode}`)} · ${t(`rulesShort.${m.rule}`)} · ${fmtDateTime(m.playedAt, L())}`),
              h("span", { class: "hc-sub num" },
                h("span", {}, `${m.kills ?? "–"} / ${m.assists ?? "–"} / ${m.deaths ?? "–"}`),
                h("span", { class: "muted" }, ` · ${m.weaponName}`),
                d == null ? null : h("span", { class: d >= 0 ? "pos" : "neg" }, ` · ${delta(d)}`))),
            m.replayCode ? h("span", { class: "hc-replay" }, replayChip(m.replayCode, m.replay)) : null);
        })),
        h("div", { class: "table-wrap hist-table" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, [t("history.date"), t("history.mode"), t("history.map"), t("history.result"), t("history.score"), t("history.kam"), t("history.specials"), t("history.paint"), t("history.weapon"), t("history.xp"), t("xp.replay")].map((c) => h("th", {}, c)))),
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
                h("td", {}, d == null ? "" : h("span", { class: d >= 0 ? "pos" : "neg" }, delta(d))),
                h("td", {}, replayChip(m.replayCode, m.replay)));
            })))),
        pager({ list: "history", page, size, total: list.total, onPage: (p) => { page = p; draw(); }, onSize: () => { page = 0; draw(); } })));
  };
  await draw();
}
