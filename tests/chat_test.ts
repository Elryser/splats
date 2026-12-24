// The chat bubble (1.9.3): what the player's language model may ask SPLATS for, what is sent to it, what is shown of its words.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { Chat, chatText, type Desk, marksOf, pageText, requestsOf, type Screen } from "../voice/chat.ts";
import { AiFailure, type Message, shortList, Stopped } from "../voice/ai.ts";
import { type Ground, Names } from "../voice/smart.ts";
import { argsOf, Refs, Table } from "../voice/table.ts";
import { fileURLToPath } from "node:url";
import { createApp } from "../app/app.ts";
import { MICRO_DEFAULT } from "../app/micro/service.ts";
import { Pack } from "../app/micro/pack.ts";
import { handle } from "../app/server/server.ts";

const PORT = 47322, assertMatch = (s: string, re: RegExp) => assert(re.test(s), s);
const ground = (): Ground => ({
  lang: "fr-FR", sheet: () => ["Zones: X Power 2 051,6"], questions: () => ["Combien de morts je fais en Tour ?"], orders: () => ["Ouvre les builds"], shows: () => [], knowhow: () => [], look: () => Promise.resolve(null),
  names: new Names(() => ["Zed", "Kiri"], () => false),
});
const screen: Screen = { page: "maps", title: "Maps & modes", scope: "Match X", blocks: [{ title: "Hammerhead Bridge", lines: [["Tour", "0 %", "5 m."], ["Kiri", "3 matchs"]] }] };
/** A model that says these words one after the other, at a pretend desk. */
function chat(words: (string | Error)[], o: Partial<Desk> = {}) {
  const seen: { system: string; messages: Message[] }[] = [], steps: string[] = [], did: string[] = [];
  let ready = true;
  const ai = {
    ready: () => ready, count: () => did.push("count"), view: () => ({ full: !ready }) as never, talk: (system: string, messages: Message[], way?: { signal?: AbortSignal }) => {
      seen.push({ system, messages: structuredClone(messages) });
      const w = words.shift();
      if (way?.signal?.aborted) return Promise.reject(new Stopped());
      return w instanceof Error ? Promise.reject(w) : Promise.resolve(w ?? "…");
    },
  };
  const desk: Desk = {
    ground, glance: () => Promise.resolve(null), names: () => ["Maps: Hammerhead Bridge"], pages: () => ["maps: win rate by map"], target: (w) => (/^maps/.test(w) ? { page: "maps", tab: null, filter: /tower/.test(w) ? { rule: "tower" } : null } : null),
    table: () => ({ describe: () => "Tour", by: () => ({ text: "Hammerhead Bridge: 11 matches, 36 % won", shown: "Hammerhead Bridge · 36 % · 11 matchs" }), list: () => ({ text: "m1 · lost", shown: "mar. · Défaite" }), one: () => "THE PLAYER\nZed", keyOf: (r: string) => (r === "m1" ? "KEY1" : null) }) as unknown as Table,
    read: () => Promise.resolve({ title: "Maps & modes", scope: null, blocks: [{ title: "Museum", lines: [["Zones", "70 %"]] }] }), order: (t) => (did.push(t), Promise.resolve({ text: "C'est ouvert.", page: "builds" })), ...o,
  };
  const c = new Chat(ai, desk);
  return { c, seen, steps, did, ask: (q: string, s: Screen | null = screen, signal?: AbortSignal) => c.ask(q, s, (x) => steps.push(`${x.kind} ${x.text}`.trim()), signal), ready: (v: boolean) => (ready = v) };
}

Deno.test("requests, orders and words are told apart; a heading is not a request", () => {
  assertEquals(requestsOf("Je regarde.\n? Mon taux en Tour ?\n- # by=map rule=tower\n`@ maps mode=x`"), { asks: [{ sign: "?", what: "Mon taux en Tour ?" }, { sign: "#", what: "by=map rule=tower" }, { sign: "@", what: "maps mode=x" }], order: null, words: "Je regarde." });
  assertEquals(requestsOf("# Bilan\nTout va bien."), { asks: [], order: null, words: "Bilan\nTout va bien." });
  assertEquals(requestsOf("Je t'ouvre ça.\n! Ouvre les builds"), { asks: [], order: "Ouvre les builds", words: "Je t'ouvre ça." });
});

Deno.test("cards, buttons and next questions leave the text; one card alone says nothing more", () => {
  const m = marksOf("La Tour te coûte cher.\n[card] Museum | 70 % | 10 matchs | wr\n[card] Hammerhead | 36 % | 11 matchs | wr\nL'écart est net.\n[open] maps rule=tower | Ouvrir\n[ask] Un conseil ?");
  assertEquals([m.text, m.after, m.cards.length, m.cards[1], m.open, m.ask], ["La Tour te coûte cher.", "L'écart est net.", 2, { title: "Hammerhead", value: "36 %", note: "11 matchs", wr: true }, [{ what: "maps rule=tower", label: "Ouvrir" }], ["Un conseil ?"]]);
  assertEquals(marksOf("Oui.\n[card] Museum | 70 %").cards, []);
  assertEquals(chatText("Salut 🎉 <b>toi</b>\n\n\n\n* un\n* `deux`"), "Salut toi\n\n- un\n- deux");
  assert(pageText([{ title: "A", lines: Array.from({ length: 900 }, () => ["x", "12 %"]) }], 300).endsWith("(the page goes on)"));
});

Deno.test("it looks for itself, more than once, then answers with SPLATS's figures; the player sees what it looks at", async () => {
  const t = chat(["# by=map rule=tower", "@ maps\n# list n=5", "C'est surtout Hammerhead : 36 % là-bas, contre 70 % à Museum.\n[open] match m1 | Voir le dernier\n[open] nulle-part | Rien"], {});
  const l = await t.ask("pourquoi je perds en tour ?");
  assertEquals([l.error, l.reply!.text, l.reply!.open], [null, "C'est surtout Hammerhead : 36 % là-bas, contre 70 % à Museum.", [{ page: "match/KEY1", tab: null, filter: null, label: "Voir le dernier" }]]);
  assertEquals(t.steps, ["think", "count Tour", "think", "page Maps & modes", "list Tour", "think"]);
  assertEquals(l.reply!.used.map((u) => [u.what, u.got]), [["Tour", "Hammerhead Bridge · 36 % · 11 matchs"], ["Maps & modes", "Maps & modes"], ["Tour", "mar. · Défaite"]]);
  assertEquals(t.did, ["count"], "one question for the month's limit, whatever it took");
  assert(t.seen[0].system.includes("In French") && t.seen[0].messages[0].content.includes("ON SCREEN NOW: Maps & modes (Match X)"));
  assert(t.seen[2].messages.at(-1)!.content.includes("70 %"));
});

Deno.test("no player's name leaves the PC, neither from the page, nor from a match, nor from a question", async () => {
  const t = chat(["# match m1", "P2 a fait la différence, et P1 aussi."]);
  const l = await t.ask("et Kiri, il joue bien ?");
  const all = JSON.stringify(t.seen);
  assert(!all.includes("Kiri") && !all.includes("Zed"), all);
  assertEquals(l.reply!.text, "Zed a fait la différence, et Kiri aussi.");
});

Deno.test("it remembers the conversation, with the figures of the last questions; a new one begins from nothing", async () => {
  const t = chat(["# by=map", "36 % à Hammerhead.", "Tu disais 36 %, oui.", "Salut !"]);
  await t.ask("mes maps ?");
  assertEquals((await t.ask("combien tu disais ?")).reply!.text, "Tu disais 36 %, oui.");
  const m = t.seen[2].messages;
  assertEquals(m.map((x) => x.role), ["user", "assistant", "user"]);
  assert(m[0].content.includes("mes maps ?") && m[0].content.includes("11 matches") && !m[0].content.includes("ON SCREEN NOW"), "the page of before is not sent again");
  assertEquals(t.c.view().lines.length, 2);
  t.c.clear();
  assertEquals(t.c.view().lines, []);
  await t.ask("salut", null);
  assertEquals(t.seen[3].messages.length, 1);
});

Deno.test("a figure from nowhere is asked for again, then its sentence is left out, its card too", async () => {
  const good = chat(["Tu gagnes 73 % du temps.", "Je n'ai pas ce chiffre."]);
  assertEquals((await good.ask("alors ?")).reply!.text, "Je n'ai pas ce chiffre.");
  assert(good.seen[1].messages.at(-1)!.content.includes("73"));
  const stubborn = chat(["73 % !", "Reste avec ton équipe. Tu gagnes 73 % du temps.\n[card] A | 73 % | \n[card] B | 0 % | \n[card] C | 5 m. |"]);
  const r = (await stubborn.ask("alors ?")).reply!;
  assertEquals([r.text, r.cards.map((c) => c.title)], ["Reste avec ton équipe.", ["B", "C"]]);
});

Deno.test("an order is done, with a word; what goes wrong is told; one question at a time; stopped", async () => {
  const t = chat(["Je t'ouvre ça.\n! Ouvre les builds", "! Ouvre les builds", new AiFailure("credit"), "Ok."]);
  assertEquals((await t.ask("ouvre mes builds")).reply!.text, "Je t'ouvre ça.");
  assertEquals((await t.ask("encore")).reply!.text, "C'est ouvert.");
  assertEquals(t.did.filter((x) => x !== "count"), ["Ouvre les builds", "Ouvre les builds"]);
  assertEquals((await t.ask("et ?")).error, "credit");
  const two = [t.ask("a"), t.ask("b")];
  assertEquals((await Promise.all(two)).map((l) => l.error), [null, "busy"]);
  const stop = new AbortController();
  stop.abort();
  assertEquals((await t.ask("c", null, stop.signal)).error, "stopped");
  t.ready(false);
  assertEquals((await t.ask("d")).error, "full");
});

Deno.test("a long list of models: the newest of each kind", () => {
  const of = (...l: string[]) => shortList(l.map((id) => ({ id, at: 0 }))).toSorted();
  assertEquals(of("gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-3.6-pro", "gemini-3.8-pro", "gemini-3.8-flash-001"), ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-3.8-pro"]);
  assertEquals(of("claude-haiku-4-5-20251001", "claude-haiku-5-5", "claude-opus-5-6"), ["claude-haiku-5-5", "claude-opus-5-6"]);
});

/** The demo's app, its assistant "installed", and a pretend language model on this PC that says what the test wants. */
async function whole(words: (m: Message[], n: number) => string, fn: (o: { app: Awaited<ReturnType<typeof createApp>>; call: (method: string, path: string, body?: unknown, phone?: boolean) => Promise<Response>; bodies: { model: string; messages: Message[] }[]; did: string[] }) => Promise<void>) {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), bodies: { model: string; messages: Message[] }[] = [];
  await app.sync!.runOnce();
  const model = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    if (req.method === "GET") return Response.json({ data: [{ id: "petit:4b" }, { id: "grand:12b" }] });
    const b = await req.json();
    bodies.push(b);
    return Response.json({ choices: [{ message: { content: words(b.messages, bodies.length) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  });
  const value = <T>(value: T) => ({ value });
  const pack = Object.create(Pack.prototype, { available: value(() => true), current: value(() => true), state: value(() => ({ brain: true, model: null, ready: false, old: false, progress: null, error: null })), sizes: value(() => ({ download: 0, disk: 0, text: 0 })), voiceDir: value(fileURLToPath(new URL("../voice", import.meta.url))), install: value(() => Promise.resolve(true)) });
  const did: string[] = [];
  Object.assign(app.micro, { pack });
  Object.assign((app.micro as unknown as { o: object }).o, { window: () => false, show: (p: string) => did.push(p) });
  await app.saveSettings({ lang: "fr-FR", micro: { ...MICRO_DEFAULT, text: true } });
  const call = (method: string, path: string, body?: unknown, phone = false) => handle(new Request(`http://127.0.0.1:${PORT}/api/${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT, { readOnly: phone } as never);
  try {
    await call("POST", "micro/ai", { provider: "other", url: `http://127.0.0.1:${model.addr.port}/v1`, when: "lost" });
    await fn({ app, call, bodies, did });
  } finally {
    app.close();
    await model.shutdown();
  }
}

Deno.test("the whole way: the real matches are counted, the page is not sent when it holds keys, the phone has none of it", async () => {
  const first = "# by=map mode=x\n# by=weekday when=season\n# list result=loss n=3\n# match m1\n# by=foe rule=zones\n# by=map map=Nulle part";
  await whole((m, n) => (n === 1 ? first : n === 2 ? "Voilà ce que je vois." : /ouvre/.test(m.at(-1)!.content) ? "C'est parti.\n! Ouvre les rotations" : `Page : ${m.at(-1)!.content.includes("CLESECRETE")}`), async ({ app, call, bodies, did }) => {
    assertEquals(app.micro.bubble(), true);
    const res = await call("POST", "micro/chat", { text: "mes maps ?", screen: { page: "maps", title: "Maps & modes", scope: "Match X", blocks: [{ title: "Tes terrains", lines: [["Museum", "70 %"]] }] } });
    const out = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    assertEquals(out.at(-1).line.reply.text, "Voilà ce que je vois.");
    // What the player is shown of it is in their language.
    const shown = out.at(-1).line.reply.used.map((u: { got: string }) => u.got).join("\n");
    assertMatch(shown, /^\d+ % · \d+ matchs\n/);
    assert(!/matches|won|lost|undefined/.test(shown), shown);
    assert(out.filter((x) => x.step).length >= 6, JSON.stringify(out));
    const got = bodies[1].messages.at(-1)!.content, rows = app.repo.allMatches({ accountId: app.accountId!, modes: ["x"] });
    assertMatch(got, new RegExp(`All of them: ${rows.length} matches, \\d+ % won`));
    assertMatch(got, /m1 · .* · lost/);
    assertMatch(got, /THE PLAYER · /);
    assert(!/undefined|NaN|\[object/.test(got), got);
    const names = (app.repo.db.prepare("SELECT DISTINCT name FROM players").all() as { name: string }[]).map((x) => x.name).filter((n) => n.length > 3);
    for (const n of names) assert(!new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`, "u").test(got), n);
    const text = async (b: unknown) => JSON.parse((await (await call("POST", "micro/chat", b)).text()).trim().split("\n").at(-1)!).line.reply.text;
    assertEquals(await text({ text: "et là ?", screen: { page: "settings/voice", title: "Réglages", blocks: [{ title: "Clé", lines: [["CLESECRETE"]] }] } }), "Page : false");
    const v = await (await call("GET", "micro/chat")).json();
    assertEquals([v.lines.length, v.ai.used, v.ai.provider], [2, 2, "other"]);
    assertEquals([(await call("GET", "micro/chat", undefined, true)).status, (await call("POST", "micro/chat", { text: "x" }, true)).status], [403, 403]);
    assertEquals((await (await call("DELETE", "micro/chat")).json()).lines, []);
    assertEquals((await (await call("GET", "micro/ai/models")).json()).short, ["petit:4b", "grand:12b"]);
    // An order written by the model is carried out as if the player had said it.
    assertEquals([await text({ text: "ouvre les rotations" }), did], ["C'est parti.", ["rotations"]]);
    // Turned off in the settings, or without its language model: no bubble.
    await app.saveSettings({ micro: { ...app.settings().micro, bubble: false } });
    assertEquals(app.micro.bubble(), false);
    await app.saveSettings({ micro: { ...app.settings().micro, bubble: true } });
    await call("POST", "micro/ai", { when: "off" });
    assertEquals([app.micro.bubble(), (await (await call("GET", "status")).json()).bubble], [false, false]);
  });
});

Deno.test("a request's words: values with spaces, a period, a match's short name", () => {
  assertEquals(argsOf("by=map weapon=.52 Gal Deco rule=tower"), { word: "", args: { by: "map", weapon: ".52 Gal Deco", rule: "tower" } });
  assertEquals(argsOf("list result=loss, n=10"), { word: "list", args: { result: "loss", n: "10" } });
  assertEquals(argsOf("match m3"), { word: "match m3", args: {} });
  const r = new Refs();
  assertEquals([r.of("a"), r.of("b"), r.of("a"), r.key("M2"), r.key("m9"), r.key("x")], ["m1", "m2", "m1", "b", null, null]);
});
