import { assertEquals } from "./_assert.ts";
import { fmtDelta, fmtDuration, fmtNum, fmtPct, fmtReplay } from "../app/ui/js/format.js";

Deno.test("french numbers", () => {
  assertEquals(fmtNum(2031.4, 1, "fr"), "2 031,4");
  assertEquals(fmtNum(2031.4, 1, "en"), "2,031.4");
  assertEquals(fmtNum(null, 1, "fr"), "—");
});
Deno.test("percentages", () => {
  assertEquals(fmtPct(0.62, "fr"), "62 %");
  assertEquals(fmtPct(0.62, "en"), "62%");
  assertEquals(fmtPct(null, "fr"), "—");
});
Deno.test("deltas use a real minus sign", () => {
  assertEquals(fmtDelta(-8.9, 1, "fr"), "−8,9");
  assertEquals(fmtDelta(12.4, 1, "fr"), "+12,4");
  assertEquals(fmtDelta(0, 1, "en"), "±0.0");
});
Deno.test("durations", () => {
  assertEquals(fmtDuration(161), "2:41");
  assertEquals(fmtDuration(300), "5:00");
});

Deno.test("session lengths past an hour read as hours and minutes, in each language", async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const realFetch = globalThis.fetch;
  g.document ??= { documentElement: {} };
  globalThis.fetch = ((u: string) =>
    Promise.resolve(new Response(Deno.readTextFileSync(new URL(`../app/ui/${u}`, import.meta.url))))) as typeof fetch;
  try {
    const { setLang, fmtMinutes } = await import("../app/ui/js/i18n.js");
    await setLang("fr-FR");
    assertEquals([fmtMinutes(45), fmtMinutes(60), fmtMinutes(170), fmtMinutes(125)], ["45 min", "1h", "2h50", "2h05"]);
    await setLang("en-US");
    assertEquals(fmtMinutes(170), "2h 50m");
    await setLang("ja-JP");
    assertEquals(fmtMinutes(170), "2時間50分");
  } finally {
    globalThis.fetch = realFetch;
  }
});

Deno.test("replay codes read as the game shows them: four groups of four", () => {
  assertEquals(fmtReplay("RRQA2HTU4QWC73J0"), "RRQA-2HTU-4QWC-73J0");
  assertEquals(fmtReplay("rrqa-2htu 4qwc-73j0"), "RRQA-2HTU-4QWC-73J0");
  assertEquals(fmtReplay(null), null);
  assertEquals(fmtReplay(""), null);
});

// 1.3.16: a long list read in columns (Analysis > Composition, the specials): top to bottom, then the next column.
Deno.test("a list split into columns keeps its order, the first columns taking the extra item", async () => {
  const { splitColumns } = await import("../app/ui/js/format.js");
  assertEquals(splitColumns([1, 2, 3, 4, 5], 2), [[1, 2, 3], [4, 5]]);
  assertEquals(splitColumns([1, 2, 3, 4], 2), [[1, 2], [3, 4]]);
  assertEquals(splitColumns([1], 2), [[1]]);
  assertEquals(splitColumns([], 2), []);
});
