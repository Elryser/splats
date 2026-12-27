import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { delta, L, modeBadge, modeRule, num, pager, pageSize, replayChip, resultPill, tintPage, xpDelta } from "./common.js";
import { barQuery, filterBar, filterState, openAll, pageHead } from "./filterbar.js";
import { noMatch } from "./states.js";
import { img, weaponIcon } from "../img.js";

const filter = filterState("all");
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
    const again = () => {
      page = 0;
      draw();
    };
    const bar = await filterBar(ctx, filter, again, {
      extra: [h("button", { type: "button", class: "btn-small", "aria-pressed": replayOnly ? "true" : "false", onClick: () => { replayOnly = !replayOnly; again(); } }, t("history.withReplay"))],
    });
    const query = [barQuery(ctx, filter), replayOnly ? "replay=1" : null].filter(Boolean).join("&");
    ctx.matchList({ query });
    const list = await ctx.api.get(`/api/matches?${[query, `limit=${size}`, `offset=${page * size}`].filter(Boolean).join("&")}`);
    const missed = (await ctx.api.get("/api/missed").catch(() => ({ items: [] }))).items;
    tintPage(filter.group);
    mount(root,
      pageHead(t("history.title")),
      bar,
      missedNote(missed),
      !list.total ? h("section", { class: "card" }, noMatch(() => { openAll(ctx, filter); replayOnly = false; again(); })) : h("section", { class: "card" },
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
                modeBadge(m.mode, 16), `${modeRule(m)} · ${fmtDateTime(m.playedAt, L())}`),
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
                h("td", {}, h("span", { class: "with-thumb" }, modeBadge(m.mode, 22), modeRule(m))),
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
