// Sessions: the list (Splatelo-style report), the fatigue and tilt curve, and the journal summary.
import { h, mount } from "../dom.js";
import { t, fmtMinutes } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { delta, L, pct } from "./common.js";
import { goalCard } from "./goal.js";

/** Short weekday name, 0 = Sunday, in the app's locale (2024-01-07 was a Sunday). */
const weekday = (i, lang) => new Date(Date.UTC(2024, 0, 7 + i, 12)).toLocaleDateString(lang, { weekday: "short", timeZone: "UTC" });

function bars(title, buckets, label, overall) {
  if (!buckets.length) return null;
  return h("div", { class: "fat-block" },
    h("h3", {}, title),
    h("div", { class: "fat-bars" }, buckets.map((b) => {
      const r = b.wr.rate;
      return h("div", { class: ["fat-row", b.small ? "small" : null], title: `${b.wr.wins} – ${b.wr.losses}` },
        h("span", { class: "fat-label" }, label(b.label)),
        h("span", { class: "fat-track" },
          overall != null ? h("span", { class: "fat-mark", style: { left: `${overall * 100}%` } }) : null,
          h("span", { class: ["fat-fill", r != null && overall != null && r < overall - 0.05 ? "below" : null], style: { width: `${(r ?? 0) * 100}%` } })),
        h("span", { class: "fat-val num" }, r == null ? "—" : pct(r)),
        h("span", { class: ["fat-form", "num", b.form != null && b.form < 45 ? "neg" : null], title: t("form.help") }, b.form == null ? "" : b.form),
        h("span", { class: "fat-n num dim" }, `n=${b.wr.n}${b.small ? " *" : ""}`));
    })));
}

/** First matches of a session against the rest, and the hours that stand out. */
function warmupBlock(fat, lang) {
  const w = fat.warmup;
  const hourLabel = (hh) => new Intl.DateTimeFormat(lang, { hour: "numeric" }).format(new Date(2024, 0, 1, Number(hh)));
  const line = (label, wr, form) => h("div", { class: "between journal-row" }, h("span", {}, label),
    h("span", { class: "num" }, `${pct(wr.rate)} · n=${wr.n}${form != null ? ` · ${t("form.label")} ${form}` : ""}`));
  const cold = w && (w.first.rate ?? 0) < (w.rest.rate ?? 0) - 0.05;
  return h("div", {},
    h("h3", {}, t("sessions.warmup")),
    w
      ? [line(t("sessions.warmupFirst"), w.first, w.firstForm), line(t("sessions.warmupRest"), w.rest, w.restForm),
        h("p", { class: cold ? "stoploss-msg" : "muted", style: { fontSize: "12px" } }, cold ? t("sessions.warmupCold") : t("sessions.warmupFine"))]
      : h("p", { class: "muted" }, t("sessions.notEnough")),
    h("h3", {}, t("sessions.bestHours")),
    fat.bestHours.length
      ? h("div", { class: "chip-group" }, fat.bestHours.map((hh) => h("span", { class: "xp-chip pos" }, hourLabel(hh))))
      : h("p", { class: "muted" }, t("sessions.noBestHours")));
}

export async function render(root, ctx) {
  const [sessions, fat, journal, goal] = await Promise.all([
    ctx.api.get("/api/sessions?limit=40"),
    ctx.api.get("/api/fatigue"),
    ctx.api.get("/api/journal/summary").catch(() => ({ feel: [], tags: [] })),
    ctx.api.get("/api/goal").catch(() => null),
  ]);
  const lang = L();
  const overall = fat.overall.rate;
  mount(root,
    h("div", { class: "between" }, h("h1", { class: "page-title" }, t("sessions.title")),
      h("a", { class: "btn-small primary", href: "#/week/0" }, t("week.title"))),
    goal ? goalCard(goal, ctx, () => render(root, ctx)) : null,
    h("div", { class: "row" },
      h("section", { class: "card grow" },
        h("h2", {}, t("sessions.list")),
        sessions.length
          ? h("div", { class: "table-wrap" }, h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, [t("sessions.start"), t("sessions.duration"), t("sessions.record"), "Win %", "XP"].map((c) => h("th", {}, c)))),
            h("tbody", {}, sessions.map((s) => {
              const n = s.wins + s.losses;
              const open = () => ctx.navigate(`#/session/${s.id}`);
              return h("tr", { class: "clickable", tabindex: "0", onClick: open, onKeydown: (e) => e.key === "Enter" && open() },
                h("td", {}, fmtDateTime(s.start, L()), s.current ? h("span", { class: "badge live-badge", style: { marginLeft: "8px" } }, t("rotations.live")) : null),
                h("td", {}, fmtMinutes(s.minutes)),
                h("td", {}, `${s.wins} – ${s.losses}`),
                h("td", {}, n ? pct(s.wins / n) : "—"),
                h("td", {}, Object.entries(s.xp).map(([rule, v]) => h("span", { class: ["xp-chip", v >= 0 ? "pos" : "neg"] }, `${t(`rulesShort.${rule}`)} ${delta(v)}`))));
            }))))
          : h("p", { class: "muted" }, t("common.noData"))),
      h("section", { class: "card side" },
        h("h2", {}, t("sessions.ideal")),
        fat.idealLength != null
          ? h("p", { class: "ideal" }, h("strong", { class: "num" }, fat.idealLength), ` ${t("sessions.idealUnit")}`)
          : h("p", { class: "muted" }, fat.enough ? t("sessions.noDrop") : t("sessions.notEnough")),
        h("p", { class: "muted", style: { fontSize: "12px" } }, t("sessions.idealHelp")),
        warmupBlock(fat, lang),
        journal.feel.length || journal.tags.length
          ? h("div", {},
            h("h3", {}, t("sessions.journal")),
            [...journal.feel.map((f) => ({ ...f, label: t(`journal.${f.label}`) })), ...journal.tags.map((x) => ({ ...x, label: `#${x.label}` }))]
              .map((x) => h("div", { class: "between journal-row" }, h("span", {}, x.label), h("span", { class: "num" }, x.wr.n ? `${pct(x.wr.rate)} · n=${x.wr.n}` : "—"))))
          : null)),
    h("section", { class: "card" },
      h("div", { class: "between" }, h("h2", {}, t("sessions.fatigue")), h("span", { class: "muted", style: { fontSize: "12px" } }, t("sessions.fatigueHelp", { rate: overall == null ? "—" : pct(overall) }))),
      h("div", { class: "fat-grid" },
        bars(t("sessions.byIndex"), fat.byIndex, (l) => t("sessions.matchN", { n: l }), overall),
        bars(t("sessions.afterLosses"), fat.afterLosses, (l) => t("sessions.lossesN", { n: l }), overall),
        bars(t("sessions.byRest"), fat.byRest, (l) => t("sessions.daysOff", { n: l }), overall),
        bars(t("sessions.byWeekday"), fat.byWeekday, (l) => weekday(Number(l), lang), overall),
        bars(t("sessions.byHour"), fat.byHour, (l) => `${l} h`, overall))));
}
