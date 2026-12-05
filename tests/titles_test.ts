import { assertEquals } from "./_assert.ts";
import { compose, decompose, endings, type TitleTable, translateTitle } from "../app/lexicon/titles.ts";
import type { AppLang } from "../app/lang.ts";
import raw from "./fixtures/titles.json" with { type: "json" };

// A few real entries of the game text (Leanny/splat3), tags included.
const tables = new Map(Object.entries(raw) as [AppLang, TitleTable][]);

Deno.test("adjective endings are UTF-16 strings after their length", () => {
  assertEquals(endings("04 00 65 00 72 00 02 00 65 00 04 00 65 00 73 00 00 00"), ["er", "e", "es", ""]);
  assertEquals(endings("00 00 02 00 65 00 00 00 00 00"), ["", "e", "", ""]);
});

Deno.test("a French title is read back into its parts, then built in other languages", () => {
  const fr = tables.get("fr-FR")!;
  assertEquals(decompose("Jeune de la Contrée Clabousse", "fr-FR", fr), { adj: "3000", subj: "3000_0" });
  assertEquals(translateTitle("Jeune de la Contrée Clabousse", "en-US", tables, "fr-FR"), "Splatlandian Youth");
  assertEquals(translateTitle("Jeune de la Contrée Clabousse", "de-DE", tables, "fr-FR"), "Splatsville-Jungspund");
  assertEquals(translateTitle("Jeune de la Contrée Clabousse", "ja-JP", tables, "fr-FR"), "バンカラな若者");
});

Deno.test("the subject's gender picks the adjective ending", () => {
  // "pataude": feminine form of "pataud" → the feminine subject, then German "Linkshändige … -in".
  assertEquals(translateTitle("Adepte du Marqueur lourd pataude", "de-DE", tables, "fr-FR"), "Linkshändige Disperserin");
  assertEquals(translateTitle("Adepte du Marqueur lourd pataud", "de-DE", tables, "fr-FR"), "Linkshändiger Disperser");
  assertEquals(compose({ adj: "0103", subj: "0000_1" }, "fr-FR", tables.get("fr-FR")!), "Adepte du Marqueur lourd pataude");
});

Deno.test("unknown language or title: unchanged; source language found without a hint", () => {
  assertEquals(translateTitle("Southpaw Sploosh-o-matic User", "fr-FR", tables), "Adepte du Marqueur lourd pataud");
  assertEquals(translateTitle("Not a title", "fr-FR", tables), "Not a title");
  assertEquals(translateTitle("Fresh Squid", "ko-KR", tables), "Fresh Squid");
  assertEquals(translateTitle(null, "fr-FR", tables), null);
});

Deno.test("a title already in the target language is kept exactly as SplatNet sent it", () => {
  assertEquals(translateTitle("Jeune de la Contrée Clabousse", "fr-FR", tables, "fr-FR"), "Jeune de la Contrée Clabousse");
  assertEquals(translateTitle("Splatlandian Youth", "en-US", tables), "Splatlandian Youth");
  assertEquals(translateTitle("Splatlandian Youth", "fr-FR", tables), "Jeune de la Contrée Clabousse");
});
