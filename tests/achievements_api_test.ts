// Achievements in the running app (1.9): the first sync is silent, a match just played is said once with one sound.
import { join } from "node:path";
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type AccountBackend, type App, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { matchKey } from "../app/collect/match_key.ts";
import { DEFAULT_START, generateFixtures } from "../app/demo/fixtures.ts";
import { ACH_IDS, LINES, TIERS } from "../app/analyze/achievements.ts";
import { achCard, achText } from "../app/coach/achievements.ts";
import { LOCALES } from "../app/ui/js/i18n.js";
import { lossChime, unlockChime } from "../app/coach/sound.ts";

const PORT = 47321;
// deno-lint-ignore no-explicit-any
const call = async (app: App, method: string, path: string, body?: unknown): Promise<any> =>
  await (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT)).json();
const settled = (ms = 60) => new Promise((r) => setTimeout(r, ms));

/** An account whose newest match ended a moment ago and is kept back until `play()`. */
async function player(edit: (self: { kill: number; death: number }) => void) {
  const probe = generateFixtures(42), newest = [...probe.battles.values()].map((v) => Date.parse(v.detail.playedTime)).sort((a, b) => b - a)[0];
  const fx = generateFixtures(42, DEFAULT_START + Date.now() - 6 * 60_000 - newest);
  const [id, last] = [...fx.battles].sort((a, b) => Date.parse(b[1].detail.playedTime) - Date.parse(a[1].detail.playedTime))[0];
  // deno-lint-ignore no-explicit-any
  edit((last.detail.myTeam.players as any[]).find((p) => p.isMyself).result);
  // The same match is in several lists, under an id of its own in each.
  const held = (Object.values(fx.lists) as string[][]).map((l) => ({ l, ids: l.filter((x) => matchKey(x) === matchKey(id)) }));
  for (const { l, ids } of held) for (const x of ids) l.splice(l.indexOf(x), 1);
  const dir = await Deno.makeTempDir(), src = new FakeSource(fx);
  const backend: AccountBackend = { isLoggedIn: () => Promise.resolve(true), startLogin: () => Promise.reject(), finishLogin: () => Promise.resolve(), makeSource: () => src };
  await Deno.mkdir(`${dir}/accounts/default`, { recursive: true });
  const app = await createApp({ dataDir: dir, startTimers: false, backend });
  const told = async () => {
    const out: Record<string, string>[] = [];
    try {
      for await (const f of Deno.readDir(`${dir}/run/notify`)) if (f.name.endsWith(".json")) out.push(JSON.parse(await Deno.readTextFile(`${dir}/run/notify/${f.name}`)));
    } catch { /* nothing was said */ }
    return out;
  };
  const play = async () => {
    for (const { l, ids } of held) l.unshift(...ids);
    await app.sync!.runOnce();
    await settled(900); // the first time, the sound is made
  };
  return { app, dir, told, play };
}

Deno.test("first sync: dozens of achievements, no notification, no sound, one message in the page until it is seen", async () => {
  const { app, told } = await player(() => {});
  await app.sync!.runOnce();
  await settled();
  const s = await call(app, "GET", "/api/status");
  assert(s.ach.n > 20 && s.ach.first, JSON.stringify(s.ach));
  assertEquals((await told()).filter((x) => /unlock/.test(x.sound ?? "") || /[Ss]uccès/.test(x.title ?? "")), []);
  const d = await call(app, "GET", "/api/achievements");
  assertEquals([d.total, d.done, d.items.some((a: { isNew: boolean }) => a.isNew)], [200, s.ach.n, false]);
  assert(d.items.filter((a: { fam: string; done: boolean }) => a.fam === "secret" && !a.done).every((a: { name: string | null; desc: string | null; id: string }) => a.name === null && a.desc === null), "a secret stays one");
  await call(app, "POST", "/api/achievements/seen");
  assertEquals((await call(app, "GET", "/api/status")).ach, null);
  app.close();
});

Deno.test("a match just played: one notification, one sound, the highest tier's, and no record beside it", async () => {
  const { app, dir, told, play } = await player((r) => (r.kill = 40));
  await app.sync!.runOnce();
  await settled();
  const before = (await told()).length;
  await play();
  const said = (await told()).slice().filter((x) => x.sound?.includes("unlock"));
  assertEquals([said.length, said[0].sound], [1, join(dir, "sounds", "unlock1-d.wav")]);
  assertEquals((await told()).filter((x) => /record/i.test(x.title ?? "")).length, 0, "the kills record is not announced on top");
  assert((await told()).length > before);
  assert((await Deno.stat(said[0].sound)).size > 100_000);
  const a = (await call(app, "GET", "/api/alerts")).find((x: { key: string }) => x.key.startsWith("ach:"));
  assert(a.key.includes("kills.d"), a.key);
  assertEquals(a.title, "3 succès débloqués");
  const card = await call(app, "GET", `/api/achievements/card?ids=${a.key.split(":").pop()}`);
  assertEquals([card.n, card.tier, card.mark, card.pts], [3, "d", "3", "+160 points"]);
  // The same sync again says nothing more.
  app.checkAchievements("default");
  await settled();
  assertEquals((await told()).filter((x) => x.sound?.includes("unlock")).length, 1);
  assert((await call(app, "GET", "/api/achievements")).items.find((x: { id: string }) => x.id === "kills.d").isNew);
  app.close();
});

Deno.test("the sound can be turned off, the notification stays", async () => {
  const { app, told, play } = await player((r) => (r.kill = 40));
  await call(app, "POST", "/api/settings", { unlockSound: false });
  await app.sync!.runOnce();
  await play();
  assertEquals((await told()).filter((x) => x.sound?.includes("unlock")).length, 0);
  assertEquals((await told()).filter((x) => x.title === "3 succès débloqués").length, 1);
  app.close();
});

Deno.test("a review counts at once, without waiting for a match", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const m = (await call(app, "GET", "/api/deaths")).todo[0];
  await call(app, "POST", `/api/deaths/${m.key}`, { causes: ["duel"] });
  await settled();
  assert((await call(app, "GET", "/api/alerts")).some((x: { key: string }) => x.key.endsWith(":review.b")));
  app.close();
});

Deno.test("in words: a name and a sentence for each of the 200, in every language, nothing left to fill", () => {
  for (const [lang] of LOCALES) {
    const names = new Set<string>();
    for (const l of LINES) {
      TIERS.forEach((tier, i) => {
        const x = achText({ line: l.id, tier, say: l.say?.[i] ?? l.targets[i] }, lang as "fr-FR");
        assert(x.name && x.desc && !/[{}]|undefined|NaN/.test(x.name + x.desc), `${lang} ${l.id}.${tier} : ${x.name} / ${x.desc}`);
        names.add(x.name);
      });
    }
    assertEquals([lang, names.size], [lang, 200], "no name twice");
  }
  assertEquals(achText({ line: "clean", tier: "b", say: 1 }, "fr-FR").desc, "Gagner un set X sans perdre un match");
  assertEquals(achText({ line: "fewer", tier: "b", say: 0.3 }, "fr-FR").desc, "Mourir 0,3 fois de moins par match, sur 50 matchs");
  assertEquals([achCard(["x4.b"], "fr-FR")!.mark, achCard(["x4.b"], "en-US")!.mark, achCard(["nope.b"], "en-US")], ["4×1,6k", "4×1.6k", null]);
  assertEquals(ACH_IDS.every((id) => achCard([id], "ja-JP") !== null), true);
});

Deno.test("the four sounds: longer and higher with the tier, as loud as each other, never cut", () => {
  const read = (w: Uint8Array) => new Int16Array(w.buffer, 44);
  const level = (s: Int16Array) => Math.sqrt(s.slice(0, 35280).reduce((a, v) => a + (v / 32767) ** 2, 0) / 35280);
  const all = TIERS.map((t) => read(unlockChime(t)));
  assert(all.every((s, i) => !i || s.length > all[i - 1].length));
  assert(all.every((s) => s.every((v) => Math.abs(v) < 0.65 * 32767) && Math.abs(s[s.length - 1]) < 30));
  const levels = all.map(level);
  assert(Math.max(...levels) / Math.min(...levels) < 1.15, levels.join(" "));
  assert(level(read(lossChime())) > 0);
});
