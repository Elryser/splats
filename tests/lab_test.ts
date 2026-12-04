import { assertEquals } from "./_assert.ts";
import { buildLab, buildSignature, compare, tagLab } from "../app/analyze/lab.ts";
import { winRate } from "../app/analyze/stats.ts";
import type { GearPiece, Outcome } from "../app/types.ts";

const pw = (key: string) => ({ key, name: key.toUpperCase() });
const piece = (main: string, subs: string[]): GearPiece => ({ key: null, name: "", brandId: null, main: pw(main), subs: subs.map(pw) });
const gearA = { head: piece("ink", ["swim", "swim", "run"]), clothes: piece("swim", ["ink", "ink", "ink"]), shoes: piece("run", ["swim", "res", "res"]) };
// same abilities, different pieces: 19 ink, 19 swim, 13 run, 6 res (AP)
const gearB = { head: piece("swim", ["ink", "ink", "ink"]), clothes: piece("ink", ["swim", "swim", "run"]), shoes: piece("run", ["res", "swim", "res"]) };
const gearC = { head: piece("ink", ["ink", "ink", "ink"]), clothes: piece("swim", ["ink", "ink", "ink"]), shoes: piece("run", ["swim", "res", "res"]) };

const row = (outcome: Outcome, gear: typeof gearA, key: string = crypto.randomUUID()) =>
  ({ key, outcome, weaponId: "w1", weaponName: "Gal", gear });

Deno.test("builds group matches by abilities", () => {
  assertEquals(buildSignature(gearA).sig, buildSignature(gearB).sig);
  assertEquals(buildSignature(gearA).abilities.map((a) => a.ap), [19, 19, 13, 6]);
  assertEquals(buildSignature(gearA).abilities[0], { key: "ink", name: "INK", ap: 19 });
  const lab = buildLab([row("win", gearA), row("loss", gearB), row("win", gearC)]);
  assertEquals(lab.builds.map((b) => [b.n, b.wr.wins]), [[2, 1], [1, 1]]);
});

Deno.test("builds with few matches are not called different", () => {
  const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);
  const small = compare(wr(9, 1), wr(1, 9));
  assertEquals([small.enough, small.significant], [false, false]);
  const big = compare(wr(40, 20), wr(20, 40));
  assertEquals([big.enough, big.significant], [true, true]);
  const same = compare(wr(30, 30), wr(31, 29));
  assertEquals([same.enough, same.significant], [true, false]);
});

Deno.test("tags compare tagged matches with the rest", () => {
  const rows = [row("win", gearA, "a"), row("win", gearA, "b"), row("loss", gearA, "c")];
  const journal = [{ target: "match:a", feel: null, tag: "Drop", at: "" }, { target: "match:b", feel: "lourd", tag: "drop ", at: "" }];
  const t = tagLab(rows, journal);
  assertEquals(t.map((x) => [x.tag, x.with.n, x.without.n, x.without.losses]), [["drop", 2, 1, 1]]);
});
