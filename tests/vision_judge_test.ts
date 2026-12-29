// What the judges show after a match (1.9.7): the bar in the two inks, read on drawn pictures.
import { assert_, assertEquals } from "./_assert.ts";
import { judged, Jury, winnerOf } from "../app/ui/js/vision/judge.js";

const LIME = [200, 230, 40], VIOLET = [120, 40, 200], SKY = [70, 74, 80];
/** A 1280 x 720 picture with the bar: `left` of it in the first ink, `right` in the second, nothing in between; `under`: the ground just below. */
function board(left: number, right: number, { a = LIME, b = VIOLET, under = SKY }: { a?: number[]; b?: number[]; under?: number[] } = {}) {
  const px = new Uint8ClampedArray(1280 * 720 * 4);
  for (let y = 640; y < 720; y++) {
    for (let x = 0; x < 1280; x++) {
      const s = (x - 42) / 1196, c = y > 682 ? under : s < left ? a : s > 1 - right ? b : SKY, p = (y * 1280 + x) * 4;
      px.set([...c, 255], p);
    }
  }
  return px;
}

Deno.test("the judges: the share of each side once the bar is full, whichever side is on the left", () => {
  const share = judged(board(0.62, 0.38), [LIME, VIOLET])!;
  assert_(Math.abs(share - 0.62) < 0.01, String(share));
  assert_(Math.abs(judged(board(0.62, 0.38), [VIOLET, LIME])! - 0.38) < 0.01);
  assertEquals([judged(board(1, 0), [LIME, VIOLET]), judged(board(1, 0), [VIOLET, LIME])], [1, 0], "a knockout fills it all");
  assertEquals([winnerOf(0.62), winnerOf(0.38), winnerOf(0.505)], [0, 1, null]);
});
Deno.test("the judges: nothing while the bar fills, without the inks, or when the ground goes on under it", () => {
  assertEquals(judged(board(0.4, 0.35), [LIME, VIOLET]), null);
  assertEquals(judged(board(0.62, 0.38), [LIME, null]), null);
  assertEquals(judged(board(0.62, 0.38, { under: LIME }), [LIME, VIOLET]), null);
});
Deno.test("the judges: heard once, when their bar has stopped moving", () => {
  const jury = new Jury([LIME, VIOLET]), said = [[0.3, 0.3], [0.45, 0.38], [0.6, 0.4], [0.6, 0.4], [0.6, 0.4], [0.6, 0.4]].map(([l, r], i) => jury.see(board(l, r), 100 + i * 0.25));
  assertEquals(said.map((x) => x?.won ?? null), [null, null, null, null, 0, 0]);
  assert_(Math.abs(said[4]!.share - 0.6) < 0.01);
});
