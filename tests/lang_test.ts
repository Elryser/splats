import { assertEquals } from "./_assert.ts";
import { appLangOf, decimalComma, LOCALES, splatnetLang, uiLang } from "../app/lang.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "./fixtures/gen.ts";

Deno.test("every game locale is an app language, sent as is to SplatNet", () => {
  assertEquals(LOCALES.length, 14);
  assertEquals(splatnetLang("fr-CA"), "fr-CA");
  assertEquals(splatnetLang("ja-JP"), "ja-JP");
});

Deno.test("appLangOf reads old settings, browser languages and Chinese scripts", () => {
  assertEquals(appLangOf("fr"), "fr-FR");
  assertEquals(appLangOf("en"), "en-US");
  assertEquals(appLangOf("fr-CA"), "fr-CA");
  assertEquals(appLangOf("de"), "de-DE");
  assertEquals(appLangOf("de-AT"), "de-DE");
  assertEquals(appLangOf("es-AR"), "es-MX");
  assertEquals(appLangOf("en-AU"), "en-GB");
  assertEquals(appLangOf("zh-Hant-HK"), "zh-TW");
  assertEquals(appLangOf("zh"), "zh-CN");
  assertEquals(appLangOf("pt-BR"), "en-US");
  assertEquals(appLangOf(null), "en-US");
});

Deno.test("uiLang groups locales by dictionary; decimal comma by locale", () => {
  assertEquals([uiLang("fr-CA"), uiLang("es-MX"), uiLang("zh-TW"), uiLang("ja-JP")], ["fr", "es", "zh-TW", "ja"]);
  assertEquals([decimalComma("fr-FR"), decimalComma("de-DE"), decimalComma("en-US"), decimalComma("ja-JP")], [true, true, false, false]);
});

Deno.test("fake source remembers the language", () => {
  const s = new FakeSource(generateFixtures(42));
  assertEquals(s.lang, "en-US");
  s.setLang("fr-FR");
  assertEquals(s.lang, "fr-FR");
});
