import { assertEquals } from "./_assert.ts";
import { NEWS, NEWS_MAX, newer, newsPicture, newsSince } from "../app/ui/js/news_list.js";

Deno.test("versions compare by number, not by text", () => {
  assertEquals([newer("1.10.0", "1.9.3"), newer("1.4.0", "1.4.0"), newer("1.3.30", "1.4.0"), newer("2.0", "1.9.9")], [true, false, false, true]);
});

Deno.test("only what is new since the version left, never a version to come", () => {
  const ids = (from: string, to: string) => newsSince(from, to).map((n) => n.v);
  assertEquals(ids("1.5.0", "1.5.0"), []);
  assertEquals(new Set(ids("1.4.0", "1.5.0")), new Set(["1.5.0"]));
  assertEquals(new Set(ids("1.3.30", "1.4.0")), new Set(["1.4.0"]));
  const both = ids("1.3.30", "1.5.0");
  assertEquals([both[0], both.length <= NEWS_MAX], ["1.5.0", true]);
});

Deno.test("French pictures in French, English ones elsewhere", () => {
  assertEquals(["fr-FR", "en-US", "de-DE", "zh-CN"].map((l) => newsPicture("duel", l)), ["news/duel-fr.webp", "news/duel-en.webp", "news/duel-en.webp", "news/duel-en.webp"]);
});

Deno.test("every piece of news has its pictures and its words", async () => {
  const root = new URL("../app/ui/", import.meta.url);
  const fr = JSON.parse(await Deno.readTextFile(new URL("i18n/fr.json", root)));
  for (const n of NEWS) {
    assertEquals([n.id, typeof fr.news[n.id]?.t, typeof fr.news[n.id]?.x], [n.id, "string", "string"]);
    for (const lang of ["fr-FR", "de-DE"]) {
      for (const before of n.before ? [false, true] : [false]) assertEquals((await Deno.stat(new URL(newsPicture(n.id, lang, before), root))).isFile, true);
    }
  }
});
