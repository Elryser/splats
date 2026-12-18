// The ink clock of the Sessions page (1.3.28): one vial per hour around a 24-hour dial, the ink rising from the
// centre with your win % at that hour. Pure geometry, so it is tested (tests/ui_ink_clock_test.ts); the card that
// draws it is views/fatigue.js.

/** 0 h at the top, clockwise: 6 h on the right, 12 h at the bottom, 18 h on the left. */
export const hourAngle = (h) => (h / 24) * 2 * Math.PI - Math.PI / 2;

/** The ink's surface for a win % (0-1): the vial's foot at 0, its top at 1, never outside the vial. */
export const inkRadius = (rate, ri, ro) => ri + (ro - ri) * Math.min(1, Math.max(0, rate));

const f = (n) => Math.round(n * 100) / 100;
const at = (cx, cy, r, a) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;

/** A vial: the ring sector between radii ri and ro and angles a0 and a1, its four corners rounded by rc. */
export function vialPath(cx, cy, ri, ro, a0, a1, rc) {
  const di = rc / ri, dO = rc / ro;
  return `M${at(cx, cy, ri + rc, a0)} L${at(cx, cy, ro - rc, a0)} Q${at(cx, cy, ro, a0)} ${at(cx, cy, ro, a0 + dO)} ` +
    `A${ro} ${ro} 0 0 1 ${at(cx, cy, ro, a1 - dO)} Q${at(cx, cy, ro, a1)} ${at(cx, cy, ro - rc, a1)} ` +
    `L${at(cx, cy, ri + rc, a1)} Q${at(cx, cy, ri, a1)} ${at(cx, cy, ri, a1 - di)} ` +
    `A${ri} ${ri} 0 0 0 ${at(cx, cy, ri, a0 + di)} Q${at(cx, cy, ri, a0)} ${at(cx, cy, ri + rc, a0)} Z`;
}

/**
 * The ink in a vial up to radius r, its foot rounded like the vial's, its surface a wave of amplitude amp (one
 * period across the vial) at `phase`. Two phases give the same commands, so CSS can animate one into the other.
 */
export function inkPath(cx, cy, ri, r, a0, a1, rc, amp, phase, n = 24) {
  const di = rc / ri;
  const surface = Array.from({ length: n + 1 }, (_, k) =>
    `L${at(cx, cy, r + amp * Math.sin((2 * Math.PI * k) / n + phase), a0 + ((a1 - a0) * k) / n)}`).join(" ");
  return `M${at(cx, cy, ri + rc, a0)} ${surface} L${at(cx, cy, ri + rc, a1)} Q${at(cx, cy, ri, a1)} ${at(cx, cy, ri, a1 - di)} ` +
    `A${ri} ${ri} 0 0 0 ${at(cx, cy, ri, a0 + di)} Q${at(cx, cy, ri, a0)} ${at(cx, cy, ri + rc, a0)} Z`;
}

/** Roughly how wide a text is, in ems: full width for Chinese, Japanese and Korean, narrow for spaces and dots. */
const ems = (s) => [...s].reduce((w, ch) =>
  w + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : /[\s.,:\u202f]/.test(ch) ? 0.3 : /[MWmw]/.test(ch) ? 0.9 : 0.62), 0);

/** The font size (at most `max`) at which a text fits in `width`: the centre's hour, "23 h" or "오후 11시". */
export const fitFont = (text, width, max) => Math.min(max, Math.floor((width / Math.max(1, ems(text))) * 10) / 10);
