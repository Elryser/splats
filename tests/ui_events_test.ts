import { assertEquals } from "./_assert.ts";
import { activeEvent, countryOf } from "../app/ui/js/events.js";

// 1.3.18: event themes. The week up to the day (the day included), chosen for the PC's country; a Splatfest
// (announced within a week, or running) comes first, in its teams' colours.
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
const ev = (date: Date, country: string, fest: unknown = null) => {
  const e = activeEvent(date, country, fest);
  return e ? [e.id, e.daysLeft] : null;
};

Deno.test("the PC's country: from its languages, else from SPLATS' language", () => {
  assertEquals(countryOf(["fr-FR", "fr"], "en-US"), "FR");
  assertEquals(countryOf(["fr"], "fr-FR"), "FR");
  assertEquals(countryOf(["ja"], "ja-JP"), "JP");
  assertEquals(countryOf([], ""), "");
});

Deno.test("Christmas, then New Year: a week each, up to the day", () => {
  assertEquals(ev(at(2026, 12, 15), "FR"), null);
  assertEquals(ev(at(2026, 12, 18), "FR"), ["christmas", 7]);
  assertEquals(ev(at(2026, 12, 25), "FR"), ["christmas", 0]);
  assertEquals(ev(at(2026, 12, 26), "FR"), ["newyear", 6]);
  assertEquals(ev(at(2027, 1, 1), "US"), ["newyear", 0]);
  assertEquals(ev(at(2027, 1, 2), "FR"), null);
  assertEquals(ev(at(2027, 1, 3), "JP"), ["newyear", 0]); // Shōgatsu: the first three days
  assertEquals(ev(at(2027, 1, 4), "JP"), null);
});

Deno.test("Halloween where it is kept", () => {
  assertEquals(ev(at(2027, 10, 30), "FR"), ["halloween", 1]);
  assertEquals(ev(at(2027, 10, 30), "JP"), ["halloween", 1]);
  assertEquals(ev(at(2027, 10, 30), "KR"), null);
});

Deno.test("Lunar New Year where it is kept, then Valentine's Day", () => {
  assertEquals(ev(at(2027, 2, 1), "KR"), ["lunar", 5]); // 6 February 2027
  assertEquals(ev(at(2027, 2, 1), "FR"), null);
  assertEquals(ev(at(2027, 2, 10), "FR"), ["valentine", 4]);
  assertEquals(ev(at(2029, 2, 13), "CN"), ["lunar", 0]); // 13 February 2029, the day before Valentine's
  assertEquals(ev(at(2029, 2, 14), "CN"), ["valentine", 0]);
  assertEquals(ev(at(2030, 2, 3), "TW"), ["lunar", 0]);
});

Deno.test("a Splatfest comes first, in its teams' colours", () => {
  const fest = { status: "active", start: "2026-12-19T00:00:00Z", end: "2026-12-21T00:00:00Z", teams: [{ color: "#ED4747" }, { color: "#F5C22B" }, { color: "#2FBF71" }] };
  const e = activeEvent(at(2026, 12, 20), "FR", fest)!;
  assertEquals([e.id, e.colors], ["fest", ["#ED4747", "#F5C22B", "#2FBF71"]]);
  assertEquals(ev(at(2026, 12, 14), "FR", { ...fest, status: "upcoming" }), ["fest", 5]); // announced: the week before
  assertEquals(ev(at(2026, 12, 22), "FR", fest), ["christmas", 3]); // over
});
