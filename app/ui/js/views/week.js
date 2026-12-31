// The review of a day, a week or a month: record against the period before, time played, X Power per rule, maps,
// weapons, form, tilt, records; a month adds its calendar, whose days open their sessions.
// Route: #/week/<period>-<offset> (week-0, day-3, month-1); a bare number is a week (older links).
import { h, mount } from "../dom.js";
import { fmtMinutes, t } from "../i18n.js";
import { delta, L, num, pct } from "./common.js";
import { heatColor } from "../charts.js";
import { img, weaponIcon } from "../img.js";
import { bestDay, seasonGrid } from "../season_grid.js";
import { cutOf, levelClass, LEVELS, rateClass, relWordKey, sumWr } from "../reliability.js";
import { viewSwitch } from "./filterbar.js";
import { drawYear, monthsShown } from "../yearimg.js";

const day = (iso) => new Date(iso).toLocaleDateString(L(), { weekday: "long", day: "numeric", month: "long" });

const TITLE = { day: "week.titleDay", week: "week.title", month: "week.titleMonth", season: "week.titleSeason", year: "week.titleYear" };
const VS_PREV = { day: "week.vsPrevDay", week: "week.vsPrev", month: "week.vsPrevMonth", season: "week.vsPrevSeason", year: "week.vsPrevYear" };
const PREV_FORM = { day: "week.prevFormDay", week: "week.prevForm", month: "week.prevFormMonth", season: "week.prevFormSeason", year: "week.prevFormYear" };
const EMPTY = { day: "week.emptyDay", week: "week.empty", month: "week.emptyMonth", season: "week.emptySeason", year: "week.emptyYear" };

function parseArg(arg) {
  // In January, "the year" is the one that has just ended.
  if (arg === "year") return { period: "year", offset: new Date().getMonth() === 0 ? 1 : 0 };
  const m = /^(day|week|month|season|year)-(\d+)$/.exec(arg ?? "");
  return m ? { period: m[1], offset: Number(m[2]) } : { period: "week", offset: Math.max(0, Number(arg) || 0) };
}

/** 1.9.9: the year: one bar per month (wins under, defeats above), what marked it, and its picture to send. */
function yearCard(w, ctx) {
  const y = w.year, top = Math.max(1, ...y.months.map((m) => m.wins + m.losses)), year = new Date(w.from).getFullYear(), box = h("div", {}), from = monthsShown(y);
  const month = (i, style) => new Date(year, i, 1).toLocaleDateString(L(), { month: style });
  const open = async () => {
    const { imageBox } = await import("../recapimg.js");
    const image = imageBox((hide) => drawYear(w, { name: ctx.status?.account?.name ?? "", hideName: hide, num }), `SPLATS-${year}.png`, () => mount(box));
    image.el.classList.add("tall");
    mount(box, image.el);
    await image.ready;
    box.scrollIntoView({ block: "nearest" });
  };
  const fact = (label, value, sub) => value == null ? null : h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value small" }, value), sub ? h("span", { class: "muted num" }, sub) : null);
  return h("section", { class: "card yr" },
    h("div", { class: "between" }, h("h2", {}, t("year.months")), h("button", { type: "button", class: "btn-small primary", onClick: open }, t("year.image"))),
    box,
    h("div", { class: "yr-bars", style: { "--n": 12 - from }, role: "img", "aria-label": y.months.map((m, i) => `${month(i, "long")} ${m.wins} – ${m.losses}`).join(", ") },
      y.months.map((m, i) => i < from ? null : h("div", { class: "yr-m", title: `${month(i, "long")} · ${m.wins} – ${m.losses}` },
        h("div", { class: "yr-col" }, h("i", { class: "l", style: { height: `${(m.losses / top) * 100}%` } }), h("i", { class: "w", style: { height: `${(m.wins / top) * 100}%` } })),
        h("span", { class: "muted" }, month(i, from > 2 ? "short" : "narrow"))))),
    h("div", { class: "stat-grid" },
      fact(t("analysis.matches"), num(y.matches)),
      fact(t("year.streak"), y.streak ? num(y.streak) : null),
      fact(t("year.session"), y.session ? `${y.session.wins} – ${y.session.losses}` : null, y.session ? day(y.session.start) : null),
      fact(t("year.map"), y.map?.stageName, y.map ? `${pct(y.map.wr.rate)} · ${y.map.wr.wins} – ${y.map.wr.losses}` : null),
      fact(t("year.xp"), y.xp ? num(y.xp.value, 1) : null, y.xp ? t(`rules.${y.xp.rule}`) : null),
      fact(t("year.kills"), num(y.kills)), fact(t("year.paint"), num(y.paint))),
    y.since ? h("p", { class: "muted set-help" }, t("year.since", { d: day(y.since) })) : null);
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

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The season (1.4): one square per day, Monday on top, larger the more you played, in the colour of the day's win %
 * (1.9.3: green from 50 %, orange from 40 %, red under), pale under 30 matches. A click tells the evening on the right and opens its sessions.
 */
function seasonCalendar(w) {
  const avg = w.wr.rate, cut = cutOf(w.calendar.map((d) => sumWr([d])), avg), g = seasonGrid(w.calendar, avg, isoDay(new Date()));
  const side = h("section", { class: "card sg-day", "aria-live": "polite" });
  const squares = new Map();
  const best = bestDay(w.calendar, avg);
  const long = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(L(), { weekday: "short", day: "numeric", month: "short" });
  const pick = (d) => {
    for (const [k, el] of squares) el.setAttribute("aria-pressed", k === d.date ? "true" : "false");
    const wr = sumWr([d]);
    const line = (k, v) => (v == null ? null : h("div", {}, h("span", { class: "muted" }, k), h("strong", { class: "num" }, v)));
    mount(side,
      h("span", { class: "muted small-note" }, t(d.date === best?.date ? "week.sgBest" : "week.sgDay")),
      h("div", { class: "sg-head" }, h("h2", {}, long(d.date)), h("strong", { class: "sg-score num" }, h("span", { class: "pos" }, d.wins), " – ", h("span", { class: "neg" }, d.losses))),
      h("div", { class: "sg-lines" },
        line(t("analysis.wr"), d.rate == null ? "—" : h("span", { class: levelClass(wr) }, `${pct(d.rate)} · ${t(relWordKey(wr, avg, cut))}`)),
        line(t("analysis.matches"), num(d.n)),
        line(t("history.weapon"), d.weaponName),
        line(t("week.sgRule"), d.rule ? t(`rules.${d.rule}`) : null)),
      h("a", { class: "btn-small primary", href: `#/sessions/${d.date}` }, t("week.sgOpen")));
  };
  const monday = new Date(2024, 0, 1);
  const cell = (c) => {
    const at = { gridRow: c.row + 2, gridColumn: c.col + 2 };
    if (!c.n) return h("span", { class: ["sg-cell", c.future ? "future" : "none"], style: at });
    const label = `${long(c.date)} · ${t("common.wins", { w: c.wins, l: c.losses })} · ${t(relWordKey(c.wr, avg, cut))}`;
    const el = h("button", { type: "button", class: "sg-cell", style: at, title: label, "aria-label": label, "aria-pressed": "false", onClick: () => pick(c) },
      h("i", { class: ["ink-tone", ...c.tone], style: { "--s": c.size } }));
    squares.set(c.date, el);
    return el;
  };
  const grid = h("div", { class: "sg", style: { "--w": g.weeks } },
    g.months.map((m) => h("span", { class: "sg-month", style: { gridRow: 1, gridColumn: `${m.col + 2} / span 3` } }, new Date(`${m.date}T12:00:00`).toLocaleDateString(L(), { month: "long" }))),
    Array.from({ length: 7 }, (_, i) => h("span", { class: "sg-wd", style: { gridRow: i + 2, gridColumn: 1 } }, new Date(monday.getFullYear(), 0, 1 + i).toLocaleDateString(L(), { weekday: "short" }))),
    g.cells.map(cell));
  if (best) pick(best);
  const sq = (s, ...cls) => h("i", { class: ["leg-sw", ...cls], style: { width: `${s}px`, height: `${s}px` }, "aria-hidden": "true" });
  return h("div", { class: "sg-row" },
    h("section", { class: "card" }, h("h2", {}, t("week.sgTitle")), grid,
      h("p", { class: "ink-legend" },
        h("span", { class: "leg" }, sq(8, "ink-tone", "even"), sq(12, "ink-tone", "even"), sq(16, "ink-tone", "even"), t("week.sgSize")),
        LEVELS.map((l) => h("span", { class: "leg" }, sq(14, "ink-tone", l, "solid"), t(`rel.${l}`))),
        h("span", { class: "leg" }, LEVELS.map((l) => sq(14, "ink-tone", l)), t("sessions.fat.legendPale")),
        h("span", { class: "leg" }, sq(14, "ink-tone", "few"), t("sessions.fat.legendFew")))),
    best ? side : null);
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
      h("span", { class: "num" }, h("strong", { class: rateClass(m.wr.rate) }, pct(m.wr.rate)), h("span", { class: "dim" }, ` ${m.wr.wins}–${m.wr.losses}`)))))
    : h("p", { class: "muted" }, t("common.noData"));
  mount(root,
    h("div", { class: "page-head" },
      h("div", {},
        h("h1", { class: "page-title" }, t(TITLE[period])),
        h("div", { class: "muted" }, period === "day" ? day(w.from)
          : period === "season" ? `${t(`season.${w.season.name.toLowerCase()}`)} ${w.season.year}`
          : period === "year" ? new Date(w.from).getFullYear()
          : period === "month" ? new Date(w.from).toLocaleDateString(L(), { month: "long", year: "numeric" })
          : t("week.range", { from: day(w.from), to: day(w.to) }))),
      h("div", { class: "head-side" },
        viewSwitch([{ id: "day", label: t("week.day") }, { id: "week", label: t("week.week") }, { id: "month", label: t("week.month") }, { id: "season", label: t("season.label") }, { id: "year", label: t("week.year") }],
          period, (p) => ctx.navigate(p === "year" ? "#/week/year" : `#/week/${p}-0`), t("week.reviews")),
        h("a", { class: "btn-small", href: `#/week/${period}-${offset + 1}` }, t("common.prev")),
        offset > 0 ? h("a", { class: "btn-small", href: `#/week/${period}-${offset - 1}` }, t("common.next")) : null)),
    period === "month" && w.calendar ? calendar(w) : null,
    period === "season" && w.wr.n ? seasonCalendar(w) : null,
    w.year && w.wr.n ? yearCard(w, ctx) : null,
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
            stat(t("week.tilts"), w.tilts, t("week.tiltsHelp")),
            w.defis ? stat(t("week.defis"), `${w.defis.done} / ${w.defis.all}`) : null)),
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
