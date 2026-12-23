// The player's own language model (1.9.2): what is sent to it, what is kept of its words, and where its key may go.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { Ai, AI_META, goodUrl, type Message, pickModel } from "../voice/ai.ts";
import { type Ground, Names, numbersOf, plainSpeech, strays, Talker } from "../voice/smart.ts";
import { LOCAL_META } from "../app/backup/backup.ts";

/** An app with a meta table and a log, which is all it uses. */
function fakeApp() {
  const meta = new Map<string, string>(), lines: string[] = [];
  return { meta, lines, app: { repo: { getMeta: (k: string) => meta.get(k) ?? null, setMeta: (k: string, v: string) => meta.set(k, v) }, log: { warn: (s: string) => lines.push(s), info() {}, debug() {} } } as never };
}
type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> | null };
function ai(answers: (c: Call, n: number) => { status?: number; body: unknown }, set: Record<string, unknown> = { provider: "openai", key: "sk-secret-1234", when: "always" }) {
  const { app, meta, lines } = fakeApp(), calls: Call[] = [];
  const get = ((url: string, o: RequestInit = {}) => {
    const c = { url: String(url), headers: o.headers as Record<string, string>, body: o.body ? JSON.parse(String(o.body)) : null };
    calls.push(c);
    const r = answers(c, calls.length);
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status ?? 200 }));
  }) as typeof fetch;
  const a = new Ai({ app, now: () => new Date("2026-12-23T20:00:00Z"), get });
  a.save(set);
  return { a, calls, meta, lines };
}
const said = (text: string) => ({ body: { choices: [{ message: { content: text } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } });
const models = { body: { data: [{ id: "gpt-6.1-sol", created: 5 }, { id: "gpt-6-mini", created: 3 }, { id: "gpt-6.1-mini", created: 4 }, { id: "gpt-6.1-mini-tts", created: 9 }, { id: "text-embedding-4-mini", created: 8 }] } };

Deno.test("the key stays on the PC: out of backups, never given back whole, never logged", async () => {
  assert(LOCAL_META.includes(AI_META));
  const { a, lines } = ai(() => ({ status: 401, body: { error: { message: "bad key sk-secret-1234" } } }));
  assertEquals(a.view().key, "…1234");
  assert(!JSON.stringify(a.view()).includes("sk-secret"));
  assertEquals((await a.models()).error, "key");
  assert(lines.length > 0 && !lines.join("\n").includes("sk-secret"));
  assertEquals(a.view().error, "key");
  // Another provider: the key was not for it.
  assertEquals(a.save({ provider: "claude" }).key, "");
  assertEquals(a.view().when, "off");
});

Deno.test("an address in clear is only for this PC or the local network", () => {
  assertEquals(goodUrl("http://127.0.0.1:11434/v1/"), "http://127.0.0.1:11434/v1");
  assertEquals(goodUrl("http://192.168.1.20:1234/v1"), "http://192.168.1.20:1234/v1");
  assertEquals(goodUrl("https://api.example.com/v1"), "https://api.example.com/v1");
  assertEquals(goodUrl("http://api.example.com/v1"), null);
  assertEquals(goodUrl("https://me:pw@api.example.com/v1"), null);
  assertEquals(goodUrl("file:///etc/passwd"), null);
});

Deno.test("without a choice, the newest small model that talks", () => {
  assertEquals(pickModel(models.body.data.map((m) => ({ id: m.id, at: m.created })), /(^|-)(mini|nano)(-|$)/), "gpt-6.1-mini");
  assertEquals(pickModel([{ id: "gemini-3.6-flash", at: 0 }, { id: "gemini-3.8-flash", at: 0 }, { id: "gemini-3.8-flash-lite", at: 0 }, { id: "gemini-3.9-pro", at: 0 }, { id: "gemini-3.9-flash-tts", at: 0 }], /flash/), "gemini-3.8-flash");
  assertEquals(pickModel([{ id: "qwen3:4b-instruct", at: 0 }], /./), "qwen3:4b-instruct");
  assertEquals(pickModel([], /./), null);
});

Deno.test("each house has its own way of being asked; a word refused once is not said again", async () => {
  const o = ai((c) => c.url.endsWith("/models") ? models : "reasoning_effort" in c.body! ? { status: 400, body: {} } : said("Salut !"));
  assertEquals(await o.a.talk("S", [{ role: "user", content: "Q" }]), "Salut !");
  assertEquals(o.calls.map((c) => c.url.replace("https://api.openai.com/v1", "")), ["/models", "/chat/completions", "/chat/completions"]);
  assertEquals(o.calls[2].body!.model, "gpt-6.1-mini");
  assertEquals(o.calls[2].headers.authorization, "Bearer sk-secret-1234");
  assert("max_completion_tokens" in o.calls[2].body!);
  await o.a.talk("S", [{ role: "user", content: "Q" }]);
  assertEquals(o.calls.length, 4);
  assertEquals(o.a.view().used, { month: "2026-12", n: 0, input: 200, output: 40 });

  const c = ai(() => ({ body: { content: [{ type: "thinking", thinking: "…" }, { type: "text", text: "Hey." }], usage: { input_tokens: 9, output_tokens: 3 } } }), { provider: "claude", key: "k", model: "claude-haiku-5-5", when: "lost" });
  assertEquals(await c.a.talk("S", [{ role: "user", content: "Q" }]), "Hey.");
  assertEquals(c.calls[0].url, "https://api.anthropic.com/v1/messages");
  assertEquals(c.calls[0].headers["x-api-key"], "k");
  assertEquals(c.calls[0].headers["anthropic-version"], "2023-06-01");
  assertEquals(c.calls[0].body!.system, "S");
  assertEquals(c.a.always(), false);
  assertEquals(c.a.ready(), true);
});

Deno.test("past the month's limit it is not asked any more", () => {
  const { a } = ai(() => said("x"), { provider: "mistral", key: "k", when: "always", cap: 2 });
  a.count();
  assertEquals(a.ready(), true);
  a.count();
  assertEquals([a.ready(), a.view().full], [false, true]);
  a.save({ cap: 0 });
  assertEquals(a.ready(), true);
});

const ground = (o: Partial<Ground> = {}): Ground => ({
  lang: "fr-FR", sheet: () => ["Zones: X Power 2 051,6, 58 % won this season, 72 matches"], questions: () => ["Combien de morts je fais en Tour ?"], orders: () => ["Ouvre les builds"], shows: () => ["Tu perds souvent après 21 h."], knowhow: () => ["Attends 2 coéquipiers avant d'y retourner."],
  look: (q) => Promise.resolve(/morts/.test(q) ? "En Tour, tu meurs 6,4 fois par match." : null), names: new Names(() => ["Zed", "Kiri", "Tour", "a"], (n) => n === "Tour"), ...o,
});
const talker = (words: string[], g: Partial<Ground> = {}) => {
  const seen: { system: string; messages: Message[] }[] = [];
  const t = new Talker({ ready: () => true, count: () => {}, talk: (system: string, messages: Message[]) => (seen.push({ system, messages: structuredClone(messages) }), Promise.resolve(words.shift()!)) } as never, () => ground(g));
  return { t, seen };
};

Deno.test("the model asks SPLATS for what it lacks, then answers with those figures", async () => {
  const { t, seen } = talker(["? Combien de morts je fais en Tour ?\n? La couleur de mon casque ?", "Tu meurs 6,4 fois par match en Tour. Attends tes coéquipiers."]);
  assertEquals(await t.answer("je crève trop en tour non", null, undefined, false), { text: "Tu meurs 6,4 fois par match en Tour. Attends tes coéquipiers." });
  assertEquals(seen.length, 2);
  assert(seen[0].system.includes("In French"));
  assert(seen[1].messages.at(-1)!.content.includes("6,4 fois par match"));
  assert(seen[1].messages.at(-1)!.content.includes("SPLATS has no figure for this."));
});

Deno.test("a number that SPLATS did not give is not said", async () => {
  const twice = talker(["Tu gagnes 73 % du temps, continue !", "Tu gagnes 58 % du temps en Zones, continue !"]);
  assertEquals(await twice.t.answer("ça va ?", "58 % de victoires", undefined, false), { text: "Tu gagnes 58 % du temps en Zones, continue !" });
  assert(twice.seen[1].messages.at(-1)!.content.includes("73"));
  const stubborn = talker(["73 % !", "Tu gagnes 73 % du temps. Reste près de tes coéquipiers."]);
  assertEquals(await stubborn.t.answer("ça va ?", "58 % de victoires", undefined, false), { text: "Reste près de tes coéquipiers." });
  assertEquals(strays("2051 points, trois morts, 4 matchs", "X Power 2 051,6"), []);
  assertEquals(strays("2,052 points", "2 051,6"), []);
  assertEquals(strays("61 %", "58 % 72"), ["61"]);
  assertEquals(numbersOf("2 051,6 et 1,234 et 3.5"), ["2051.6", "1234", "3.5"]);
});

Deno.test("no player's name is sent; they come back in the answer", async () => {
  const { t, seen } = talker(["Avec P1, tu gagnes 60 % du temps. P2 te réussit moins."]);
  assertEquals(await t.answer("je joue bien avec Kiri ?", "Avec Kiri, 60 % de victoires. Contre Zed, 40 %. Un jour, a a gagné.", undefined, true), { text: "Avec Kiri, tu gagnes 60 % du temps. Zed te réussit moins." });
  const all = JSON.stringify(seen);
  assert(!all.includes("Kiri") && !all.includes("Zed"));
  // An ordinary word that somebody took as a name stays in a sentence of the player's.
  const names = new Names(() => ["Tour", "Moi"], (n) => n === "Tour");
  assertEquals(names.hide("et en Tour ?", false), "et en Tour ?");
  assertEquals(names.hide("Tour : 3 victoires", true), "P1 : 3 victoires");
});

Deno.test("an order is handed back to SPLATS; what is said aloud has no marks", async () => {
  assertEquals(await talker(["! Ouvre les builds"]).t.answer("montre-moi mon stuff", null, undefined, false), { order: "Ouvre les builds" });
  assertEquals(plainSpeech("**Bravo** 🎉 :\n- joue `Zones`\n- repose-toi"), "Bravo : joue Zones repose-toi");
  assert(plainSpeech("Une phrase assez longue pour être coupée. ".repeat(30)).length <= 480);
});
