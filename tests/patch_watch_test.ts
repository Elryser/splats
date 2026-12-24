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

/** GitHub, for these folders and the day each was first published. */
const github = (days: Record<string, string>) => (url: string) => {
  const folder = /commits\?path=data\/mush\/(\d+)/.exec(url)?.[1];
  if (!folder) return Promise.resolve(Object.keys(days).map((name) => ({ name, type: "dir" })));
  return days[folder] ? Promise.resolve([{ commit: { committer: { date: "2027-12-31T00:00:00Z" } } }, { commit: { committer: { date: `${days[folder]}T09:00:00Z` } } }]) : Promise.reject(new Error("rate limited"));
};
const watcher = () => {
  const repo = new Repo(openDb(":memory:")), patches: { version: string; date: string }[] = [];
  return { repo, patches, look: (days: Record<string, string>, at: string) => checkNewPatch(repo, github(days), (p) => patches.push(p), "fr-FR", new Date(at)) };
};

Deno.test("SPLATS installed long after its last patch: those released since are added, on their day, without an alert", async () => {
  const w = watcher();
  assertEquals(await w.look({ 1200: "2026-11-18", 1201: "2026-11-25", 1210: "2027-01-28", 1211: "2027-02-04", 1300: "2027-03-01" }, "2027-06-01T10:00:00Z"), null);
  assertEquals(w.patches, [{ version: "12.1.0", date: "2027-01-28" }, { version: "13.0.0", date: "2027-03-01" }], "a fix release is not a balance patch");
});

Deno.test("back after months: every patch missed, and the names of the game read again at once", async () => {
  const w = watcher();
  await w.look({ 1200: "2026-11-18" }, "2026-12-01T10:00:00Z");
  assertEquals(w.repo.getMeta("gameVersionAt"), null);
  const a = await w.look({ 1200: "2026-11-18", 1210: "2027-01-28", 1300: "2027-03-01" }, "2027-03-02T10:00:00Z");
  assertEquals([a?.key, w.patches.map((p) => p.date), w.repo.getMeta("gameVersionAt")], ["patch:13.0.0", ["2027-01-28", "2027-03-01"], "2027-03-02T10:00:00.000Z"]);
});

Deno.test("a fix release says nothing, but its names are read; a day that cannot be known is today for the latest only", async () => {
  const w = watcher();
  await w.look({ 1200: "2026-11-18" }, "2026-12-01T10:00:00Z");
  assertEquals([await w.look({ 1200: "2026-11-18", 1201: "2026-12-10" }, "2026-12-11T10:00:00Z"), w.patches, w.repo.getMeta("gameVersionAt")], [null, [], "2026-12-11T10:00:00.000Z"]);
  await w.look({ 1200: "", 1201: "", 1210: "", 1220: "" }, "2027-02-01T10:00:00Z");
  assertEquals(w.patches, [{ version: "12.2.0", date: "2027-02-01" }]);
});
