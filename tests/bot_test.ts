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
import { due, nextDue } from "../app/bot/polls.ts";
import { LOCAL_META } from "../app/backup/backup.ts";
import type { NormalizedMatch } from "../app/types.ts";

// 1.9.3: the Discord bot, on a pretend Discord, with a clock set by hand.
import { daysFor, hourOf, whenOf } from "../app/bot/rosters.ts";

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
  await t.bot.maps();
  // In the middle of a rotation, whatever the time of the test: nothing changes by itself.
  t.clock.at = new Date(Date.parse(t.app.schedules.all(t.clock.at)[0].start) + 30 * MIN);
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
  await t.save({ profile: "team", scrims: { on: true, channel: t.ch("scrims"), remind: [60] }, results: { on: true, channel: t.ch("results") }, polls: { list: [{ id: "aaaa", kind: "week", channel: t.ch("scrims"), on: true, every: "day", hour: 3, slots: evenings() }] }, commands: { on: true } });
  const at = new Date(t.clock.at.getTime() + 2 * DAY);
  await t.bot.scrim(t.d.server, { at: at.toISOString(), vs: "Kraken" });
  const [m] = t.at("scrims");
  t.d.react(t.u("Kaito"), m.id, "✅");
  await t.bot.flush();
  assert_(names().includes("scrim") && names().includes("replays"), names().join());
  await t.save({ profile: "solo" });
  assertEquals(names(), ["rotation", "stats", "weapon", "map", "session"]);
  assertEquals([await t.bot.poll(t.d.server, "aaaa", "send"), await t.bot.scrim(t.d.server, { at: at.toISOString() })], ["solo", "solo"]);
  t.clock.at = new Date(at.getTime() - 50 * MIN);
  await t.pass(0);
  play(t, { mode: "private" }), await t.pass(8 * MIN), play(t, { mode: "private" });
  await t.pass(40 * MIN);
  assertEquals([t.at("scrims").length, t.at("results").length], [1, 0], "no reminder, no question, no result");
  const page = (await call(t.app, "GET", "")).d.server;
  assertEquals([page.settings.profile, page.settings.results.on, page.settings.polls.list[0].on, page.settings.commands.list.includes("scrim")], ["solo", true, true, true], "kept as they were");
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

const evenings = (hour = 21) => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, hour }));
const asked = (m: FakeMessage) => m.poll as unknown as { question: { text: string }; answers: { poll_media: { text: string; emoji?: { name: string } } }[]; allow_multiselect: boolean; duration: number };

Deno.test("the week's poll: Discord's own, on its day; the votes are read, the best evening told once and kept up to date", async () => {
  const sunday = new Date(2026, 11, 20, 18, 0), t = await setup({}, { now: sunday });
  await t.save({ polls: { list: [{ id: "week1", kind: "week", channel: t.ch("scrims"), role: t.ro("Team"), on: true, every: "week", day: 0, hour: 19, need: 3, slots: evenings() }] } });
  await t.pass(0);
  assertEquals(t.at("scrims").length, 0, "not before its hour");
  assertEquals((await call(t.app, "GET", "")).d.server.plans.week1.next, new Date(2026, 11, 20, 19).toISOString());
  await t.pass(HOUR + MIN);
  await t.pass(MIN);
  const [m] = t.at("scrims"), q = asked(m);
  assertEquals([t.at("scrims").length, q.question.text, q.allow_multiselect, m.allowed_mentions.roles], [1, "Qui est dispo la semaine du 21 décembre ?", true, [t.ro("Team")]]);
  assertEquals([q.answers.length, q.answers[3].poll_media.text.replace(/\s/g, " "), q.answers[7].poll_media], [8, "jeudi 24, 21 h", { text: "Pas dispo", emoji: { name: "🚫" } }]);
  assertEquals(q.duration, 170, "open until the last evening proposed");
  for (const n of ["Kaito", "Mira"]) t.d.vote(t.u(n), m.id, 4);
  t.d.vote(t.u("Nox"), m.id, 2);
  t.d.vote(t.u("Pip"), m.id, 8);
  await t.bot.flush();
  assertEquals(t.at("scrims").length, 1, "two are not enough");
  t.d.vote(t.u("Yuzu"), m.id, 4);
  await t.bot.flush();
  const word = t.at("scrims")[1];
  assert_(/^Meilleur créneau : jeudi 24, 21/.test(card(word).title), card(word).title);
  assertEquals([word.reply, word.allowed_mentions.users], [m.id, []], "an answer to the poll, which calls nobody");
  const p = (await call(t.app, "GET", "")).d.server.polls[0];
  assertEquals([p.best, p.voters, p.answers[3].who.map((x: { name: string }) => x.name)], [[4], 5, ["Kaito", "Mira", "Yuzu"]]);
  // One changes their mind: the same message.
  t.d.vote(t.u("Yuzu"), m.id, 4, false);
  t.d.vote(t.u("Yuzu"), m.id, 2);
  t.d.vote(t.u("Kaito"), m.id, 2);
  await t.bot.flush();
  assert_(card(word).title.includes("mardi 22") && word.edits > 0, card(word).title);
  t.clock.at = new Date(2026, 11, 27, 19, 1);
  await t.pass(0);
  assertEquals([t.at("scrims").filter((x) => x.poll).length, t.state().polls.map((x) => x.closed)], [2, [false]], "the week after, another one: the first is over, and forgotten here");
  assertEquals(t.d.messages.get(m.id)!.poll!.over, true, "it stays on Discord, closed");
  assertEquals(t.state().people, {}, "with the names that only it had");
  t.app.close();
});

Deno.test("back after an absence: the votes given meanwhile, a poll that ended, one somebody deleted, one too late to be sent", async () => {
  const now = new Date(2026, 11, 21, 12, 0), t = await setup({}, { now }), send = async (id: string) => (await call(t.app, "POST", "/poll", { server: t.d.server, id })).d;
  await t.save({ polls: { list: [
    { id: "aaaa", kind: "week", channel: t.ch("scrims"), need: 2, slots: evenings() }, { id: "bbbb", kind: "week", channel: t.ch("news"), need: 4, slots: [{ day: 1, hour: 21 }] },
    { id: "cccc", kind: "own", channel: t.ch("general"), question: "Quelle map ?", answers: [{ text: "A", emoji: "🅰️" }, { text: "B" }], multi: false, hours: 48 }, { id: "dddd", kind: "own", channel: t.ch("captain"), question: "?", answers: [{ text: "A" }, { text: "B" }], on: true, every: "day", hour: 20 },
  ] } });
  for (const id of ["aaaa", "bbbb", "cccc"]) await send(id);
  const [a] = t.at("scrims"), [b] = t.at("news"), [c] = t.at("general");
  assertEquals([asked(a).answers.length, asked(c).allow_multiselect, asked(c).duration], [8, false, 48]);
  t.bot.stop();
  t.d.vote(t.u("Kaito"), a.id, 5, true, true);
  t.d.vote(t.u("Mira"), a.id, 5, true, true);
  t.d.vote(t.u("Pip"), b.id, 1, true, true);
  t.d.messages.delete(c.id);
  t.clock.at = new Date(2026, 11, 23, 9, 0);
  await t.bot.apply();
  await t.bot.flush();
  assert_(card(t.at("scrims")[1]).title.includes("vendredi 25"), "read again as soon as it is back");
  assertEquals(card(t.at("news")[1]).title, "Pas de créneau à 4 joueurs cette fois");
  assertEquals(t.state().polls.map((x) => x.closed), [false, true, true]);
  assertEquals([t.at("general").length, t.at("captain").length, t.state().log.filter((l) => l.what === "poll" && l.why === "late").length], [0, 0, 1], "yesterday evening's is not sent in the morning");
  assertEquals((await call(t.app, "POST", "/poll", { server: t.d.server, id: t.state().polls[0].id, what: "close" })).status, 200);
  assertEquals([(a.poll as { over: boolean }).over, t.state().polls[0].closed], [true, true]);
  t.app.close();
});

Deno.test("only the week in progress is remembered: a poll whose week is over is forgotten, votes and names", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 20, 20, 0) }), { server } = t.d;
  await t.save({ polls: { list: [{ id: "week1", kind: "week", channel: t.ch("scrims"), slots: evenings() }, { id: "own123", kind: "own", channel: t.ch("general"), question: "Map ?", answers: [{ text: "a" }, { text: "b" }], hours: 24 }] } });
  await t.bot.poll(server, "week1", "send");
  await t.bot.poll(server, "own123", "send");
  t.d.vote(t.u("Kaito"), t.at("scrims")[0].id, 1);
  t.d.vote(t.u("Mira"), t.at("general")[0].id, 1);
  await t.bot.flush();
  t.clock.at = new Date(2026, 11, 27, 23, 30);
  await t.pass(0);
  assertEquals(t.state().polls.map((p) => [p.plan, p.closed]), [["week1", true], ["own123", true]], "Sunday night: still this week's");
  t.clock.at = new Date(2026, 11, 28, 0, 5);
  await t.pass(0);
  assertEquals([t.state().polls.map((p) => p.plan), Object.keys(t.state().people)], [["own123"], [t.u("Mira")]]);
  t.clock.at = new Date(2026, 11, 28, 21, 0);
  await t.pass(0);
  assertEquals([t.state().polls, t.state().people], [[], {}], "a question of the player's: a week after its end");
  t.app.close();
});

Deno.test("those who have not voted are called once, a while before the end; the role only", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 21, 12, 0) });
  t.d.flags = 1 << 15;
  await t.bot.apply();
  await t.bot.flush();
  for (const n of ["Kaito", "Mira", "Yuzu"]) t.d.members.find((m) => m.user.global_name === n)!.roles = [t.ro("Team")];
  await t.save({ polls: { list: [{ id: "aaaa", kind: "own", channel: t.ch("scrims"), role: t.ro("Team"), question: "Quelle map ?", answers: [{ text: "A" }, { text: "B" }], hours: 24, nudge: 6 }] } });
  await call(t.app, "POST", "/poll", { server: t.d.server, id: "aaaa" });
  const [m] = t.at("scrims");
  t.d.vote(t.u("Kaito"), m.id, 1);
  await t.pass(17 * HOUR);
  assertEquals(t.at("scrims").length, 1);
  await t.pass(HOUR + MIN);
  await t.pass(HOUR);
  const l = t.at("scrims").slice(1);
  assertEquals([l.length, l[0].allowed_mentions.users.toSorted(), l[0].reply], [1, [t.u("Mira"), t.u("Yuzu")].toSorted(), m.id]);
  t.app.close();
});

Deno.test("a poll that cannot be: said on the page; words refused beside a poll come just after it", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 21, 12, 0) }), send = (id: string) => call(t.app, "POST", "/poll", { server: t.d.server, id });
  await t.save({ polls: { list: [
    { id: "aaaa", kind: "own", channel: t.ch("scrims"), question: "Seul ?", answers: [{ text: "A" }] }, { id: "bbbb", kind: "week", slots: evenings() }, { id: "cccc", kind: "week", channel: t.ch("scrims"), role: t.ro("Team"), slots: evenings() },
  ] } });
  assertEquals([(await send("aaaa")).d.code, (await send("bbbb")).d.code, (await send("zzzz")).d.code], ["empty", "no_channel", "not_found"]);
  let first = true;
  t.d.trip = (method, path) => (method === "POST" && /messages$/.test(path) && first ? (first = false, { status: 400, data: { code: 50035, message: "Invalid Form Body" } }) : null);
  assertEquals((await send("cccc")).status, 200);
  const [m, after] = t.at("scrims");
  assertEquals([!!m.poll, m.content, after.allowed_mentions.roles, after.reply], [true, "", [t.ro("Team")], m.id]);
  t.app.close();
});

Deno.test("once, every day, every other week, every month: when a poll leaves", () => {
  const plan = (x: Raw) => clean({ polls: { list: [{ kind: "own", ...x }] } }).polls.list[0], at = (...x: [number, number, number, number?]) => new Date(x[0], x[1] - 1, x[2], x[3] ?? 0), now = at(2026, 12, 24, 14);
  assertEquals(due(plan({ every: "day", hour: 20 }), now, null), at(2026, 12, 23, 20));
  assertEquals(nextDue(plan({ every: "day", hour: 20 }), now, null, now.toISOString()), at(2026, 12, 24, 20));
  assertEquals(due(plan({ every: "month", date: 3, hour: 18 }), at(2027, 1, 2, 12), null), at(2026, 12, 3, 18));
  assertEquals(nextDue(plan({ every: "month", date: 3, hour: 18 }), now, null, now.toISOString()), at(2027, 1, 3, 18));
  const two = plan({ every: "two", day: 0, hour: 19 }), sent = at(2026, 12, 20, 19).toISOString();
  assertEquals([due(two, at(2026, 12, 27, 20), sent), due(two, at(2027, 1, 3, 20), sent)], [null, at(2027, 1, 3, 19)]);
  assertEquals(nextDue(two, now, sent, sent), at(2027, 1, 3, 19));
  const once = plan({ every: "once", at: at(2026, 12, 26, 18).toISOString() });
  assertEquals([due(once, now, null), nextDue(once, now, null, now.toISOString()), nextDue(once, at(2026, 12, 27), null, now.toISOString())], [null, at(2026, 12, 26, 18), null]);
});

/** Two teams in the server: Alpha (Team, in scrims), Beta (Support, in captain), and the same captains' role for both (Slayer). */
const twoTeams = (t: T, more: Raw[] = [{}, {}]) => ({ rosters: { list: [{ id: "alpha1", name: "Alpha", role: t.ro("Team"), channel: t.ch("scrims"), captain: t.ro("Slayer"), ...more[0] }, { id: "beta22", name: "Beta", role: t.ro("Support"), channel: t.ch("captain"), captain: t.ro("Slayer"), ...more[1] }] } });
const roles = (t: T, name: string, ...l: string[]) => t.d.members.find((m) => m.user.global_name === name)!.roles = l.map(t.ro);

Deno.test("several rosters: each has its scrims, its poll and its captains", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 20, 18, 0) }), { server } = t.d;
  await t.save({ ...twoTeams(t), scrims: { on: true, remind: [60], short: true } });
  const day = new Date(2026, 11, 22, 21).toISOString();
  assertEquals(await t.bot.scrim(server, { at: day, vs: "Kraken", roster: "beta22", weekly: true }), "ok");
  assertEquals([t.at("scrims").length, t.at("captain").length, t.at("captain")[0].allowed_mentions.roles], [0, 1, [t.ro("Support")]]);
  assertEquals((t.at("captain")[0].embeds[0] as { author?: { name: string } }).author?.name, "Beta");
  // Missing players the day before: Beta's role, in Beta's channel.
  t.clock.at = new Date(2026, 11, 22, 12);
  await t.pass(0);
  assertEquals([t.at("scrims").length, t.at("captain").at(-1)!.allowed_mentions.roles], [0, [t.ro("Support")]]);
  // Over, unseen by SPLATS: the next week's is Beta's too.
  t.clock.at = new Date(2026, 11, 23, 12);
  await t.pass(0);
  await t.pass(HOUR);
  assertEquals(t.state().scrims.map((s) => [s.roster, s.channel === t.ch("captain"), s.status]), [["beta22", true, "done"], ["beta22", true, "planned"]]);

  // One poll for both: each its own, with its own votes; the next one only ends its own.
  await t.save({ polls: { list: [{ id: "week1", kind: "week", rosters: ["alpha1", "beta22", "gone99"], need: 2, slots: evenings() }] } });
  assertEquals(await t.bot.poll(server, "week1", "send"), "ok");
  const [a] = t.at("scrims").filter((m) => m.poll), [b] = t.at("captain").filter((m) => m.poll);
  assertEquals([a.allowed_mentions.roles, b.allowed_mentions.roles, t.state().polls.map((p) => [p.roster, p.role])], [[t.ro("Team")], [t.ro("Support")], [["alpha1", t.ro("Team")], ["beta22", t.ro("Support")]]]);
  for (const n of ["Kaito", "Mira"]) t.d.vote(t.u(n), b.id, 3);
  await t.bot.flush();
  assertEquals([t.at("scrims").filter((m) => !m.poll).length, t.at("captain").at(-1)!.reply], [0, b.id], "the word goes where the votes are");
  assertEquals(await t.bot.poll(server, "week1", "send", "beta22"), "ok");
  assertEquals(t.state().polls.map((p) => [p.roster, p.closed]), [["alpha1", false], ["beta22", false]]);

  const { d } = await call(t.app, "GET", "");
  assertEquals([d.server.rosters, d.server.polls.map((p: { roster: string }) => p.roster)], [{ alpha1: { scrims: null, polls: null }, beta22: { scrims: null, polls: null } }, ["beta22", "alpha1"]]);
  // Its polls elsewhere than its scrims.
  await t.save({ rosters: { list: t.bot.settings(server).rosters.list.map((r) => ({ ...r, polls: r.id === "beta22" ? t.ch("general") : "" })) } });
  assertEquals([await t.bot.poll(server, "week1", "send"), t.at("general").length, t.state().polls.at(-1)!.channel === t.ch("general"), t.state().polls.filter((p) => !p.closed).length], ["ok", 1, true, 2]);
  // In solo, nothing of it runs, and nothing is lost.
  await t.save({ profile: "solo" });
  assertEquals([await t.bot.scrim(server, { at: day }), t.bot.settings(server).rosters.list.length], ["solo", 2]);
  t.app.close();
});

Deno.test("a new roster takes over what already goes to its channel", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 20, 18, 0) }), { server } = t.d;
  await t.save({ scrims: { on: true, channel: t.ch("scrims"), role: t.ro("Team") }, polls: { list: [{ id: "week1", kind: "week", channel: t.ch("scrims"), role: t.ro("Team"), slots: evenings() }] } });
  await t.bot.scrim(server, { at: new Date(2026, 11, 22, 21).toISOString() });
  await t.bot.poll(server, "week1", "send");
  await t.save(twoTeams(t));
  assertEquals([t.bot.settings(server).polls.list[0].rosters, t.state().scrims[0].roster, t.state().polls[0].roster], [["alpha1"], "alpha1", "alpha1"]);
  // Put back to a channel of its own: it stays so.
  await t.save({ polls: { list: t.bot.settings(server).polls.list.map((p) => ({ ...p, rosters: [] })) } });
  assertEquals(t.bot.settings(server).polls.list[0].rosters, []);
  t.app.close();
});

Deno.test("a captain plans, calls off, gives the score and starts a poll from Discord, for their own roster only", async () => {
  const t = await setup({}, { now: new Date(2026, 11, 20, 18, 0) }), said = (id: string) => t.d.answers.findLast((a) => a.id === id)!;
  const ask = async (name: string, o: Record<string, string | number> = {}, user = "Kaito") => {
    t.clock.at = new Date(t.clock.at.getTime() + 10_000);
    const n = t.d.answers.length, id = t.d.command(name, Object.entries(o).map(([name, value]) => ({ name, value: value as string })), { user: t.u(user) });
    await until(() => (said(id)?.type === 4 || t.d.answers.slice(n).some((a) => a.id === "@original")));
    await t.bot.flush();
    return String((said(id).type === 4 ? said(id) : t.d.answers.at(-1)!).data.content);
  };
  const typed = async (name: string, field: string, value = "", user = "Kaito") => {
    const id = t.d.command(name, [{ name: field, value, focused: true }], { type: 4, user: t.u(user) });
    await until(() => !!said(id));
    return said(id).data.choices as { name: string; value: string }[];
  };
  await t.save({ ...twoTeams(t, [{ captain: "" }, { captain: "" }]), scrims: { on: true } });
  assertEquals(t.d.commands, [], "no captains, no commands of theirs");
  await t.save(twoTeams(t));
  assertEquals(t.d.commands.map((c) => c.name), ["plan", "cancel", "score", "ask"], "even when the others are off");
  roles(t, "Kaito", "Slayer", "Support");
  roles(t, "Mira", "Team");
  roles(t, "Nox", "Slayer", "Support", "Team");
  assertEquals(await ask("plan", { day: "2026-12-22", hour: "21h" }, "Mira"), "Cette commande est pour les capitaines.");
  assertEquals([await typed("plan", "day", "mar", "Mira"), (await typed("plan", "day", "mar"))[0], (await typed("plan", "hour", "20h30"))[0].value, (await typed("plan", "roster")).map((x) => x.name)], [[], { name: "mardi 22 décembre", value: "2026-12-22" }, "20:30", ["Beta"]]);

  const r = await ask("plan", { day: "2026-12-22", hour: "20h30", team: "Kraken @everyone", format: "BO5" });
  assert_(r.startsWith(`C'est publié dans <#${t.ch("captain")}> : <t:`), r);
  const [s] = t.state().scrims;
  assertEquals([s.at, s.roster, s.format, s.by, t.at("captain").length], [new Date(2026, 11, 22, 20, 30).toISOString(), "beta22", "BO5", "Kaito", 1]);
  assertEquals([await ask("plan", { day: "2026-12-01", hour: "21h" }), await ask("plan", { day: "2026-12-22", hour: "midi" })].map((x) => x.startsWith("Je ne comprends pas")), [true, true]);
  assertEquals(await ask("plan", { day: "2026-12-22", hour: "21h" }, "Nox"), "Tu gères plusieurs rosters : précise lequel.");
  await ask("plan", { day: "mardi 22 décembre", hour: "21", roster: "alpha" }, "Nox");
  assertEquals([t.state().scrims.length, t.state().scrims[1].roster, t.at("scrims").length], [2, "alpha1", 1]);

  // Kaito cannot touch Alpha's.
  assertEquals([(await typed("cancel", "which")).map((x) => x.value), await ask("cancel", { which: t.state().scrims[1].id })], [[s.id], "Je ne trouve rien à ce nom."]);
  assertEquals([await ask("cancel", { which: s.id }), t.state().scrims.map((x) => x.status)], ["Le scrim est annulé.", ["cancelled", "planned"]]);

  await t.save({ polls: { list: [{ id: "week1", kind: "week", name: "Dispos", rosters: ["alpha1", "beta22"], slots: evenings() }, { id: "own123", kind: "own", name: "Ailleurs", channel: t.ch("general"), question: "?", answers: [{ text: "a" }, { text: "b" }] }] } });
  assertEquals((await typed("ask", "which")).map((x) => x.name), ["Dispos (Beta)"]);
  assertEquals([await ask("ask"), t.at("captain").filter((m) => m.poll).length, t.at("scrims").filter((m) => m.poll).length], [`Le sondage est parti dans <#${t.ch("captain")}>.`, 1, 0]);

  // Alpha played without the one who has SPLATS.
  t.clock.at = new Date(2026, 11, 22, 23, 30);
  assertEquals([(await typed("score", "which", "", "Nox")).length, await ask("score", { which: t.state().scrims[1].id, us: 3, them: 1 }, "Nox"), t.state().scrims[1].result], [1, "Score enregistré.", { a: 3, b: 1 }]);
  assert_(card(t.at("scrims")[0]).description.includes("Gagné 3 à 1"), card(t.at("scrims")[0]).description);
  t.app.close();
});

Deno.test("two scrims the same evening: the set goes to the roster whose team played it", async () => {
  const t = await setup({}), at = new Date(t.clock.at.getTime() + DAY), { repo } = t.app, acc = t.app.accountId!;
  const rows = repo.teamRows({ accountId: acc, modes: ["private"] }), last = repo.allMatches({ accountId: acc, modes: ["private"] }).at(-1)!.key, mine = rows.filter((p) => p.key === last && p.team === "mine" && !p.isSelf && p.uid).map((p) => ({ id: p.uid!, name: p.name, nameId: p.nameId, sub: false }));
  for (const x of repo.teams(acc)) repo.saveTeam(acc, x.id, { name: x.name, event: null, members: [] });
  const team = repo.saveTeam(acc, null, { name: "Beta", event: null, members: mine })!;
  await t.save({ ...twoTeams(t, [{}, { team }]), results: { on: true, channel: t.ch("results"), min: 2 } });
  // Alpha's is nearer in time.
  for (const [roster, min] of [["alpha1", 10], ["beta22", 40]] as const) await t.bot.scrim(t.d.server, { at: new Date(at.getTime() + min * MIN).toISOString(), roster });
  for (let i = 0; i < 3; i++) {
    t.clock.at = new Date(at.getTime() + (13 + i * 8) * MIN);
    play(t, { mode: "private", outcome: "win" });
  }
  await t.pass(HOUR);
  assertEquals(t.state().scrims.map((s) => [s.roster, s.status]), [["alpha1", "planned"], ["beta22", "done"]]);
  assertEquals((t.at("results")[0].embeds[0] as { author?: { name: string } }).author?.name, "Beta");
  t.app.close();
});

Deno.test("the hours and days a captain types", () => {
  assertEquals(["21h", "21:30", "9 pm", "21時", "21h30", " 7 ", "20 uhr", "25h", "soir", "12 am"].map(hourOf), [[21, 0], [21, 30], [21, 0], [21, 0], [21, 30], [7, 0], [20, 0], null, null, [0, 0]]);
  const c = { lang: "de-DE" as const, now: new Date(2026, 11, 30, 12) };
  assertEquals([daysFor(c, "")[0].name, daysFor(c, "samstag")[0].value, whenOf(c, "2027-01-02", "20:30")?.toISOString(), whenOf(c, "gestern", "20")], ["Mittwoch, 30. Dezember", "2027-01-02", new Date(2027, 0, 2, 20, 30).toISOString(), null]);
});

Deno.test("commands: what is sent, what is answered, who may ask", async () => {
  const t = await setup({}), said = (id: string) => t.d.answers.findLast((a) => a.id === id)!;
  await t.save({ commands: { on: true } });
  assertEquals(t.d.commands.map((c) => c.name), ["rotation", "stats", "weapon", "map", "session", "scrim", "poll", "replays"]);
  const puts = () => t.d.calls.filter((c) => c.startsWith("PUT /applications")).length, before = puts();
  await t.save({ commands: { hidden: true } });
  assertEquals(puts(), before, "nothing changed for Discord");
  for (const [name, o] of [["rotation", []], ["stats", [{ name: "mode", value: "x" }]], ["weapon", [{ name: "weapon", value: t.app.repo.weaponCounts(t.app.accountId!)[0].weaponId }]], ["map", [{ name: "map", value: t.app.repo.allMatches({ accountId: t.app.accountId! })[0].stageId }]], ["session", []], ["scrim", []], ["poll", []], ["replays", []]] as [string, { name: string; value: string }[]][]) {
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
  const all = clean({ commands: { on: true, list: ["rotation", "stats", "weapon", "map", "session", "scrim", "poll", "replays", "splats"] }, rosters: { list: ["1", "2"].map((n) => ({ name: n, captain: `40000000000000000${n}` })) } });
  for (const l of LOCALES) {
    const list = definitions(all, l) as { name: string; name_localizations: Raw; description: string; description_localizations: Raw; options: { name_localizations: Raw; description: string; choices?: { name: string }[] }[] }[];
    for (const c of list) {
      assertEquals(Object.keys(c.name_localizations).length, 13, `${l} ${c.name}`);
      assert_(c.description.length > 0 && c.description.length <= 100, `${l} ${c.name}`);
      for (const o of c.options) assert_(Object.keys(o.name_localizations).length === 13 && o.description.length > 0 && (o.choices ?? []).every((x) => x.name.length > 0), `${l} ${c.name}`);
      // One name twice in the same language would be refused.
      for (const k of Object.keys(c.name_localizations)) {
        assertEquals(new Set(list.map((x) => x.name_localizations[k])).size, list.length, k);
        assert_(!list.some((x) => x.name !== c.name && x.name === c.name_localizations[k]), `${k}: ${c.name} is called like another`);
        assertEquals(new Set(c.options.map((o) => o.name_localizations[k])).size, c.options.length, `${k} ${c.name}`);
      }
    }
    assertEquals(list.length, 13);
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
  for (const part of ["recap", "live", "rotations", "feats", "week", "results", "scrims", "polls", "commands", "welcome"]) {
    const { message } = (await call(t.app, "POST", "/preview", { server: t.d.server, part, vs: "Kraken", ...(part === "polls" ? { id: "aaaa", settings: { polls: { list: [{ id: "aaaa", kind: "week", slots: evenings() }] } } } : {}) })).d;
    assert_(message && (message.content || message.embeds.length || message.poll?.answers.length > 1), part);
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
