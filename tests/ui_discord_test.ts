import { assert_, assertEquals } from "./_assert.ts";
import { lines, parse, timeText, toField, toNumbers, toWords } from "../app/ui/js/discord_md.js";

// 1.9.3: a message as Discord will show it.
Deno.test("bold, italic, struck out: as Discord reads them, one in another", () => {
  assertEquals(parse("a **b _c_** ~~d~~"), ["a ", { k: "b", in: ["b ", { k: "i", in: ["c"] }] }, " ", { k: "s", in: ["d"] }]);
  assertEquals(parse("snake_case_name 2 * 3 * 4"), ["snake_case_name 2 ", { k: "i", in: [" 3 "] }, " 4"]);
  assertEquals(parse("\\*Club\\* **"), ["*Club* **"]);
  assertEquals(parse("`**x**`"), [{ k: "code", in: ["**x**"] }]);
  assertEquals(parse("[ici](https://example.com/a) [x](javascript:alert(1))"), [{ k: "link", in: ["ici"] }, " [x](javascript:alert(1))"]);
});

Deno.test("people, roles, channels, times: pieces of their own, never markup", () => {
  assertEquals(parse("<@123> <@&45> <#6> <:splat:789> <t:1700000000:R> <script>"), [{ k: "user", id: "123" }, " ", { k: "role", id: "45" }, " ", { k: "channel", id: "6" }, " ", { k: "emoji", name: "splat" }, " ", { k: "time", at: 1_700_000_000_000, how: "R" }, " <script>"]);
  const now = Date.parse("2026-12-24T12:00:00Z");
  assertEquals([timeText(now + 3 * 3600_000, "R", "fr-FR", now), timeText(now - 2 * 60_000, "R", "en-US", now)], ["dans 3 heures", "2 minutes ago"]);
  assert_(/2026/.test(timeText(now, "F", "fr-FR")));
});

Deno.test("titles, quotes and lists go by the line", () => {
  assertEquals(lines("# A\n> b\n- c\n-# d\ne").map((l: { as: string }) => l.as), ["h1", "quote", "item", "small", "line"]);
});

Deno.test("what is written with names leaves with numbers, and comes back with names", () => {
  const d = { roles: [{ id: "1", name: "Équipe" }, { id: "2", name: "Équipe A" }], channels: [{ id: "3", name: "scrims" }] };
  const text = "@Équipe A et @Équipe, dans #scrims (@Équipes, a@b.fr #scrims2)", sent = toNumbers(text, d);
  assertEquals(sent, "<@&2> et <@&1>, dans <#3> (@Équipes, a@b.fr #scrims2)");
  assertEquals(toWords(sent, d), text);
  assertEquals(toWords("<@&99>", d), "<@&99>");
});

Deno.test("a date for the page's field, on this PC's clock", () => {
  const d = new Date(2026, 11, 6, 9, 5);
  assertEquals(toField(d.toISOString()), "2026-12-06T09:05");
});
