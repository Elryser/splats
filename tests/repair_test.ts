import { assert_, assertEquals } from "./_assert.ts";
import { nextVersion, repair, type Repo, risks, tell } from "../scripts/repair.ts";

const theirs = (was: Record<string, string>, now: Record<string, string>): Repo => ({ head: "new", read: (c, f) => Promise.resolve((c === "new" ? now : was)[f] ?? null) });
const never = () => Promise.reject(new Error("nothing to merge"));
const START = ["src/a.ts"], was = { "src/a.ts": `import { b } from "./b.ts";\n`, "src/b.ts": "export const b = 1;\n", "src/other.ts": "x" };

Deno.test("a repair takes what s3si.ts changed, and the files its changes call for", async () => {
  const mine = new Map(Object.entries({ ...was, BASE: "old" }));
  const now = { ...was, "src/b.ts": `import { c } from "./sub/c.ts";\nexport const b = c;\n`, "src/sub/c.ts": `import "../d.ts";\nexport const c = 2;\n`, "src/d.ts": "", "src/unused.ts": "never asked for" };
  const r = await repair(mine, "old", theirs(was, now), START, never);
  assertEquals([r.state, r.changed, r.added.sort()], ["ok", ["src/b.ts"], ["src/d.ts", "src/sub/c.ts"]]);
  assertEquals(mine.get("src/b.ts"), was["src/b.ts"], "nothing is written before everything is known");
});

Deno.test("SPLATS's own changes are kept; two changes in one place stop it, unless SPLATS never runs that file", async () => {
  const mine = new Map(Object.entries({ ...was, "src/b.ts": "export const b = 1; // SPLATS\n", "src/other.ts": "mine" })), now = { ...was, "src/b.ts": "export const b = 2;\n", "src/other.ts": "theirs" };
  const good = await repair(mine, "old", theirs(was, now), START, (ours, base, their) => Promise.resolve(ours === "mine" ? null : `${ours}|${base}|${their}`));
  assertEquals([good.state, good.files.get("src/b.ts"), good.files.get("src/other.ts")], ["ok", "export const b = 1; // SPLATS\n|export const b = 1;\n|export const b = 2;\n", "mine"]);
  const bad = await repair(mine, "old", theirs(was, now), START, () => Promise.resolve(null));
  assertEquals([bad.state, bad.conflicts], ["conflict", ["src/b.ts"]]);
});

Deno.test("nothing new for SPLATS is said so, whatever s3si.ts did elsewhere", async () => {
  const r = await repair(new Map(Object.entries(was)), "old", theirs(was, { ...was, "src/other.ts": "y" }), START, never);
  assertEquals([r.state, r.changed], ["nothing", ["src/other.ts"]]);
});

Deno.test("a new place to talk to, or a new power, waits for somebody to look", async () => {
  const mine = new Map(Object.entries({ ...was, "src/b.ts": `fetch("https://api.nintendo.net/x")` })), base = { ...was, "src/b.ts": `fetch("https://api.nintendo.net/x")` };
  const with_ = (b: string, force = false) => repair(mine, "old", theirs(base, { ...base, "src/b.ts": b }), START, never, force);
  assertEquals((await with_(`fetch("https://api.nintendo.net/y")`)).state, "ok");
  const r = await with_(`fetch("https://Evil.example/y"); new Deno.Command("x")`);
  assertEquals([r.state, r.doubts], ["doubt", ["parle à evil.example", "utilise Deno.Command"]]);
  assertEquals((await with_(`fetch("https://evil.example/y")`, true)).state, "ok");
  assertEquals([...risks("eval (x)")], ["utilise eval"]);
});

Deno.test("the version goes up only when this one is at the players'", () => {
  assertEquals([nextVersion("1.9.3", "1.9.3"), nextVersion("1.9.3", "1.9.2"), nextVersion("1.9.9", "1.9.9"), nextVersion("1.9.3", null)], ["1.9.4", "1.9.3", "1.9.10", "1.9.3"]);
});

Deno.test("the four endings say what to do next", () => {
  const r = { changed: ["a"], added: [], conflicts: ["src/b.ts"], doubts: ["parle à x.example"], files: new Map() }, say = (state: "nothing" | "conflict" | "doubt" | "ok") => tell({ ...r, state }, "1.9.4", "aaaaaaaaaaaaaa", "bbbbbbbbbbbbbb");
  assert_(say("nothing").includes("relance « réparer » demain"));
  assert_(say("conflict").includes("- src/b.ts") && say("conflict").includes("compare/aaaaaaaaaa...bbbbbbbbbb"));
  assert_(say("doubt").includes("- parle à x.example"));
  assert_(say("ok").includes("SPLATS-1.9.4-Setup"));
});

Deno.test("the copy says which s3si.ts it comes from", async () => {
  assert_(/^[0-9a-f]{40}$/.test((await Deno.readTextFile(new URL("../vendor/s3si/BASE", import.meta.url))).trim()));
});
