import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { copyText, delta, INKSIGHT_URL, L, mmrForm, num, RANKED, resultPill, xpDelta } from "./common.js";
import { xpChart } from "./xpchart.js";

let rule = "zones";

export async function render(root, ctx) {
  const draw = async () => {
    const [series, list, overview] = await Promise.all([
      ctx.api.get(`/api/xp?rule=${rule}`),
      ctx.api.get(`/api/matches?modes=x&rules=${rule}&limit=100`),
      ctx.api.get("/api/overview"),
    ]);
    const r = overview.rules.find((x) => x.rule === rule);
    const toast = h("span", { class: "ok", role: "status", style: { fontSize: "12px" } });
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("xp.title")),
        h("div", { class: "chip-group", role: "group", "aria-label": t("common.rule") },
          RANKED.map((x) => h("button", { type: "button", class: "btn-small", "aria-pressed": x === rule ? "true" : "false", onClick: () => { rule = x; draw(); } }, t(`rules.${x}`))))),
      h("section", { class: "card" },
        h("div", { class: "stats-line num" },
          h("span", { class: "big" }, num(r.xp, 1)),
          h("span", {}, `${t("home.sevenDays")} `, h("strong", { class: r.delta7d > 0 ? "pos" : r.delta7d < 0 ? "neg" : "" }, delta(r.delta7d))),
          h("span", {}, `${t("home.mmr")} `, h("strong", { style: { color: "var(--mmr)" } }, num(r.mmr))),
          h("span", {}, `${t("home.peak")} `, h("strong", {}, num(r.peakSeason, 1)))),
        xpChart(series, { w: 1000, hgt: 280 })),
      h("section", { class: "card" },
        h("div", { class: "between" }, h("h2", {}, t("history.count", { n: list.total })), toast),
        h("p", { class: "muted", style: { margin: 0, fontSize: "12px" } }, t("xp.noReplay")),
        h("div", { class: "table-wrap" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, [t("xp.when"), t("xp.map"), t("xp.result"), t("xp.xp"), t("xp.delta"), t("xp.replay"), t("xp.mmr")].map((c) => h("th", {}, c)))),
            h("tbody", {}, list.items.map((m) => {
              const d = xpDelta(m);
              return h("tr", {},
                h("td", {}, h("a", { href: `#/match/${encodeURIComponent(m.key)}`, style: { color: "var(--text)" } }, fmtDateTime(m.playedAt, L()))),
                h("td", {}, m.stageName),
                h("td", {}, resultPill(m)),
                h("td", {}, num(m.xpAfter ?? m.xpBefore, 1)),
                h("td", {}, d == null ? "—" : h("span", { class: d >= 0 ? "pos" : "neg" }, delta(d))),
                h("td", {}, m.replayCode
                  ? h("span", { style: { display: "inline-flex", gap: "8px", alignItems: "center" } },
                    h("code", {}, m.replayCode),
                    h("button", { type: "button", class: "btn-small", onClick: async () => {
                      await copyText(m.replayCode);
                      toast.textContent = t("xp.copied");
                      window.open(INKSIGHT_URL, "_blank", "noopener");
                    } }, t("xp.openInksight")))
                  : h("span", { class: "dim" }, "—")),
                h("td", {}, mmrForm(ctx.api, m.key, m.mmr, () => {})));
            }))))));
  };
  await draw();
}
