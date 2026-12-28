// The special gauge of each of the eight, from 1 to 99, written above their icons (1.9.5): the game shows it to whoever watches, in a private
// battle or a replay. In the ink of the side, with a white edge: what is ink inside white is a digit. Nothing is written at 0, at 100 (the icon turns
// pale) nor for the player whose own gauge is on the picture.
import { iconAt, STRIP, zones } from "./hud.js";
import { digitLogs } from "./digits.js";

const W = STRIP.w;
/** The box around a number, from the centre of its icon, and its digits. */
const BOX = { w: 44, h: 26, dx: 14, y: 10 }, DW = 10.5, DH = 17.4;

/**
 * @param {ArrayLike<number>} px the strip @param {number} slot @param {number} spacing @param {number[] | null} ink the side's own
 * @returns {{ n: number, sure: number } | null}
 */
export function readCharge(px, slot, spacing, ink) {
  if (!ink) return null;
  const { x: cx } = iconAt(slot, spacing), x0 = Math.round(cx + BOX.dx - BOX.w / 2), hi = Math.max(...ink), lo = Math.min(...ink), d = Math.max(hi - lo, 1);
  if (x0 < 0 || x0 + BOX.w > W || hi - lo < 40) return null;
  const { w, h } = BOX, white = new Uint8Array(w * h), own = new Float32Array(w * h);
  let whites = 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0, p = ((BOX.y + y) * W + x0) * 4; x < w; x++, p += 4, i++) {
      const a = Math.max(px[p], px[p + 1], px[p + 2]), b = Math.min(px[p], px[p + 1], px[p + 2]);
      if (b > 134) {
        white[i] = 1;
        whites++;
        continue;
      }
      // How much ink there is in it: 0 for white, 1 for the ink itself, whatever its light.
      let far = 0;
      for (let q = 0; q < 3; q++) far += Math.abs((px[p + q] - b) / Math.max(a - b, 1) - (ink[q] - lo) / d);
      own[i] = a - b > 34 && far < 0.62 ? Math.min(1, (a - b) / (d * 0.7)) : 0;
    }
  }
  if (whites < 60) return null;
  // Only what the white edge holds in: the ink of the icon, below, is open to the outside.
  const out = new Uint8Array(w * h), todo = [];
  for (let x = 0; x < w; x++) todo.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) todo.push(y * w, y * w + w - 1);
  while (todo.length) {
    const i = /** @type {number} */ (todo.pop());
    if (out[i] || white[i]) continue;
    out[i] = 1;
    const x = i % w, y = (i - x) / w;
    if (x) todo.push(i - 1);
    if (x < w - 1) todo.push(i + 1);
    if (y) todo.push(i - w);
    if (y < h - 1) todo.push(i + w);
  }
  const m = new Float32Array(w * h), col = new Float32Array(w), row = new Float32Array(h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (out[i]) continue;
      m[i] = own[i];
      col[x] += own[i];
      row[y] += own[i];
    }
  }
  const span = (l, least) => {
    let a = -1, b = -1;
    l.forEach((v, i) => {
      if (v < least) return;
      if (a < 0) a = i;
      b = i + 1;
    });
    return a < 0 ? null : [a, b];
  }, sx = span(col, 1.6), sy = span(row, 1.2);
  if (!sx || !sy || sy[1] - sy[0] < 12 || sy[1] - sy[0] > 22 || sx[1] - sx[0] < 3 || sx[1] - sx[0] > 28) return null;
  const n = sx[1] - sx[0] > 13 ? 2 : 1, top = (sy[0] + sy[1]) / 2 - DH / 2;
  // Two digits are cut where there is the least ink between them; each one is then read around its own middle.
  let cut = sx[1];
  if (n > 1) for (let x = Math.round((sx[0] + sx[1]) / 2) - 3, low = Infinity; x <= Math.round((sx[0] + sx[1]) / 2) + 3; x++) if (col[x] < low) low = col[cut = x];
  const parts = n > 1 ? [span(col.map((v, x) => (x < cut ? v : 0)), 1.6), span(col.map((v, x) => (x > cut ? v : 0)), 1.6)] : [sx];
  if (parts.some((q) => !q)) return null;
  let v = 0, sure = 1;
  for (const [j, q] of parts.entries()) {
    // A little to each side, and what they say together: no single place decides.
    const sum = new Float32Array(10), mid = (/** @type {number[]} */ (q)[0] + /** @type {number[]} */ (q)[1]) / 2;
    for (const dy of [-0.7, 0, 0.7]) for (const dx of [-0.7, 0, 0.7]) digitLogs(zones(m, w, h, mid + dx - DW / 2, top + dy, DW, DH)).forEach((l, k) => (sum[k] += Math.exp(l) / 9));
    let k = 0;
    for (let x = 1; x < 10; x++) if (sum[x] > sum[k]) k = x;
    if (k === 4 || k === 9) {
      // As small as this they are alike: the 4 is open at the top, the 9 is not.
      const z = zones(m, w, h, mid - DW / 2, top, DW, DH), closed = (z[2] + z[7]) / Math.max(...z, 0.1) > 0.38 ? 9 : 4;
      sum[closed] = Math.max(sum[closed], sum[k] * 0.9);
      k = closed;
    }
    if (!j && n > 1 && !k) return null;
    v = v * 10 + k;
    sure *= sum[k];
  }
  return v && sure > 0.35 ? { n: v, sure } : null;
}
