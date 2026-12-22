// Upright ink vials (1.4): the same ink as the Sessions clock (ink_clock.js), in a straight glass. Used by the map
// cards, the tiles of Performance and the "how many matches are missing" gauge. Pure, so it is tested
// (tests/ui_ink_up_test.ts); views/vial.js draws it.

const f = (n) => Math.round(n * 100) / 100;

/** The y of the ink's surface for a rate (0-1) in a vial h tall, `inset` from its glass. */
export const levelY = (rate, { h, inset = 3 }) => h - inset - (h - 2 * inset) * Math.min(1, Math.max(0, rate));

/**
 * The ink of a w × h vial up to `rate`: its foot rounded by rc, its surface a wave of amplitude amp (one period
 * across the vial) at `phase`, kept under the glass's rounded shoulders when the vial is nearly full. Two phases give the same commands, so CSS can animate one into the other.
 */
export function inkUp(w, h, rate, { inset = 3, rc = 8, amp = 2, phase = 0, n = 24 } = {}) {
  const x0 = inset, x1 = w - inset, foot = h - inset;
  const y = Math.min(foot - 2, levelY(rate, { h, inset })); // a drop stays visible at 0-2 %
  const r = Math.min(rc, (x1 - x0) / 2, foot - y);
  const a = Math.min(amp, (foot - y) / 2, Math.max(0, y - inset));
  const shoulder = (x) => {
    const d = Math.min(x - x0, x1 - x);
    return d >= rc ? inset : inset + rc - Math.sqrt(rc * rc - (rc - d) ** 2);
  };
  const surface = Array.from({ length: n + 1 }, (_, k) => {
    const x = x0 + ((x1 - x0) * k) / n;
    return `L${f(x)} ${f(Math.min(foot - r, Math.max(shoulder(x), y + a * Math.sin((2 * Math.PI * k) / n + phase))))}`;
  }).join(" ");
  return `M${f(x0)} ${f(foot - r)} ${surface} L${f(x1)} ${f(foot - r)} Q${f(x1)} ${f(foot)} ${f(x1 - r)} ${f(foot)} ` +
    `L${f(x0 + r)} ${f(foot)} Q${f(x0)} ${f(foot)} ${f(x0)} ${f(foot - r)} Z`;
}
