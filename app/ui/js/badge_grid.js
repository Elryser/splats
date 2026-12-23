// The game's badges as pictures (1.9.2): in colour when you have them, faded when you lack them. What a badge asks for shows
// above it under the mouse, with the keyboard, or with a tap. The pictures come from the engine the first time they are seen.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { badge } from "./ach_badge.js";

let tip = null, on = null, off = null;

export function hideTip() {
  tip?.remove();
  on?.removeAttribute("aria-describedby");
  off?.abort();
  tip = on = off = null;
}
const MARK = () => h("svg", { width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" }, h("path", { d: "M3 8.5l3.2 3.2L13 5", fill: "none", stroke: "currentColor", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }));

/** The bubble of a badge: what it asks for, whether you have it, and how far you are when it is known. */
function showTip(el, x) {
  if (on === el) return;
  hideTip();
  on = el;
  off = new AbortController();
  tip = h("div", { class: ["gb-tip", x.have ? "have" : null], id: "gb-tip", role: "tooltip" },
    h("strong", {}, x.text), h("span", {}, x.have ? MARK() : null, x.have ? t("hub.tipHave") : t("hub.tipMissing"), x.have || !x.more ? null : h("em", {}, `· ${x.more}`)),
    x.division ? h("span", {}, t(`profile.division.${x.division}`)) : null, x.pair ? h("span", {}, t("hub.tipTwin")) : null);
  document.body.append(tip);
  el.setAttribute("aria-describedby", "gb-tip");
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, tall = tip.offsetHeight, wide = document.documentElement.clientWidth;
  const left = Math.max(10, Math.min(wide - w - 10, r.left + r.width / 2 - w / 2)), under = r.top - tall - 12 < 72; // the menu stays at the top
  Object.assign(tip.style, { left: `${left}px`, top: `${under ? r.bottom + 12 : r.top - tall - 12}px` });
  tip.style.setProperty("--at", `${r.left + r.width / 2 - left}px`);
  tip.classList.toggle("under", under);
  const o = { signal: off.signal };
  addEventListener("scroll", hideTip, { ...o, passive: true, capture: true });
  addEventListener("resize", hideTip, o);
  addEventListener("hashchange", hideTip, o);
  addEventListener("keydown", (e) => e.key === "Escape" && hideTip(), o);
  addEventListener("pointerdown", (e) => !el.contains(e.target) && hideTip(), o);
}

/** A badge's picture; its place is held until it comes, and drawn by SPLATS when it cannot (no connection). */
export function badgePic(x, size = 64) {
  const box = h("span", { class: "gb-pic", style: { width: `${size}px`, height: `${size}px` } });
  const drawn = () => mount(box, badge({ fam: x.fam ?? "more", tier: "w", mark: x.mark ?? "?", done: false }, size));
  if (x.draw) return mount(box, x.draw()); // an achievement of SPLATS
  if (!x.img) return drawn();
  const im = h("img", { src: x.img, alt: "", loading: "lazy", decoding: "async", width: size, height: size });
  im.addEventListener("error", drawn, { once: true });
  return mount(box, im);
}

/**
 * `or`: the same badge of the other division, of which only one can be had.
 * @param {{ img: string | null, text: string | null, have?: boolean, more?: string | null, division?: string, or?: object, mark?: string, fam?: string, draw?: () => Node }[]} items
 */
export function badgeGrid(items, size = 64) {
  const one = (x0, pair = false) => {
    const x = { ...x0, pair, text: x0.text || t("hub.noWords") }, where = x.division ? `, ${t(`profile.division.${x.division}`)}` : "";
    const b = h("button", { type: "button", class: ["gb-b", x.have ? "have" : null], "aria-label": `${x.text}${where} (${x.have ? t("hub.tipHave") : t("hub.tipMissing")})` }, badgePic(x, size));
    b.addEventListener("pointerenter", (e) => e.pointerType !== "touch" && showTip(b, x));
    b.addEventListener("pointerleave", (e) => e.pointerType !== "touch" && hideTip());
    b.addEventListener("focus", () => b.matches(":focus-visible") && showTip(b, x));
    b.addEventListener("blur", hideTip);
    b.addEventListener("click", () => showTip(b, x));
    return b;
  };
  return h("ul", { class: "gb", style: { "--s": `${size}px` } }, items.map((x) => (x.or ? h("li", { class: "gb-two" }, one(x, true), h("span", { class: "gb-or" }, t("hub.or")), one(x.or, true)) : h("li", {}, one(x)))));
}
