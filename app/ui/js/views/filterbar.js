// One filter bar for every page (1.4): the mode first, what that mode has (Series or Open, Turf War or Splatfest, a
// rule), then the season, the patch and the weapon, always in this order and under the title. The bar takes the
// colour of the chosen mode. What a mode offers is in filter_modes.js.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { filterQuery, keepValid, MODE_GROUPS, rulesOf, subsOf } from "../filter_modes.js";
import { GROUPS } from "./common.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";

/** A page's own mode choice; the season, the patch and the weapon are shared by all the pages (ctx). */
export const filterState = (group = "x") => ({ group, sub: null, rule: null, focus: null });

/** Everything the bar holds as one API query. `rule: false` for a page that shows every rule side by side. */
export function barQuery(ctx, state, { rule = true, weapon = true } = {}) {
  return `${filterQuery(state, { rule })}${seasonQuery(ctx)}${patchQuery(ctx)}${weapon ? weaponQuery(ctx) : ""}`.replace(/^&/, "");
}

/** Every filter open: all modes, seasons, patches and weapons. */
export function openAll(ctx, state) {
  Object.assign(state, { group: "all", sub: null, rule: null });
  ctx.season = "all";
  ctx.patch = "";
  ctx.setWeapon(null);
}

const label = (g) => (g === "all" ? t("common.all") : t(`modes.${g}`));

/**
 * @param {{ rule?: boolean, weapon?: boolean, past?: boolean, extra?: unknown[] }} o
 * rule: offer one rule; weapon: the weapon picker; past: the season and patch pickers; extra: the page's own filters,
 * at the end.
 */
export async function filterBar(ctx, state, onChange, { rule = true, weapon = true, past = true, extra = [] } = {}) {
  const [seasons, patches, picker] = await Promise.all([
    past ? seasonPicker(ctx, onChange) : null, past ? patchPicker(ctx, onChange) : null, weapon ? weaponPicker(ctx, onChange) : null,
  ]);
  const set = (change, focus) => {
    Object.assign(state, keepValid({ ...state, ...change }), { focus });
    onChange();
  };
  const chip = (id, text, on, pick, cls) =>
    h("button", { type: "button", class: ["fbar-chip", cls], "data-k": id, "aria-pressed": on ? "true" : "false", onClick: pick }, text);
  const subs = subsOf(state.group), rules = rule ? rulesOf(state.group) : [];
  const ruleSel = rules.length
    ? h("select", { class: "input small season-select", "data-k": "rule", "aria-label": t("common.rule") },
      h("option", { value: "" }, t("team.allModes")),
      rules.map((r) => h("option", { value: r, selected: r === state.rule ? true : null }, t(`rules.${r}`))))
    : null;
  ruleSel?.addEventListener("change", () => set({ rule: ruleSel.value || null }, "rule"));
  const drops = [ruleSel, seasons, patches, picker].filter(Boolean);
  const bar = h("div", { class: ["fbar", `is-${state.group}`], role: "group", "aria-label": t("fbar.label"), style: { "--fc": GROUPS.find((g) => g.id === state.group)?.color ?? "var(--text)" } },
    h("div", { class: "fbar-modes", role: "group", "aria-label": t("common.mode") },
      MODE_GROUPS.map((g) => [
        chip(g, label(g), g === state.group, () => set({ group: g }, g)),
        g === state.group && subs.length
          ? h("span", { class: "fbar-subs" }, subs.map((s) => chip(s.id, t(s.key), s.id === state.sub, () => set({ sub: s.id === state.sub ? null : s.id }, s.id), "sub")))
          : null,
      ])),
    drops.length || extra.length ? h("div", { class: "fbar-drops" }, drops, extra) : null);
  // The page is redrawn on every choice: the keyboard stays on the button it was on.
  const back = state.focus;
  state.focus = null;
  // The bar joins the page once its figures have arrived: wait for it (5 s at most).
  const until = performance.now() + 5000;
  const refocus = () => {
    if (bar.isConnected) bar.querySelector(`[data-k="${back}"]`)?.focus({ preventScroll: true });
    else if (performance.now() < until) requestAnimationFrame(refocus);
  };
  if (back) requestAnimationFrame(refocus);
  return bar;
}

/** A page's title with what goes on its right (tabs, a view switch, a share button). */
export const pageHead = (title, ...right) => h("div", { class: "page-head" }, h("h1", { class: "page-title" }, title), ...right);

/** The two-or-more-way switch at the right of a title (Cards / Table…), in the look of the tabs. */
export function viewSwitch(options, current, onPick, aria) {
  return h("div", { class: "mx-tabs view-switch", role: "group", "aria-label": aria },
    options.map((o) => h("button", { type: "button", class: "mx-tab", "aria-pressed": o.id === current ? "true" : "false", onClick: () => onPick(o.id) }, o.label)));
}

/** A choice kept on this device (the page still works when the browser refuses storage). */
export function remembered(key, allowed, fallback) {
  let v = fallback;
  try {
    const s = localStorage.getItem(`splats.${key}`);
    if (allowed.includes(s)) v = s;
  } catch { /* private mode */ }
  return {
    get: () => v,
    set: (x) => {
      v = x;
      try {
        localStorage.setItem(`splats.${key}`, x);
      } catch { /* private mode: kept until the page closes */ }
    },
  };
}
