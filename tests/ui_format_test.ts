import { assertEquals } from "./_assert.ts";
import { fmtDelta, fmtDuration, fmtNum, fmtPct } from "../app/ui/js/format.js";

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
