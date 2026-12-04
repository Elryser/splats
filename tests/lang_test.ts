import { assertEquals } from "./_assert.ts";
import { appLangOf, splatnetLang } from "../app/lang.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "./fixtures/gen.ts";

Deno.test("splatnetLang maps app languages", () => {
  assertEquals(splatnetLang("fr"), "fr-FR");
  assertEquals(splatnetLang("en"), "en-US");
});

Deno.test("appLangOf reads fr-CA as fr and ja-JP as en", () => {
  assertEquals(appLangOf("fr-CA"), "fr");
  assertEquals(appLangOf("fr"), "fr");
  assertEquals(appLangOf("ja-JP"), "en");
  assertEquals(appLangOf(null), "en");
});

Deno.test("fake source remembers the language", () => {
  const s = new FakeSource(generateFixtures(42));
  assertEquals(s.lang, "en");
  s.setLang("fr");
  assertEquals(s.lang, "fr");
});
