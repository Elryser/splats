// The small window (1.9.4): the rotation, the session and the last match, above all the other windows. One drags it by its top
// edge and it stays where it was left. Three sizes, one after the other with its button. It lives as long as SPLATS' window
// is open, minimised or not. It needs Edge or Chrome, as the floating subtitles do (captions.js).
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { delta, modeRule, num } from "./views/common.js";

const SIZES = { line: [470, 50], s: [330, 118], m: [360, 232] }, ORDER = ["line", "s", "m"], KEY = "splats.mini", EVERY = 10_000;
export const canMini = () => !!globalThis.documentPictureInPicture;
export const nextSize = (s) => ORDER.includes(s) ? ORDER[(ORDER.indexOf(s) + 1) % ORDER.length] : "m";
/** Minutes before the rotation changes. */
export const leftOf = (end, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(end) - now) / 60_000));

function savedSize() {
  try {
    const s = localStorage.getItem(KEY);
    return ORDER.includes(s) ? s : "m";
  } catch {
    return "m";
  }
}

/** What it shows, at the size chosen. */
export function miniBody(d, size, { onSize, onMatch } = {}) {
  const s = d.session, l = d.last, slot = d.slot;
  const time = slot ? h("p", { class: "mi-rot" }, h("strong", {}, t(`rulesShort.${slot.rule}`)), ` · ${t("mini.left", { n: leftOf(slot.end) })}`) : null;
  const score = h("span", { class: "mi-score num" }, h("b", { class: "win" }, s?.wins ?? 0), " – ", h("b", { class: "loss" }, s?.losses ?? 0));
  const xp = s?.xp == null ? null : h("strong", { class: ["mi-xp num", s.xp >= 0 ? "pos" : "neg"] }, delta(s.xp, 0));
  const pick = h("button", { type: "button", class: "mi-size", title: t("mini.size"), "aria-label": t("mini.size"), onClick: () => onSize?.(nextSize(size)) },
    h("svg", { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 2.200, "stroke-linecap": "round", "aria-hidden": "true" }, h("path", { d: "M9 3h4v4M7 13H3V9M13 3L9 7M3 13l4-4" })));
  const what = h("span", { class: "mi-what" }, t(d.live ? "mini.session" : "mini.lastSession"));
  if (size === "line") return h("div", { class: "mi mi-line" }, time, h("span", { class: "mi-gap" }), score, xp, pick);
  return h("div", { class: `mi mi-${size}` },
    h("div", { class: "mi-top" }, h("div", {}, time, h("p", { class: "mi-main" }, what, " ", score)), xp),
    size === "m" && s ? h("div", { class: "mi-pips", "aria-hidden": "true" }, s.results.map((r) => h("i", { class: r }))) : null,
    size === "m" && l
      ? h("button", { type: "button", class: "mi-last", onClick: () => onMatch?.(l) },
        h("span", {}, h("strong", {}, l.stageName), h("small", {}, modeRule(l))),
        h("span", { class: "num" }, `${num(l.kills ?? 0)} / ${num(l.assists ?? 0)} / ${num(l.deaths ?? 0)}`), h("span", { class: `pill ${l.outcome}` }, t(`outcome.${l.outcome}Long`)))
      : null,
    pick);
}

/** The page's own look, in a window that has none yet. @param {Window} w @param {string} cls */
export function dress(w, cls) {
  for (const s of document.querySelectorAll('link[rel="stylesheet"],style')) w.document.head.append(s.cloneNode(true));
  Object.assign(w.document.documentElement.dataset, { ...document.documentElement.dataset });
  w.document.documentElement.lang = document.documentElement.lang;
  w.document.body.className = cls;
  w.document.title = "SPLATS";
}

let win = null;
/** Opens it: straight from a click, as browsers ask. False: this browser has no such window. */
export async function openMini(ctx) {
  if (!canMini()) return false;
  if (win) return true;
  let size = savedSize(), data = null;
  const w = win = await documentPictureInPicture.requestWindow({ width: SIZES[size][0], height: SIZES[size][1] });
  dress(w, "mi-body");
  const draw = () => data && mount(w.document.body, miniBody(data, size, {
    onSize(next) {
      size = next;
      try {
        localStorage.setItem(KEY, size);
      } catch { /* storage unavailable */ }
      w.resizeTo(SIZES[size][0] + w.outerWidth - w.innerWidth, SIZES[size][1] + w.outerHeight - w.innerHeight);
      draw();
    },
    onMatch(m) {
      ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
      globalThis.focus();
    },
  }));
  const load = async () => {
    data = await ctx.api.get("/api/mini").catch(() => data);
    draw();
  };
  // Its own clock: the page behind it slows down when it is minimised.
  const timer = w.setInterval(load, EVERY);
  w.addEventListener("pagehide", () => {
    w.clearInterval(timer);
    win = null;
  });
  await load();
  return true;
}
