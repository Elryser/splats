import { assert_, assertEquals } from "./_assert.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import type { MatchRow, Rule } from "../app/types.ts";
import type { RotationSlot } from "../app/schedules/schedules.ts";
import { choosePick, clearPlan, fillPlan, noteAlerts, noteLines, pageOf, readBook, weaponMap, writeNote } from "../app/analyze/map_book.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { phoneMayWrite } from "../app/server/phone.ts";

const ACC = "a", id = (s: string) => btoa(s);
const [GAL, CAL, SPL] = ["Weapon-50", "Weapon-300", "Weapon-40"].map(id), [MAHI, NARVAL, MAKO, HAGGLE] = [1, 2, 3, 4].map((n) => id(`VsStage-${n}`));
let k = 0;
const row = (weaponId: string, stageId: string, win: boolean, rule: Rule = "zones", mode = "x") => ({ key: `k${++k}`, weaponId, weaponName: weaponId, stageId, stageName: stageId, rule, mode, outcome: win ? "win" : "loss", playedAt: new Date(2026, 11, 1, 0, k).toISOString() }) as unknown as MatchRow;
const many = (n: number, wins: number, weapon: string, stage: string, rule?: Rule) => Array.from({ length: n }, (_, i) => row(weapon, stage, i < wins, rule));

Deno.test("weapons on each map: the most played first, every map there, the best one when there is a choice", () => {
  const rows = [...many(20, 14, GAL, MAHI), ...many(12, 3, CAL, MAHI), ...many(9, 8, CAL, NARVAL), ...many(10, 4, GAL, NARVAL), ...many(2, 2, SPL, NARVAL), ...many(8, 8, SPL, MAHI, "tower")];
  const m = weaponMap(rows, "zones", [MAHI, NARVAL, MAKO]);
  assertEquals(m.weapons.map((w) => [w.weaponId, w.wr.n]), [[GAL, 30], [CAL, 21], [SPL, 2]]);
  assertEquals(m.rows.map((r) => [r.stageId, r.n, r.best, r.cells.map((c) => [c.wr.wins, c.wr.n, c.low])]), [
    [MAHI, 32, GAL, [[14, 20, false], [3, 12, false], [0, 0, true]]], [NARVAL, 21, CAL, [[4, 10, false], [8, 9, true], [2, 2, true]]], [MAKO, 0, null, [[0, 0, true], [0, 0, true], [0, 0, true]]],
  ]);
  // Five matches there at least: two wins out of two do not make a best weapon.
  assertEquals(weaponMap([...many(20, 14, GAL, MAHI), ...many(9, 8, CAL, NARVAL), ...many(2, 2, CAL, MAHI)], "zones", []).rows[0].best, null);
  // With one weapon only, it is the best of nothing.
  assertEquals(weaponMap(many(30, 20, GAL, MAHI), "zones", []).rows[0].best, null);
});

Deno.test("the plan: chosen by hand, filled where nothing was, emptied for one mode", () => {
  const repo = new Repo(openDb(":memory:")), rows = [...many(20, 14, GAL, MAHI), ...many(12, 3, CAL, MAHI), ...many(9, 8, CAL, NARVAL), ...many(10, 4, GAL, NARVAL)];
  assertEquals([choosePick(repo, ACC, "zones", MAHI, SPL), choosePick(repo, ACC, "salmon", MAHI, SPL), choosePick(repo, ACC, "zones", "<b>", SPL), choosePick(repo, ACC, "tower", MAHI, CAL)], [true, false, false, true]);
  assertEquals(fillPlan(repo, ACC, "zones", rows, [MAHI, NARVAL, MAKO]), 2);
  const b = readBook(repo, ACC);
  // Mahi-Mahi keeps what was chosen; the map never played gets the weapon that does best in the mode.
  assertEquals([pageOf(b, "zones", MAHI).pick, pageOf(b, "zones", NARVAL).pick, pageOf(b, "tower", MAHI).pick, !!pageOf(b, "zones", MAKO).pick], [SPL, CAL, CAL, true]);
  clearPlan(repo, ACC, "zones");
  assertEquals(readBook(repo, ACC).plan, { [`tower|${MAHI}`]: CAL });
  choosePick(repo, ACC, "tower", MAHI, null);
  assertEquals([readBook(repo, ACC).plan, fillPlan(repo, ACC, "clams", rows, [MAHI])], [{}, 0]);
});

Deno.test("the notes come back when the rotation starts in the mode being played, and only then", () => {
  const repo = new Repo(openDb(":memory:"));
  assertEquals([writeNote(repo, ACC, null, MAHI, "  Passer   par la gauche \n\n\n\n au départ "), writeNote(repo, ACC, "zones", MAHI, "Garder la hauteur"), writeNote(repo, ACC, "tower", NARVAL, "x".repeat(400)), writeNote(repo, ACC, "zones", 3, "a")], [true, true, true, false]);
  const b = readBook(repo, ACC);
  assertEquals([pageOf(b, "zones", MAHI).notes, pageOf(b, "clams", MAHI).notes.length, b.notes[`tower|${NARVAL}`].length], [["Passer par la gauche\n\nau départ", "Garder la hauteur"], 1, 240]);
  const start = new Date(2026, 11, 28, 21), slot = (mode: string, rule: Rule, stages: string[]) => ({ mode, rule, start: start.toISOString(), end: new Date(start.getTime() + 7200_000).toISOString(), stages: stages.map((s) => ({ id: s, name: s === MAHI ? "Mahi-Mahi" : "Autre", img: null })) }) as unknown as RotationSlot;
  const slots = [slot("x", "zones", [MAHI, HAGGLE]), slot("anarchy_open", "zones", [MAHI, HAGGLE]), slot("x", "clams", [HAGGLE])], at = (min: number) => new Date(start.getTime() + min * 60_000);
  const last = { mode: "x" as const, playedAt: at(-6).toISOString() }, a = noteAlerts(b, slots, last, at(1), "fr-FR");
  assertEquals(a.map((x) => [x.key, x.body]), [[`mapnotes:x:zones:${start.toISOString()}`, "Mahi-Mahi : Passer par la gauche au départ Garder la hauteur"]]);
  assertEquals([noteAlerts(b, slots, last, at(12), "fr-FR").length, noteAlerts(b, slots, { ...last, playedAt: at(-90).toISOString() }, at(1), "fr-FR").length, noteAlerts(b, slots, null, at(1), "fr-FR").length], [0, 0, 0]);
  // Already told with the rotation's own notice.
  assertEquals([noteAlerts(b, slots, last, at(1), "fr-FR", [`rotation:x:zones:${start.toISOString()}`]).length, noteLines(b, slots[2])], [0, ""]);
  writeNote(repo, ACC, "zones", MAHI, " ");
  assertEquals(pageOf(readBook(repo, ACC), "zones", MAHI).notes.length, 1);
});

Deno.test("the book of maps, as the pages ask for it", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const ask = async (path: string, body?: unknown, readOnly = false) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body === undefined ? "GET" : "POST", headers: { "x-splats": "1", "content-type": "application/json", host: "127.0.0.1:47391" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, 47391, { readOnly });
    return { status: r.status, d: await r.json() };
  };
  const t = (await ask("/api/weapon-map?rule=zones")).d, first = t.rows[0];
  assert_(t.weapons.length > 0 && t.rows.length > 3 && first.cells.length === t.weapons.length && first.pick === null, JSON.stringify(first));
  assertEquals((await ask("/api/weapon-map?rule=salmon")).status, 400);
  // Chosen from the phone, seen on the page and on the rotations.
  assertEquals([phoneMayWrite("POST", "/api/map-book/pick"), phoneMayWrite("POST", "/api/map-book/note"), phoneMayWrite("POST", "/api/map-book/clear"), phoneMayWrite("POST", "/api/map-book/pick/x")], [true, true, false, false]);
  await ask("/api/map-book/pick", { rule: "zones", stageId: first.stageId, weaponId: t.weapons[0].weaponId }, true);
  await ask("/api/map-book/note", { rule: null, stageId: first.stageId, text: "Par la gauche" }, true);
  assertEquals([(await ask("/api/weapon-map?rule=zones")).d.rows.find((r: { stageId: string }) => r.stageId === first.stageId).pick.weaponId, (await ask("/api/map-book")).d.notes], [t.weapons[0].weaponId, { [`*|${first.stageId}`]: "Par la gauche" }]);
  assertEquals([(await ask("/api/map-book/pick", { rule: "zones" })).status, (await ask("/api/map-book/clear", { rule: "zones" }, true)).status, (await ask("/api/map-book/clear", { rule: "zones" })).d.plan], [400, 403, {}]);
  app.close();
});
