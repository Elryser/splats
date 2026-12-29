import { assertEquals } from "./_assert.ts";
import { fmtDateTime, fmtDateTimeShort, fmtDelta, fmtDuration, fmtHour, fmtNum, fmtPct, fmtReplay, fmtTime, videoTitle } from "../app/ui/js/format.js";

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

// Times of day follow the country of the chosen language (1.3.29): "23 h 30" in French, "11:30 PM" in the US,
// "23:30" in the UK. Intl puts a narrow space before AM/PM in recent versions: the tests read any space as one.
const sp = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");
const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m); // Friday 18 December 2026, local time
const NB = "\u202f";

Deno.test("times of day: French with an h, the US on 12 hours, most others on 24", () => {
  assertEquals(fmtTime(at(23, 30), "fr-FR"), `23${NB}h${NB}30`);
  assertEquals(fmtTime(at(23), "fr-FR"), `23${NB}h`, "on the hour, no 00");
  assertEquals(fmtTime(at(9, 5), "fr-CA"), `9${NB}h${NB}05`);
  assertEquals(fmtTime(at(23, 30).toISOString(), "fr"), `23${NB}h${NB}30`, "an ISO string, the old bare fr");
  assertEquals(sp(fmtTime(at(23, 30), "en-US")), "11:30 PM");
  assertEquals(sp(fmtTime(at(9, 5), "en-US")), "9:05 AM");
  assertEquals(fmtTime(at(23, 30), "en-GB"), "23:30");
  assertEquals(fmtTime(at(23, 30), "de-DE"), "23:30");
  assertEquals(fmtTime(at(0), "en-GB"), "00:00", "midnight on 24 hours keeps its two digits");
  assertEquals(fmtTime(at(9, 5), "de-DE"), "09:05");
  assertEquals(sp(fmtTime(at(23, 30), "es-MX")), "11:30 p.m.");
  assertEquals(sp(fmtTime(at(23, 30), "ko-KR")), "오후 11:30");
});

Deno.test("an hour on its own: 23 h, 11 PM, 23:00, 23 Uhr, 23時", () => {
  assertEquals(fmtHour(23, "fr-FR"), `23${NB}h`);
  assertEquals(fmtHour(0, "fr-FR"), `0${NB}h`);
  assertEquals(sp(fmtHour(23, "en-US")), "11 PM");
  assertEquals(sp(fmtHour(0, "en-US")), "12 AM");
  assertEquals(fmtHour(23, "en-GB"), "23:00", "a bare 23 would not read as an hour");
  assertEquals(fmtHour(9, "it-IT"), "09:00");
  assertEquals(fmtHour(23, "de-DE"), "23 Uhr");
  assertEquals(fmtHour(23, "ja-JP"), "23時");
});

Deno.test("a date with its time, long and short", () => {
  assertEquals(fmtDateTime(at(23, 30), "fr-FR"), `ven. 18 déc., 23${NB}h${NB}30`);
  assertEquals(sp(fmtDateTime(at(23, 30), "en-US")), "Fri, Dec 18, 11:30 PM");
  assertEquals(fmtDateTime(at(23, 30), "en-GB"), "Fri 18 Dec, 23:30");
  assertEquals(fmtDateTimeShort(at(23, 30), "fr-FR"), `18/12/2026 23${NB}h${NB}30`);
  assertEquals(sp(fmtDateTimeShort(at(23, 30), "en-US")), "12/18/26, 11:30 PM");
});

Deno.test("the name of a video file, as somebody would write it", () => {
  const says = (name: string, title: string) => assertEquals([name, videoTitle(name)], [name, title]);
  says("Clam_Blitz_-_Reaching_Level_186_-_Kiri__720p__h264_.mp4", "Clam Blitz - Reaching Level 186 - Kiri");
  says("_Rainmaker__50_-_Night_Reef__1080p60_.mkv", "Rainmaker 50 - Night Reef");
  says("finale (720p).mkv", "finale");
  // What OBS writes is left as it is, and a name that is nothing but a size stays one.
  says("2026-12-26 22-00-20.mkv", "2026-12-26 22-00-20");
  says("1080p.mp4", "1080p");
  says("sans extension", "sans extension");
});
