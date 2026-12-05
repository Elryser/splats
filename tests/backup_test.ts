import { assertEquals } from "./_assert.ts";
import { tarPack, tarUnpack } from "../app/backup/tar.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const PORT = 47321;
const H = { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1" };
const get = (path: string) => new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: H.host } });

Deno.test("tar keeps names, long paths and bytes", () => {
  const long = `raw/${"d".repeat(60)}/vs/2026-12/${"x".repeat(80)}.json.gz`; // over 100 characters, split into prefix + name
  const files = [
    { name: "manifest.json", data: new TextEncoder().encode('{"a":1}') },
    { name: long, data: new Uint8Array([0, 1, 2, 255, 254]) },
    { name: "empty", data: new Uint8Array() },
  ];
  const back = tarUnpack(tarPack(files));
  assertEquals(back.map((f) => f.name), files.map((f) => f.name));
  assertEquals([...back[1].data], [0, 1, 2, 255, 254]);
  assertEquals(back[2].data.length, 0);
});

Deno.test("a backup restores matches, teams, settings and the raw archive, never the Nintendo tokens", async () => {
  const dirA = await Deno.makeTempDir();
  const a = await createApp({ dataDir: dirA, demo: true, startTimers: false });
  await a.sync!.runOnce();
  a.repo.saveTeam(a.accountId!, null, { name: "BlackHole", event: "Splatdiamond", members: [] });
  await a.saveSettings({ sessionGapMin: 35 });
  const matches = a.repo.allMatches({ accountId: a.accountId! }).length;
  const res = await handle(get("/api/backup"), a, PORT);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("content-disposition")?.includes(".splats"), true);
  const bytes = new Uint8Array(await res.arrayBuffer());
  a.close();
  const names = tarUnpack(new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()))
    .map((f) => f.name);
  assertEquals(names.includes("splats.db") && names.includes("manifest.json"), true);
  assertEquals(names.some((n) => n.startsWith("raw/")), true);
  assertEquals(names.some((n) => n.startsWith("accounts/") || n.includes("state")), false);

  const dirB = await Deno.makeTempDir();
  const b = await createApp({ dataDir: dirB, demo: true, startTimers: false });
  assertEquals(b.repo.allMatches({ accountId: b.accountId! }).length, 0);
  const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/restore`, { method: "POST", headers: { ...H, "content-type": "application/octet-stream" }, body: bytes }), b, PORT);
  assertEquals(r.status, 200);
  assertEquals((await r.json()).matches, matches);
  assertEquals(b.repo.allMatches({ accountId: b.accountId! }).length, matches);
  assertEquals(b.repo.teams(b.accountId!).map((t) => t.name), ["BlackHole"]);
  assertEquals(b.settings().sessionGapMin, 35);
  let raw = 0;
  for await (const _ of Deno.readDir(`${dirB}/raw/${b.accountId}/vs`)) raw++;
  assertEquals(raw > 0, true);
  b.close();
});

Deno.test("a file that is not a backup is refused and changes nothing", async () => {
  const b = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await b.sync!.runOnce();
  const before = b.repo.allMatches({ accountId: b.accountId! }).length;
  const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/restore`, { method: "POST", headers: { ...H, "content-type": "application/octet-stream" }, body: new TextEncoder().encode("not a backup") }), b, PORT);
  assertEquals(r.status, 400);
  assertEquals((await r.json()).code, "bad_backup");
  assertEquals(b.repo.allMatches({ accountId: b.accountId! }).length, before);
  b.close();
});
