import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "../app/demo/fixtures.ts";
import { startServer } from "../app/server/server.ts";
import { dirname } from "node:path";
import { MODE_GROUPS, rulesOf, subsOf } from "../app/ui/js/filter_modes.js";

// An update of the game: a map, weapons (one of a family that does not exist), a sub, a special, an effect, a badge, a rule and
// a mode that SPLATS has never heard of. Every page must live with them, under the names SplatNet gives.
// deno-lint-ignore no-explicit-any
type Json = any;
const img = (n: string): Json => ({ url: `https://api.lp1.av5ja.srv.nintendo.net/resources/prod/v3/${n}_0.png?Expires=1` });
/** `rule`: with a rule and a mode of its own too. */
function updated(rule = true) {
  const fx = generateFixtures(42, Date.now() - 62 * 86_400_000), last = [...fx.battles.values()].sort((a, b) => b.detail.playedTime.localeCompare(a.detail.playedTime)).slice(0, 40);
  for (const [i, v] of last.entries()) {
    const d = v.detail as Json;
    if (rule && i % 5 === 0) d.vsRule = { id: btoa("VsRule-9"), rule: "HIDE_AND_SEEK", name: "Hide & Seek" };
    if (rule && i % 10 === 0) d.vsMode = { id: btoa("VsMode-99"), mode: "ARENA" };
    if (i % 2 === 0) d.vsStage = { id: btoa("VsStage-99"), name: "New Map", image: img("stage_img/new99") };
    for (const [k, p] of [d.myTeam, ...d.otherTeams].flatMap((t: Json) => t.players).entries()) {
      const w = p.isMyself ? [90, "New Shot"] : k === 5 ? [9010, "New Kind"] : null;
      if (!w) continue;
      p.weapon = { ...p.weapon, id: btoa(`Weapon-${w[0]}`), name: w[1], image: img(`w/${w[0]}`), specialWeapon: { id: btoa("SpecialWeapon-99"), name: "New Special", image: img("s/99") }, subWeapon: { id: btoa("SubWeapon-99"), name: "New Sub", image: img("b/99") } };
      if (p.headGear) p.headGear = { ...p.headGear, primaryGearPower: { name: "New Effect", image: img("p/new") } };
    }
  }
  (fx.profile as Json).extras?.badges?.push({ id: btoa("Badge-99999999"), img: img("g/new").url });
  fx.weaponRecords.push({ ...fx.weaponRecords[0], id: btoa("Weapon-90"), name: "New Shot" } as Json);
  return new FakeSource(fx);
}

async function opened(source: FakeSource, basePort: number) {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, backend: {
    isLoggedIn: (f) => Deno.stat(f).then((s) => s.isFile, () => false), startLogin: () => Promise.resolve({ url: "", verifier: "" }),
    finishLogin: async (f) => (await Deno.mkdir(dirname(f), { recursive: true }), await Deno.writeTextFile(f, "{}")), makeSource: () => source,
  } });
  assertEquals((await app.sync!.runOnce()).failed, 0);
  app.checkAchievements(app.accountId!);
  const server = await startServer({ app, basePort }), text = await Deno.readTextFile(new URL("../app/server/server.ts", import.meta.url));
  const get = (p: string) => fetch(`http://127.0.0.1:${server.port}${p}`, { headers: { "x-splats": "1" } });
  const pages = [...new Set([...text.matchAll(/"GET" && p === "(\/api\/[^"]+)"/g)].map((m) => m[1]))].filter((p) => !/live|stream/.test(p));
  return { app, get, pages, close: async () => (await server.close(), app.close()) };
}

Deno.test("an update of the game nobody told SPLATS about: every page answers, with the new names", async () => {
  const { app, get, pages, close } = await opened(updated(), 47920), broken: string[] = [], said = new Map<string, string>();
  assert_(pages.length > 40);
  for (const p of pages) {
    const r = await get(p), body = await r.text();
    if (r.status >= 500) broken.push(`${p} ${r.status}`);
    said.set(p, body);
  }
  assertEquals(broken, []);
  assertEquals(["/api/heatmap", "/api/overview", "/api/matches"].filter((p) => !/New (Map|Shot|Kind)/.test(said.get(p) ?? "")), []);
  const key = app.repo.allMatches({ accountId: app.accountId! }).at(-1)!.key, match = await (await get(`/api/matches/${key}`)).text();
  for (const w of ["New Map", "New Shot", "New Kind", "New Special", "New Sub"]) assert_(match.includes(w), w);
  // The rule and the mode are kept apart: Turf War's figures are only Turf War's.
  const rows = app.repo.allMatches({ accountId: app.accountId! }), n = (f: (r: typeof rows[number]) => boolean) => rows.filter(f).length;
  assertEquals([n((r) => r.rule === "other"), n((r) => r.mode === "other"), n((r) => r.mode === "other" && r.rule !== "other")], [8, 4, 0]);
  assertEquals((await (await get("/api/status")).json()).newRule, "Hide & Seek");
  assertEquals((await (await get("/api/matches?rules=other")).json()).total, 8);
  await close();
});

Deno.test("without a new mode in the game, nothing speaks of one", async () => {
  const { get, pages, close } = await opened(updated(false), 47930), told: string[] = [];
  for (const p of pages) if (/"(rule|mode|id)":"other"/.test(await (await get(p)).text())) told.push(p);
  assertEquals([told, (await (await get("/api/status")).json()).newRule], [[], null]);
  for (const g of MODE_GROUPS) assertEquals([g === "other", rulesOf(g).includes("other"), subsOf(g).some((s: { id: string }) => s.id === "other")], [false, false, false]);
  await close();
});
