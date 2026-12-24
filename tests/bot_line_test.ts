import { assert_, assertEquals } from "./_assert.ts";
import { until } from "./_fake_obs.ts";
import { serveDiscord } from "./_fake_discord.ts";
import { Gateway, INTENTS, type LineState } from "../app/bot/gateway.ts";
import { BotError, Rest, shape } from "../app/bot/rest.ts";
import { DEMO_TOKEN } from "../app/demo/discord.ts";
import { goodToken } from "../app/bot/settings.ts";

// 1.9.3: the two ways to Discord, against a small Discord with real addresses.
const quiet = { info: () => {}, warn: () => {} };
const line = (s: ReturnType<typeof serveDiscord>, o: { token?: string; intents?: number } = {}) => {
  const states: LineState[] = [], events: string[] = [];
  const g = new Gateway({ token: o.token ?? DEMO_TOKEN, intents: o.intents ?? INTENTS.guilds | INTENTS.reactions, url: s.gateway, retryMs: 5, log: quiet, onState: (x) => states.push(x), onEvent: (t) => events.push(t) });
  return { g, states, events };
};

Deno.test("the line: it says who it is, beats at Discord's pace, and hears what happens", async () => {
  const s = serveDiscord(undefined, { beat: 20 }), { g, states, events } = line(s);
  g.presence("Match X");
  g.start();
  await until(() => events.includes("GUILD_CREATE") && s.ops().filter((x) => x === 1).length >= 2);
  const who = s.heard.find((m) => m.op === 2)!.d as { token: string; intents: number; presence: { activities: { state: string }[] } };
  assertEquals([who.token, who.intents, who.presence.activities[0].state], [DEMO_TOKEN, 1025, "Match X"]);
  assertEquals(states, ["connecting", "on"]);
  s.d.react(s.d.members[0].user.id, String((s.d.handle("POST", `/channels/${s.d.channels[0].id}/messages`, { content: "x" }).data as { id: string }).id), "✅");
  await until(() => events.includes("MESSAGE_REACTION_ADD"));
  g.presence("Match X"); // the same: nothing is sent
  g.presence(null);
  await until(() => s.ops().includes(3));
  assertEquals(s.heard.filter((m) => m.op === 3).length, 1);
  g.stop();
  assertEquals(g.state, "off");
  await s.close();
});

Deno.test("a line that is cut goes on where it stopped; a session Discord forgot is begun again", async () => {
  const s = serveDiscord(), { g, states, events } = line(s);
  g.start();
  await until(() => events.includes("GUILD_CREATE"));
  s.drop();
  await until(() => events.includes("RESUMED"));
  assertEquals(s.heard.find((m) => m.op === 6)!.d, { token: DEMO_TOKEN, session_id: "s1", seq: 2 });
  assert_(!states.includes("unreachable"), "one cut is not told");
  s.tell(7); // "come back", as Discord asks when it restarts
  await until(() => events.filter((x) => x === "RESUMED").length === 2);
  s.forgetSession();
  s.drop();
  await until(() => s.ops().filter((x) => x === 2).length === 2);
  assertEquals(g.state, "on");
  g.stop();
  await s.close();
});

Deno.test("a line nobody answers on is dead even if nobody closed it", async () => {
  const s = serveDiscord(undefined, { beat: 15 }), { g, events } = line(s);
  const before = WebSocket.prototype.send;
  let deaf = false;
  WebSocket.prototype.send = function (x) {
    // Discord's "I heard you" gets lost.
    if (deaf && String(x).startsWith('{"op":11')) return;
    before.call(this, x);
  };
  try {
    g.start();
    await until(() => events.includes("READY"));
    deaf = true;
    await until(() => events.includes("RESUMED"));
  } finally {
    WebSocket.prototype.send = before;
    g.stop();
    await s.close();
  }
});

Deno.test("a refused token is not tried again; members may only be watched when Discord allows it", async () => {
  const s = serveDiscord(), bad = line(s, { token: "x" }), nosy = line(s, { intents: INTENTS.guilds | INTENTS.members });
  bad.g.start();
  nosy.g.start();
  await until(() => bad.g.state === "bad_token" && nosy.g.state === "members_off");
  await new Promise((ok) => setTimeout(ok, 40));
  assertEquals(s.ops().filter((x) => x === 2).length, 2);
  bad.g.stop();
  nosy.g.stop();
  await s.close();
});

Deno.test("requests: Discord's pace is kept, a pause it asks for is waited, one after another", async () => {
  const s = serveDiscord(), slept: number[] = [];
  let n = 0;
  s.d.trip = (_, path) => (path.endsWith("/messages") && ++n === 1 ? { status: 429, data: { retry_after: 0.4, global: false } } : path === "/users/@me" ? { status: 200, data: { id: "1" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset-after": "1.5" } } : null);
  const r = new Rest(DEMO_TOKEN, { base: s.api, sleep: (ms) => (slept.push(ms), Promise.resolve()) }), to = `/channels/${s.d.channels[0].id}/messages`;
  const [a, b] = await Promise.all([r.call<{ id: string }>("POST", to, { content: "1" }), r.call<{ id: string }>("POST", to, { content: "2" })]);
  assertEquals([...s.d.messages.values()].map((m) => m.content), ["1", "2"]);
  assert_(a.id !== b.id && slept[0] > 300 && slept[0] <= 450, String(slept));
  slept.length = 0;
  await r.call("GET", "/users/@me");
  await r.call("GET", "/applications/@me");
  assert_(slept.at(-1)! > 1200, "the bucket was empty: it waits before the next one");
  await s.close();
});

Deno.test("requests: a refused token stops everything, and is never in an error", async () => {
  const s = serveDiscord();
  let dead = 0;
  const r = new Rest("wrong-token-12345", { base: s.api, sleep: () => Promise.resolve(), onDead: () => dead++ }), errors: BotError[] = [];
  for (let i = 0; i < 3; i++) await r.call("GET", "/users/@me").catch((e) => errors.push(e));
  assertEquals([s.d.calls.length, dead, errors.map((e) => e.kind)], [1, 1, ["token", "token", "token"]]);
  assert_(!JSON.stringify(errors.map((e) => e.message)).includes("wrong-token"), "no token");
  const good = new Rest(DEMO_TOKEN, { base: s.api, sleep: () => Promise.resolve() });
  const kinds: string[] = [];
  s.d.trip = (_, p) => (p === "/a" ? { status: 403, data: { code: 50013, message: "Missing Permissions" } } : p === "/b" ? { status: 502, data: {} } : null);
  for (const p of ["/a", "/b", "/channels/999999999999/messages/1"]) await good.call("GET", p).catch((e) => kinds.push(e.kind));
  assertEquals(kinds, ["permission", "net", "gone"]);
  assertEquals(s.d.calls.filter((c) => c === "GET /b").length, 3);
  assertEquals(shape("/webhooks/123456789/secretToken/messages/@original"), "/webhooks/…/messages/@original");
  assertEquals(shape("/interactions/1/abc/callback?x=1"), "/interactions/…/callback");
  await s.close();
});

Deno.test("a picture goes with its message", async () => {
  const s = serveDiscord(), r = new Rest(DEMO_TOKEN, { base: s.api });
  await r.call("POST", `/channels/${s.d.channels[0].id}/messages`, { content: "", embeds: [{ title: "x" }] }, { files: [{ name: "w.png", bytes: new Uint8Array([1, 2]) }] });
  const m = [...s.d.messages.values()][0];
  assertEquals([m.files, m.embeds], [["w.png"], [{ title: "x" }]]);
  await s.close();
});

Deno.test("what looks like a bot's token", () => {
  assertEquals(goodToken(`  Bot ${DEMO_TOKEN} `), DEMO_TOKEN);
  assertEquals(goodToken(`"${DEMO_TOKEN}"`), DEMO_TOKEN);
  for (const x of ["", "1585338035724095551", "abc.def.ghi", "https://discord.com/api/webhooks/1/x", `${DEMO_TOKEN}\nx`]) assertEquals(goodToken(x), null, x);
});
