// The player's own pictures on the screen given to OBS (1.9.7): the layers of a part, the colours of the set through its masks, and the live texts at the
// places of the drawing, each as large as it was drawn and smaller when it is too long.
import { h } from "./dom.js";
import { INKS, PARTS, readable, ZONES } from "./skin.js";

const px = (v) => `${v}px`, at = (z) => ({ left: px(z.x), top: px(z.y), width: px(z.w), height: px(z.h) });
const art = (url) => (/\.(webm|mp4)$/.test(url) ? h("video", { class: "oz-art", src: url, autoplay: true, loop: true, muted: true, playsinline: true }) : h("img", { class: "oz-art", src: url, alt: "" }));
/** A text never gets smaller than this part of its size. */
const LEAST = 0.4;

/**
 * @param {string} name the part @param {any} p what the player gave for it: { layers, zones, ink }
 * @param {{ say: (id: string) => any, team: (id: string) => any, wins: (id: string) => number, needed: number, piece: (id: string) => { el: any, w: number } | null, photo: any, tag: (name: string) => string, inks: Record<string, string | null> }} o the set, as the places need it
 */
export function dressed(name, p, o) {
  const part = PARTS[name], tone = (z) => {
    const own = p.ink ?? z.color ?? "#FFFFFF", under = z.on && o.inks[z.on];
    return under ? readable(own, under) : own;
  };
  const draw = {
    photo: () => null,
    text: (id, z, cls = null) => {
      const v = o.say(id);
      return v === null || v === undefined || v === "" ? null : h("span", { class: ["oz-t", z.align, cls], style: { ...at(z), fontSize: px(z.size ?? 24), color: tone(z), fontWeight: String(z.weight ?? 800), ...(z.font ? { fontFamily: `"${z.font}", var(--font)` } : {}) } }, h("b", { class: "num" }, String(v)));
    },
    lines: (id, z) => draw.text(id, z, "lines"),
    // The countdown: written by the clock of the page.
    clock: (id, z) => h("span", { class: ["oz-t", z.align], style: { ...at(z), fontSize: px(z.size ?? 24), color: tone(z), fontWeight: String(z.weight ?? 900), ...(z.font ? { fontFamily: `"${z.font}", var(--font)` } : {}) } }, h("b", { class: "num", "data-clock": "bare" })),
    logo: (id, z) => {
      const team = o.team(id), side = Math.min(z.w, z.h), own = id === "logo-winner" ? "winner" : id.slice(-1);
      if (!team) return null;
      const style = { ...at(z), fontSize: px(Math.round(side * 0.36)), ...(team.logo ? {} : z.on ? { color: readable("#FFFFFF", o.inks[z.on] ?? "#000000") } : { background: team.color, color: readable("#FFFFFF", o.inks[own] ?? team.color), borderRadius: px(Math.round(side * 0.18)) }) };
      return h("span", { class: "oz-logo", style }, team.logo ? h("img", { src: team.logo, alt: "" }) : o.tag(team.name));
    },
    wins: (id, z) => {
      const own = o.inks[id.slice(-1)] ?? "#FFFFFF", on = z.on ? readable("#FFFFFF", o.inks[z.on] ?? own) : own;
      return h("span", { class: "oz-wins", style: { ...at(z), "--k": on } }, Array.from({ length: o.needed }, (_, i) => h("i", { class: i < o.wins(id) ? "on" : null })));
    },
    block: (id, z) => {
      const b = o.piece(id);
      return b && h("div", { class: "oz-block", style: { left: px(z.x), top: px(z.y), width: px(b.w), transform: `scale(${Math.round((z.w / b.w) * 1000) / 1000})` } }, b.el);
    },
  };
  return h("div", { class: "oz", style: { width: px(part.w), height: px(part.h) } },
    p.zones.photo && o.photo ? h("div", { class: "oz-photo", style: { ...at(p.zones.photo), borderRadius: px(p.zones.photo.round ?? 0) } }, o.photo) : null,
    p.layers.under ? art(p.layers.under) : null,
    INKS.map((k) => (p.layers[k] && o.inks[k] ? h("i", { class: "oz-ink", style: { background: o.inks[k], "--m": `url("${p.layers[k]}")` } }) : null)),
    p.layers.over ? art(p.layers.over) : null,
    Object.entries(p.zones).map(([id, z]) => draw[ZONES[id]]?.(id, z) ?? null));
}

/** Every text that is too long for its place, made smaller: on one line by its width, on several by its height. @param {Element} root */
export function fitTexts(root) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(".oz-t"))) {
    const b = /** @type {HTMLElement} */ (el.firstElementChild), full = Number(el.dataset.size ?? (el.dataset.size = `${parseFloat(el.style.fontSize)}`)), lines = el.classList.contains("lines");
    if (!el.clientWidth || !b) continue;
    let k = 1;
    el.style.fontSize = `${full}px`;
    const over = () => (lines ? Math.max(b.scrollHeight / el.clientHeight, b.scrollWidth / el.clientWidth) : b.scrollWidth / el.clientWidth);
    for (let i = 0; i < 12 && k > LEAST && over() > 1.005; i++) {
      k = Math.max(LEAST, lines ? k * 0.93 : k / over());
      el.style.fontSize = `${Math.round(full * k * 10) / 10}px`;
    }
  }
}
