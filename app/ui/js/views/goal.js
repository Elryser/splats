// Session goals (1.2; since 1.3.26 up to 3 at once, counted per match): set in the Sessions page's side card,
// followed on the home card and judged in the session's report.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { num } from "./common.js";

const STATS = ["deaths", "ka", "specials", "paint"];
const MAX = 3;
/** "5", "4,5", "993": no ",0" on a round target. */
const fmt = (stat, v) => (v == null ? "—" : num(v, stat === "paint" || Number.isInteger(v) ? 0 : 1));
const sign = (stat) => (stat === "deaths" ? "≤" : "≥");
const unitOf = (g) => t(g.unit === "per3" ? "goal.unitOld" : "goal.unit");

/** One goal: "Morts ≤ 4 · 3,6 ✓", coloured once judged. */
function goalChip(g) {
  const tick = g.met == null ? "" : g.met ? " ✓" : " ✗";
  return h("span", { class: ["goal-chip", g.met == null ? null : g.met ? "pos" : "neg"] },
    `${t(`goal.stat.${g.stat}`)} ${sign(g.stat)} ${fmt(g.stat, g.target)}`,
    g.value == null ? null : h("strong", { class: "num" }, ` · ${fmt(g.stat, g.value)}${tick}`));
}

/**
 * A session's goals on one line: "Objectifs (par match) [Morts ≤ 4 · 3,6 ✓] [Spéciaux ≥ 2,5 · 2,1 ✗]", and with
 * summary "1 sur 2 tenu" (the session's report). Null without goals: the home card stays as it was.
 */
export function goalLine(goals, { summary = false } = {}) {
  if (!goals?.length) return null;
  const judged = goals.filter((g) => g.met != null);
  return h("div", { class: "goal-line", title: t("goal.help") },
    h("span", { class: "goal-line-label" }, `${t(goals.length > 1 ? "goal.labelMany" : "goal.label")} (${unitOf(goals[0])})`),
    goals.map(goalChip),
    summary && judged.length ? h("span", { class: "goal-held" }, t("goal.held", { n: judged.filter((g) => g.met).length, of: judged.length })) : null);
}

/** The session page's goals (1.4): one bar each, full when the target is reached (for deaths, when you stay under it). */
export function goalBars(goals) {
  const judged = goals.filter((g) => g.met != null);
  return h("div", { class: "goal-bars", title: t("goal.help") },
    goals.map((g) => {
      const share = g.value == null || !g.target ? 0 : g.stat === "deaths" && g.value > g.target ? g.target / g.value : Math.min(1, g.value / g.target);
      return h("div", { class: ["goal-bar", g.met == null ? null : g.met ? "met" : "missed"] },
        h("div", { class: "goal-bar-t" }, h("span", {}, `${t(`goal.stat.${g.stat}`)} ${sign(g.stat)} ${fmt(g.stat, g.target)}`),
          h("strong", { class: "num" }, fmt(g.stat, g.value), g.met == null ? null : g.met ? " ✓" : " ✗")),
        h("div", { class: "goal-bar-b" }, h("i", { style: { width: `${Math.round(share * 100)}%` } })));
    }),
    h("p", { class: "dim small-note" }, [unitOf(goals[0]), judged.length ? t("goal.held", { n: judged.filter((g) => g.met).length, of: judged.length }) : null].filter(Boolean).join(" · ")));
}

/** Reads a target typed in the page ("3,5" or "3.5"); null when it is not a positive number. */
function readTarget(s) {
  const v = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 && v <= 5000 ? v : null;
}

/**
 * The Sessions page's side block: the goals in force, each editable in place, and the stats left to add. Every
 * change is saved at once (no button to forget); the block redraws itself, not the page.
 */
export function goalBlock(data, ctx) {
  const old = data.goals?.length && data.goals[0].unit === "per3" ? data.goals : null;
  let list = old ? [] : (data.goals ?? []).map((g) => ({ stat: g.stat, target: g.target }));
  let oldShown = !!old;
  const box = h("div", { class: "side-block goal-block" });
  const status = h("p", { class: "goal-status", role: "status", "aria-live": "polite" });
  let timer = 0;
  const say = (text, error = false) => {
    status.textContent = text;
    status.classList.toggle("error", error);
    clearTimeout(timer);
    if (!error) timer = setTimeout(() => (status.textContent = ""), 2500);
  };
  const save = async () => {
    try {
      await ctx.api.post("/api/goal", { goals: list.filter((g) => g.target != null) });
      oldShown = false;
      say(`${t("goal.saved")} ✓`);
    } catch {
      say(t("goal.invalid"), true);
    }
  };
  const suggest = (stat) => data.suggest?.[stat] ?? {};
  let focusStat = null;

  const row = (g) => {
    const input = h("input", { class: "input small num", inputmode: "decimal", "aria-label": `${t("goal.target")} · ${t(`goal.stat.${g.stat}`)}` });
    input.value = g.target == null ? "" : fmt(g.stat, g.target);
    input.addEventListener("change", async () => {
      const v = readTarget(input.value);
      input.setAttribute("aria-invalid", v == null ? "true" : "false");
      if (v == null) return say(t("goal.invalid"), true);
      g.target = v;
      await save();
    });
    input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());
    if (focusStat === g.stat) queueMicrotask(() => input.focus());
    const avg = suggest(g.stat).avg;
    // Two lines, so a long stat name never squeezes the target: name and remove, then sign, target, unit, average.
    return h("div", { class: "goal-item" },
      h("div", { class: "goal-item-stat" }, t(`goal.stat.${g.stat}`)),
      h("span", { class: "goal-sign num", "aria-hidden": "true" }, sign(g.stat)),
      input,
      h("span", { class: "goal-unit" }, t("goal.unit")),
      avg != null ? h("span", { class: "goal-avg num" }, t("goal.avg", { v: fmt(g.stat, avg) })) : null,
      h("button", {
        type: "button", class: "goal-x", "aria-label": t("goal.remove", { stat: t(`goal.stat.${g.stat}`) }),
        onClick: async () => {
          list = list.filter((x) => x !== g);
          oldShown = false;
          paint();
          await save();
        },
      }, "×"));
  };

  const add = async (stat) => {
    const g = { stat, target: suggest(stat).target ?? null };
    list = [...list, g];
    oldShown = false; // the new goals replace the old one, per 3 minutes
    focusStat = stat;
    paint();
    focusStat = null;
    if (g.target != null) await save();
  };

  function paint() {
    const left = STATS.filter((s) => !list.some((g) => g.stat === s));
    mount(box,
      h("h3", {}, t("goal.title")),
      h("p", { class: "muted small-note" }, t("goal.intro")),
      oldShown ? [goalLine(old), h("p", { class: "muted small-note" }, t("goal.old"))] : null,
      list.length ? h("div", { class: "goal-list" }, list.map(row)) : oldShown ? null : h("p", { class: "muted goal-none" }, t("goal.none")),
      list.length < MAX
        ? h("div", { class: "goal-add" }, h("span", { class: "goal-add-label" }, t("goal.add")),
          left.map((s) => h("button", { type: "button", class: "btn-small", onClick: () => add(s) }, `+ ${t(`goal.stat.${s}`)}`)))
        : h("p", { class: "muted small-note" }, t("goal.max")),
      h("p", { class: "muted small-note" }, t("goal.avgNote")),
      status);
  }
  paint();
  return box;
}
