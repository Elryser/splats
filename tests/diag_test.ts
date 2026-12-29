import { assertEquals, assertStringIncludes } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { SyncService } from "../app/collect/sync.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Archive } from "../app/collect/archive.ts";
import { createLogger } from "../app/log.ts";
import { resolvePaths } from "../app/config.ts";
import { buildDiagnostics, readZip } from "../app/diag/diagnostics.ts";

Deno.test("diagnostics zip is readable, anonymized and token-free", async () => {
  const paths = resolvePaths(await Deno.makeTempDir());
  const fx = generateFixtures(42);
  const repo = new Repo(openDb(":memory:"));
  const archive = new Archive(paths.raw);
  const log = createLogger(paths.logs);
  log.info("token seen", { sessionToken: "SECRET-SESSION-123" });
  const sync = new SyncService({ repo, archive, source: new FakeSource(fx), accountId: "acc", log, intervalMin: 5 });
  await sync.runOnce();
  await Deno.mkdir(`${paths.accounts}/default`, { recursive: true });
  await Deno.writeTextFile(`${paths.accounts}/default/s3si-state.json`, JSON.stringify({ loginState: { sessionToken: "SECRET-SESSION-123" } }));

  const zip = await buildDiagnostics({ paths, repo, archive, accountId: "acc", status: sync.status(), version: "0.1.0" });
  const files = readZip(zip);
  assertEquals(Object.keys(files).sort(), ["engine.log", "info.json", "sample.json", "watch.log"]);
  const text = new TextDecoder().decode(zip);
  assertEquals(text.includes("SECRET-SESSION-123"), false);
  const sample = new TextDecoder().decode(files["sample.json"]);
  for (const n of ["Kaito", "Mira", "Nox", "Yuzu", "Demo\""]) assertEquals(sample.includes(n), false);
  assertStringIncludes(sample, "Joueur1");
  const info = JSON.parse(new TextDecoder().decode(files["info.json"]));
  assertEquals(info.version, "0.1.0");
  assertEquals(info.counts.total, 260);
  assertEquals(info.replays.withCode, 2);
  assertEquals(info.replays.last.attached, 2);
});
