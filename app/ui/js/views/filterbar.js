// One filter bar for every page (1.4): the mode first, what that mode has (Series or Open, Turf War or Splatfest, a
// rule), then the season, the patch and the weapon, always in this order and under the title. The bar takes the
// colour of the chosen mode. What a mode offers is in filter_modes.js.
// On a phone (1.5) it is one line that says what is chosen; a tap opens the same filters in a panel under the thumb.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { filterQuery, keepValid, MODE_GROUPS, rulesOf, subsOf } from "../filter_modes.js";
import { GROUPS } from "./common.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";

/** A page's own mode choice; the season, the patch and the weapon are shared by all the pages (ctx). */
export const filterState = (group = first) => ({ group, sub: null, rule: null, focus: null });
let first = "x";
/** What the pages not opened yet start on: the mode this player plays (filter_modes.js startGroup). */
export const startWith = (group) => void (first = group);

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

/** The phone's panel stays open while the page redraws under it after each choice. */
let panelOpen = false;
const setPanel = (on) => {
  panelOpen = on;
  document.body.classList.toggle("fs-open", on);
  for (const el of document.querySelectorAll(".fbar-wrap")) el.classList.toggle("open", on);
};
if (typeof addEventListener === "function") {
  addEventListener("hashchange", () => panelOpen && setPanel(false));
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !panelOpen) return;
    setPanel(false);
    document.querySelector(".fbar-line")?.focus();
  });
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
  const bar = h("div", { class: ["fbar", `is-${state.group}`], role: "group", "aria-label": t("fbar.label") },
    h("div", { class: "fbar-modes", role: "group", "aria-label": t("common.mode") },
      MODE_GROUPS.map((g) => [
        chip(g, label(g), g === state.group, () => set({ group: g }, g)),
        g === state.group && subs.length
          ? h("span", { class: "fbar-subs" }, subs.map((s) => chip(s.id, t(s.key), s.id === state.sub, () => set({ sub: s.id === state.sub ? null : s.id }, s.id), "sub")))
          : null,
      ])),
    rules.length
      ? h("div", { class: "fbar-rules", role: "group", "aria-label": t("common.rule") },
        chip("r-all", t("team.allModes"), !state.rule, () => set({ rule: null }, "r-all")),
        rules.map((r) => chip(`r-${r}`, t(`rulesShort.${r}`), r === state.rule, () => set({ rule: r }, `r-${r}`))))
      : null,
    drops.length || extra.length ? h("div", { class: "fbar-drops" }, drops, extra) : null);
  const wrap = phonePanel(ctx, state, bar, { rule: rules.length > 0, weapon, past, onChange });
  // The page is redrawn on every choice: the keyboard stays on the button it was on.
  const back = state.focus;
  state.focus = null;
  // The bar joins the page once its figures have arrived: wait for it (5 s at most).
  const until = performance.now() + 5000;
  const refocus = () => {
    if (wrap.isConnected) bar.querySelector(`[data-k="${back}"]`)?.focus({ preventScroll: true });
    else if (performance.now() < until) requestAnimationFrame(refocus);
  };
  if (back) requestAnimationFrame(refocus);
  return wrap;
}

/** The line and the panel around the bar; on a PC neither exists for the layout (display: contents). */
function phonePanel(ctx, state, bar, { rule, weapon, past, onChange }) {
  const season = ctx.seasons?.find((s) => s.id === ctx.season);
  const chosen = [
    label(state.group), state.sub ? t(subsOf(state.group).find((s) => s.id === state.sub).key) : null, rule && state.rule ? t(`rulesShort.${state.rule}`) : null,
    weapon ? (ctx.weapons ?? []).find((w) => w.id === ctx.weaponId)?.name : null,
    past ? (season ? `${t(`season.${season.name.toLowerCase()}`)}${season.current ? "" : ` ${season.year}`}` : t("season.all")) : null,
    past && ctx.patch ? `${t("analysis.patch")} ${ctx.patch}` : null,
  ].filter(Boolean);
  const see = h("button", { type: "button", class: "fs-see", onClick: () => { setPanel(false); line.focus(); } }, t("fbar.seeAll"));
  const line = h("button", {
    type: "button", class: "fbar-line", "aria-haspopup": "dialog", "aria-label": `${t("fbar.label")} : ${chosen.join(", ")}`,
    onClick: () => {
      setPanel(true);
      count();
      panel.querySelector(".fbar-chip[aria-pressed='true']")?.focus({ preventScroll: true });
    },
  }, h("i", { class: "fbar-dot" }), h("span", {}, chosen.join(" · ")),
    h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, h("path", { d: "M5 8h14M8 12h8M10.5 16h3" })));
  // How many matches the choice leaves, on the button that closes the panel.
  const count = async () => {
    const d = await ctx.api.get(`/api/matches?limit=1&${barQuery(ctx, state, { rule, weapon })}`).catch(() => null);
    if (d) see.textContent = d.total ? t("fbar.see", { n: d.total }) : t("state.emptyFilters");
  };
  const panel = h("div", { class: "fbar-panel", role: "dialog", "aria-modal": "true", "aria-label": t("fbar.label") },
    h("div", { class: "fs-head" }, h("h2", {}, t("fbar.label")),
      h("button", { type: "button", onClick: () => { openAll(ctx, state); onChange(); } }, t("fbar.clear"))),
    bar, see);
  if (panelOpen) count();
  return h("div", { class: ["fbar-wrap", panelOpen ? "open still" : null], style: { "--fc": GROUPS.find((g) => g.id === state.group)?.color ?? "var(--text)" } },
    line, h("div", { class: "fs-shade", onClick: () => setPanel(false) }), panel);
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
