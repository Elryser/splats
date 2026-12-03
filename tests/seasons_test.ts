import { assertEquals } from "./_assert.ts";
import { seasonOf } from "../app/analyze/seasons.ts";

const s = (iso: string) => {
  const r = seasonOf(new Date(iso));
  return `${r.name} ${r.year}`;
};
Deno.test("season boundaries", () => {
  assertEquals(s("2026-12-01T00:00:00Z"), "Chill 2026");
  assertEquals(s("2027-02-28T23:59:00Z"), "Chill 2026");
  assertEquals(s("2027-03-01T00:00:00Z"), "Fresh 2027");
  assertEquals(s("2026-11-30T23:59:59Z"), "Drizzle 2026");
  assertEquals(s("2026-07-15T12:00:00Z"), "Sizzle 2026");
  assertEquals(seasonOf(new Date("2027-01-10T00:00:00Z")).start.toISOString(), "2026-12-01T00:00:00.000Z");
  assertEquals(seasonOf(new Date("2027-01-10T00:00:00Z")).end.toISOString(), "2027-03-01T00:00:00.000Z");
  assertEquals(seasonOf(new Date("2027-01-10T00:00:00Z")).id, "2026-chill");
});
