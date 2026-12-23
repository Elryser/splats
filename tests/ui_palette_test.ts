import { assertEquals } from "./_assert.ts";
import { searchItems } from "../app/ui/js/palette.js";
import { SECTIONS, SETTINGS, settingsHere } from "../app/ui/js/settings_index.js";
import { lookup } from "../app/ui/js/i18n.js";

type Item = { id: string; group: string; label: string; also?: string };
const items: Item[] = [
  { id: "w1", group: "weapons", label: ".52 Gal" }, { id: "w2", group: "weapons", label: ".96 Gal Deco" }, { id: "w3", group: "weapons", label: "Splattershot" },
  { id: "m1", group: "maps", label: "Musée d'Alfonsino" }, { id: "p1", group: "pages", label: "Équipe", also: "Analyse" }, { id: "p2", group: "pages", label: "Analyse" },
];
const ids = (q: string, max?: number) => searchItems(items, q, max).map((g: { group: string; items: Item[] }) => [g.group, g.items.map((i) => i.id)]);

Deno.test("search ignores accents and case, and keeps the groups in their order", () => {
  assertEquals(ids("gal"), [["weapons", ["w1", "w2"]]]);
  assertEquals(ids("musee"), [["maps", ["m1"]]]);
  assertEquals(ids("equipe"), [["pages", ["p1"]]]);
  assertEquals(ids("zzz"), []);
});

Deno.test("a name that starts with the words comes first, then a word inside, then the rest", () => {
  assertEquals(ids("analyse"), [["pages", ["p2", "p1"]]], "its own name before a page where it is only the context");
  assertEquals(ids("alfon"), [["maps", ["m1"]]]);
  assertEquals(ids("52 gal"), [["weapons", ["w1"]]], "every word must be there");
});

Deno.test("each group is cut to its best results; nothing typed gives nothing", () => {
  assertEquals(ids("a", 1).every((g) => g[1].length === 1), true);
  assertEquals(ids("  "), []);
});

Deno.test("a search only finds what this window can set", () => {
  const has = (status: unknown, key: string) => settingsHere(status).some((x: { key: string }) => x.key === key);
  assertEquals([has({ discord: true }, "dstatus.title"), has({ discord: true }, "micro.title"), has({ discord: true }, "discord.title")], [true, true, true]);
  assertEquals([has({ discord: false }, "dstatus.title"), has({ discord: false }, "micro.title")], [false, true]); // SPLATS has no number at Discord yet
  assertEquals([has({ discord: true, readOnly: true }, "dstatus.title"), has({ discord: true, readOnly: true }, "micro.key"), has({ readOnly: true }, "voice.title")], [false, false, SETTINGS.some((x: { key: string }) => x.key === "voice.title")]); // a phone
});

Deno.test("every setting that can be searched has a section and its words in the dictionary", async () => {
  const fr = JSON.parse(await Deno.readTextFile("app/ui/i18n/fr.json"));
  const sections = SECTIONS.map((s: { id: string }) => s.id);
  for (const s of SECTIONS) assertEquals(typeof lookup(fr, s.key, undefined), "string", s.key);
  for (const x of SETTINGS) {
    assertEquals(sections.includes(x.section), true, x.key);
    for (const k of [x.key, x.help].filter(Boolean)) assertEquals(typeof lookup(fr, k, undefined), "string", k);
  }
});
