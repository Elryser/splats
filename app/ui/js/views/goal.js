// Session goal (1.2): one stat per 3 minutes, set in the Sessions page's side card, followed on the home card and
// the session.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { num } from "./common.js";

const STATS = ["deaths", "ka", "specials", "paint"];
const fmt = (stat, v) => (v == null ? "—" : num(v, stat === "paint" ? 0 : 1));
const sign = (stat) => (stat === "deaths" ? "≤" : "≥");

/** "Goal: deaths ≤ 3.5 /3 min · 2.4 ✓", or null without a goal. */
export function goalLine(g) {
  if (!g) return null;
  const verdict = g.met == null ? "" : g.met ? " ✓" : " ✗";
  return h("p", { class: ["goal-line", g.met == null ? "" : g.met ? "pos" : "neg"], title: t("goal.help") },
    `${t("goal.label")} : ${t(`goal.stat.${g.stat}`)} ${sign(g.stat)} ${fmt(g.stat, g.target)} ${t("goal.unit")}`,
    g.value == null ? "" : ` · ${fmt(g.stat, g.value)}${verdict}`);
}

/** The block of the Sessions page's side card: the goal in force, and a form to set or clear it. */
export function goalBlock(data, ctx, redraw) {
  let stat = data.goal?.stat ?? "deaths";
  const input = h("input", { class: "input small num", inputmode: "decimal", style: { width: "90px" }, "aria-label": t("goal.target") });
  const avg = h("p", { class: "muted small-note" });
  const msg = h("p", { class: "error", "aria-live": "polite", style: { margin: 0 } });
  const fill = () => {
    const s = data.suggest?.[stat];
    input.value = data.goal?.stat === stat ? String(data.goal.target) : s?.target != null ? String(s.target) : "";
    avg.textContent = s?.avg != null ? t("goal.avg", { v: fmt(stat, s.avg) }) : "";
    sel.value = stat;
    signEl.textContent = sign(stat);
  };
  const sel = h("select", { class: "input small", "aria-label": t("goal.stat.label"), onChange: (e) => { stat = e.target.value; fill(); } },
    STATS.map((s) => h("option", { value: s }, t(`goal.stat.${s}`))));
  const signEl = h("span", { class: "num" });
  const save = async () => {
    try {
      await ctx.api.post("/api/goal", { stat, target: input.value });
      redraw();
    } catch {
      msg.textContent = t("goal.invalid");
    }
  };
  const clear = async () => {
    await ctx.api.post("/api/goal", { stat: null });
    redraw();
  };
  fill();
  return h("div", { class: "side-block goal-block" },
    h("h3", {}, t("goal.title")),
    h("p", { class: "muted small-note" }, t("goal.intro")),
    data.goal ? goalLine({ ...data.goal, value: null, met: null }) : h("p", { class: "muted goal-none" }, t("goal.none")),
    h("div", { class: "goal-form" }, sel, signEl, input, h("span", { class: "muted" }, t("goal.unit")),
      h("button", { type: "button", class: "btn-small primary", onClick: save }, t("goal.save")),
      data.goal ? h("button", { type: "button", class: "btn-small", onClick: clear }, t("goal.clear")) : null),
    avg,
    msg);
}
