import { assertEquals } from "./_assert.ts";
import { type App, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { lanHandler, readPhone, savePhone } from "../app/server/phone.ts";
import { dayOf } from "../app/analyze/marks.ts";

const PORT = 47321;
const demo = async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  return app;
};
const call = async (app: App, method: string, path: string, body?: unknown) => {
  const res = await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT);
  // deno-lint-ignore no-explicit-any
  return { status: res.status, d: await res.json() as any };
};

Deno.test("a review is kept match by match, summed up under the page's filters, and leaves the list once done", async () => {
  const app = await demo();
  const first = (await call(app, "GET", "/api/deaths?group=x")).d;
  assertEquals([first.matches, first.need, first.todo.length > 0], [0, 10, true]);
  const m = first.todo[0];
  const one = (await call(app, "GET", `/api/deaths/${m.key}`)).d;
  assertEquals([one.deaths, one.causes], [m.deaths, []]);
  const all = Array.from({ length: m.deaths }, () => "place");
  assertEquals((await call(app, "POST", `/api/deaths/${m.key}`, { causes: [...all, "duel"] })).d.causes, all);
  const after = (await call(app, "GET", "/api/deaths?group=x")).d;
  assertEquals([after.matches, after.deaths, after.causes[0].id, after.todo.some((x: { key: string }) => x.key === m.key)], [1, m.deaths, "place", false]);
  assertEquals((await call(app, "GET", "/api/deaths?group=turf")).d.matches, 0);
  await call(app, "POST", `/api/deaths/${m.key}`, { causes: [] });
  assertEquals((await call(app, "GET", "/api/deaths?group=x")).d.matches, 0);
  assertEquals((await call(app, "POST", "/api/deaths/nope", { causes: ["place"] })).status, 404);
  assertEquals((await call(app, "POST", "/api/cue", { text: " Reculer  avant de recharger " })).d.text, "Reculer avant de recharger");
  assertEquals((await call(app, "GET", "/api/deaths")).d.cue, "Reculer avant de recharger");
  app.close();
});

Deno.test("marks are added, changed and removed by hand; a day to come is refused", async () => {
  const app = await demo();
  const day = dayOf(new Date(Date.now() - 3 * 86_400_000)), next = dayOf(new Date(Date.now() + 2 * 86_400_000));
  assertEquals((await call(app, "GET", "/api/marks?group=x")).d.marks, []);
  assertEquals([(await call(app, "POST", "/api/marks", { name: "Sensi", at: next })).status, (await call(app, "POST", "/api/marks", { name: "", at: day })).status], [400, 400]);
  assertEquals((await call(app, "POST", "/api/marks", { name: "Sensi", at: day })).status, 200);
  // The page's season does not cut the marks: a stretch may start before it.
  const d = (await call(app, "GET", "/api/marks?group=x&season=2020-winter")).d;
  assertEquals([d.marks.length, d.periods.length, d.marks[0].before.n + d.marks[0].after.n], [1, 2, d.n]);
  const id = d.marks[0].id;
  await call(app, "PUT", `/api/marks/${id}`, { name: "Nouvelle sensi", at: day });
  assertEquals((await call(app, "GET", "/api/marks")).d.marks[0].name, "Nouvelle sensi");
  assertEquals((await call(app, "PUT", "/api/marks/other", { name: "a", at: day })).status, 404);
  await call(app, "DELETE", `/api/marks/${id}`);
  assertEquals((await call(app, "GET", "/api/marks")).d.marks, []);
  app.close();
});

Deno.test("a trial starts, stops and can be removed", async () => {
  const app = await demo();
  assertEquals((await call(app, "GET", "/api/trials")).d, { current: null, past: [] });
  assertEquals((await call(app, "POST", "/api/trials", { name: "" })).status, 400);
  const on = (await call(app, "POST", "/api/trials", { name: "Réticule fixe", group: "x" })).d;
  assertEquals([on.current.name, on.current.n, on.current.without.n > 0], ["Réticule fixe", 0, true]);
  const off = (await call(app, "POST", "/api/trials/stop")).d;
  assertEquals([off.current, off.past.length], [null, 1]);
  assertEquals((await call(app, "DELETE", `/api/trials/${off.past[0].id}`)).d.past, []);
  app.close();
});

Deno.test("getting ready for a set: the maps chosen, your record on each and this opponent's", async () => {
  const app = await demo();
  const all = (await call(app, "GET", "/api/team/prep")).d;
  assertEquals([all.maps, all.bo, all.cells.length > 0, all.stages.length > 0, all.opponent], [[], 5, true, true, null]);
  const c = all.cells[0], opp = all.opponents[0];
  const d = (await call(app, "POST", `/api/team/prep?opponent=${encodeURIComponent(opp.id)}`, { maps: [`${c.rule}|${c.stageId}`, "nope|1", "zones|"], bo: 7 })).d;
  assertEquals([d.maps, d.bo, d.cells.length, d.opponent.matches > 0, d.opponent.weapons[0].n <= d.opponent.matches], [[`${c.rule}|${c.stageId}`], 7, 1, true, true]);
  assertEquals((await call(app, "GET", "/api/team/prep?team=999")).status, 404);
  app.close();
});

Deno.test("the phone may write the review of a match, and nothing else", async () => {
  const app = await demo();
  const ph = savePhone(app.repo, { enabled: true });
  const lan = lanHandler(app, PORT, () => readPhone(app.repo));
  const host = "192.168.1.20:47322";
  const at = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
    lan(new Request(`http://${host}${path}`, { method, headers: { host, cookie: `splats_k=${ph.key}`, "x-splats": "1", ...extra }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const m = (await (await at("GET", "/api/deaths")).json()).todo[0];
  const ok = await at("POST", `/api/deaths/${m.key}`, { causes: ["duel"] }, { origin: `http://${host}` });
  assertEquals([ok.status, (await ok.json()).causes], [200, ["duel"]]);
  // Another website, no SPLATS header, no key: refused.
  assertEquals((await at("POST", `/api/deaths/${m.key}`, { causes: [] }, { origin: "http://evil.example" })).status, 403);
  assertEquals((await at("POST", `/api/deaths/${m.key}`, { causes: [] }, { "x-splats": "0" })).status, 403);
  assertEquals((await at("POST", `/api/deaths/${m.key}`, { causes: [] }, { cookie: "splats_k=no" })).status, 401);
  for (const [method, path] of [["POST", "/api/cue"], ["POST", "/api/marks"], ["POST", "/api/trials"], ["DELETE", `/api/deaths/${m.key}`], ["POST", "/api/deaths/a/b"], ["POST", "/api/settings"], ["POST", "/api/team/prep"]]) {
    assertEquals([path, (await at(method, path, {})).status], [path, 403]);
  }
  assertEquals((await (await at("GET", `/api/deaths/${m.key}`)).json()).causes, ["duel"]);
  app.close();
});
