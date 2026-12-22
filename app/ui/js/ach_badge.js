// An achievement's badge (1.9): the number to beat in the shape of its family; the outline fills up with the progress,
// then the whole badge takes the colour of its tier. And the pill shown when one is unlocked, in the page and in OBS.
import { h } from "./dom.js";

function star(n, R, r, turn = 0) {
  const m = r ? n * 2 : n;
  return `${Array.from({ length: m }, (_, i) => {
    const q = r && i % 2 ? r : R, a = turn - Math.PI / 2 + (i * 2 * Math.PI) / m;
    return `${i ? "L" : "M"}${(36 + q * Math.cos(a)).toFixed(1)} ${(36 + q * Math.sin(a)).toFixed(1)}`;
  }).join("")}Z`;
}
/** 72 × 72. */
export const SHAPES = {
  feats: star(12, 32, 27.5), x: star(8, 31, 0, Math.PI / 8), anarchy: "M36 5L61 13V35C61 51 50 61 36 67C22 61 11 51 11 35V13Z", places: star(6, 32),
  sessions: "M36 5A31 31 0 1 1 35.9 5Z", team: "M36 7H56Q65 7 65 16V56Q65 65 56 65H16Q7 65 7 56V16Q7 7 16 7Z", revenge: star(5, 34), more: star(8, 32, 26), secret: star(4, 34),
};
export const TONES = { b: "#D58F55", a: "#C9CFDA", o: "#F5C83F", d: "#86E6FF" };
export const INK = "#15120A";
/** The size of the number: the longer, the smaller. */
export const markSize = (mark) => [32, 32, 27, 21, 16.5, 13, 11.5][Math.min(6, [...String(mark)].length)];

export function badge(a, size, label = null) {
  const s = markSize(a.mark), d = SHAPES[a.fam];
  return h("svg", { class: ["ach-badge", `t-${a.tier}`, a.done ? "done" : null], width: size, height: size, viewBox: "0 0 72 72", role: label ? "img" : null, "aria-label": label, "aria-hidden": label ? null : "true" },
    h("path", { class: "ach-in", d }), a.done || !a.pct ? null : h("path", { class: "ach-way", d, pathLength: 100, "stroke-dasharray": `${a.pct} 100` }),
    h("text", { x: 36, y: (36 + s * 0.355).toFixed(1), "text-anchor": "middle", "font-size": s }, a.mark));
}

/** `card`: what the engine says of one achievement, or of several at once. The size is the height, in pixels. */
export function achPill(card, size = 112) {
  const s = markSize(card.mark), d = SHAPES[card.fam];
  return h("div", { class: ["ach-pill", `t-${card.tier}`], style: { fontSize: `${size / 7}px` } },
    h("svg", { viewBox: "-14 -14 100 100", "aria-hidden": "true" }, h("path", { class: "ach-in", d }), h("path", { class: "ach-way", d, pathLength: 100 }), h("path", { class: "ach-full", d }),
      h("text", { x: 36, y: (36 + s * 0.355).toFixed(1), "text-anchor": "middle", "font-size": s }, card.mark)),
    h("div", { class: "ach-words" }, card.over ? h("small", {}, card.over) : null, h("strong", {}, card.name), h("span", {}, card.desc)), h("b", {}, card.pts));
}
