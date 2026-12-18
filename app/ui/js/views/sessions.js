// Sessions: the list by pages, the fatigue and tilt curves under it, and a side card with the session goal, the
// ideal length, the warm-up, the best hours and the journal summary.
import { h, mount } from "../dom.js";
import { t, fmtMinutes } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { delta, L, pager, pageSize, pct } from "./common.js";
import { goalBlock } from "./goal.js";
import { relVerdict, relWordKey } from "../reliability.js";
import { courseRows, hourRows, takeaways, tone } from "../fatigue_rows.js";

/** Short weekday name, 0 = Sunday, in the app's locale (2024-01-07 was a Sunday). */
const weekday = (i, lang) => new Date(Date.UTC(2024, 0, 7 + i, 12)).toLocaleDateString(lang, { weekday: "short", timeZone: "UTC" });

/** Buckets with fewer matches than this are left out of the curves (a 100 % on one match says nothing). */
const SHOWN_MIN = 3;

let page = 0;

/** A block's rows: those with SHOWN_MIN matches or more (all of them when none has). */
const shown = (all) => (all.some((b) => b.wr.n >= SHOWN_MIN) ? all.filter((b) => b.wr.n >= SHOWN_MIN) : all);

/**
 * One block of bars (1.3.27): its title, what it measures, its best and worst sure gaps in a line each, then a
 * bar per row against your average (the white line), green above and orange below, solid only when sure.
 */
function bars({ title, help = null, rows, label, overall, take = true, extra = null }) {
  if (!rows.length) return null;
  const lines = take ? takeaways(rows, overall) : [];
  return h("div", { class: "fat-block" },
    h("h4", {}, title),
    help ? h("p", { class: "fat-desc" }, help) : null,
    lines.map((tk) =>
      h("p", { class: ["fat-take", tk.verdict === "better" ? "pos" : "neg"] },
        t("sessions.fat.take", { label: label(tk.row.label), rate: pct(tk.row.wr.rate), n: tk.row.wr.n, word: t(`rel.${tk.verdict}`) }))),
    h("div", { class: "fat-bars" }, rows.map((b) => {
      const r = b.wr.rate, k = tone(b.wr, overall);
      const tip = [`${b.wr.wins} – ${b.wr.losses}`, b.form != null ? `${t("form.label")} ${b.form}` : null, t(relWordKey(b.wr, overall))]
        .filter(Boolean).join(" · ");
      return h("div", { class: ["fat-row", k.few ? "few" : null], title: tip },
        h("span", { class: "fat-label" }, label(b.label)),
        h("span", { class: "fat-track" },
          overall != null ? h("span", { class: "fat-mark", style: { left: `${overall * 100}%` } }) : null,
          h("span", { class: ["fat-fill", k.dir, k.sure ? "sure" : null], style: { width: `${(r ?? 0) * 100}%` } })),
        h("span", { class: ["fat-val", "num", k.sure ? (k.dir === "up" ? "pos" : "neg") : null] }, r == null ? "—" : pct(r)),
        h("span", { class: "fat-n num dim" }, t("common.n", { n: b.wr.n })));
    })),
    extra);
}

/** The colours, once, above the blocks. */
function fatLegend(overall) {
  const sw = (...cls) => h("span", { class: ["fat-swatch", ...cls], "aria-hidden": "true" });
  return h("p", { class: "fat-legend" },
    h("span", {}, sw("mark"), t("sessions.fat.avg", { rate: overall == null ? "—" : pct(overall) })),
    h("span", {}, sw("up", "sure"), t("sessions.fat.legendUp")),
    h("span", {}, sw("down", "sure"), t("sessions.fat.legendDown")),
    h("span", {}, sw("up"), sw("down"), t("sessions.fat.legendPale")),
    h("span", {}, sw("few"), t("sessions.fat.legendFew")));
}

/** 1.3.27: two themes (your session, when you play), the match ranks in 5 rows, the quiet hours grouped. */
function fatigueCard(fat, lang) {
  const overall = fat.overall.rate;
  const course = (l) => (l.one ? t("sessions.matchN", { n: l.one }) : l.to ? t("sessions.fat.matches", { a: l.from, b: l.to }) : t("sessions.fat.matchesFrom", { n: l.from }));
  const hour = (l) => (l === "other" ? t("sessions.fat.otherHours") : `${l} h`);
  return h("section", { class: "card fat-card" },
    h("h2", {}, t("sessions.fatigue")),
    fatLegend(overall),
    h("div", { class: "fat-themes" },
      h("div", { class: "fat-theme" },
        h("h3", { class: "fat-theme-title" }, t("sessions.fat.during")),
        bars({ title: t("sessions.fat.course"), help: t("sessions.fat.courseHelp"), rows: courseRows(fat.byIndex), label: course, overall }),
        bars({ title: t("sessions.afterLosses"), help: t("sessions.fat.lossesHelp"), rows: shown(fat.afterLosses), label: (l) => t("sessions.lossesN", { n: l }), overall }),
        bars({
          title: t("sessions.afterLossPause"), help: t("sessions.fat.pauseHelp"), rows: shown(fat.afterLossPause ?? []),
          label: (l) => t(`sessions.pause.${l}`, { min: 5 }), overall, take: false, extra: pauseLine(fat.afterLossPause ?? []),
        }),
        bars({ title: t("sessions.byRest"), help: t("sessions.fat.restHelp"), rows: shown(fat.byRest), label: (l) => t("sessions.daysOff", { n: l }), overall })),
      h("div", { class: "fat-theme" },
        h("h3", { class: "fat-theme-title" }, t("sessions.fat.when")),
        bars({ title: t("sessions.byHour"), help: t("sessions.fat.hourHelp"), rows: hourRows(fat.byHour), label: hour, overall }),
        bars({ title: t("sessions.byWeekday"), rows: shown(fat.byWeekday), label: (l) => weekday(Number(l), lang), overall }))));
}

/**
 * What a break after a loss does for you, in one sentence, once both sides have enough matches; since 1.3.27 with
 * how sure it is, and coloured only when sure (11 matches after a break prove little).
 */
function pauseLine(list) {
  const d = list.find((b) => b.label === "direct"), p = list.find((b) => b.label === "pause");
  if (!d || !p || d.small || p.small || d.wr.rate == null || p.wr.rate == null) {
    return h("p", { class: "muted small-note" }, t("sessions.pause.few", { n: 10 }));
  }
  const key = p.wr.rate >= d.wr.rate + 0.05 ? "helps" : p.wr.rate <= d.wr.rate - 0.05 ? "hurts" : "same";
  const v = relVerdict(p.wr, d.wr.rate), sure = v === "better" || v === "worse";
  return h("p", { class: ["pause-line", sure ? key : null] },
    t(`sessions.pause.${key}`, { pause: pct(p.wr.rate), direct: pct(d.wr.rate), np: p.wr.n, nd: d.wr.n }),
    " ", h("span", { class: ["rel-tag", sure ? (key === "hurts" ? "neg" : "pos") : null] }, t(sure ? "rel.sure" : "rel.unsure")));
}

/**
 * The list of sessions, 10, 20 or 50 a page; only this card redraws when the page changes. `day` (YYYY-MM-DD, from
 * the month's calendar) keeps only the sessions started that day, with a way back to all of them.
 */
function sessionsCard(ctx, day = null) {
  const box = h("section", { class: "card" });
  const q = (off, size) => `/api/sessions?limit=${size}&offset=${off}&total=1${day ? `&day=${day}` : ""}`;
  const dayLabel = day ? new Date(`${day}T12:00:00`).toLocaleDateString(L(), { weekday: "long", day: "numeric", month: "long" }) : null;
  const draw = async () => {
    const size = pageSize("sessions");
    let d = await ctx.api.get(q(page * size, size));
    if (!d.items.length && page > 0) {
      page = 0;
      d = await ctx.api.get(q(0, size));
    }
    mount(box,
      h("div", { class: "between" },
        h("h2", {}, day ? t("sessions.ofDay", { day: dayLabel }) : t("sessions.list")),
        day ? h("a", { class: "btn-small", href: "#/sessions" }, t("sessions.allDays")) : null),
      d.items.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data num" },
          h("thead", {}, h("tr", {}, [t("sessions.start"), t("sessions.duration"), t("sessions.record"), "Win %", "XP"].map((c) => h("th", {}, c)))),
          h("tbody", {}, d.items.map((s) => {
            const n = s.wins + s.losses;
            const open = () => ctx.navigate(`#/session/${s.id}`);
            return h("tr", { class: "clickable", tabindex: "0", onClick: open, onKeydown: (e) => e.key === "Enter" && open() },
              h("td", {}, fmtDateTime(s.start, L()), s.current ? h("span", { class: "badge live-badge", style: { marginLeft: "8px" } }, t("rotations.live")) : null),
              h("td", {}, fmtMinutes(s.minutes)),
              h("td", {}, `${s.wins} – ${s.losses}`),
              h("td", {}, n ? pct(s.wins / n) : "—"),
              h("td", {}, Object.entries(s.xp).map(([rule, v]) => h("span", { class: ["xp-chip", v >= 0 ? "pos" : "neg"] }, `${t(`rulesShort.${rule}`)} ${delta(v)}`))));
          }))))
        : h("p", { class: "muted" }, t("common.noData")),
      d.total > 10
        ? pager({ list: "sessions", page, size, total: d.total, onPage: (p) => { page = p; draw(); }, onSize: () => { page = 0; draw(); } })
        : null);
  };
  draw();
  return box;
}

/** How many matches a session can last before the win % drops, with the numbers behind it. */
function idealBlock(fat) {
  const i = fat.ideal;
  return h("div", { class: "side-block" },
    h("h3", {}, t("sessions.ideal")),
    i
      ? [h("p", { class: "ideal" }, h("strong", { class: "num" }, i.length), ` ${t("sessions.idealUnit")}`),
        h("p", { class: "ideal-drop" }, t("sessions.idealDrop", { from: pct(i.level), to: pct(i.after) }))]
      : h("p", { class: "muted" }, fat.enough ? t("sessions.noDrop") : t("sessions.notEnough")),
    h("p", { class: "muted small-note" }, t("sessions.idealHelp")));
}

/** Matches 1-2 of your sessions against the rest: win % and form, and what to make of it. */
function warmupBlock(fat) {
  const w = fat.warmup;
  const line = (label, wr, form) => h("div", { class: "warm-row" },
    h("span", { class: "warm-label" }, label),
    h("strong", { class: "num" }, pct(wr.rate)),
    h("span", { class: "muted num" }, [form != null ? `${t("form.label")} ${form}` : null, t("common.matches", { n: wr.n })].filter(Boolean).join(" · ")));
  const verdict = { cold: ["stoploss-msg", "sessions.warmupCold"], unlucky: ["muted", "sessions.warmupUnlucky"], fine: ["muted", "sessions.warmupFine"] }[w?.verdict ?? "fine"];
  return h("div", { class: "side-block" },
    h("h3", {}, t("sessions.warmup")),
    w
      ? [line(t("sessions.warmupFirst"), w.first, w.firstForm), line(t("sessions.warmupRest"), w.rest, w.restForm),
        h("p", { class: [verdict[0], "small-note", "warm-verdict"] }, t(verdict[1])),
        w.firstForm != null ? h("p", { class: "dim small-note" }, `${t("form.label")} : ${t("form.help")}`) : null]
      : h("p", { class: "muted" }, t("sessions.notEnough")));
}

function hoursBlock(fat, lang) {
  const hourLabel = (hh) => new Intl.DateTimeFormat(lang, { hour: "numeric" }).format(new Date(2024, 0, 1, Number(hh)));
  return h("div", { class: "side-block" },
    h("h3", {}, t("sessions.bestHours")),
    fat.bestHours.length
      ? h("div", { class: "chip-group" }, fat.bestHours.map((hh) => h("span", { class: "xp-chip pos" }, hourLabel(hh))))
      : h("p", { class: "muted" }, t("sessions.noBestHours")));
}

function journalBlock(journal) {
  if (!journal.feel.length && !journal.tags.length) return null;
  return h("div", { class: "side-block" },
    h("h3", {}, t("sessions.journal")),
    [...journal.feel.map((f) => ({ ...f, label: t(`journal.${f.label}`) })), ...journal.tags.map((x) => ({ ...x, label: `#${x.label}` }))]
      .map((x) => h("div", { class: "between journal-row" }, h("span", {}, x.label), h("span", { class: "num" }, x.wr.n ? `${pct(x.wr.rate)} · n=${x.wr.n}` : "—"))));
}

export async function render(root, ctx, arg) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(arg ?? "") ? arg : null;
  if (day) page = 0;
  const [fat, journal, goal] = await Promise.all([
    ctx.api.get("/api/fatigue"),
    ctx.api.get("/api/journal/summary").catch(() => ({ feel: [], tags: [] })),
    ctx.api.get("/api/goal").catch(() => null),
  ]);
  const lang = L();
  mount(root,
    h("div", { class: "between" }, h("h1", { class: "page-title" }, t("sessions.title")),
      h("a", { class: "btn-small primary", href: "#/week/week-0" }, t("week.reviews"))),
    h("div", { class: "row sessions-layout" },
      h("div", { class: "grow stack" }, sessionsCard(ctx, day), fatigueCard(fat, lang)),
      h("section", { class: "card side session-side" },
        goal ? goalBlock(goal, ctx) : null,
        idealBlock(fat),
        warmupBlock(fat),
        hoursBlock(fat, lang),
        journalBlock(journal))));
}
