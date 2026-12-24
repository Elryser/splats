import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "../app/demo/fixtures.ts";
import { startServer } from "../app/server/server.ts";
import { dirname } from "node:path";

// An update of the game: a map, weapons (one of a family that does not exist), a sub, a special, an effect and a badge that
// SPLATS has never heard of. Every page must live with them, under the names SplatNet gives.
// deno-lint-ignore no-explicit-any
type Json = any;
const img = (n: string): Json => ({ url: `https://api.lp1.av5ja.srv.nintendo.net/resources/prod/v3/${n}_0.png?Expires=1` });
function updated() {
  const fx = generateFixtures(42, Date.now() - 62 * 86_400_000), last = [...fx.battles.values()].sort((a, b) => b.detail.playedTime.localeCompare(a.detail.playedTime)).slice(0, 40);
  for (const [i, v] of last.entries()) {
    const d = v.detail as Json;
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

Deno.test("an update of the game nobody told SPLATS about: every page answers, with the new names", async () => {
  const source = updated();
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, backend: {
    isLoggedIn: (f) => Deno.stat(f).then((s) => s.isFile, () => false), startLogin: () => Promise.resolve({ url: "", verifier: "" }),
    finishLogin: async (f) => (await Deno.mkdir(dirname(f), { recursive: true }), await Deno.writeTextFile(f, "{}")), makeSource: () => source,
  } });
  assertEquals((await app.sync!.runOnce()).failed, 0);
  app.checkAchievements(app.accountId!);
  const server = await startServer({ app, basePort: 47920 }), text = await Deno.readTextFile(new URL("../app/server/server.ts", import.meta.url));
  const get = (p: string) => fetch(`http://127.0.0.1:${server.port}${p}`, { headers: { "x-splats": "1" } });
  const pages = [...new Set([...text.matchAll(/"GET" && p === "(\/api\/[^"]+)"/g)].map((m) => m[1]))].filter((p) => !/live|stream/.test(p)), broken: string[] = [], said = new Map<string, string>();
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
  await server.close();
  app.close();
});
