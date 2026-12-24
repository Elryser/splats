import { assertEquals } from "./_assert.ts";
import { cardClass, firstQuestions, modelKind, modelName } from "../app/ui/js/bubble.js";

// 1.9.3: the chat bubble's own small decisions.
Deno.test("a model's name as people write it; its kind", () => {
  assertEquals(["gemini-3.8-flash-lite", "claude-haiku-4-5-20251001", "claude-opus-5-6", "gpt-6.1-mini", "mistral-small-latest", "models/gemini-3.8-pro-001"].map((m) => modelName(m, "x")), ["Gemini 3.8 Flash Lite", "Claude Haiku 4.5", "Claude Opus 5.6", "GPT 6.1 Mini", "Mistral Small", "Gemini 3.8 Pro"]);
  assertEquals(modelName("qwen3:4b-instruct", "other"), "qwen3:4b-instruct");
  assertEquals(["gemini-3.8-flash", "gemini-3.8-pro", "claude-opus-5-6", "gpt-6-mini", "gemini-3"].map(modelKind), ["quick", "deep", "deep", "quick", null]);
});

Deno.test("what may be asked first depends on the page", () => {
  assertEquals([firstQuestions("maps"), firstQuestions("match/abc")[0], firstQuestions("rotations"), firstQuestions("settings/voice")], [["maps", "start", "last"], "match", ["now", "start", "last"], ["start", "last", "now"]]);
});

Deno.test("a win rate in a card takes its colour, pale under ten matches; another figure has none", () => {
  const of = (value: string, note: string, wr = true) => cardClass({ title: "", value, note, wr });
  assertEquals([of("70 %", "40 matchs"), of("36,5 %", "11 matchs"), of("70 %", "9 matchs"), of("70 %", ""), of("7,2", "morts", true), of("70 %", "40 matchs", false)], ["lv up", "lv down", "few", "lv up", "", ""]);
});
