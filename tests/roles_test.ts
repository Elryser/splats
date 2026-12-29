import { assert_, assertEquals } from "./_assert.ts";
import { chooseRole, chosenRoles, mainOf, roleNorms, rolesOf, ROLES, STYLES, weaponRole, weaponStyle } from "../app/analyze/roles.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const id = (n: number) => btoa(`Weapon-${n}`);
const info = new Map([[901, { range: 22.5, family: "Shooter" }], [990, { range: 30, family: "New" }], [991, { range: 9, family: "New" }], [992, { range: 15, family: "New" }]]);

Deno.test("roles: what each weapon is for, whatever its kit or its copy", () => {
  assertEquals([0, 45, 51, 71, 10, 60, 90, 2032, 4010, 4001, 503 * 10, 7021].map((n) => weaponRole(id(n), info)), ["aggro", "aggro", "aggro", "mid", "support", "support", "back", "back", "back", "support", "support", "mid"]);
  // The kit counts: the same main weapon opens with one, shuts a place or paints with another.
  assertEquals([[260, 261], [2050, 2051], [3030, 3031], [5030, 5032], [6020, 6021], [20, 22]].map((l) => l.map((n) => weaponRole(id(n), info))), [["mid", "aggro"], ["back", "mid"], ["back", "mid"], ["support", "aggro"], ["aggro", "mid"], ["aggro", "mid"]]);
  assertEquals([50, 51, 60, 90, 2010, 6010, 990].map((n) => weaponStyle(id(n))), ["kill", "flank", "paint", "zone", "far", "cover", null]);
  // A weapon this version does not know goes by its range; without one, nothing is said.
  assertEquals([990, 991, 992, 993].map((n) => weaponRole(id(n), info)), ["back", "aggro", "mid", null]);
  assertEquals([mainOf(id(51)), weaponRole("???", info)], [5, null]);
  assertEquals([ROLES.length, STYLES.length], [4, 6]);
});

Deno.test("roles: corrected by the player, for one player with one weapon; what each role usually does", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const acc = app.accountId!, repo = app.repo, me = { isSelf: true, uid: null, name: "x", weaponId: id(50) }, mate = { isSelf: false, uid: "u1", name: "Sumi", weaponId: id(80) };
  assertEquals([rolesOf(repo)(me), rolesOf(repo)(mate)], ["aggro", "mid"]);
  chooseRole(repo, me, "mid");
  chooseRole(repo, mate, "back");
  // The other kit of the same weapon as well, and nobody else's.
  assertEquals([rolesOf(repo)({ ...me, weaponId: id(51) }), rolesOf(repo)({ ...me, weaponId: id(80) }), rolesOf(repo)(mate), rolesOf(repo)({ ...mate, uid: "u2" })], ["mid", "mid", "back", "mid"]);
  chooseRole(repo, me, "aggro");
  assertEquals(Object.values(chosenRoles(repo)), ["back"]);

  const norms = roleNorms(repo, acc, "zones");
  assert_(Object.keys(norms).length >= 2);
  for (const n of Object.values(norms)) assert_(n!.n >= 80 && n!.deaths > 0.3 && n!.deaths < 4 && n!.specials > 0.1);

  const call = async (path: string, body?: unknown) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391);
    return { status: r.status, body: await r.json() };
  };
  const m = repo.allMatches({ accountId: acc }).find((x) => x.rule === "zones")!, path = `/api/film/${m.key}`, d = (await call(path)).body, self = d.players.find((p: { isSelf: boolean }) => p.isSelf);
  assert_(self.role && d.norms && d.past.n === 0);
  const other = self.role === "back" ? "aggro" : "back", next = await call(`${path}/role`, { who: self.ord, role: other });
  assertEquals([next.status, next.body.players.find((p: { isSelf: boolean }) => p.isSelf).role], [200, other]);
  assertEquals([(await call(`${path}/role`, { who: self.ord, role: "captain" })).status, (await call(`${path}/role`, { who: 99, role: "back" })).status], [400, 400]);
});
