import { assertEquals } from "./_assert.ts";
import { winFactors } from "../app/analyze/factors.ts";
import { match } from "./fixtures/team.ts";

Deno.test("win factors are hidden under 60 matches", () => {
  const rows = Array.from({ length: 59 }, (_, i) => match(i % 2 ? "win" : "loss")).flat();
  const f = winFactors(rows);
  assertEquals([f.n, f.enough, f.factors.length], [59, false, 0]);
});

Deno.test("a stat that decides wins gets a positive coefficient", () => {
  const rows = [];
  for (let i = 0; i < 120; i++) {
    const kills = 2 + (i % 10);
    const win = kills + ((i * 7) % 5) - 2 > 6; // mostly decided by kills, with noise
    rows.push(...match(win ? "win" : "loss", { kills, assists: 2 + (i % 3), deaths: 4 + (i % 4), specials: 1 + (i % 2), paint: 900 + (i % 7) * 30 }));
  }
  const f = winFactors(rows);
  assertEquals(f.enough, true);
  const k = f.factors.find((x) => x.stat === "kills")!;
  assertEquals(k.coef > 0 && k.lo > 0, true);
  assertEquals(f.factors[0].stat, "kills"); // sorted by strength
});
