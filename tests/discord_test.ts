import { assertEquals } from "./_assert.ts";
import { cleanWebhook, dueRecaps, recapMessage } from "../app/share/discord.ts";
import type { Session } from "../app/analyze/sessions.ts";

const session = (over: Partial<Session> = {}): Session => ({
  id: "20261204T200000", start: "2026-12-04T20:00:00Z", end: "2026-12-04T21:30:00Z", keys: ["a", "b", "c"],
  wins: 8, losses: 4, streak: 2, xp: { zones: 24.5, tower: -12 }, anarchyPoints: null, minutes: 90, current: false, ...over,
});

Deno.test("only Discord webhook addresses are accepted", () => {
  assertEquals(cleanWebhook(" https://discord.com/api/webhooks/123/abc-DEF_9 "), "https://discord.com/api/webhooks/123/abc-DEF_9");
  assertEquals(cleanWebhook("https://ptb.discord.com/api/webhooks/1/x"), "https://ptb.discord.com/api/webhooks/1/x");
  assertEquals(cleanWebhook("https://evil.example/api/webhooks/1/x"), null);
  assertEquals(cleanWebhook("http://discord.com/api/webhooks/1/x"), null);
  assertEquals(cleanWebhook(""), "");
});

Deno.test("the recap names the result, the XP per rule and the most played map", () => {
  const msg = recapMessage(session(), { lang: "fr-FR", player: "Damien", hideName: false, topStage: "Marché Grefin", topWeapon: "Calibre 2000" });
  const e = msg.embeds[0];
  assertEquals(e.title.startsWith("Session du "), true);
  // The hours as in the app (1.3.29): "21 h – 22 h 30" in French, whatever the computer's own format.
  const hm = (iso: string) => {
    const d = new Date(iso), m = d.getMinutes();
    return m ? `${d.getHours()}\u202fh\u202f${String(m).padStart(2, "0")}` : `${d.getHours()}\u202fh`;
  };
  assertEquals(e.title.endsWith(` · ${hm("2026-12-04T20:00:00Z")} – ${hm("2026-12-04T21:30:00Z")}`), true, e.title);
  assertEquals(e.description, `12 matchs · 8 V – 4 D · ${new Intl.NumberFormat("fr-FR", { style: "percent" }).format(8 / 12)}`);
  assertEquals(e.fields.find((f) => f.name === "Défense de zone")!.value, "+24,5 XP");
  assertEquals(e.fields.find((f) => f.name === "Expédition risquée")!.value, "−12 XP");
  assertEquals(e.author?.name, "Damien");
  assertEquals(recapMessage(session(), { lang: "fr-FR", player: "Damien", hideName: true }).embeds[0].author, undefined);
  assertEquals(e.color, 0x4ade80); // more wins than losses
});

Deno.test("a session is posted once, after it ends, and never one from before the webhook was set", () => {
  const since = "2026-12-04T19:00:00Z";
  const now = new Date("2026-12-04T22:00:00Z");
  const sent = new Set<string>();
  const old = session({ id: "20261203T200000", start: "2026-12-03T20:00:00Z", end: "2026-12-03T21:00:00Z" });
  const live = session({ id: "20261204T214000", start: "2026-12-04T21:40:00Z", end: "2026-12-04T21:55:00Z", current: true });
  assertEquals(dueRecaps([live, session(), old], since, now, (id) => sent.has(id)).map((s) => s.id), ["20261204T200000"]);
  sent.add("20261204T200000");
  assertEquals(dueRecaps([session()], since, now, (id) => sent.has(id)), []);
});

Deno.test("finished sessions go to the webhook once, through the API", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const { postDueRecaps } = await import("../app/share/discord_service.ts");
  const { Localizer } = await import("../app/lexicon/localize.ts");
  const a = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await a.sync!.runOnce();
  const H = { host: "127.0.0.1:47321", origin: "http://127.0.0.1:47321", "x-splats": "1", "content-type": "application/json" };
  const post = (p: string, b: unknown) => handle(new Request(`http://127.0.0.1:47321${p}`, { method: "POST", headers: H, body: JSON.stringify(b) }), a, 47321);
  assertEquals((await post("/api/discord", { webhook: "https://example.com/x" })).status, 400);
  const ok = await (await post("/api/discord", { webhook: "https://discord.com/api/webhooks/1/tok", recap: true })).json();
  assertEquals([ok.configured, ok.hint], [true, "…/1/tok"]);
  const sent: unknown[] = [];
  const fake = ((_u: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return Promise.resolve(new Response(null, { status: 204 }));
  }) as typeof fetch;
  const loc = new Localizer(a.repo.lexicon(), "fr-FR");
  // The demo's sessions all started before the webhook was set: nothing is posted.
  assertEquals(await postDueRecaps(a.repo, a.accountId!, 20, "fr-FR", loc, fake), 0);
  // Pretend it was set long ago: the sessions ended in the last 12 hours are posted, once.
  a.repo.setMeta("discord", JSON.stringify({ webhook: "https://discord.com/api/webhooks/1/tok", recap: true, hideName: false, since: "2020-01-01T00:00:00Z" }));
  const last = a.repo.allMatches({ accountId: a.accountId! }).at(-1)!;
  const later = new Date(Date.parse(last.playedAt) + 3600_000);
  const n = await postDueRecaps(a.repo, a.accountId!, 20, "fr-FR", loc, fake, later);
  assertEquals(n >= 1, true);
  assertEquals(await postDueRecaps(a.repo, a.accountId!, 20, "fr-FR", loc, fake, later), 0);
  assertEquals((sent[0] as { embeds: { title: string }[] }).embeds[0].title.startsWith("Session du"), true);
  a.close();
});

Deno.test("the overlay endpoint gives the session, the X Power on rotation and the last match", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const a = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await a.sync!.runOnce();
  const o = await (await handle(new Request("http://127.0.0.1:47321/api/overlay", { headers: { host: "127.0.0.1:47321" } }), a, 47321)).json();
  assertEquals(Object.keys(o).sort(), ["last", "name", "session", "version", "xp"]);
  assertEquals(typeof o.session.wins, "number");
  assertEquals(typeof o.last.stageName, "string");
  assertEquals(["zones", "tower", "rainmaker", "clams"].includes(o.xp.rule), true);
  a.close();
});
