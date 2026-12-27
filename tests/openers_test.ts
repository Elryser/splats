import { assertEquals } from "./_assert.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { readPatchNotes, storedNotes } from "../app/coach/patch_read.ts";
import { NOTES_URL } from "../app/coach/patch_notes.ts";
import { addReminder, dueReminders } from "../app/coach/reminders.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { RotationSlot } from "../app/schedules/schedules.ts";

const page = (v: string, day: string, rows = "<tr><td>.52 Gal<br>.52 Gal Deco</td><td>Decreased the radius inked by droplets by approximately 8%.</td></tr><tr><td>Brand New Gun</td><td>Increased maximum damage by approximately 4%.</td></tr>") =>
  `<h2>Latest update: Ver. ${v} (Released ${day})</h2><table><tr><th>Weapon</th><th>Change Details</th></tr>${rows}</table>`;
const web = (html: string, main: Record<string, string> = { Gal_00: ".52 Gal", Gal_01: ".52 Gal Deco" }) => {
  const asked: string[] = [];
  return {
    asked,
    text: (u: string) => (asked.push(u), Promise.resolve(html)),
    json: (u: string) => {
      asked.push(u.split("/").at(-1)!);
      if (u.includes("contents/data/mush")) return Promise.resolve([{ name: "1300", type: "dir" }]);
      if (u.endsWith("USen.json")) return Promise.resolve({ "CommonMsg/Weapon/WeaponName_Main": main });
      if (u.endsWith("WeaponInfoMain.json")) return Promise.resolve(Object.keys(main).map((k, i) => ({ Id: 50 + i, __RowId: k })));
      return Promise.resolve([]);
    },
  };
};

Deno.test("the patch's notes: read once a day, the names turned into the game's own keys", async () => {
  const repo = new Repo(openDb(":memory:")), a = web(page("13.0.0", "February 2, 2027"));
  const n = await readPatchNotes(repo, a, new Date("2027-02-03T10:00:00Z"));
  assertEquals([n?.version, n?.date, n?.changes.map((c) => c.keys.map((k) => [k.kind, atob(k.key)]))], ["13.0.0", "2027-02-02", [[["weapon", "Weapon-50"], ["weapon", "Weapon-51"]], []]]);
  assertEquals(a.asked[0], NOTES_URL);
  const same = web(page("13.0.0", "February 2, 2027"));
  assertEquals([await readPatchNotes(repo, same, new Date("2027-02-03T20:00:00Z")), same.asked], [null, []], "the same day: nothing is asked");
  // The next day, a name that was not in the published tables yet is looked for again.
  const later = web(page("13.0.0", "February 2, 2027"), { Gal_00: ".52 Gal", Gal_01: ".52 Gal Deco", New_00: "Brand New Gun" });
  assertEquals(await readPatchNotes(repo, later, new Date("2027-02-04T20:00:00Z")), null, "the same patch is not news twice");
  assertEquals(storedNotes(repo)!.changes[1].keys.map((k) => atob(k.key)), ["Weapon-52"]);
  const known = web(page("13.0.0", "February 2, 2027"));
  await readPatchNotes(repo, known, new Date("2027-02-06T20:00:00Z"));
  assertEquals(known.asked, [NOTES_URL], "every name known: the tables are not downloaded again");
});

Deno.test("the patch's notes: a page that cannot be read, or without a table, leaves what was read before", async () => {
  const repo = new Repo(openDb(":memory:"));
  await readPatchNotes(repo, web(page("13.0.0", "February 2, 2027")), new Date("2027-02-03T10:00:00Z"));
  assertEquals(await readPatchNotes(repo, web("<h1>Denied</h1>"), new Date("2027-02-05T10:00:00Z")), null);
  assertEquals(await readPatchNotes(repo, web(page("13.0.1", "February 9, 2027", "")), new Date("2027-02-10T10:00:00Z")), null, "a fix release has nothing to say");
  assertEquals(storedNotes(repo)!.version, "13.0.0");
  repo.setMeta("patchNotes", "{broken");
  assertEquals(storedNotes(repo), null);
});

const slot = (start: string): RotationSlot => ({ mode: "anarchy_open", rule: "zones", start, end: new Date(Date.parse(start) + 7200_000).toISOString(), stages: [{ id: "A", name: "Map A", img: null }], event: null, variant: null });

Deno.test("a reminder: this rotation only, once, and forgotten when it was missed", () => {
  const repo = new Repo(openDb(":memory:")), at = "2027-02-03T18:00:00.000Z", slots = [slot(at), slot("2027-02-04T18:00:00.000Z")], rate = () => ({ n: 0, rate: null });
  const now = new Date("2027-02-03T10:00:00Z");
  assertEquals(addReminder(repo, { mode: "anarchy_open", rule: "zones", start: at }, slots, now), true);
  assertEquals(addReminder(repo, { mode: "anarchy_open", rule: "clams", start: at }, slots, now), false, "a rotation that does not exist");
  assertEquals(dueReminders(repo, slots, new Date("2027-02-03T12:00:00Z"), rate, "fr-FR"), []);
  const due = dueReminders(repo, slots, new Date("2027-02-03T18:00:30Z"), rate, "fr-FR");
  assertEquals(due.map((a) => [a.key, a.body.includes("Map A")]), [[`rotation:anarchy_open:zones:${at}`, true]]);
  assertEquals(dueReminders(repo, slots, new Date("2027-02-03T18:01:30Z"), rate, "fr-FR"), []);
  addReminder(repo, { mode: "anarchy_open", rule: "zones", start: "2027-02-04T18:00:00.000Z" }, slots, now);
  assertEquals(dueReminders(repo, slots, new Date("2027-02-04T20:00:00Z"), rate, "fr-FR"), [], "the PC was off: too late to say it");
  assertEquals(repo.getMeta("reminders"), "[]");
});

Deno.test("at the opening: after the first sync, one window, once", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47326;
  const ask = async (path: string, body?: unknown) => await (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method: body ? "POST" : "GET", headers: { host: `127.0.0.1:${PORT}`, "content-type": "application/json", "x-splats": "1" }, body: body ? JSON.stringify(body) : undefined }), app, PORT)).json();
  assertEquals(await ask("/api/openers"), { wait: true });
  await app.sync!.runOnce();
  assertEquals(await ask("/api/openers"), {}, "played today, no patch read");
  const me = app.repo.teamRows({ accountId: app.accountId! }).filter((r) => r.isSelf).at(-1)!;
  app.repo.setMeta("patchNotes", JSON.stringify({ version: "13.0.0", date: new Date().toISOString().slice(0, 10), changes: [{ names: ["X"], lines: ["Increased the firing range by approximately 4%."], keys: [{ kind: "weapon", key: me.weaponId }] }] }));
  const o = await ask("/api/openers");
  assertEquals([o.back, o.patch.version, o.patch.mine[0].name.length > 0, o.patch.mine[0].lines[0].good], [undefined, "13.0.0", true, true]);
  await ask("/api/openers/seen", { patch: "13.0.0" });
  assertEquals(await ask("/api/openers"), {});
  assertEquals((await ask("/api/patch-notes")).version, "13.0.0", "still there for the analysis page");
});
