import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { cleanLook, learnMode, modeSaid } from "../app/film/modes.ts";
import { modeLook, sameMode } from "../app/ui/js/vision/mode_name.js";
import { drawModeName, page } from "./name_draw.ts";

const look = (words: string[], o = {}) => modeLook(drawModeName(words, o))!;
Deno.test("the name of a mode before a match: the same one looks the same wherever it is a little aside, another one does not", () => {
  const a = look(["Zotab"]), b = look(["Kev", "Plona"]), c = look(["Mir", "Dabu"]);
  assert_(sameMode(a, look(["Zotab"], { dx: 3, seed: 5 })) > 0.93 && sameMode(b, look(["Kev", "Plona"], { dx: -4, seed: 8 })) > 0.93);
  for (const [x, y] of [[a, b], [a, c], [b, c]]) assert_(sameMode(x, y) < 0.7, String(sameMode(x, y)));
  // Nothing written there, or no splash behind it.
  assertEquals([modeLook(page(280, 152, 0)), modeLook(page(280, 152, 250)), modeLook(page(280, 152, 120)), modeLook(null)], [null, null, null, null]);
  assertEquals([cleanLook(a), cleanLook("abc"), cleanLook(`${a.slice(0, -3)}<==`), cleanLook(5)], [a, null, null, null]);
});
Deno.test("the name of a mode is learned from a match whose counters said it, in every language it was seen in; one learned wrong goes away", async () => {
  const { repo } = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), a = look(["Zotab"]), b = look(["Kev", "Plona"]), c = look(["Mir", "Dabu"]);
  assertEquals(modeSaid(repo, a), null);
  learnMode(repo, a, "rainmaker");
  learnMode(repo, b, "zones");
  learnMode(repo, null, "tower");
  learnMode(repo, c, null);
  assertEquals([modeSaid(repo, look(["Zotab"], { dx: 2 })), modeSaid(repo, b), modeSaid(repo, c), modeSaid(repo, null)], ["rainmaker", "zones", null, null]);
  // The same mode on a stream in another language.
  learnMode(repo, c, "zones");
  assertEquals([modeSaid(repo, b), modeSaid(repo, c)], ["zones", "zones"]);
  // Once read wrong: the next matches say so.
  learnMode(repo, c, "clams");
  assertEquals(modeSaid(repo, c), "clams");
  learnMode(repo, b, "zones");
  learnMode(repo, b, "clams");
  assertEquals(modeSaid(repo, b), "zones", "seen twice as zones");
});
