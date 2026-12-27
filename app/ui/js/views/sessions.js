// Sessions: the list by pages, the Fatigue et tilt card under it (views/fatigue.js), and a side card with the session goal, the
// ideal length, the warm-up, the best hours and the journal summary.
import { h, mount } from "../dom.js";
import { t, fmtMinutes } from "../i18n.js";
import { fmtDateTime, fmtHour } from "../format.js";
import { delta, L, pager, pageSize, pct } from "./common.js";
import { goalBlock } from "./goal.js";
import { fatigueCard } from "./fatigue.js";
import { trialBlock } from "./trial.js";
import { pronoCard } from "./prono.js";
import { canMini, openMini } from "../mini.js";

let page = 0;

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
  const hourLabel = (hh) => fmtHour(hh, lang);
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
  const [fat, journal, goal, trials, prono] = await Promise.all([
    ctx.api.get("/api/fatigue"),
    ctx.api.get("/api/journal/summary").catch(() => ({ feel: [], tags: [] })),
    ctx.api.get("/api/goal").catch(() => null),
    ctx.api.get("/api/trials").catch(() => null),
    day ? null : ctx.api.get("/api/forecast").catch(() => null),
  ]);
  const lang = L();
  mount(root,
    h("div", { class: "between" }, h("h1", { class: "page-title" }, t("sessions.title")),
      h("div", { class: "head-side" },
        canMini() ? h("button", { type: "button", class: "btn-small", title: t("mini.help"), onClick: () => openMini(ctx) }, t("mini.title")) : null,
        h("a", { class: "btn-small primary", href: "#/week/week-0" }, t("week.reviews")))),
    pronoCard(prono),
    h("div", { class: "row sessions-layout" },
      h("div", { class: "grow stack" }, sessionsCard(ctx, day), fatigueCard(fat, lang)),
      h("section", { class: "card side session-side" },
        goal ? goalBlock(goal, ctx) : null,
        trials ? trialBlock(trials, ctx) : null,
        idealBlock(fat),
        warmupBlock(fat),
        hoursBlock(fat, lang),
        journalBlock(journal))));
}
