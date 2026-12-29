// The studio's "Look" tab (1.7): every screen seen in large without going on air, and its settings beside it.
import { h, mount } from "../dom.js";
import { LOCALES } from "../i18n.js";
import { VIEWS } from "../onair_view.js";
import { skinCard } from "./studio_skin.js";
import { group, field, S, segment, select, tick } from "./studio_parts.js";

const STYLES = ["block", "sides", "mini"], SECS = [8, 12, 20, 30];
export const VIEW_NAMES = { build: "view_build", say: "view_say", intro: "view_intro", pop: "view_pop", ach: "view_ach" };

/** @param {() => any} now @param {(path: string, body?: any) => Promise<any>} act @param {(next: any) => void} take */
export function lookTab(now, act, take) {
  const frame = h("iframe", { class: "st-frame", src: "onair.html?preview=1&example=1", title: S("preview"), tabindex: "-1", scrolling: "no" });
  const views = h("div", { class: "st-views", role: "radiogroup", "aria-label": S("preview") }), cards = h("div", { class: "st-cards" }), under = h("div", { class: "st-pair" });
  let view = "live";
  const look = (patch) => act("", { look: patch });
  const see = (v) => {
    view = v;
    frame.contentWindow?.postMessage({ view }, location.origin);
    drawViews();
  };
  const onReady = (e) => e.origin === location.origin && e.data?.ready === "onair" && e.source === frame.contentWindow && see(view);
  addEventListener("message", onReady);
  const drawViews = () => mount(views, VIEWS[now().show.kind].map((v) => h("button", { type: "button", role: "radio", "aria-checked": String(v === view), onClick: () => see(v) }, S(VIEW_NAMES[v] ?? `scene_${v}`))));

  const skins = skinCard(now, take, see);
  const range = (label, value, o, onChange) => {
    const pct = h("b", { class: "num" }, `${value} %`), el = h("input", { type: "range", ...o, value, "aria-label": label, onInput: () => (pct.textContent = `${el.value} %`), onChange: () => onChange(Number(el.value)) });
    return h("div", { class: "st-field" }, h("span", { class: "between" }, label, pct), el);
  };
  /** A setting is shown where it acts: the preview goes to that screen. */
  const at = (v, patch) => {
    if (view !== v && !["say", "intro"].includes(view)) see(v);
    return look(patch);
  };
  function draw() {
    const { look: l, kind, a, b } = now().show, solo = kind === "solo";
    if (!VIEWS[kind].includes(view)) view = "live";
    drawViews();
    skins.draw();
    if (document.activeElement?.closest(".st-cards, .st-pair") && document.activeElement.matches("select, input[type=range]")) return;
    const size = h("input", { type: "range", min: 70, max: 150, step: 5, value: l.size, "aria-label": S("size"), onInput: () => (pct.textContent = `${size.value} %`), onChange: () => at("live", { size: Number(size.value) }) }), pct = h("b", { class: "num" }, `${l.size} %`);
    // In one corner, or along one edge when each team has its side.
    const rows = !solo && l.style === "sides", places = rows ? [["tl", "at_t"], ["bl", "at_b"]] : ["tl", "tr", "bl", "br"].map((p) => [p, `at_${p}`]);
    const isAt = (p) => (rows ? p[0] === l.place[0] : p === l.place);
    const place = h("div", { class: ["st-place", rows ? "rows" : null], role: "radiogroup", "aria-label": S("place") }, places.map(([p, k]) => h("button", { type: "button", role: "radio", "aria-checked": String(isAt(p)), "aria-label": S(k), title: S(k), onClick: () => at("live", { place: p }) }, h("i"), rows ? h("i") : null)));
    mount(cards,
      solo ? null : h("section", { class: "card" }, h("h2", {}, S("style")), h("div", { class: "st-styles", role: "radiogroup", "aria-label": S("style"), style: { "--a": a.color, "--b": b.color } }, STYLES.map((s) => h("button", { type: "button", role: "radio", "aria-checked": String(l.style === s), // The game writes at the top right: both sides start at the bottom.
        onClick: () => at("live", { style: s, ...(s === "sides" && l.style !== s ? { place: "bl" } : {}) }) },
        h("span", { class: `st-mini ${s}`, "aria-hidden": "true" }, h("i"), h("i")), h("strong", {}, S(`style_${s}`)), h("small", {}, S(`styleHelp_${s}`)))))),
      h("section", { class: "card" }, h("h2", {}, S(solo ? "placeBar" : "place")), h("div", { class: "st-where" }, place, h("div", { class: "st-field" }, h("span", { class: "between" }, S("size"), pct), size)), rows && l.place[0] === "t" || l.place === "tr" ? h("p", { class: "muted small-note" }, S("topRight")) : null,
        // Of SPLATS's own panels: a drawing of the player's has its own.
        h("div", { class: "st-ranges" }, range(S("skin.round"), l.round, { min: 0, max: 200, step: 25 }, (v) => at("live", { round: v })), range(S("skin.solid"), l.solid, { min: 30, max: 100, step: 5 }, (v) => at("live", { solid: v })))),
      h("section", { class: "card" }, h("h2", {}, S("shown")), h("div", { class: "st-ticks" }, solo
        ? ["session", "set", "xp", "goal", "last", "pop", "ach"].map((k) => tick(S(`solo_${k}`), l[k], (v) => at(["pop", "ach"].includes(k) ? k : "live", { [k]: v })))
        : [tick(S("showScore"), l.score, (v) => at("live", { score: v })), tick(S("showCasters"), l.casters, (v) => at("live", { casters: v })), tick(S("skin.inks"), l.inks, (v) => at("live", { inks: v }))], tick(S("photoBack"), l.photo, (v) => at(solo ? "pause" : "between", { photo: v })))));
    mount(under,
      h("section", { class: "card" }, h("h2", {}, S("words")), group(S("cardSec"), segment(S("cardSec"), [...new Set([...SECS, l.cardSec])].sort((x, y) => x - y).map((n) => [n, S("sec", { n })]), l.cardSec, (v) => look({ cardSec: v }))),
        field(S("airLang"), select(S("airLang"), [["", S("sameLang")], ...LOCALES], l.lang, (v) => look({ lang: v })))),
      solo ? null : h("section", { class: "card" }, h("h2", {}, S("alone")), h("div", { class: "st-ticks" }, tick(S("auto"), l.auto, (v) => look({ auto: v })), tick(S("autoScene"), l.autoScene, (v) => look({ autoScene: v })))));
  }
  return {
    el: h("div", { class: "st-looktab" }, h("div", { class: "st-lookgrid" }, h("div", { class: "st-stage" }, h("div", { class: "st-view" }, frame), views, h("p", { class: "muted small-note" }, S("exampleNote")), under), cards), skins.el), draw,
    stop: () => removeEventListener("message", onReady),
  };
}
