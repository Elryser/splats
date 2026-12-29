// The name of the map, written before a match (1.9.7): drawn back from what SPLATS keeps of the names, over a picture that moves.
import { assert_, assertEquals } from "./_assert.ts";
import { NAME, namesFrom, StageName } from "../app/ui/js/vision/stage_name.js";

const kept = JSON.parse(await Deno.readTextFile(new URL("../app/ui/names/stages.json", import.meta.url))) as Record<string, string[]>, names = namesFrom(kept), ROWS = 11;
/** The name `columns` at its place, its shadow under it; `t` moves what is behind; `veil`: white over the whole picture. */
function shot(columns: Float32Array | null, t: number, { veil = 0, wall = 0 } = {}) {
  const { w, h } = NAME, px = new Uint8ClampedArray(w * h * 4), n = columns ? columns.length / ROWS : 0, x0 = 552 - n * 2, on = (x: number, y: number) => {
    const i = Math.floor((x - x0) / 2), r = Math.floor(y / 4);
    return !!columns && x >= x0 && i < n && y >= 0 && y < h && columns[i * ROWS + r] > 0.45;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const wave = Math.sin((x + t * 90) / 23) * Math.cos((y - t * 40) / 17), back = wall && x > w - wall ? 238 : 120 + 110 * wave, dark = [1, 2, 3, 4].some((d) => on(x - d, y - d));
      const v = on(x, y) ? 246 : dark ? 18 : back, p = (y * w + x) * 4;
      px[p] = px[p + 1] = px[p + 2] = v + (255 - v) * veil;
      px[p + 3] = 255;
    }
  }
  return px;
}

Deno.test("every map has its names, and every one of them is read as that map only", () => {
  const maps = Object.keys(JSON.parse(Deno.readTextFileSync(new URL("../app/ui/plans/index.json", import.meta.url))));
  assertEquals(Object.keys(kept).sort(), maps.sort(), "a map without its name, or the other way round");
  const s = new StageName(names), wrong: string[] = [];
  // Two languages of each map, further on in the list from one to the next.
  for (const [i, no] of maps.entries()) {
    const mine = names.filter((x) => x.no === Number(no));
    assert_(mine.length >= 8, `${no}: ${mine.length}`);
    for (const x of [mine[i % mine.length], mine[(i + 5) % mine.length]]) {
      s.clear();
      const got = [0, 0.4, 0.8].map((t) => s.see(shot(x.columns, t + i)));
      if (got[2] !== Number(no)) wrong.push(`${no}: ${JSON.stringify([got, s.last])}`);
    }
  }
  assertEquals(wrong, []);
});
Deno.test("the name is read whatever is behind it, and is forgotten when another one takes its place", () => {
  const a = names.find((x) => x.no === 12)!, b = names.find((x) => x.no === 9)!, s = new StageName(names);
  assertEquals([s.see(shot(a.columns, 0)), s.see(shot(a.columns, 0.5)) ?? s.see(shot(a.columns, 0.7))], [null, 12], "two pictures at least");
  // A light wall behind the letters on one picture, then the white that ends the scene.
  assertEquals([s.see(shot(a.columns, 1, { wall: 200 })), s.see(shot(a.columns, 1.5, { veil: 0.8 })), s.see(shot(null, 2))], [12, 12, 12]);
  assertEquals([s.see(shot(b.columns, 9)), [9.4, 9.8, 10.2].map((t) => s.see(shot(b.columns, t))).at(-1)], [12, 9]);
});
Deno.test("no name is read where there is none", () => {
  const s = new StageName(names);
  for (let t = 0; t < 12; t += 0.4) assertEquals(s.see(shot(null, t)), null);
  // A line that is no map's: the columns of one in the wrong order.
  const x = names.find((n) => n.no === 16)!, odd = new Float32Array(x.columns.length), n = odd.length / ROWS;
  for (let i = 0; i < n; i++) odd.set(x.columns.subarray(((i * 7) % n) * ROWS, ((i * 7) % n) * ROWS + ROWS), i * ROWS);
  assertEquals([0, 0.4, 0.8].map((t) => s.see(shot(odd, t))), [null, null, null]);
});
