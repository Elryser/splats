import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

Deno.test("the maps drawn for a scrim: kept, ticked by the matches played since, or by hand, and one line at a time", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const acc = app.accountId!, ask = async (body?: unknown, readOnly = false) => {
    const r = await handle(new Request("http://127.0.0.1:47391/api/team/prep", { method: body === undefined ? "GET" : "POST", headers: { "x-splats": "1", "content-type": "application/json", host: "127.0.0.1:47391" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, 47391, { readOnly });
    return { status: r.status, d: await r.json() };
  };
  const d0 = (await ask()).d, [a, b, c] = d0.stages.map((s: { stageId: string }) => s.stageId);
  assertEquals(d0.run, null);
  // A draw starts now: the private battles of before are not of this scrim.
  const list = [`zones|${a}`, `tower|${b}`, `clams|${c}`], d1 = (await ask({ start: true, run: { list: [...list, "salmon|x", `zones|${a}`], done: { [`tower|${b}`]: "win", [`rainmaker|${c}`]: "win", [`zones|${a}`]: "maybe" } } })).d;
  assertEquals([d1.run.list, d1.run.done, d1.run.played], [list, { [`tower|${b}`]: "win" }, []]);
  assert_(Math.abs(Date.now() - Date.parse(d1.run.at)) < 5000);
  // Played earlier than the page thinks: the start goes back, and SplatNet's private battles tick the lines.
  const last = app.repo.allMatches({ accountId: acc, modes: ["private"] }).filter((m) => m.outcome !== "excluded" && m.rule !== "turf").at(-1)!;
  app.repo.setMeta(`prep:${acc}`, JSON.stringify({ maps: [], bo: 5, run: { at: new Date(Date.parse(last.playedAt) - 60_000).toISOString(), list: [`${last.rule}|${last.stageId}`], done: {} } }));
  const d2 = (await ask()).d;
  assertEquals(d2.run.played.at(-1), { key: `${last.rule}|${last.stageId}`, outcome: last.outcome, match: last.key });
  // A line changed keeps the hour of the start; the format saved alone keeps the scrim.
  const at = d2.run.at;
  assertEquals([(await ask({ run: { list, done: {} } })).d.run.at, (await ask({ bo: 7 })).d.run.list, (await ask({ run: null })).d.run, (await ask()).d.bo], [at, list, null, 7]);
  assertEquals((await ask({ run: null }, true)).status, 403);
  app.close();
});
