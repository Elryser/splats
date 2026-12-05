import { assertEquals } from "./_assert.ts";
import { checkNewPatch, versionOfFolder } from "../app/coach/patch_watch.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";

Deno.test("game-data folders read as versions", () => {
  assertEquals([versionOfFolder("1200"), versionOfFolder("1210"), versionOfFolder("1001"), versionOfFolder("910"), versionOfFolder("x")],
    ["12.0.0", "12.1.0", "10.0.1", "9.1.0", null]);
});

Deno.test("a new game version adds a patch and alerts once; the first look only remembers", async () => {
  const repo = new Repo(openDb(":memory:"));
  let dirs = ["1100", "1200"];
  const fetchJson = () => Promise.resolve(dirs.map((name) => ({ name, type: "dir" })));
  const patches: { version: string; date: string }[] = [{ version: "12.0.0", date: "2026-11-17" }];
  const add = (p: { version: string; date: string }) => patches.push(p);
  assertEquals(await checkNewPatch(repo, fetchJson, add, "fr-FR", new Date("2026-12-05T10:00:00Z")), null);
  assertEquals(await checkNewPatch(repo, fetchJson, add, "fr-FR", new Date("2026-12-06T10:00:00Z")), null); // same day count: nothing new
  dirs = ["1100", "1200", "1210"];
  const a = await checkNewPatch(repo, fetchJson, add, "fr-FR", new Date("2026-12-20T10:00:00Z"));
  assertEquals(a?.key, "patch:12.1.0");
  assertEquals(a?.title, "Nouveau patch : 12.1.0");
  assertEquals(patches.at(-1), { version: "12.1.0", date: "2026-12-20" });
  assertEquals(await checkNewPatch(repo, fetchJson, add, "fr-FR", new Date("2026-12-21T10:00:00Z")), null);
  assertEquals(patches.length, 2);
});
