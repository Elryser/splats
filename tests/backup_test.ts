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
  a.repo.setMeta("discord", JSON.stringify({ webhook: "https://discord.com/api/webhooks/1/SECRET", recap: true }));
  a.repo.setMeta("phone", JSON.stringify({ enabled: true, key: "PHONEKEY12" }));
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
  // Secrets stay on the PC: the Discord webhook and the phone key are not in the file.
  const dbBytes = tarUnpack(new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()))
    .find((f) => f.name === "splats.db")!.data;
  const dbText = new TextDecoder("latin1").decode(dbBytes);
  assertEquals(dbText.includes("SECRET") || dbText.includes("PHONEKEY12"), false);

  const dirB = await Deno.makeTempDir();
  const b = await createApp({ dataDir: dirB, demo: true, startTimers: false });
  assertEquals(b.repo.allMatches({ accountId: b.accountId! }).length, 0);
  b.repo.setMeta("phone", JSON.stringify({ enabled: false, key: "KEEPMINE00" }));
  const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/restore`, { method: "POST", headers: { ...H, "content-type": "application/octet-stream" }, body: bytes }), b, PORT);
  assertEquals(r.status, 200);
  assertEquals((await r.json()).matches, matches);
  assertEquals(b.repo.allMatches({ accountId: b.accountId! }).length, matches);
  assertEquals(b.repo.teams(b.accountId!).map((t) => t.name), ["BlackHole"]);
  assertEquals(b.settings().sessionGapMin, 35);
  assertEquals(JSON.parse(b.repo.getMeta("phone")!).key, "KEEPMINE00"); // this PC's own secrets are kept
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

Deno.test("matches export as CSV that French Excel opens", async () => {
  const a = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await a.sync!.runOnce();
  await a.saveSettings({ lang: "fr-FR" });
  const res = await handle(get("/api/export.csv"), a, PORT);
  assertEquals(res.headers.get("content-type"), "text/csv; charset=utf-8");
  const text = await res.text();
  assertEquals(text.charCodeAt(0), 0xfeff); // BOM: Excel reads UTF-8
  const lines = text.slice(1).trim().split("\r\n");
  assertEquals(lines.length, a.repo.allMatches({ accountId: a.accountId! }).length + 1);
  assertEquals(lines[0].split(";").slice(0, 4), ["Date", "Mode", "Règle", "Map"]);
  const { matchesCsv } = await import("../app/backup/csv.ts");
  const row = { ...a.repo.allMatches({ accountId: a.accountId! })[0], xpBefore: 2051.6, stageName: "A; B" };
  const one = matchesCsv([row], "fr-FR");
  assertEquals(one.includes(";2051,6;"), true); // decimal comma
  assertEquals(one.includes(';"A; B";'), true); // separator inside a value: quoted
  const en = await (await handle(get("/api/export.csv?lang=en&group=x"), a, PORT)).text();
  assertEquals(en.slice(1).split("\r\n")[0].split(",").slice(0, 2), ["Date", "Mode"]);
  a.close();
});
