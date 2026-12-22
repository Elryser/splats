import { assertEquals } from "./_assert.ts";
import { prepColumns, prepSheet, prepVerdict } from "../app/ui/js/set_prep.js";

const cell = (rule: string, stageName: string, w: number, l: number, vw = 0, vl = 0) => ({ rule, stageName, wr: { wins: w, losses: l, n: w + l, rate: w + l ? w / (w + l) : null }, vs: { wins: vw, losses: vl } });

Deno.test("your record decides, then this opponent's; when they disagree nothing is advised", () => {
  assertEquals([
    prepVerdict(cell("zones", "A", 6, 1)), prepVerdict(cell("zones", "A", 1, 6)), prepVerdict(cell("zones", "A", 2, 2)),
    prepVerdict(cell("zones", "A", 0, 0, 3, 0)), prepVerdict(cell("zones", "A", 2, 2, 0, 2)), prepVerdict(cell("zones", "A", 6, 1, 0, 3)), prepVerdict(cell("zones", "A", 0, 0, 1, 0)),
  ], ["take", "leave", "free", "take", "leave", "free", "free"]);
});

Deno.test("columns by rule, the maps to take first; rules without a map are left out", () => {
  const c = prepColumns([cell("clams", "A", 1, 6), cell("clams", "B", 6, 1), cell("clams", "C", 2, 2), cell("zones", "A", 0, 0)], 0.5);
  assertEquals(c.map((x: { rule: string }) => x.rule), ["zones", "clams"]);
  assertEquals(c[1].cells.map((x: { stageName: string }) => x.stageName), ["B", "C", "A"]);
});

Deno.test("the sheet names the clearest maps and the weapon met in at least half of the matches", () => {
  const cells = [cell("zones", "A", 12, 3), cell("tower", "B", 5, 2), cell("clams", "C", 1, 8), cell("rainmaker", "D", 2, 5)];
  const opp = { matches: 10, weapons: [{ weaponName: "E-liter 4K", n: 9 }] };
  assertEquals(prepSheet(cells, 0.5, opp).map((s: { kind: string; cell?: { stageName: string }; n?: number }) => [s.kind, s.cell?.stageName ?? s.n]), [["ask", "A"], ["next", "B"], ["avoid", "C"], ["weapon", 9]]);
  assertEquals(prepSheet([cell("zones", "A", 1, 1)], 0.5, { matches: 2, weapons: [{ weaponName: "X", n: 2 }] }), []);
  assertEquals(prepSheet(cells.slice(0, 1), 0.5).map((s: { kind: string }) => s.kind), ["ask"]);
});
