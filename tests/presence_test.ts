// The Discord status (1.9.1): what the friends see, what the launcher is given, and what it says back.
import { join } from "node:path";
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { activity, cleanPresence, Presence, PRESENCE_DEFAULT, readLink, shown } from "../app/share/presence.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { LOCALES } from "../app/lang.ts";
import type { MatchRow } from "../app/types.ts";
import type { Session } from "../app/analyze/sessions.ts";

const ON = { ...PRESENCE_DEFAULT, on: true };
const S = { id: "s", start: "2026-12-23T13:00:00Z", end: "2026-12-23T14:00:00Z", keys: ["a", "b"], wins: 5, losses: 3, streak: 2, xp: { zones: 24.4 }, anarchyPoints: null, minutes: 60, current: true } as Session;
const M = (o: Partial<MatchRow> = {}) => ({ key: "b", mode: "x", rule: "zones", set: { wins: 2, losses: 1, maxWins: 3, maxLosses: 3, placement: false }, ...o }) as MatchRow;

Deno.test("the match under the name: the mode, the set, the power won since the start", () => {
  assertEquals(shown(ON, S, M(), "fr-FR"), { details: "Match X · Défense de zone", state: "Set : 2 à 1 · +24 XP", since: S.start, button: false });
  // The set is over, or there is none: the session.
  assertEquals(shown(ON, S, M({ set: { wins: 3, losses: 1, maxWins: 3, maxLosses: 3, placement: false } }), "fr-FR")?.state, "Session : 5 sur 8 · +24 XP");
  assertEquals(shown(ON, { ...S, xp: {} }, M({ mode: "turf", rule: "turf", set: null }), "en-US"), { details: "Turf War", state: "Session: 5 of 8", since: S.start, button: false });
  assertEquals(shown({ ...ON, set: false }, { ...S, xp: { zones: -12 } }, M(), "fr-FR")?.state, "−12 XP");
  assertEquals(shown({ ...ON, mode: false, set: false, xp: false }, S, M(), "fr-FR"), { details: "En pleine session", state: null, since: S.start, button: false });
});

Deno.test("nothing: turned off, not playing, or a scrim", () => {
  assertEquals(shown(PRESENCE_DEFAULT, S, M(), "fr-FR"), null);
  assertEquals(shown(ON, { ...S, current: false }, M(), "fr-FR"), null);
  assertEquals(shown(ON, null, null, "fr-FR"), null);
  assertEquals(shown(ON, S, M({ mode: "private" }), "fr-FR"), null);
  assert(shown({ ...ON, quietPrivate: false }, S, M({ mode: "private" }), "fr-FR"));
});

Deno.test("Discord's limits, in every language", () => {
  for (const lang of LOCALES) {
    for (const mode of ["x", "anarchy_series", "anarchy_open", "turf", "challenge", "fest"] as const) {
      const a = activity(shown({ ...ON, button: true }, S, M({ mode }), lang)!, lang) as { details: string; state: string; buttons: { label: string; url: string }[]; assets: { large_image: string }; timestamps: { start: number } };
      for (const s of [a.details, a.state]) assert(s.length >= 2 && s.length <= 128 && !/undefined|\{/.test(s), `${lang}: ${s}`);
      assert(new TextEncoder().encode(a.buttons[0].label).length <= 32, `${lang}: ${a.buttons[0].label}`);
      assertEquals(a.timestamps.start, Date.parse(S.start));
      assert(a.assets.large_image.endsWith("/app/ui/brand/discord.png"));
    }
  }
  // For an app that refuses the rest: only the words and the time.
  assertEquals(Object.keys(activity(shown(ON, S, M(), "fr-FR")!, "fr-FR", true)).sort(), ["details", "state", "timestamps", "type"]);
});

Deno.test("the launcher's file: written once, renewed after an error in its plainest form, taken away", async () => {
  const run = await Deno.makeTempDir(), file = join(run, "discord.json"), p = new Presence(run, "123"), x = shown(ON, S, M(), "fr-FR"), read = () => Deno.readTextFile(file).catch(() => null);
  try {
    await p.show(x, true, "fr-FR");
    const [app, json] = (await read())!.split("\n");
    assertEquals(app, "123");
    const sent = JSON.parse(json.replace("%PID%", "7"));
    assertEquals([sent.cmd, sent.args.pid, sent.args.activity.details, sent.nonce], ["SET_ACTIVITY", 7, "Match X · Défense de zone", "1"]);
    await p.show(x, true, "fr-FR");
    assertEquals((await read())!.split("\n")[1], json); // the same: not sent again
    await Deno.writeTextFile(join(run, "discord"), "error\tbad \\\"assets\\\"");
    assertEquals(await p.link(), { state: "error", name: null, avatar: null, error: 'bad "assets"' });
    await p.show(x, true, "fr-FR");
    assert(!(await read())!.includes("assets"));
    // Not playing any more: still linked, nothing shown.
    await p.show(null, true, "fr-FR");
    assert((await read())!.includes('"activity":null'));
    await p.show(null, false, "fr-FR");
    assertEquals(await read(), null);
    // Without a number at Discord, nothing at all.
    const none = new Presence(run, null);
    await none.show(x, true, "fr-FR");
    assertEquals([none.available(), await read()], [false, null]);
  } finally {
    await Deno.remove(run, { recursive: true });
  }
});

Deno.test("what the launcher says back", () => {
  assertEquals(readLink("ok\t42\tabc\tT\\u00e9st \\\"x\\\""), { state: "ok", name: 'Tést "x"', avatar: "https://cdn.discordapp.com/avatars/42/abc.png?size=128", error: null });
  assertEquals(readLink("ok\t42\t../evil\tBob").avatar, null);
  assertEquals([readLink("closed\n").state, readLink("").state, readLink(null).state], ["closed", "waiting", "waiting"]);
});

Deno.test("its settings and its page: never from a phone", async () => {
  assertEquals(cleanPresence({ on: true, xp: "no", odd: true }), ON);
  const dir = await Deno.makeTempDir(), app = await createApp({ demo: true, dataDir: dir, startTimers: false });
  try {
    await app.sync!.syncNow();
    const get = async (path: string, o = {}) => await handle(new Request(`http://127.0.0.1:1${path}`, { headers: { host: "127.0.0.1:1" } }), app, 1, o);
    const r = await (await get("/api/presence")).json();
    assertEquals([r.available, r.link.state], [true, "waiting"]);
    assert(r.shows.details && r.shows.since);
    assertEquals([(await get("/api/presence", { readOnly: true })).status, (await get("/api/micro", { readOnly: true })).status], [403, 403]);
    // The program's own stream: only for something that is not a page of another site.
    assertEquals((await get("/api/micro/live")).status, 403);
    await app.saveSettings({ presence: { ...ON } });
    assert((await Deno.readTextFile(join(app.paths.run, "discord.json"))).startsWith("demo\n"));
    await app.saveSettings({ presence: { ...ON, on: false } });
    assertEquals(await Deno.readTextFile(join(app.paths.run, "discord.json")).catch(() => null), null);
  } finally {
    app.close();
    await Deno.remove(dir, { recursive: true });
  }
});
