// The voice (1.9.1): off by default, the most useful sentence, and what the launcher is given.
import { join } from "node:path";
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { choose, cleanVoice, endLine, matchLines, type MatchTalk, nextLine, quietNow, sampleLine, speak, speaks, TOPICS, VOICE_DEFAULT, VOICE_LANGS, voiceState } from "../app/coach/voice.ts";
import { buildSessions } from "../app/analyze/sessions.ts";
import { LOCALES } from "../app/lang.ts";
import type { MatchRow } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

const NOW = new Date("2026-12-23T20:00:00Z");
const usual = () => Array.from({ length: 30 }, (_, i) => row(new Date(Date.UTC(2026, 11, 1 + i % 15, 18, i)).toISOString(), i % 2 ? "win" : "loss", { kills: 6, deaths: 5, specials: 3, paint: 900, mode: "turf", rule: "turf" }));
const last = (over: Partial<MatchRow>, n = 1, res: "win" | "loss" = "win") => Array.from({ length: n }, (_, i) => row(new Date(NOW.getTime() - (n - i) * 6 * 60_000).toISOString(), res, { mode: "turf", rule: "turf", kills: 6, deaths: 5, specials: 3, paint: 900, ...over }));
const talk = (now: MatchRow[], more: Partial<MatchTalk> = {}): MatchTalk => {
  const rows = [...usual(), ...now];
  return { rows, session: buildSessions(rows, 20, NOW)[0], lossStreak: 3, tooLong: false, done: { challenges: [], near: [], achievements: [], season: [] }, goals: [], forecast: null, judged: null, cue: null, ...more };
};
const say = (t: MatchTalk, over = {}) => choose(matchLines(t, "fr-FR"), { ...VOICE_DEFAULT, ...over });

Deno.test("off by default, and only sound values are kept", () => {
  assertEquals([VOICE_DEFAULT.on, VOICE_DEFAULT.topics.includes("end")], [false, false]);
  assertEquals(cleanVoice({ on: true, rate: 99, volume: 3, amount: 7, topics: ["play", "nope"], from: 30, id: 'a"b' }), { ...VOICE_DEFAULT, on: true, rate: 5, volume: 10, amount: 3, topics: ["play"], from: 23 });
  assertEquals(cleanVoice("x"), VOICE_DEFAULT);
  assertEquals(cleanVoice({ id: null }, { ...VOICE_DEFAULT, id: "v" }).id, null);
});

Deno.test("quiet hours go past midnight", () => {
  const s = { ...VOICE_DEFAULT, quiet: true, from: 23, to: 8 }, at = (h: number) => quietNow(s, new Date(2026, 0, 1, h));
  assertEquals([at(22), at(23), at(3), at(8)], [false, true, true, false]);
  assertEquals(quietNow({ ...s, quiet: false }, new Date(2026, 0, 1, 3)), false);
  assertEquals(quietNow({ ...s, from: 13, to: 15 }, new Date(2026, 0, 1, 14)), true);
});

Deno.test("one sentence: the most useful one", () => {
  assertEquals(say(talk(last({}, 2))), "Gagné. 2 victoires et 0 défaites dans cette session.");
  assertEquals(say(talk(last({ deaths: 9 }))), "9 morts, 4 de plus que d'habitude. Joue un cran plus loin.");
  assertEquals(say(talk(last({ deaths: 0 }))), "Aucune mort. Continue comme ça.");
  assertEquals(say(talk(last({ deaths: 9 }, 3, "loss"))), "3 défaites d'affilée. Fais une pause de 5 minutes.");
  assertEquals(say(talk(last({ deaths: 9 }), { done: { challenges: ["Gagner 3 matchs"], near: [], achievements: [], season: [] } })), "Défi réussi : Gagner 3 matchs.");
  assertEquals(say(talk(last({ deaths: 9 })), { topics: ["result"] }), "Gagné.", "only what it may talk about");
  assertEquals(say(talk(last({})), { topics: [] }), "");
});

Deno.test("two or three sentences are said in order: the result, the play, the rest", () => {
  const t = talk(last({ deaths: 9 }), { forecast: { call: 6 } });
  assertEquals(say(t, { amount: 3 }), "Gagné. 9 morts, 4 de plus que d'habitude. Joue un cran plus loin. Pronostic : 6 sur 10. À toi de faire mieux.");
});

Deno.test("sets: the score, the deciding match, the end with its points", () => {
  const set = (wins: number, losses: number) => ({ wins, losses, maxWins: 3, maxLosses: 3, placement: false });
  const x = (w: number, l: number, over: Partial<MatchRow> = {}) => ({ mode: "x" as const, rule: "zones" as const, set: set(w, l), ...over });
  assertEquals(say(talk(last(x(2, 1)))), "Gagné. 2 à 1.");
  assertEquals(say(talk(last(x(2, 2)))), "2 à 2. Match décisif.");
  const ms = last({}, 3).map((r, i) => ({ ...r, ...x(i + 1, 0, { xpBefore: 2000, xpAfter: 2000 + (i === 2 ? 11.4 : 0) }) }));
  assertEquals(say(talk(ms)), "Set gagné 3 à 0. 11 points de plus.");
});

Deno.test("the other sentences, in every language, without a hole left", () => {
  const s = buildSessions([...last({ xpBefore: 2000, xpAfter: 1990 }, 2)], 20, NOW)[0];
  assertEquals(nextLine("fr-FR", 10, "Défense de zone", ["A", "B"]), "Dans 10 minutes : Défense de zone, sur A et B.");
  assertEquals(endLine("fr-FR", s), "Session finie : 2 victoires, 0 défaites. 20 points de moins.");
  for (const l of LOCALES) {
    const t = talk(last({ deaths: 9, kills: 20, specials: 8, paint: 2000 }, 3), { forecast: { call: 6 }, judged: { wins: 7, call: 5, n: 10 }, cue: "x", tooLong: true, done: { challenges: ["a"], near: ["b"], achievements: ["c"], season: ["d"] }, goals: [{ stat: "deaths", target: 4, unit: "match", value: 3, n: 3, met: true }] });
    const all = [...matchLines(t, l).map((x) => x.text), nextLine(l, 9, "r", ["a", "b"]), endLine(l, s), sampleLine(l)];
    assert(all.length > 10 && all.every((x) => x && !/[{}]|undefined|NaN/.test(x)), `${l}: ${all.join(" / ")}`);
    assert(/^[0-9A-F;]+$/.test(VOICE_LANGS[l]));
  }
  assertEquals(new Set(matchLines(talk(last({ deaths: 9 })), "fr-FR").map((x) => x.topic)).size > 0 && TOPICS.length, 8);
});

Deno.test("the launcher's file: the text, the voice, the languages; its answers are read back", async () => {
  const run = await Deno.makeTempDir();
  await speak(run, "Set gagné", { ...VOICE_DEFAULT, rate: 2, volume: 70 }, "fr-FR");
  assertEquals(JSON.parse(await Deno.readTextFile(join(run, "say.json"))), { text: "Set gagné", voice: "", langs: "40C;80C;C0C;100C", rate: "2", volume: "70" });
  assertEquals(await voiceState(run), { voices: null, said: null, code: null });
  await Deno.writeTextFile(join(run, "voices.txt"), "HKLM\\A\t40C;C\tMicrosoft Hortense\nHKLM\\B\t409\tMicrosoft Zira\nbad line\n");
  await Deno.writeTextFile(join(run, "voice"), "none");
  const st = await voiceState(run);
  assertEquals([st.said, st.voices!.length, st.voices!.map((v) => speaks(v, "fr-CA")), st.voices!.map((v) => speaks(v, "en-GB"))], ["none", 2, [true, false], [false, true]]);
  for (const [text, said, code] of [["error 8004503A", "error", "8004503A"], ["ok", "ok", null], ["error <b>", "error", null], ["", null, null]]) {
    await Deno.writeTextFile(join(run, "voice"), text!);
    const x = await voiceState(run);
    assertEquals([x.said, x.code], [said, code]);
  }
  await Deno.remove(run, { recursive: true });
});
