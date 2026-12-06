// The week's review: record against the week before, time played, X Power per rule, maps, weapons, form, tilt, records.
import { h, mount } from "../dom.js";
import { fmtMinutes, t } from "../i18n.js";
import { delta, L, num, pct } from "./common.js";
import { img, weaponIcon } from "../img.js";

const day = (iso) => new Date(iso).toLocaleDateString(L(), { weekday: "long", day: "numeric", month: "long" });

export async function render(root, ctx, arg) {
  const offset = Math.max(0, Number(arg) || 0);
  const w = await ctx.api.get(`/api/week?offset=${offset}`);
  const stat = (label, value, sub) => h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value),
    sub ? h("span", { class: "muted num" }, sub) : null);
  const diff = w.wr.rate != null && w.prev.wr.rate != null ? (w.wr.rate - w.prev.wr.rate) * 100 : null;
  const mapList = (list) => list.length
    ? h("ul", { class: "rank-list" }, list.map((m) => h("li", {},
      h("span", { class: "grow-text" }, h("span", { class: "with-thumb" }, img(m.stageImg, "", "", "stage-thumb"), `${m.stageName} · ${t(`rulesShort.${m.rule}`)}`)),
      h("span", { class: "num" }, h("strong", { class: m.wr.rate >= 0.5 ? "pos" : "neg" }, pct(m.wr.rate)), h("span", { class: "dim" }, ` ${m.wr.wins}–${m.wr.losses}`)))))
    : h("p", { class: "muted" }, t("common.noData"));
  mount(root,
    h("div", { class: "between" },
      h("div", {},
        h("h1", { class: "page-title" }, t("week.title")),
        h("div", { class: "muted" }, t("week.range", { from: day(w.from), to: day(w.to) }))),
      h("div", { class: "set-inline" },
        h("a", { class: "btn-small", href: `#/week/${offset + 1}` }, t("week.prevWeek")),
        offset > 0 ? h("a", { class: "btn-small", href: `#/week/${offset - 1}` }, t("week.nextWeek")) : null)),
    !w.wr.n
      ? h("section", { class: "card" }, h("p", { class: "muted" }, t("week.empty")))
      : [
        h("section", { class: "card" },
          h("div", { class: "stat-grid" },
            stat(t("week.record"), `${w.wr.wins} – ${w.wr.losses}`, w.wr.n ? pct(w.wr.rate) : null),
            stat(t("week.vsPrev"), diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${num(Math.abs(diff), 1)} ${t("top500.pts")}`,
              w.prev.wr.n ? `${pct(w.prev.wr.rate)} · ${w.prev.wr.wins} – ${w.prev.wr.losses}` : null),
            stat(t("week.time"), fmtMinutes(w.minutes), t("week.sessionsDays", { s: w.sessions, d: w.days })),
            stat(t("form.label"), w.form ?? "—", w.prev.form != null ? t("week.prevForm", { v: w.prev.form }) : null),
            stat(t("week.tilts"), w.tilts, t("week.tiltsHelp")))),
        h("div", { class: "grid-2" },
          h("section", { class: "card" },
            h("h2", {}, t("week.power")),
            w.xp.length || w.seriesPower
              ? h("ul", { class: "rank-list" },
                w.xp.map((x) => h("li", {}, h("span", { class: "grow-text" }, `${t("modes.x")} · ${t(`rules.${x.rule}`)}`),
                  h("span", { class: "num" }, h("strong", {}, num(x.now, 1)), " ", h("span", { class: x.delta >= 0 ? "pos" : "neg" }, delta(x.delta))))),
                w.seriesPower
                  ? h("li", {}, h("span", { class: "grow-text" }, `${t("home.seriesPower")} · ${w.seriesPower.weaponName}`),
                    h("span", { class: "num" }, h("strong", {}, num(w.seriesPower.last, 1)), " ",
                      h("span", { class: w.seriesPower.last >= w.seriesPower.first ? "pos" : "neg" }, delta(w.seriesPower.last - w.seriesPower.first))))
                  : null)
              : h("p", { class: "muted" }, t("common.noData"))),
          h("section", { class: "card" },
            h("h2", {}, t("week.weapons")),
            h("ul", { class: "weapon-list" }, w.weapons.map((x) => h("li", {}, weaponIcon(x.weaponImg, x.weaponName, 28), h("span", { class: "grow-text" }, x.weaponName),
              h("span", { class: "num" }, h("strong", {}, pct(x.wr.rate)), h("span", { class: "dim" }, ` · ${x.n}`))))))),
        h("div", { class: "grid-2" },
          h("section", { class: "card" }, h("h2", {}, t("week.bestMaps")), mapList(w.maps.best)),
          h("section", { class: "card" }, h("h2", {}, t("week.worstMaps")), mapList(w.maps.worst))),
        w.records.length
          ? h("section", { class: "card" }, h("h2", {}, t("week.records")),
            h("ul", { class: "rank-list" }, w.records.map((r) => h("li", {},
              h("span", { class: "grow-text" }, r.id.startsWith("xp:") ? t("records.xp", { rule: t(`rules.${r.id.slice(3)}`) }) : t(`records.${r.id}`)),
              h("strong", { class: "num" }, r.id.startsWith("xp:") || r.id === "seriesPower" ? num(r.value, 1) : num(r.value))))))
          : null,
      ]);
}
