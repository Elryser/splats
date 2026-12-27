import { assertEquals } from "./_assert.ts";
import { pageLabel, reportText } from "../app/ui/js/oops.js";

Deno.test("a word about SPLATS: the page by its name, never whose page it is", () => {
  assertEquals(["home", "analysis/perf", "player/u-abc123", "match/20261221T105224_ef41b642", "set/2026", "settings/voice", "team", "player/Rin"].map(pageLabel), ["home", "analysis/perf", "player", "match", "set", "settings/voice", "team", "player"]);
});

Deno.test("a word about SPLATS: what was written, and what helps to find it again", () => {
  assertEquals(reportText({ kind: "Ça bugue", text: "  La liste   est vide  ", page: "team", version: "1.9.4", size: "1920 × 1080", lang: "fr", error: null }), "**SPLATS 1.9.4** · Ça bugue\nLa liste est vide\nteam · 1920 × 1080 · fr");
  assertEquals(reportText({ kind: null, text: "Deux\nlignes", page: "home", version: "1.9.4", size: "390 × 844", lang: "ja", error: "x is undefined (views/home.js:12)" }), "**SPLATS 1.9.4**\nDeux\nlignes\nhome · 390 × 844 · ja\nx is undefined (views/home.js:12)");
});
