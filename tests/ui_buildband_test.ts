import { assertEquals } from "./_assert.ts";
import { bandColors, bandPeriod, bandSegments, runXp } from "../app/ui/js/buildband.js";

const pts = (builds: string) => [...builds].map((b, i) => ({ build: b, xp: 2000 + i, at: new Date(Date.UTC(2026, 10, 1) + i * 86400000).toISOString() }));

Deno.test("short tries melt into the build before, and neighbours with one build join", () => {
  // AAAAAA B AAAAA CCCCCC: the single B is a try, so A runs 0-12, then C.
  assertEquals(bandSegments(pts("AAAAAABAAAAACCCCCC")).map((r) => [r.build, r.from, r.to]), [["A", 0, 12], ["C", 12, 18]]);
  // A short first run melts into the next one.
  assertEquals(bandSegments(pts("BBAAAAAA")).map((r) => [r.build, r.from, r.to]), [["A", 0, 8]]);
  assertEquals(bandSegments(pts("AB")).length, 1, "one run when nothing is long enough");
  assertEquals(bandSegments([]), []);
});

Deno.test("the most worn builds get the colours, the rest stays grey", () => {
  const c = bandColors(pts("AAAABBBCCD"), 2);
  assertEquals([c.get("A"), c.get("B"), c.has("C"), c.has("D")], [0, 1, false, false]);
});

Deno.test("periods and the XP of a run", () => {
  const p = pts("A".repeat(150));
  assertEquals(bandPeriod(p, "last").length, 100);
  assertEquals(bandPeriod(p, "month").length, 30);
  assertEquals(bandPeriod(p, "season").length, 150);
  assertEquals(runXp(p, { from: 10, to: 20, build: "A" }), 10);
  assertEquals(runXp(p, { from: 0, to: 5, build: "A" }), 4);
});
