// The review of a day, a week or a month: record against the period before, time played, X Power per rule, maps,
// weapons, form, tilt, records; a month adds its calendar, whose days open their sessions.
// Route: #/week/<period>-<offset> (week-0, day-3, month-1); a bare number is a week (older links).
import { h, mount } from "../dom.js";
import { fmtMinutes, t } from "../i18n.js";
import { chips, delta, L, num, pct } from "./common.js";
import { heatColor } from "../charts.js";
import { img, weaponIcon } from "../img.js";

const day = (iso) => new Date(iso).toLocaleDateString(L(), { weekday: "long", day: "numeric", month: "long" });

const TITLE = { day: "week.titleDay", week: "week.title", month: "week.titleMonth" };
const VS_PREV = { day: "week.vsPrevDay", week: "week.vsPrev", month: "week.vsPrevMonth" };
const PREV_FORM = { day: "week.prevFormDay", week: "week.prevForm", month: "week.prevFormMonth" };
const EMPTY = { day: "week.emptyDay", week: "week.empty", month: "week.emptyMonth" };

function parseArg(arg) {
  const m = /^(day|week|month)-(\d+)$/.exec(arg ?? "");
  return m ? { period: m[1], offset: Number(m[2]) } : { period: "week", offset: Math.max(0, Number(arg) || 0) };
}

/** The month as a grid, Monday first: matches and win % of each day; a day played opens its sessions. */
function calendar(w) {
  const first = new Date(`${w.calendar[0].date}T12:00:00`);
  const lead = (first.getDay() + 6) % 7;
  const monday = new Date(2024, 0, 1); // a Monday
  const heads = Array.from({ length: 7 }, (_, i) =>
    h("div", { class: "cal-head" }, new Date(monday.getFullYear(), 0, 1 + i).toLocaleDateString(L(), { weekday: "short" })));
  const cells = w.calendar.map((d) => {
    const n = new Date(`${d.date}T12:00:00`).getDate();
    const decided = d.wins + d.losses;
    const body = [h("span", { class: "cal-day" }, n),
      d.n ? h("span", { class: "cal-n" }, t("week.calN", { n: d.n })) : null,
      decided ? h("strong", { class: "cal-wr" }, pct(d.rate)) : null];
    const c = decided ? heatColor(d.rate) : null;
    return d.n
      ? h("a", { class: "cal-cell played", href: `#/sessions/${d.date}`, style: c ? { background: c.bg, color: c.fg } : {}, title: `${d.wins} – ${d.losses}` }, ...body)
      : h("div", { class: "cal-cell" }, ...body);
  });
  return h("section", { class: "card" },
    h("h2", {}, t("week.calendar")),
    h("p", { class: "muted set-help" }, t("week.calendarHelp")),
    h("div", { class: "cal-grid" }, ...heads, ...Array.from({ length: lead }, () => h("div", {})), ...cells));
}

export async function render(root, ctx, arg) {
  const { period, offset } = parseArg(arg);
  const w = await ctx.api.get(`/api/week?period=${period}&offset=${offset}`);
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
        h("h1", { class: "page-title" }, t(TITLE[period])),
        h("div", { class: "muted" }, period === "day" ? day(w.from)
          : period === "month" ? new Date(w.from).toLocaleDateString(L(), { month: "long", year: "numeric" })
          : t("week.range", { from: day(w.from), to: day(w.to) }))),
      h("div", { class: "set-inline" },
        chips([{ id: "day", label: t("week.day") }, { id: "week", label: t("week.week") }, { id: "month", label: t("week.month") }],
          period, (p) => ctx.navigate(`#/week/${p}-0`), t("week.reviews")),
        h("a", { class: "btn-small", href: `#/week/${period}-${offset + 1}` }, t("common.prev")),
        offset > 0 ? h("a", { class: "btn-small", href: `#/week/${period}-${offset - 1}` }, t("common.next")) : null)),
    w.calendar ? calendar(w) : null,
    !w.wr.n
      ? h("section", { class: "card" }, h("p", { class: "muted" }, t(EMPTY[period])))
      : [
        h("section", { class: "card" },
          h("div", { class: "stat-grid" },
            stat(t("week.record"), `${w.wr.wins} – ${w.wr.losses}`, w.wr.n ? pct(w.wr.rate) : null),
            stat(t(VS_PREV[period]), diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${num(Math.abs(diff), 1)} ${t("top500.pts")}`,
              w.prev.wr.n ? `${pct(w.prev.wr.rate)} · ${w.prev.wr.wins} – ${w.prev.wr.losses}` : null),
            stat(t("week.time"), fmtMinutes(w.minutes), period === "day" ? null : `${t("week.sessionsN", { n: w.sessions })} · ${t("week.daysN", { n: w.days })}`),
            stat(t("form.label"), w.form ?? "—", w.prev.form != null ? t(PREV_FORM[period], { v: w.prev.form }) : null),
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
