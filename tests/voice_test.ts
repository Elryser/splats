// The voice (1.9.1): off by default, the most useful sentence, and what the launcher is given.
import { join } from "node:path";
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { choose, cleanVoice, endLine, hush, inWords, matchLines, type MatchTalk, nextLine, quietNow, sampleLine, speak, speaks, toned, TOPICS, varied, VOICE_DEFAULT, VOICE_LANGS, voiceState, WAYS } from "../app/coach/voice.ts";
import { VoiceRoom } from "../app/coach/voice_live.ts";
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
const say = (t: MatchTalk, over = {}) => inWords(choose(matchLines(t, "fr-FR"), { ...VOICE_DEFAULT, ...over }));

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
  assertEquals(say(talk(last({}, 2))), "Et c'est gagné !");
  assertEquals(say(talk(last({ deaths: 9 }))), "9 morts, c'est 4 de plus que d'habitude. Reste un cran derrière, ça va aller mieux.");
  assertEquals(say(talk(last({ deaths: 0 }))), "Zéro mort ! Intouchable.");
  assertEquals(say(talk(last({ deaths: 9 }, 3, "loss"))), "3 défaites de suite, ça pique. Lève-toi cinq minutes, on reprend après.");
  assertEquals(say(talk(last({ deaths: 9 }), { done: { challenges: ["Gagner 3 matchs"], near: [], achievements: [], season: [] } })), "Défi réussi : Gagner 3 matchs. Et un de fait !");
  assertEquals(say(talk(last({ deaths: 9 }, 2)), { topics: ["result"] }), "Et c'est gagné !", "only what it may talk about");
  assertEquals(say(talk(last({})), { topics: [] }), "");
});

Deno.test("the result is said the way it went", () => {
  const only = { topics: ["result"] }, then = (a: MatchRow[], b: MatchRow[]) => say(talk([...a.map((r) => ({ ...r, key: `${r.key}b`, playedAt: new Date(Date.parse(r.playedAt) - 8 * 60_000).toISOString() })), ...b]), only);
  assertEquals(say(talk(last({})), only), "Te revoilà ! Et on commence par une victoire, j'aime ça.");
  assertEquals(say(talk(last({}, 1, "loss")), only), "Te revoilà ! Un match pour se chauffer, maintenant ça commence vraiment.");
  assertEquals(then(last({}, 1, "loss"), last({ knockout: "win" })), "K.O. ! Ils n'ont rien vu venir.");
  assertEquals(then(last({}, 1, "loss"), last({ rule: "zones", mode: "anarchy_open", myScore: 60, theirScore: 57 })), "Ouf, gagné sur le fil !");
  assertEquals(then(last({}), last({ rule: "zones", mode: "anarchy_open", myScore: 57, theirScore: 60 }, 1, "loss")), "Oh non, si près ! Ça s'est joué à rien.");
  assertEquals(then(last({}, 2, "loss"), last({})), "Ah, ça fait du bien ! La mauvaise série est finie.");
  assertEquals(then(last({}, 3), last({}, 1, "loss")), "La série s'arrête à 3. C'était beau, on en refait une ?");
  assertEquals(say(talk(last({}, 3)), only), "Et de 3 ! Rien ne t'arrête.", "the result is not said twice");
  assertEquals(say(talk(last({}, 3)), { ...only, amount: 3 }), "Et de 3 ! Rien ne t'arrête.");
  assertEquals(say(talk(last({ kills: 11 }, 2, "loss"))), "Perdu, mais avec 11 éliminations, tu n'as rien à te reprocher.");
});

Deno.test("two or three sentences are said in order: the result, the play, the rest", () => {
  const t = talk(last({ deaths: 9 }), { forecast: { call: 6 } }), parts = choose(matchLines(t, "fr-FR"), { ...VOICE_DEFAULT, amount: 3 });
  assertEquals(inWords(parts), "Te revoilà ! Et on commence par une victoire, j'aime ça. 9 morts, c'est 4 de plus que d'habitude. Reste un cran derrière, ça va aller mieux. Aujourd'hui, je te vois à 6 sur 10. Allez, fais-moi mentir !");
  assertEquals(parts.map((p) => p.mood), ["up", "soft", "even"]);
});

Deno.test("sets: the score, one win away, the deciding match, the end with its points", () => {
  const set = (wins: number, losses: number, maxWins = 3) => ({ wins, losses, maxWins, maxLosses: 3, placement: false });
  const x = (w: number, l: number, over: Partial<MatchRow> = {}) => ({ mode: "x" as const, rule: "zones" as const, set: set(w, l), ...over });
  assertEquals(say(talk(last(x(1, 0)))), "Te revoilà ! Et on commence par une victoire, j'aime ça. 1 à 0, tu es devant.");
  assertEquals(say(talk(last(x(2, 1)))), "2 à 1. Encore un, et le set est à toi.");
  assertEquals(say(talk(last(x(1, 2), 1, "loss"))), "1 à 2. Plus le droit à l'erreur, alors joue tranquille.");
  assertEquals(say(talk(last(x(2, 2)))), "2 partout, c'est le match décisif. Respire un bon coup.");
  assertEquals(say(talk(last({ mode: "anarchy_series", rule: "zones", set: set(4, 2, 5) }))), "4 à 2, et c'est le match décisif. Respire un bon coup.");
  const ms = last({}, 3).map((r, i) => ({ ...r, ...x(i + 1, 0, { xpBefore: 2000, xpAfter: 2000 + (i === 2 ? 11.4 : 0) }) }));
  assertEquals(say(talk(ms)), "3 à 0 ! Un set parfait, rien à dire. Et ça te fait 11 points de plus !");
});

Deno.test("every way of saying every thing, in every language, without a hole left", () => {
  const s = buildSessions([...last({ xpBefore: 2000, xpAfter: 1990 }, 2)], 20, NOW)[0];
  assertEquals(inWords(nextLine("fr-FR", 10, "Défense de zone", ["A", "B"])), "Les maps changent dans 10 minutes : Défense de zone, sur A et B.");
  assertEquals(inWords(endLine("fr-FR", s)), "Ça coûte 20 points, rien de grave. Belle session, 2 sur 2 ! Repose-toi bien.");
  for (const l of LOCALES) {
    for (const way of [0, 1, 2, 3, 4]) {
      const pick = (_: string, n: number) => Math.min(way, n - 1), goal = (met: boolean) => [{ stat: "deaths" as const, target: 4, unit: "match" as const, value: 3.4, n: 3, met }];
      const done = { challenges: ["a"], near: ["b"], achievements: ["c"], season: ["d"] };
      const all = [
        ...matchLines(talk(last({ deaths: 9, kills: 20, specials: 8, paint: 2000 }, 3), { forecast: { call: 6 }, judged: { wins: 7, call: 5, n: 10 }, cue: "x", tooLong: true, done, goals: goal(true) }), l, pick),
        ...matchLines(talk(last({ kills: 20 }, 3, "loss"), { judged: { wins: 5, call: 5, n: 10 }, goals: goal(false) }), l, pick),
        ...matchLines(talk(last({}, 4), { judged: { wins: 3, call: 5, n: 10 } }), l, pick), ...matchLines(talk(last({}), { cue: "x" }), l, pick),
        ...nextLine(l, 9, "r", ["a", "b"], pick), ...endLine(l, s, pick), ...sampleLine(l, pick),
      ].map((x) => x.text);
      assert(all.length > 25 && all.every((x) => x && !/[{}|]|undefined|NaN|\/\//.test(x)), `${l}: ${all.join(" / ")}`);
    }
    assert(/^[0-9A-F;]+$/.test(VOICE_LANGS[l]));
  }
  assertEquals(TOPICS.length, 8);
});

Deno.test("never the same words twice running, and the tone goes with them", () => {
  const pick = varied(), said = Array.from({ length: 60 }, () => pick("won", 5));
  assert(said.every((x, i) => x >= 0 && x < 5 && x !== said[i - 1]) && new Set(said).size === 5);
  assertEquals([pick("x", 1), pick("x", 1)], [0, 0]);
  assertEquals([0, 1, 2, 3].map((i) => sampleLine("fr-FR", () => i)[0].mood), ["up", "up", "soft", "up"]);
  assertEquals(toned([{ text: "A & <b>\n", mood: "up" }, { text: "C", mood: "even" }]), "<pitch middle='3'><rate speed='1'>A &amp; &lt;b&gt; </rate></pitch><silence msec='250'/><pitch middle='0'><rate speed='0'>C</rate></pitch>");
  assert(toned(Array.from({ length: 9 }, () => ({ text: "x".repeat(900), mood: "soft" as const }))).length <= 1100);
  assertEquals(WAYS, " // ");
});

Deno.test("a natural voice: the first window says it, Windows when none does", async () => {
  const room = new VoiceRoom(30, 30), told = { parts: [{ text: "A", mood: "up" as const }], voice: "Denise", rate: 0, volume: 80 }, back: string[] = [];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  room.say(told, () => back.push("no window"));
  assertEquals([back, room.last], [["no window"], "back"]);
  const reader = room.stream().body!.pipeThrough(new TextDecoderStream()).getReader(), next = async () => (await reader.read()).value!;
  assertEquals(await next(), "retry: 3000\n\n");
  room.say(told, () => back.push("said"));
  const m = JSON.parse((await next()).slice(6));
  assertEquals([m.voice, m.parts[0].text, room.claim(m.n), room.claim(m.n), room.done(m.n, true), room.last], ["Denise", "A", true, false, true, "web"]);
  room.say(told, () => back.push("nobody took it"));
  await wait(60);
  room.say(told, () => back.push("could not"));
  await next();
  const n = JSON.parse((await next()).slice(6)).n;
  assertEquals([room.claim(n - 1), room.claim(n), room.done(n, false)], [false, true, true]);
  room.say(told, () => back.push("no sound"));
  assertEquals(room.claim(n + 1), true);
  await wait(60);
  assertEquals([back, room.done(n + 1, true), room.last], [["no window", "nobody took it", "could not", "no sound"], false, "back"]);
  room.close();
  await reader.cancel();
});

Deno.test("a window that talks: the microphone knows when it starts and when it ends, even if the window goes away", async () => {
  const talk: boolean[] = [], told = { parts: [{ text: "A", mood: "up" as const }], voice: "Denise", rate: 0, volume: 80 }, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const room = new VoiceRoom(30, 30, 60), open = () => room.stream().body!.pipeThrough(new TextDecoderStream()).getReader();
  room.onTalk = (on) => talk.push(on);
  const says = async (r: ReadableStreamDefaultReader<string>) => {
    room.say(told, () => {});
    for (;;) {
      const v = (await r.read()).value!;
      if (!v.startsWith("data:")) continue;
      const { n } = JSON.parse(v.slice(6));
      return room.claim(n) && room.done(n, true);
    }
  };
  const a = open();
  assertEquals(await says(a), true);
  room.over();
  await wait(80);
  assertEquals(talk, [true, false]); // said once
  // Closed in the middle of a sentence: nobody will say it is over.
  await says(a);
  await a.cancel();
  assertEquals(talk, [true, false, true, false]);
  // A window that has frozen.
  const b = open();
  await says(b);
  assertEquals(talk.length, 5);
  await wait(90);
  assertEquals(talk, [true, false, true, false, true, false]);
  // Asked aloud: the open windows do it; hush cuts them short.
  assertEquals(room.order({ do: "open", page: "sessions" }), true);
  assertEquals((await b.read()).value, 'event: do\ndata: {"do":"open","page":"sessions"}\n\n');
  // In writing, for those who do not hear: the whole sentence at once, and whether it is an alarm; kept for the phone.
  room.write([{ text: "Trois défaites.", mood: "soft" }, { text: "On souffle ?", mood: "even" }], "loss");
  const written = JSON.parse((await b.read()).value!.replace(/^event: caption\ndata: /, ""));
  assertEquals([written.n, written.text, written.light, room.written!.text], [1, "Trois défaites. On souffle ?", "loss", "Trois défaites. On souffle ?"]);
  room.hush();
  assertEquals((await b.read()).value, "event: hush\ndata: 1\n\n");
  await b.cancel();
  assertEquals(room.order({ do: "open", page: "sessions" }), false);
  room.close();
});

Deno.test("the launcher's file: the text, the voice, the languages; its answers are read back", async () => {
  const run = await Deno.makeTempDir();
  await speak(run, [{ text: "Set gagné", mood: "even" }], { ...VOICE_DEFAULT, rate: 2, volume: 70 }, "fr-FR");
  assertEquals(JSON.parse(await Deno.readTextFile(join(run, "say.json"))), { text: "<pitch middle='0'><rate speed='0'>Set gagné</rate></pitch>", xml: "1", voice: "", langs: "40C;80C;C0C;100C", rate: "2", volume: "70" });
  assertEquals(await voiceState(run), { voices: null, said: null, code: null });
  // "Stop", then its answer, at the same moment: the last one stays, whole.
  await Promise.all([...Array(20).keys()].flatMap((i) => [hush(run), speak(run, [{ text: `Set ${i}`, mood: "even" }], VOICE_DEFAULT, "fr-FR")]));
  assertEquals(JSON.parse(await Deno.readTextFile(join(run, "say.json"))).text, "<pitch middle='0'><rate speed='0'>Set 19</rate></pitch>");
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
