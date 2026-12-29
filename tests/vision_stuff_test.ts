import { assert_, assertEquals } from "./_assert.ts";
import { abilityOf, cardStuff, readyAbility, tableStuff } from "../app/ui/js/vision/stuff.js";
import { Cards, CARDS } from "../app/ui/js/vision/names.js";

/** Round pictures of our own: a disc with a shape in it, each one with its colours. */
const COLOURS = [[240, 60, 60], [60, 200, 90], [70, 110, 250], [250, 210, 60], [230, 90, 220], [90, 220, 230]];
const shape = (n: number, x: number, y: number) => [Math.abs(x) < 0.45 && Math.abs(y) < 0.16, Math.hypot(x, y) < 0.36, Math.abs(x) + Math.abs(y) < 0.44, y > -0.3 && y < 0.35 && Math.abs(x) < (y + 0.3) * 0.7, Math.abs(x) < 0.14 && Math.abs(y) < 0.44, Math.hypot(x, y) < 0.42 && Math.hypot(x, y) > 0.24][n % 6];
function ability(n: number, S = 96) {
  const data = new Uint8ClampedArray(S * S * 4), c = COLOURS[n % 6], d = COLOURS[(n * 2 + 1) % 6];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S - 0.5, v = (y + 0.5) / S - 0.5, p = (y * S + x) * 4;
    if (Math.hypot(u, v) > 0.49) continue;
    const on = shape(n, u * 1.1, v * 1.1), low = v > 0.12;
    for (let k = 0; k < 3; k++) data[p + k] = on ? (low ? d[k] : c[k]) : 16;
    data[p + 3] = 255;
  }
  return { width: S, height: S, data };
}
const ART = new Map(Array.from({ length: 6 }, (_, n) => [`p${n}`, readyAbility(ability(n))]));
/** Draws a disc where the game puts it, a little aside, with grain. */
function stamp(px: Uint8ClampedArray, n: number, cx: number, cy: number, wide: number) {
  const a = ability(n);
  for (let y = Math.floor(cy - wide / 2); y < cy + wide / 2; y++) for (let x = Math.floor(cx - wide / 2); x < cx + wide / 2; x++) {
    const i = Math.floor(((x + 0.5 - cx) / wide + 0.5) * a.width), j = Math.floor(((y + 0.5 - cy) / wide + 0.5) * a.height), q = (j * a.width + i) * 4, p = (y * 1280 + x) * 4;
    if (i < 0 || j < 0 || i >= a.width || j >= a.height || !a.data[q + 3]) continue;
    for (let k = 0; k < 3; k++) px[p + k] = a.data[q + k] + ((x * 7 + y * 13 + k * 5) % 17) - 8;
  }
}
const page = () => new Uint8ClampedArray(1280 * 720 * 4).fill(22);

Deno.test("the main abilities of a card and of the other team's table are read, a little aside or not", () => {
  const px = page(), { x, y } = CARDS.cast[2];
  [3, 0, 5].forEach((n, i) => stamp(px, n, x + 128.3 + i * 32 + 0.8, y + 41.6, 32));
  assertEquals(cardStuff(px, x, y).map((s) => abilityOf(s, ART)), ["p3", "p0", "p5"]);
  [[1, 2, 4], [0, 0, 3]].forEach((l, row) => l.forEach((n, i) => stamp(px, n, [1154, 1185.8, 1218][i], [55, 98.8][row], 30)));
  assertEquals(tableStuff(px).slice(0, 2).map((l) => l.map((s) => abilityOf(s, ART))), [["p1", "p2", "p4"], ["p0", "p0", "p3"]]);
});

Deno.test("a disc with a cross over it, or something else there, is nobody's", () => {
  const px = page(), { x, y } = CARDS.cast[0];
  assertEquals(cardStuff(px, x, y).map((s) => abilityOf(s, ART)), [null, null, null]);
  stamp(px, 2, x + 128.3, y + 42.2, 32);
  for (let d = -16; d <= 16; d += 0.25) for (let w = -4; w <= 4; w++) for (const s of [1, -1]) for (let k = 0; k < 3; k++) px[(Math.round(y + 42.2 + s * d * 0.6) * 1280 + Math.round(x + 128.3 + d + w)) * 4 + k] = [120, 220, 200][k];
  assertEquals(abilityOf(cardStuff(px, x, y)[0], ART), null);
});

Deno.test("each of the eight has theirs: those of a player's own map in the order of the strip, the other team's from the table", () => {
  const c = new Cards(), three = (n: number) => {
    const px = page(), { x, y } = CARDS.own[0];
    [n, n, n].forEach((m, i) => stamp(px, m, x + 128.3 + i * 32, y + 42.2, 32));
    return cardStuff(px, x, y);
  };
  ["own0", "own1", "own2", "own3", "them0", "them3"].forEach((k, i) => c.put(k, three(i)));
  // The one whose map it is stands second in the strip.
  const got = c.stuff(1, ART).map((l) => l?.[0] ?? null);
  assertEquals(got, ["p0", "p3", "p1", "p2", "p4", null, null, "p5"]);
  assert_(c.stuff(1, new Map()).every((x) => x === null), "without the pictures of the abilities, nothing is said");
});
