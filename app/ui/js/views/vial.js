// An upright ink vial (1.4): the ink rises with a rate, in the colour of its level (.ink-tone, as on the Sessions
// clock), a dashed line marks what it is compared with. The numbers are HTML text over it, so they never shrink.
import { h } from "../dom.js";
import { inkUp, levelY } from "../ink_up.js";
import { tone } from "../fatigue_rows.js";

/**
 * The classes of a win % (1.9.3): its level (up from 50 %, mid from 40 %, down), solid from 30 matches, few under 10,
 * sure when its gap with the reference is.
 */
export function toneClass(wr, ref, cut) {
  const k = tone(wr, ref, cut);
  return k.few ? ["ink-tone", "few"] : ["ink-tone", k.level, k.solid ? "solid" : null, k.sure ? "sure" : null];
}

let seq = 0;

/**
 * @param {{ w?: number, h?: number, rate: number | null, ref?: number | null, cls?: unknown[], rc?: number }} o
 * rate null: the empty vial. `ref` (0-1) draws the dashed line. Purely decorative: the caller writes the figures.
 */
export function vial({ w = 60, h: hgt = 90, rate, ref = null, cls = ["ink-tone", "even"], rc = 12 }) {
  const few = cls.includes("few");
  const phase = (seq++ * 1.7) % (2 * Math.PI), inset = 3;
  const o = { inset, rc: rc - 3, amp: Math.min(2.4, hgt / 30), phase };
  const y = ref == null ? null : levelY(ref, { h: hgt, inset });
  return h("svg", { class: "vial", viewBox: `0 0 ${w} ${hgt}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    h("rect", { class: "vial-glass", x: 0.75, y: 0.75, width: w - 1.5, height: hgt - 1.5, rx: rc }),
    rate == null ? null : few
      // Too few matches: a thin trickle, as on the clock, so a 100 % on one match does not look like a full vial.
      ? h("rect", { class: ["vial-ink", ...cls], x: w / 2 - 4, width: 8, y: Math.min(levelY(rate, { h: hgt, inset }), hgt - inset - 6), height: Math.max(6, hgt - inset - levelY(rate, { h: hgt, inset })), rx: 4 })
      : h("path", {
        class: ["vial-ink", ...cls], d: inkUp(w, hgt, rate, o),
        style: { "--d2": `path("${inkUp(w, hgt, rate, { ...o, phase: phase + Math.PI })}")` },
      }),
    y == null ? null : h("line", { class: "vial-ref", x1: inset, x2: w - inset, y1: y, y2: y }));
}
