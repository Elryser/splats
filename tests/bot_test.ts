import { assert_, assertEquals } from "./_assert.ts";
import { until } from "./_fake_obs.ts";
import { type App, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { Bot, BOT_META } from "../app/bot/bot.ts";
import { FakeDiscord, type FakeMessage } from "../app/demo/discord.ts";
import { demoBot } from "../app/demo/bot.ts";
import { clean, emoji } from "../app/bot/settings.ts";
import { definitions, suggest } from "../app/bot/commands.ts";
import { channelBits, inviteUrl, type Place, roleTrouble } from "../app/bot/access.ts";
import { LOCALES } from "../app/lang.ts";
import { LOCAL_META } from "../app/backup/backup.ts";
import type { NormalizedMatch } from "../app/types.ts";

// 1.9.3: the Discord bot, on a pretend Discord, with a clock set by hand.
const PORT = 47322, MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
type Raw = Record<string, unknown>;
async function setup(set: Raw = {}, o: { now?: Date } = {}) {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const last = app.repo.lastMatchEnd(app.accountId!)!, clock = { at: o.now ?? new Date(Date.parse(last) + 2 * MIN) }, d = new FakeDiscord(), ch = (n: string) => d.channels.find((c) => c.name === n)!.id, ro = (n: string) => d.roles.find((r) => r.name === n)!.id, u = (n: string) => d.members.find((m) => m.user.global_name === n)!.user.id;
  const bot = demoBot(app, d, () => clock.at);
  // As new: linked, and nothing turned on but what the test asks for.
  for (const p of ["botState:", "botServer:"]) app.repo.deleteMeta(p + d.server);
  d.messages.clear();
  app.bot = bot;
  await bot.apply();
  await bot.flush();
  const save = async (x: Raw) => {
    bot.save(d.server, x);
    await bot.flush();
  };
  await save(set);
  const at = (n: string): FakeMessage[] => [...d.messages.values()].filter((m) => m.channel_id === ch(n));
  return { app, d, bot, clock, ch, ro, u, save, at, state: () => bot.saved(d.server), pass: async (ms: number) => {
    clock.at = new Date(clock.at.getTime() + ms);
    await bot.tick();
    await bot.flush();
  } };
}
type T = Awaited<ReturnType<typeof setup>>;
const card = (m: FakeMessage) => m.embeds[0] as { title: string; description: string; fields?: { name: string; value: string }[]; footer?: { text: string } };
/** One more match, made from the last one of the demo. */
function play(t: T, over: Partial<NormalizedMatch> = {}): string {
  const acc = t.app.accountId!, rows = t.app.repo.allMatches({ accountId: acc }), from = rows.findLast((r) => r.mode === (over.mode ?? "x"))!, { xpAfter: _a, mmr: _b, replayAt: _c, ...m } = t.app.repo.getMatch(acc, from.key)!;
  const playedAt = new Date(t.clock.at.getTime() - 3 * MIN).toISOString(), key = `${playedAt.replace(/[-:]|\.\d+Z/g, "")}_${crypto.randomUUID()}`;
  t.app.repo.insertMatch({ ...m, key, playedAt, durationSec: 170, outcome: "win", ...over });
  return key;
}
const call = async (app: App, method: string, path: string, body?: unknown, readOnly = false) => {
  const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/bot${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT, { readOnly });
  // deno-lint-ignore no-explicit-any
  return { status: r.status, d: await r.json() as any };
};

Deno.test("the session is followed in one message, which becomes the recap", async () => {
  const t = await setup({});
  await t.save({ recap: { on: true, channel: t.ch("results"), min: 2 } });
  await t.pass(0);
  assertEquals(t.at("results").length, 0, "the session under way began before it was turned on");
  await t.pass(3 * HOUR);
  play(t);
  t.bot.onMatches(t.app.accountId!);
  await t.bot.flush();
  assertEquals(t.at("results").length, 0, "one match is not a session yet");
  await t.pass(5 * MIN);
  play(t, { outcome: "loss" });
  t.bot.onMatches(t.app.accountId!);
  await t.bot.flush();
  const [m] = t.at("results"), live = card(m);
  assert_(live.title.startsWith("En direct · Match X"), live.title);
  assert_(live.description.includes("🟩🟧"), live.description);
  assertEquals(m.allowed_mentions, { parse: [], users: [], roles: [] } as unknown);
  await t.pass(5 * MIN);
  play(t);
  t.bot.onMatches(t.app.accountId!);
  await t.bot.flush();
  assert_(card(m).description.includes("🟩🟧🟩") && m.edits > 0, "the same message");
  await t.pass(30 * MIN);
  assertEquals(t.at("results").length, 1);
  assert_(card(m).title.startsWith("Session du ") && !card(m).footer!.text.includes("chaque"), card(m).title);
  assertEquals([t.state().live, t.state().done.filter((x) => x.startsWith("recap:")).length], [null, 1]);
  const edits = m.edits;
  await t.pass(HOUR);
  assertEquals([m.edits, t.at("results").length], [edits, 1], "done once");
  t.app.close();
});

Deno.test("a message somebody deleted is posted again; a channel that is gone is told, not insisted on", async () => {
  const t = await setup({});
  await t.save({ rotations: { on: true, channel: t.ch("rotations"), modes: ["x"] } });
  const [m] = t.at("rotations");
  assert_(!!m && card(m).title.startsWith("Match X · "), "posted as soon as it is on");
  assert_(card(m).description.includes("<t:"), "times each reader sees in their own hour");
  await t.pass(MIN);
  assertEquals(m.edits, 0, "nothing changed: nothing is sent");
  t.d.messages.delete(m.id);
  await t.pass(2 * HOUR);
  assertEquals(t.at("rotations").length, 1);
  t.d.channels = t.d.channels.filter((c) => c.name !== "rotations");
  t.d.line!("CHANNEL_DELETE", { id: t.state().rot!.channel, guild_id: t.d.server });
  await t.pass(2 * HOUR);
  const bad = t.state().log.at(-1)!;
  assertEquals([bad.what, bad.ok, bad.why], ["rotations", false, "gone"]);
  assertEquals((await call(t.app, "GET", "")).d.server.trouble.rotations.code, "gone");
  t.app.close();
});

Deno.test("ten minutes before a rotation somebody waits for: a call to the role, taken off once it is over", async () => {
  const t = await setup({});
  await t.app.schedules.refresh();
  const next = t.app.schedules.all(t.clock.at).find((s) => s.mode === "x" && Date.parse(s.start) > t.clock.at.getTime() + HOUR)!;
  assert_(!!next, "the demo has rotations ahead");
  await t.save({ rotations: { on: true, channel: t.ch("rotations"), alerts: [`x:${next.rule}`], role: t.ro("Team") } });
  t.clock.at = new Date(Date.parse(next.start) - 8 * MIN);
  await t.pass(0);
  await t.pass(MIN);
  const calls = t.at("rotations").filter((m) => m.content);
  assertEquals([calls.length, calls[0].allowed_mentions.roles], [1, [t.ro("Team")]]);
  t.clock.at = new Date(Date.parse(next.end) + MIN);
  await t.pass(0);
  assertEquals(t.at("rotations").filter((m) => m.id === calls[0].id).length, 0);
  t.app.close();
});

Deno.test("scrims: the answers, the reminder, the result when SPLATS sees the set", async () => {
  const t = await setup({});
  await t.save({ scrims: { on: true, channel: t.ch("scrims"), role: t.ro("Team"), remind: [60], event: true }, results: { on: true, channel: t.ch("results") } });
  const at = new Date(t.clock.at.getTime() + 2 * DAY);
  assertEquals(await t.bot.scrim(t.d.server, { at: "x" }), "bad_date");
  assertEquals(await t.bot.scrim(t.d.server, { at: at.toISOString(), vs: "Kraken *Club* @everyone", format: "BO7" }), "ok");
  const [m] = t.at("scrims");
  assertEquals([[...m.reactions.keys()], m.allowed_mentions.roles, t.d.events.size], [["✅", "❔", "❌"], [t.ro("Team")], 1]);
  assert_(card(m).title.includes("Kraken \\*Club\\* @\u200beveryone"), card(m).title);
  assertEquals((([e]) => [e.entity_type, e.scheduled_start_time])([...t.d.events.values()]), [3, at.toISOString()]);
  for (const n of ["Kaito", "Mira", "Yuzu"]) t.d.react(t.u(n), m.id, "✅");
  t.d.react(t.u("Nox"), m.id, "❔");
  t.d.react(t.d.me, m.id, "✅"); // its own is not an answer
  await t.bot.flush();
  assert_(card(m).description.includes("Il manque un joueur."), card(m).description);
  assertEquals(card(m).fields!.map((f) => f.name), ["Présents (3)", "Peut-être (1)", "Absents (0)"]);
  // Nox makes up their mind: one answer each, and the other reaction is taken off.
  t.d.react(t.u("Nox"), m.id, "✅");
  await t.bot.flush();
  assertEquals([t.state().scrims[0].yes.length, t.state().scrims[0].maybe, m.reactions.get("❔")!.has(t.u("Nox"))], [4, [], false]);
  assert_(card(m).description.includes("assez pour jouer"), card(m).description);
  assertEquals(m.allowed_mentions.roles, [], "written again: nobody is called twice");
  await t.pass(DAY + HOUR);
  assertEquals(t.at("scrims").length, 1, "four are coming: nothing the day before");
  t.clock.at = new Date(at.getTime() - 50 * MIN);
  await t.pass(0);
  await t.pass(MIN);
  const call = t.at("scrims").filter((x) => x.id !== m.id);
  assertEquals([call.length, call[0].allowed_mentions.users.length], [1, 4]);
  // The set is played.
  for (let i = 0; i < 3; i++) {
    t.clock.at = new Date(at.getTime() + (10 + i * 8) * MIN);
    play(t, { mode: "private", outcome: i === 1 ? "loss" : "win" });
  }
  await t.pass(10 * MIN);
  assertEquals(t.state().scrims[0].status, "planned", "it may go on");
  await t.pass(30 * MIN);
  const s = t.state().scrims[0];
  assertEquals([s.status, s.result], ["done", { a: 2, b: 1 }]);
  assert_(card(m).description.includes("Gagné 2 à 1"), card(m).description);
  const [r] = t.at("results");
  assert_(card(r).title.startsWith("Gagné 2 à 1 contre "), card(r).title);
  assertEquals(card(r).description.split("\n").length, 3);
  t.app.close();
});

Deno.test("the replay codes of a scrim: those known at once, the others when they come, in the same messages", async () => {
  const t = await setup({}), acc = t.app.accountId!, codes = (m: FakeMessage) => card(m).fields?.find((f) => f.name === "Codes replay")?.value ?? null;
  await t.save({ profile: "team", scrims: { on: true, channel: t.ch("scrims"), remind: [] }, results: { on: true, channel: t.ch("results") } });
  const at = new Date(t.clock.at.getTime() + DAY);
  await t.bot.scrim(t.d.server, { at: at.toISOString(), vs: "Kraken" });
  const keys = [0, 1, 2].map((i) => {
    t.clock.at = new Date(at.getTime() + (10 + i * 8) * MIN);
    return play(t, { mode: "private", replayCode: null });
  });
  t.app.repo.setReplay(acc, keys[1], "RABCDEFGH1234567", t.clock.at);
  await t.pass(40 * MIN);
  const [scrim] = t.at("scrims"), [result] = t.at("results");
  for (const m of [scrim, result]) assert_(/^2\. `RABC-DEFG-H123-4567`\nValables jusqu'au <t:\d+:D>$/.test(codes(m) ?? ""), String(codes(m)));
  assertEquals(card(scrim).description.split("\n").filter((l) => /^\S+ \d\. /.test(l)).length, 3, "its maps, to know which code is which");
  const edits = result.edits;
  await t.pass(MIN);
  assertEquals(result.edits, edits, "nothing new: nothing is sent");
  // Put online from the game later on.
  t.app.repo.setReplay(acc, keys[2], "RZZZZZZZZ7654321", t.clock.at);
  await t.pass(MIN);
  for (const m of [scrim, result]) assert_(codes(m)!.startsWith("2. `RABC-DEFG-H123-4567`\n3. `RZZZ-ZZZZ-Z765-4321`\n"), String(codes(m)));
  assertEquals([t.at("scrims").length, t.at("results").length, t.state().log.filter((l) => l.what === "codes").length], [1, 1, 1], "the same messages, one line in the journal");
  const seen = (await call(t.app, "GET", "")).d.server.scrims[0];
  assertEquals([seen.maps, seen.codes.map((c: { n: number; code: string }) => [c.n, c.code])], [3, [[2, "RABC-DEFG-H123-4567"], [3, "RZZZ-ZZZZ-Z765-4321"]]]);
  const said = (id: string) => t.d.answers.findLast((a) => a.id === id);
  await t.save({ commands: { on: true } });
  const id = t.d.command("replays");
  await until(() => !!said(id));
  assert_(JSON.stringify(said(id)!.data).includes("RZZZ-ZZZZ-Z765-4321"), JSON.stringify(said(id)!.data));
  // Not wanted any more: taken off both.
  await t.save({ results: { codes: false } });
  await t.pass(MIN);
  assertEquals([codes(scrim), codes(result)], [null, null]);
  t.app.close();
});

Deno.test("a set nobody planned has its codes too; in one channel, the scrim does not say it twice", async () => {
  const t = await setup({}), acc = t.app.accountId!, has = (m: FakeMessage) => (card(m).fields ?? []).some((f) => f.name === "Codes replay");
  await t.save({ scrims: { on: true, channel: t.ch("results"), remind: [] }, results: { on: true, channel: t.ch("results") } });
  const evening = async (from: Date) => {
    const keys = [0, 1].map((i) => {
      t.clock.at = new Date(from.getTime() + (10 + i * 8) * MIN);
      return play(t, { mode: "private", replayCode: null });
    });
    await t.pass(40 * MIN);
    t.app.repo.setReplay(acc, keys[0], "RABCDEFGH1234567", t.clock.at);
    await t.pass(MIN);
  };
  await evening(new Date(t.clock.at.getTime() + DAY));
  assertEquals(t.at("results").map(has), [true]);
  const at = new Date(t.clock.at.getTime() + DAY);
  await t.bot.scrim(t.d.server, { at: at.toISOString() });
  await evening(at);
  assertEquals(t.at("results").map(has), [true, false, true], "the result, the scrim, its result");
  t.app.close();
});

Deno.test("solo or in a team: what is for a team sleeps in solo, and nothing of it is lost", async () => {
  const t = await setup({}), names = () => t.d.commands.map((c) => c.name);
  assertEquals([clean({}).profile, clean({ profile: "duo" }).profile, clean({ profile: "solo" }).profile], ["", "", "solo"]);
  await t.save({ profile: "team", scrims: { on: true, channel: t.ch("scrims"), remind: [60] }, results: { on: true, channel: t.ch("results") }, avail: { on: true, channel: t.ch("scrims") }, commands: { on: true } });
  const at = new Date(t.clock.at.getTime() + 2 * DAY);
  await t.bot.scrim(t.d.server, { at: at.toISOString(), vs: "Kraken" });
  const [m] = t.at("scrims");
  t.d.react(t.u("Kaito"), m.id, "✅");
  await t.bot.flush();
  assert_(names().includes("scrim") && names().includes("replays"), names().join());
  await t.save({ profile: "solo" });
  assertEquals(names(), ["rotation", "stats", "weapon", "map", "session"]);
  assertEquals([await t.bot.poll(t.d.server), await t.bot.scrim(t.d.server, { at: at.toISOString() })], ["solo", "solo"]);
  t.clock.at = new Date(at.getTime() - 50 * MIN);
  await t.pass(0);
  play(t, { mode: "private" }), await t.pass(8 * MIN), play(t, { mode: "private" });
  await t.pass(40 * MIN);
  assertEquals([t.at("scrims").length, t.at("results").length], [1, 0], "no reminder, no question, no result");
  const page = (await call(t.app, "GET", "")).d.server;
  assertEquals([page.settings.profile, page.settings.results.on, page.settings.avail.on, page.settings.commands.list.includes("scrim")], ["solo", true, true, true], "kept as they were");
  await t.save({ profile: "team" });
  assert_(names().includes("scrim"), names().join());
  t.app.close();
});

Deno.test("back after an absence: the answers given meanwhile, the scrim called off, the roles, who came in", async () => {
  const t = await setup({});
  t.d.flags = 1 << 15;
  await t.save({
    scrims: { on: true, channel: t.ch("scrims") }, welcome: { on: true, channel: t.ch("general"), role: t.ro("Team"), text: "Salut {membre}, bienvenue sur {serveur} ({nombre})" },
    roles: { on: true, menus: [{ id: "menu1", channel: t.ch("general"), one: false, items: [{ emoji: "🛡️", role: t.ro("Support") }, { emoji: "⚔️", role: t.ro("Slayer") }] }] },
  });
  await t.bot.scrim(t.d.server, { at: new Date(t.clock.at.getTime() + 2 * DAY).toISOString() });
  assertEquals(await t.bot.menu(t.d.server, "menu1"), "ok");
  const [m] = t.at("scrims"), menu = t.at("general")[0], kaito = t.u("Kaito"), roles = () => t.d.members.find((x) => x.user.id === kaito)!.roles;
  t.d.react(kaito, menu.id, "🛡️");
  await t.bot.flush();
  assertEquals(roles(), [t.ro("Support")]);
  t.bot.stop();
  t.clock.at = new Date(t.clock.at.getTime() + 5 * HOUR);
  t.d.react(t.u("Mira"), m.id, "✅", true, true);
  t.d.react(t.u("Pip"), m.id, "❌", true, true);
  t.d.react(kaito, menu.id, "🛡️", false, true);
  t.d.react(kaito, menu.id, "⚔️", true, true);
  const old = t.d.join("Ancien", new Date(t.clock.at.getTime() - 30 * DAY), true), rei = t.d.join("Rei", new Date(t.clock.at.getTime() - HOUR), true);
  await t.bot.apply();
  await t.bot.flush();
  assertEquals([t.state().scrims[0].yes, t.state().scrims[0].no], [[t.u("Mira")], [t.u("Pip")]]);
  assertEquals(card(m).fields!.map((f) => f.name), ["Présents (1)", "Peut-être (0)", "Absents (1)"]);
  assertEquals(roles(), [t.ro("Slayer")]);
  const hello = t.at("general").filter((x) => x.content);
  assertEquals([hello.length, hello[0].content, hello[0].allowed_mentions.users], [1, `Salut <@${rei}>, bienvenue sur Splat Team (8)`, [rei]]);
  assertEquals([t.d.members.find((x) => x.user.id === rei)!.roles, t.d.members.find((x) => x.user.id === old)!.roles], [[t.ro("Team")], []]);
  assertEquals(t.bot.nameOf(t.d.server, rei), "Rei");
  t.d.join("Sora", t.clock.at);
  await t.bot.flush();
  assertEquals(t.at("general").filter((x) => x.content).length, 2);
  await t.bot.apply();
  await t.bot.flush();
  assertEquals(t.at("general").filter((x) => x.content).length, 2, "nobody is greeted twice");
  t.app.close();
});

Deno.test("the PC is turned off right after a scrim: its result, its codes and the next week's scrim come all the same", async () => {
  const t = await setup({}), acc = t.app.accountId!;
  await t.save({ scrims: { on: true, channel: t.ch("scrims"), remind: [] }, results: { on: true, channel: t.ch("results") } });
  const at = new Date(t.clock.at.getTime() + DAY);
  await t.bot.scrim(t.d.server, { at: at.toISOString(), vs: "Kraken", weekly: true });
  const [m] = t.at("scrims");
  t.d.react(t.u("Kaito"), m.id, "✅");
  await t.bot.flush();
  t.bot.stop();
  // Back the evening after, and the matches only come once Nintendo has been asked.
  const back = new Date(at.getTime() + 20 * HOUR);
  t.clock.at = back;
  await t.bot.apply();
  await t.bot.flush();
  const keys = [0, 1, 2].map((i) => {
    t.clock.at = new Date(at.getTime() + (10 + i * 8) * MIN);
    return play(t, { mode: "private", replayCode: null });
  });
  t.clock.at = back;
  t.app.repo.setReplay(acc, keys[0], "RABCDEFGH1234567", back);
  await t.pass(MIN);
  await t.pass(MIN);
  const s = t.state().scrims.find((x) => x.message === m.id)!;
  assertEquals([s.status, s.result, s.set?.keys.length], ["done", { a: 3, b: 0 }, 3]);
  assert_(card(m).description.includes("Gagné 3 à 0") && JSON.stringify(card(m)).includes("RABC-DEFG-H123-4567"), JSON.stringify(card(m)));
  assertEquals([t.at("results").length, t.state().scrims.filter((x) => x.status === "planned").length], [1, 1], "one result, and the next week's scrim only once");
  t.app.close();
});

Deno.test("the PC is turned off during a session: its message does not stay live for ever", async () => {
  const t = await setup({});
  await t.save({ recap: { on: true, channel: t.ch("results"), min: 2 } });
  t.clock.at = new Date(t.clock.at.getTime() + 3 * HOUR);
  play(t), t.clock.at = new Date(t.clock.at.getTime() + 5 * MIN), play(t);
  t.bot.onMatches(t.app.accountId!);
  await t.bot.flush();
  const [m] = t.at("results");
  assert_(card(m).title.startsWith("En direct"), card(m).title);
  t.bot.stop();
  t.clock.at = new Date(t.clock.at.getTime() + 4 * DAY);
  await t.bot.apply();
  await t.bot.flush();
  assertEquals([t.at("results").length, card(m).title.startsWith("Session du "), t.state().live], [1, true, null]);
  t.app.close();
});

Deno.test("back: nothing is summed up before Nintendo has been asked for the last matches, or for half an hour in vain", async () => {
  for (const answers of [true, false]) {
    const t = await setup({}), net = (t.bot as unknown as { net: { synced?: () => number | null } }).net;
    let asked: number | null = null;
    net.synced = () => asked;
    await t.save({ recap: { on: true, channel: t.ch("results"), min: 2, live: false } });
    t.clock.at = new Date(t.clock.at.getTime() + 3 * HOUR);
    play(t), t.clock.at = new Date(t.clock.at.getTime() + 5 * MIN), play(t);
    t.bot.stop();
    const end = t.clock.at;
    t.clock.at = new Date(end.getTime() + 10 * HOUR);
    await t.bot.apply();
    await t.pass(MIN);
    assertEquals(t.at("results").length, 0, "the last match may be missing");
    if (answers) {
      const back = t.clock.at;
      t.clock.at = new Date(end.getTime() + 6 * MIN), play(t);
      t.clock.at = back, asked = back.getTime();
      await t.pass(MIN);
      assert_(card(t.at("results")[0]).description.includes("🟩🟩🟩"), card(t.at("results")[0]).description);
    } else for (let i = 0; i < 31; i++) await t.pass(MIN);
    assertEquals(t.at("results").length, 1);
    t.app.close();
  }
});

Deno.test("one role at a time: the one before goes with its reaction; a role with powers is never given", async () => {
  const t = await setup({});
  await t.save({ roles: { on: true, menus: [{ id: "menu1", channel: t.ch("general"), one: true, items: [{ emoji: "🛡️", role: t.ro("Support") }, { emoji: "⚔️", role: t.ro("Slayer") }, { emoji: "👑", role: t.ro("Admin") }] }] } });
  await t.bot.menu(t.d.server, "menu1");
  const [m] = t.at("general"), kaito = t.u("Kaito"), roles = () => t.d.members.find((x) => x.user.id === kaito)!.roles;
  t.d.react(kaito, m.id, "🛡️");
  await t.bot.flush();
  t.d.react(kaito, m.id, "⚔️");
  await t.bot.flush();
  assertEquals([roles(), m.reactions.get("🛡️")!.has(kaito)], [[t.ro("Slayer")], false]);
  t.d.react(kaito, m.id, "👑");
  await t.bot.flush();
  assertEquals(roles(), [t.ro("Slayer")]);
  const p = { ...t.bot.places.get(t.d.server)! } as Place, r = (n: string) => p.roles.find((x) => x.name === n)!;
  assertEquals([roleTrouble(p, r("Admin")), roleTrouble(p, r("SPLATS")), roleTrouble(p, r("Support")), roleTrouble(p, { ...r("Support"), position: 12 })], ["power", "managed", null, "high"]);
  t.app.close();
});

Deno.test("who is free: posted on its day, the best evening found, the old one closed", async () => {
  const sunday = new Date(2026, 11, 20, 17, 0), t = await setup({}, { now: sunday });
  await t.save({ avail: { on: true, channel: t.ch("scrims"), role: t.ro("Team"), day: 0, hour: 18, from: 21, need: 3 } });
  await t.pass(0);
  assertEquals(t.at("scrims").length, 0, "not before its hour");
  await t.pass(HOUR + MIN);
  await t.pass(MIN);
  const [m] = t.at("scrims");
  assertEquals([t.at("scrims").length, m.reactions.size, t.state().avail[0].monday], [1, 8, "2026-12-21"]);
  for (const n of ["Kaito", "Mira", "Yuzu"]) t.d.react(t.u(n), m.id, "4️⃣");
  t.d.react(t.u("Nox"), m.id, "2️⃣");
  t.d.react(t.u("Pip"), m.id, "🚫");
  await t.bot.flush();
  assert_(/4️⃣ \*\*jeudi 24 déc\.?\*\* : .*⭐/.test(card(m).description), card(m).description);
  assert_(card(m).footer!.text.startsWith("Meilleur soir : jeudi 24"), card(m).footer!.text);
  const p = (await call(t.app, "GET", "")).d.server.poll;
  assertEquals([p.best, p.days[3].who.map((x: { name: string }) => x.name), p.none[0].name], [[3], ["Kaito", "Mira", "Yuzu"], "Pip"]);
  await t.pass(7 * DAY);
  assertEquals([t.at("scrims").length, t.state().avail.map((x) => x.closed)], [2, [true, false]]);
  t.app.close();
});

Deno.test("commands: what is sent, what is answered, who may ask", async () => {
  const t = await setup({}), said = (id: string) => t.d.answers.findLast((a) => a.id === id)!;
  await t.save({ commands: { on: true } });
  assertEquals(t.d.commands.map((c) => c.name), ["rotation", "stats", "weapon", "map", "session", "scrim", "replays"]);
  const puts = () => t.d.calls.filter((c) => c.startsWith("PUT /applications")).length, before = puts();
  await t.save({ commands: { hidden: true } });
  assertEquals(puts(), before, "nothing changed for Discord");
  for (const [name, o] of [["rotation", []], ["stats", [{ name: "mode", value: "x" }]], ["weapon", [{ name: "weapon", value: t.app.repo.weaponCounts(t.app.accountId!)[0].weaponId }]], ["map", [{ name: "map", value: t.app.repo.allMatches({ accountId: t.app.accountId! })[0].stageId }]], ["session", []], ["scrim", []], ["replays", []]] as [string, { name: string; value: string }[]][]) {
    t.clock.at = new Date(t.clock.at.getTime() + 10_000);
    const id = t.d.command(name, o);
    await until(() => !!said(id));
    const a = said(id);
    assertEquals([a.type, a.data.flags], [4, 64], name);
    assert_((a.data.embeds as unknown[]).length > 0, name);
  }
  // Straight after another: a moment is asked for.
  const fast = t.d.command("scrim");
  await until(() => !!said(fast));
  assert_(String(said(fast).data.content).startsWith("Doucement"), String(said(fast).data.content));
  const typed = t.d.command("weapon", [{ name: "weapon", value: "52", focused: true }], { type: 4 });
  await until(() => !!said(typed));
  assert_((said(typed).data.choices as { name: string }[]).some((c) => c.name.includes(".52")), JSON.stringify(said(typed).data));
  await t.save({ commands: { role: t.ro("Team") } });
  t.clock.at = new Date(t.clock.at.getTime() + 10_000);
  const no = t.d.command("stats", [], { user: t.u("Mira") });
  await until(() => !!said(no));
  assert_(String(said(no).data.content).includes("réservée"), String(said(no).data.content));
  await t.save({ commands: { on: false } });
  assertEquals(t.d.commands, []);
  t.app.close();
});

Deno.test("commands: Discord accepts every name in every language", () => {
  const all = clean({ commands: { on: true, list: ["rotation", "stats", "weapon", "map", "session", "scrim", "replays", "splats"] } });
  for (const l of LOCALES) {
    const list = definitions(all, l) as { name: string; name_localizations: Raw; description: string; description_localizations: Raw; options: { name_localizations: Raw; description: string; choices?: { name: string }[] }[] }[];
    for (const c of list) {
      assertEquals(Object.keys(c.name_localizations).length, 13, `${l} ${c.name}`);
      assert_(c.description.length > 0 && c.description.length <= 100, `${l} ${c.name}`);
      for (const o of c.options) assert_(Object.keys(o.name_localizations).length === 13 && o.description.length > 0 && (o.choices ?? []).every((x) => x.name.length > 0), `${l} ${c.name}`);
      // One name twice in the same language would be refused.
      for (const k of Object.keys(c.name_localizations)) assertEquals(new Set(list.map((x) => x.name_localizations[k])).size, list.length, k);
    }
    assert_(JSON.stringify(list).length < 60_000, l);
  }
});

Deno.test("the player's own messages: sent, changed in place, on time, not days late", async () => {
  const t = await setup({}), later = new Date(t.clock.at.getTime() + HOUR), one = { id: "hello1", name: "Info", channel: t.ch("news"), body: `<@&${t.ro("Team")}> ce soir`, embed: { title: "Tournoi", text: "20 h", color: "#ff0000" } };
  await t.save({ messages: { list: [one] } });
  assertEquals(await t.bot.message(t.d.server, "hello1", "send"), "ok");
  const [m] = t.at("news");
  assertEquals([m.content, m.allowed_mentions.roles, (m.embeds[0] as Raw).color], [one.body, [t.ro("Team")], 0xFF0000]);
  // The page's copy does not know which message it is: the bot does.
  await t.save({ messages: { list: [{ ...one, body: "changé" }] } });
  await t.bot.message(t.d.server, "hello1", "send");
  assertEquals([t.at("news").length, m.content], [1, "changé"]);
  await t.save({ messages: { list: [{ ...one, at: later.toISOString(), every: "week" }] } });
  await t.pass(30 * MIN);
  assertEquals(t.at("news").length, 1);
  await t.pass(31 * MIN);
  assertEquals(t.at("news").length, 2);
  const next = t.bot.settings(t.d.server).messages.list[0].at!;
  assertEquals(new Date(next).getHours(), later.getHours());
  assert_(Math.abs(Date.parse(next) - later.getTime() - 7 * DAY) <= HOUR, next);
  t.clock.at = new Date(Date.parse(next) + 2 * DAY);
  await t.pass(0);
  assertEquals([t.at("news").length, t.state().log.at(-1)!.why], [2, "late"]);
  assertEquals(await t.bot.message(t.d.server, "hello1", "delete"), "ok");
  assertEquals(t.at("news").length, 1);
  t.app.close();
});

Deno.test("the exploits of one match come together, each part as chosen", async () => {
  const t = await setup({}), acc = t.app.accountId!;
  await t.save({ feats: { on: true, channel: t.ch("results"), tier: "o", streak: 5 } });
  t.bot.onFeats(acc, { streak: 6, from: 4 });
  t.bot.onFeats(acc, { records: [{ what: "Éliminations", value: "21", old: "19" }], done: [{ name: "Or", desc: "…", tier: "o" }, { name: "Bronze", desc: "…", tier: "b" }] });
  await t.bot.flush();
  const [m] = t.at("results");
  assertEquals([t.at("results").length, card(m).description.split("\n").length], [1, 3]);
  assert_(!card(m).description.includes("Bronze"), card(m).description);
  t.bot.onFeats(acc, { streak: 8, from: 7 });
  await t.bot.flush();
  assertEquals(t.at("results").length, 1, "between two steps of five: nothing");
  t.app.close();
});

Deno.test("the page: the token goes in and never comes out; nothing for the phone; examples with the real figures", async () => {
  const t = await setup({ recap: { on: true } }), token = t.d.token;
  const page = await call(t.app, "GET", "");
  assertEquals([page.d.state, page.d.linked, page.d.server.name, page.d.server.channels.length, page.d.server.missing], ["on", true, "Splat Team", 6, []]);
  assert_(!JSON.stringify(page.d).includes(token), "no token");
  assertEquals(page.d.invite, inviteUrl(t.d.app));
  assert_(LOCAL_META.includes(BOT_META), "the token is not in a backup");
  for (const [m, p] of [["GET", ""], ["GET", "/live"], ["POST", "/connect"]]) assertEquals((await call(t.app, m, p, m === "POST" ? {} : undefined, true)).status, 403, p);
  for (const part of ["recap", "live", "rotations", "feats", "week", "results", "scrims", "avail", "commands", "welcome"]) {
    const { message } = (await call(t.app, "POST", "/preview", { server: t.d.server, part, vs: "Kraken" })).d;
    assert_(message && (message.content || message.embeds.length), part);
    assert_(!JSON.stringify(message).includes("attachment://") && !/undefined|NaN|\{\w+\}/.test(JSON.stringify(message)), `${part} ${JSON.stringify(message)}`);
  }
  assertEquals(t.d.messages.size, 0, "a preview sends nothing");
  assertEquals((await call(t.app, "POST", "/test", { server: t.d.server, part: "recap" })).d.code, "no_channel");
  assertEquals((await call(t.app, "POST", "/connect", { token: "abc" })).d.code, "token_shape");
  assertEquals((await call(t.app, "POST", "/connect", { token: `${token.slice(0, -3)}xyz` })).d.code, "token_token");
  assertEquals((await call(t.app, "GET", "")).d.state, "on", "a wrong token does not take the good one's place");
  assertEquals((await call(t.app, "POST", "/server", { server: "123456", settings: {} })).status, 404);
  assertEquals((await call(t.app, "POST", "", { on: false })).d.on, false);
  await t.bot.flush();
  assertEquals(t.bot.state, "off");
  assertEquals((await call(t.app, "POST", "/forget", {})).d.linked, false);
  assertEquals([t.app.repo.getMeta(BOT_META), t.app.repo.metaByPrefix("botState:").size], [null, 0]);
  t.app.close();
});

Deno.test("SPLATS asks Discord itself to let it see who comes in; refused, everything else still works", async () => {
  const t = await setup({});
  assertEquals([t.bot.members, t.d.flags], [true, 1 << 15]);
  t.d.flags = 0;
  t.d.editable = false;
  await t.bot.apply();
  assertEquals([t.bot.members, t.bot.state], [false, "on"]);
  t.app.close();
});

Deno.test("what may be written where is worked out as Discord does", () => {
  const p = { id: "1", mine: ["9"], roles: [{ id: "1", permissions: String(1 << 10 | 1 << 11) }, { id: "9", permissions: "0" }] } as unknown as Place, ch = (o: unknown[]) => ({ permission_overwrites: o }) as never, view = 1n << 10n, send = 1n << 11n;
  assertEquals(channelBits(p, ch([]), "7") & (view | send), view | send);
  assertEquals(channelBits(p, ch([{ id: "1", type: 0, allow: "0", deny: String(view) }]), "7") & view, 0n);
  assertEquals(channelBits(p, ch([{ id: "1", type: 0, allow: "0", deny: String(view) }, { id: "9", type: 0, allow: String(view), deny: "0" }]), "7") & view, view);
  assertEquals(channelBits(p, ch([{ id: "9", type: 0, allow: String(send), deny: "0" }, { id: "7", type: 1, allow: "0", deny: String(send) }]), "7") & send, 0n);
});

Deno.test("settings from the page: odd values become ordinary ones", () => {
  const s = clean({ recap: { on: "yes", channel: "general", min: 99 }, rotations: { modes: ["x", "nope"], alerts: ["x:zones", "x:turf", 3] }, scrims: { remind: [60, "15", -2, 60, 99999] }, welcome: { text: "x".repeat(5000) }, commands: { list: ["stats", "rm"] }, messages: { list: [{ embed: { image: "http://x", color: "red" } }, null] } });
  assertEquals([s.recap.on, s.recap.channel, s.recap.min, s.rotations.modes, s.rotations.alerts, s.scrims.remind, s.welcome.text.length, s.commands.list], [false, "", 20, ["x"], ["x:zones"], [2880, 60, 15, 5].slice(0, 3), 1000, ["stats"]]);
  assertEquals([s.messages.list.length, s.messages.list[0].embed!.image, s.messages.list[0].embed!.color], [2, "", "#D6F53D"]);
  assertEquals(["🛡️", "4️⃣", "🇫🇷", "splat:123456789", "<a:splat:123456789>", "a", "12", "<script>", "🛡️ x"].map(emoji), ["🛡️", "4️⃣", "🇫🇷", "splat:123456789", "splat:123456789", "", "", "", ""]);
});

Deno.test("while a name is typed: accents and capitals do not matter, what is played most comes first", async () => {
  const t = await setup({}), c = t.bot.example(t.d.server, t.bot.settings(t.d.server))!, all = suggest(c, "weapon", "");
  assert_(all.length > 3 && all.length <= 25, String(all.length));
  assertEquals(suggest(c, "weapon", all[0].name.toUpperCase())[0].value, all[0].value);
  assertEquals(suggest(c, "map", "zzzz"), []);
  t.app.close();
});

Deno.test("without a token there is no bot, and nothing is asked of Discord", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), d = new FakeDiscord(), bot = new Bot(app, { send: d.send });
  app.repo.deleteMeta(BOT_META);
  await bot.apply();
  bot.onMatches(app.accountId!);
  await bot.tick();
  assertEquals([bot.state, d.calls.length, bot.recaps(), bot.invite()], ["none", 0, false, null]);
  app.close();
});
