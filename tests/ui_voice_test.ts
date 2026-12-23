// The natural voices in the window (1.9.1): which ones are offered, their names, and the tone given to each sentence.
import { assertEquals } from "./_assert.ts";
import { naturalVoices, shortName, utterances } from "../app/ui/js/voice_live.js";

const v = (name: string, lang: string, localService = false) => ({ name, lang, localService });

Deno.test("only the natural voices of the app's language, those of the country first", () => {
  const all = [v("Microsoft Sylvie Online (Natural) - French (Canada)", "fr-CA"), v("Microsoft Hortense - French (France)", "fr-FR", true), v("Microsoft Henri Online (Natural) - French (France)", "fr-FR"),
    v("Microsoft Aria Online (Natural) - English (United States)", "en-US"), v("Microsoft Denise Online (Natural) - French (France)", "fr-FR"), v("Google fran\u00e7ais", "fr-FR")];
  assertEquals(naturalVoices(all, "fr-FR").map((x: { name: string }) => shortName(x.name)), ["Google fran\u00e7ais", "Denise", "Henri", "Sylvie"]);
  assertEquals(shortName("Microsoft VivienneMultilingual Online (Natural) - French (France)"), "Vivienne");
  assertEquals(shortName("Microsoft Rémy Multilingue Online (Natural) - French (France)"), "Rémy");
});

Deno.test("a cheerful sentence is a little higher and quicker than a sad one", () => {
  const told = { n: 1, voice: "x", rate: 5, volume: 40, parts: [{ text: "a", mood: "up" }, { text: "b", mood: "soft" }, { text: "c", mood: "even" }] };
  const all = utterances(told, v("x", "fr-FR"), (text: string) => ({ text }) as SpeechSynthesisUtterance) as unknown as { text: string; pitch: number; rate: number; volume: number; lang: string }[];
  assertEquals(all.map((u) => [u.text, u.pitch, u.rate, u.volume, u.lang]), [["a", 1.06, 1.48, 0.4, "fr-FR"], ["b", 0.95, 1.32, 0.4, "fr-FR"], ["c", 1, 1.4, 0.4, "fr-FR"]]);
});
