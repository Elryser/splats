// 1.9.4: from a match to the one before or after, in the list it was opened from (a session, Zones in X Battle, a player…).
// Two arrows and the results around it, the arrow keys on a PC, a swipe on a phone. The way back does not change.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { windowOf } from "../trail.js";
import { L, modeRule, num } from "./common.js";

const SPAN = 4;

/** The matches around this one: in the page's own list, else asked to the engine with the page's filters. */
export async function neighbours(ctx, key) {
  const list = ctx.origin()?.list;
  const own = list?.items ? windowOf(list.items, key, SPAN) : null;
  return own ?? await ctx.api.get(`/api/matches/${encodeURIComponent(key)}/around${list?.query ? `?${list.query}` : ""}`).catch(() => null);
}

let moving = false;
/** Goes to a neighbour. The page slides the way one goes, unless the PC asks for less motion. */
async function go(ctx, m, way) {
  if (moving || !m) return;
  moving = true;
  const main = document.getElementById("main"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const slide = (from, to, more = {}) => main.animate([{ opacity: from ? 0 : 1, transform: `translateX(${from}px)` }, { opacity: to ? 0 : 1, transform: `translateX(${to}px)` }], { duration: 130, easing: "ease-out", ...more });
  try {
    const out = calm ? null : slide(0, -way * 40, { fill: "forwards" });
    await out?.finished.catch(() => {});
    await ctx.swap(`#/match/${encodeURIComponent(m.key)}`);
    out?.cancel();
    if (!calm) slide(way * 40, 0);
  } finally {
    moving = false;
  }
}

/** The strip: an arrow, the results around (oldest first, this one wider), an arrow, and its place in the list. */
export function matchNav(ctx, near) {
  if (!near || near.items.length < 2) return null;
  const { items, at } = near, older = items[at - 1], newer = items[at + 1];
  const arrow = (m, way, label, d) => h("button", { type: "button", class: "mn-arrow", disabled: !m, "aria-label": label, title: label, onClick: () => go(ctx, m, way) },
    h("svg", { width: 20, height: 20, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, h("path", { d })));
  const say = (m) => `${m.stageName}${m.mode ? ` · ${modeRule(m)}` : ""} · ${t(`outcome.${m.outcome}Long`)} · ${fmtDateTime(m.playedAt, L())}`;
  return h("nav", { class: "mn", "aria-label": t("match.around") },
    arrow(older, -1, t("match.older"), "M12.5 4L6 10l6.5 6"),
    h("span", { class: "mn-row" }, items.map((m, i) => i === at
      ? h("span", { class: ["mn-pip", "on", m.outcome], "aria-current": "true", title: say(m) })
      : h("a", { class: ["mn-pip", m.outcome, Math.abs(i - at) > 2 ? "far" : null], href: `#/match/${encodeURIComponent(m.key)}`, title: say(m), "aria-label": say(m), onClick: (e) => { e.preventDefault(); go(ctx, m, Math.sign(i - at)); } }))),
    arrow(newer, 1, t("match.newer"), "M7.5 4L14 10l-6.5 6"),
    h("span", { class: "mn-place num", title: t(near.listed ? "match.inList" : "match.inAll") }, t("match.place", { n: num(near.pos), total: num(near.total) })));
}

const FAR = 64, EDGE = 24;
/** A row of the page that scrolls sideways keeps its own gesture. */
const scrollsSideways = (el, stop) => {
  for (let x = el; x && x !== stop; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true;
  return false;
};

/** The arrow keys, and a swipe: right to left shows the next match, as one turns a page. Returns what takes them away. */
export function followMoves(ctx, near, root) {
  if (!near) return () => {};
  const older = near.items[near.at - 1], newer = near.items[near.at + 1];
  let from = null;
  const key = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.querySelector("[aria-modal='true']") || e.target.closest?.("input, textarea, select, [contenteditable], [role='radiogroup'], [role='tablist']")) return;
    if (e.key === "ArrowLeft") go(ctx, older, -1);
    if (e.key === "ArrowRight") go(ctx, newer, 1);
  };
  const down = (e) => {
    const p = e.touches[0];
    from = e.touches.length > 1 || p.clientX < EDGE || p.clientX > innerWidth - EDGE || scrollsSideways(e.target, root) ? null : { x: p.clientX, y: p.clientY };
  };
  const up = (e) => {
    if (!from) return;
    const p = e.changedTouches[0], dx = p.clientX - from.x, dy = p.clientY - from.y;
    from = null;
    if (Math.abs(dx) < FAR || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (dx < 0) go(ctx, newer, 1);
    else go(ctx, older, -1);
  };
  addEventListener("keydown", key);
  root.addEventListener("touchstart", down, { passive: true });
  root.addEventListener("touchend", up, { passive: true });
  return () => {
    removeEventListener("keydown", key);
    root.removeEventListener("touchstart", down);
    root.removeEventListener("touchend", up);
  };
}
