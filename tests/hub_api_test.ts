// 1.9.1 in the running app: the challenges, the season, the badges, the forecast, Sunday's notification and the voice.
import { join } from "node:path";
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { defiAlerts, defiKey, defiText, readDefis, saText } from "../app/coach/challenges.ts";
import { KINDS } from "../app/analyze/challenges.ts";
import { SEASON_ACH } from "../app/analyze/season_ach.ts";
import { lastSunday, weekNotice } from "../app/coach/week_notice.ts";
import { dict } from "../app/i18n_server.ts";
import { LOCALES } from "../app/lang.ts";
import { call, player, settled } from "./_player.ts";

const demo = async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  await settled();
  return app;
};
const said = async (dir: string) => JSON.parse(await Deno.readTextFile(join(dir, "run", "say.json")).catch(() => "null"));

Deno.test("the pages of the demo: three challenges, thirty season achievements, the badges by family", async () => {
  const app = await demo();
  const w = await call(app, "GET", "/api/challenges");
  assertEquals([w.items.length, w.canSwap, w.weeks.filter((x: { now: boolean }) => x.now).length], [3, true, 1]);
  assertEquals(w.items.filter((x: { done: boolean; swap: boolean }) => x.done && x.swap).length, 0);
  assert(w.items.every((x: { name: string; value: number; max: number }) => x.name && !/[{}]/.test(x.name) && x.value <= x.max));
  assertEquals(w, await call(app, "GET", "/api/challenges"), "drawn once");
  const s = await call(app, "GET", "/api/season");
  assertEquals([s.total, s.groups.length, s.done], [30, 3, s.groups.flatMap((g: { items: { done: boolean }[] }) => g.items).filter((x: { done: boolean }) => x.done).length]);
  const b = await call(app, "GET", "/api/badges");
  assertEquals([b.mine, b.weapons, b.families.reduce((a: number, f: { have: number }) => a + f.have, 0)], [null, 1221, b.have]);
  assert(b.near.length === 6 && b.near.some((x: { kind: string }) => x.kind !== "star"));
  const f = await call(app, "GET", "/api/badges/family?id=weapons");
  assertEquals([f.stars.length, f.stars[0].all, (await call(app, "GET", "/api/badges/family?id=nope")).code], [7, 174, "not_found"]);
  // 1.9.2: every badge is a picture with what it asks for, the ones you lack too; the weapons' come star by star.
  const all = [f, await call(app, "GET", "/api/badges/family?id=battles"), await call(app, "GET", "/api/badges/family?id=specials")].flatMap((x) => [...x.have, ...x.missing]);
  assert(all.length > 80 && all.every((x) => /^\/img\/badge\/\w+\.png$/.test(x.img) && x.text), JSON.stringify(all.find((x) => !x.text)));
  assert(b.near.every((x: { img: string; badge?: string }) => x.img.startsWith("/img/badge/") && !x.badge));
  const level = (await call(app, "GET", "/api/badges/family?id=battles")).missing.find((x: { img: string }) => x.img.includes("PlayerRank"));
  assertEquals(level.now.n, 600);
  const star = await call(app, "GET", "/api/badges/stars?n=5");
  assertEquals([star.have.length, star.have.length + star.missing.length <= 174, star.have.every((x: { have: boolean }) => x.have), star.missing[0].level], [f.stars[1].have, true, true, 4]);
  assertEquals((await call(app, "GET", "/api/badges/stars?n=3")).code, "not_found");
  const m = await call(app, "GET", "/api/mastery");
  assertEquals([m.weapons[0].tier, m.maps[0].cells.length], ["d", 4]);
  const p = await call(app, "GET", "/api/forecast");
  assert(p.next.call >= 2 && p.next.call <= 8 && p.judged.length > 10 && p.next.what.includes(","));
  assertEquals((await call(app, "GET", "/api/ghost")).rules.length, 4);
  app.close();
});

Deno.test("one swap a week, never of a challenge that is done", async () => {
  const app = await demo(), before = await call(app, "GET", "/api/challenges"), i = before.items.findIndex((x: { done: boolean }) => !x.done);
  const after = await call(app, "POST", "/api/challenges/swap", { index: i });
  assert(after.items[i].id !== before.items[i].id && !after.canSwap && after.items.every((x: { swap: boolean }) => !x.swap));
  assertEquals((await call(app, "POST", "/api/challenges/swap", { index: (i + 1) % 3 })).code, "no_swap");
  assertEquals((await call(app, "GET", "/api/challenges")).items[i].id, after.items[i].id);
  app.close();
});

Deno.test("nothing is announced the first time; a challenge finished by a match is, once", async () => {
  const { app, told, play } = await player((r) => (r.death = 0));
  await app.sync!.runOnce();
  await settled();
  assertEquals((await call(app, "GET", "/api/alerts")).filter((a: { key: string }) => /^(defi|sa):/.test(a.key)), []);
  const s = readDefis(app.repo, "default")!;
  app.repo.setMeta(defiKey("default"), JSON.stringify({ ...s, got: {}, items: [{ id: "deaths:0", slot: "better", kind: "deaths", n: 1, min: 0, why: 5 }, ...s.items.slice(0, 2)] }));
  // A match without dying may already be there this week.
  const was = (await call(app, "GET", "/api/challenges")).items[0].value;
  await play();
  const a = (await call(app, "GET", "/api/alerts")).filter((x: { key: string }) => x.key.startsWith("defi:"));
  if (!was) assertEquals([a.length, a[0].title, a[0].body.includes("Finir 1 matchs avec 0 morts ou moins")], [1, "Défi réussi", true]);
  const n = (await told()).length;
  app.checkAchievements("default");
  await settled();
  assertEquals((await told()).length, n, "never twice");
  app.close();
});

Deno.test("in words: every challenge and season achievement, in every language", () => {
  for (const l of LOCALES) {
    const d = dict(l);
    for (const kind of KINDS) {
      for (const n of [1, 3]) {
        const x = defiText({ id: kind, slot: "fun", kind, n, ref: kind === "sets" || kind === "rule" ? "zones" : "r", name: "Nom", why: 0.4, ...(["specials", "ka", "deaths", "paint"].includes(kind) ? { min: 4 } : {}) }, l, null, d);
        assert(x.name && !/[{}]|undefined|NaN/.test(x.name + (x.why ?? "")) && x.mark.length <= 6, `${l} ${kind}: ${x.name} / ${x.why}`);
      }
    }
    assertEquals([l, SEASON_ACH.filter((x) => !saText(x, d)).length, new Set(SEASON_ACH.map((x) => saText(x, d))).size], [l, 0, 30]);
  }
  const c = { id: "map:S", slot: "weak" as const, kind: "map" as const, n: 3, ref: "S", name: "Banlieue Balibot", why: 0.378 };
  assertEquals(defiText(c, "fr-FR", null), { name: "Gagner 3 matchs sur Banlieue Balibot", why: "C'est ta map la plus dure : 38 % de victoires.", mark: "3" });
  const all = defiAlerts({ challenges: [c], week: true, season: [{ ...SEASON_ACH[0], value: 4, pct: 100, done: true }], tier: "b", near: [] }, "fr-FR", null);
  assertEquals(all.map((x) => [x.title, x.tier]), [["Semaine complète : 3 défis sur 3", "o"], ["Badge de saison : Bronze (10 succès)", "b"]]);
});

Deno.test("Sunday at 20:00: once, not in the middle of a session, not for a week long gone", async () => {
  const app = await demo(), acc = app.accountId!, loc = { name: (_: string, __: string, n: string) => n } as Parameters<typeof weekNotice>[4];
  // The last match on a Saturday, whatever the day of this test: on a Monday, the week in progress would hold too few of them.
  const latest = Math.max(...app.repo.allMatches({ accountId: acc }).map((m) => Date.parse(m.playedAt))), back = ((new Date(latest).getDay() + 1) % 7) * 86_400_000;
  const repo = new Proxy(app.repo, { get: (t, k) => {
    const v = Reflect.get(t, k);
    return k === "allMatches" ? (f: Parameters<typeof t.allMatches>[0]) => t.allMatches(f).map((m) => ({ ...m, playedAt: new Date(Date.parse(m.playedAt) - back).toISOString() })) : typeof v === "function" ? v.bind(t) : v;
  } });
  const rows = repo.allMatches({ accountId: acc }).sort((a, b) => b.playedAt.localeCompare(a.playedAt)), last = new Date(Date.parse(rows[0].playedAt)), sunday = new Date(last.getFullYear(), last.getMonth(), last.getDate() + (7 - last.getDay()) % 7, 20, 5);
  const ask = (d: Date) => weekNotice(repo, acc, 20, "fr-FR", loc, d), later = (h: number) => new Date(sunday.getTime() + h * 3_600_000);
  assertEquals(ask(later(-60)), null, "the first look only remembers the day");
  assertEquals(ask(later(-1)), null);
  const a = ask(later(1))!;
  assertEquals(a.title, "Ta semaine en bref");
  assert(/victoires, \d+ défaites\./.test(a.body) && a.body.length < 256, a.body);
  assertEquals(ask(later(2)), null, "once");
  app.repo.setMeta(`sunday:${acc}`, later(-60).toISOString());
  assertEquals(ask(later(24 * 4)), null, "four days late: no more");
  app.repo.setMeta(`sunday:${acc}`, new Date(last.getTime() - 9 * 86_400_000).toISOString());
  const during = new Date(Date.parse(rows[0].playedAt) + 6 * 60_000);
  if (lastSunday(during).getTime() > during.getTime() - 3 * 86_400_000) assertEquals(ask(during), null, "a session is being played");
  assertEquals([lastSunday(new Date(2026, 11, 27, 19)).getDate(), lastSunday(new Date(2026, 11, 27, 20)).getDate(), lastSunday(new Date(2026, 11, 28, 1)).getDate()], [20, 27, 27]);
  app.close();
});

Deno.test("the voice: silent until turned on, then one sentence about the match just played", async () => {
  const off = await player((r) => (r.death = 0));
  await off.app.sync!.runOnce();
  await off.play();
  assertEquals(await said(off.dir), null);
  off.app.close();
  const { app, dir, play } = await player((r) => (r.death = 0));
  await call(app, "POST", "/api/settings", { voice: { on: true, topics: ["play", "result"] }, unlockSound: false });
  await app.sync!.runOnce();
  assertEquals(await said(dir), null, "old matches coming in say nothing");
  await play();
  const x = await said(dir);
  const ways = ["Zéro mort ! Intouchable.", "Pas une seule mort. Alors là, chapeau !"]; // any of the two
  assertEquals([ways.some((w) => x.text.includes(`>${w}<`)), x.xml, x.langs, x.volume], [true, "1", "40C;80C;C0C;100C", "80"]);
  await Deno.remove(join(dir, "run", "say.json"));
  await app.sync!.runOnce();
  assertEquals(await said(dir), null, "never twice about the same match");
  const v = await call(app, "GET", "/api/voice");
  assertEquals([v.voices, ways.includes(v.preview), v.web], [null, true, null]);
  await call(app, "POST", "/api/voice/test");
  await new Promise((r) => setTimeout(r, 200));
  assert((await said(dir)).text.startsWith("<pitch middle='"));
  // A natural voice: an open window says it, and the file for Windows stays unwritten; without a window, Windows speaks.
  await Deno.remove(join(dir, "run", "say.json"));
  await call(app, "POST", "/api/settings", { voice: { id: "web:Microsoft Denise Online (Natural) - French (France)" } });
  const reader = app.voiceRoom.stream().body!.pipeThrough(new TextDecoderStream()).getReader();
  await reader.read();
  await call(app, "POST", "/api/voice/test");
  const told = JSON.parse((await reader.read()).value!.slice(6));
  assertEquals([told.voice, told.parts.length, told.volume], ["Microsoft Denise Online (Natural) - French (France)", 1, 80]);
  assertEquals([await call(app, "POST", "/api/voice/claim", { n: told.n }), await call(app, "POST", "/api/voice/claim", { n: told.n }), await call(app, "POST", "/api/voice/done", { n: told.n, ok: true })], [{ go: true }, { go: false }, { go: true }]);
  assertEquals([await said(dir), (await call(app, "GET", "/api/voice")).web], [null, "web"]);
  await reader.cancel();
  await call(app, "POST", "/api/voice/test");
  await new Promise((r) => setTimeout(r, 200));
  assertEquals([(await said(dir)).voice, (await call(app, "GET", "/api/voice")).web], ["", "back"]);
  await call(app, "POST", "/api/voice/scan");
  assertEquals(await said(dir), { list: "1" });
  app.close();
});
