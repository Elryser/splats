import { assertEquals } from "./_assert.ts";
import { parseNotes, readLine } from "../app/coach/patch_notes.ts";
import { forMe } from "../app/analyze/patch_for_me.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

/** A page made for the tests, on the plan of Nintendo's: titles with a version and a day, tables, names one under the other. */
const PAGE = `<html><head><style>table{}</style><script>var a = "Ver. 99.0.0 (Released May 1, 2030)";</script></head><body>
<h2>Latest update: Ver.&nbsp;13.0.1 (Released February 9, 2027)</h2><p><strong>General</strong></p><ul><li>Fixed an invented issue.</li></ul>
<h2>Past updates</h2><ul><li><a href="#x">Ver. 13.0.0 (Released February 2, 2027)</a><div>
<p><b>Changes to Multiplayer</b></p>
<table><tbody><tr><th>Weapon</th><th>Change Details</th></tr>
<tr><td>Squeezer<br>Foil Squeezer</td><td>Increased maximum damage from 38.0 to 40.0.<br/>Increased ink consumption by approximately 5%.</td></tr>
<tr><td><p>.52 Gal</p><p>.52&nbsp;Gal Deco</p></td><td>Decreased the radius inked by droplets by approximately 8%.</td></tr></tbody></table>
<table><tr><th>Sub Weapon</th><th>Change Details</th></tr><tr><td>Splash Wall</td><td>Extended the amount of time it takes to deploy by approximately 5/60 second.</td></tr></table>
<p>The points required for the special gauge:</p>
<table><tr><td><b>Weapon</b></td><td><b>Before</b></td><td><b>After</b></td></tr><tr><td>S-BLAST &#39;92</td><td>190</td><td>200</td></tr></table></div></li>
<li>Ver. 12.0.0 (Released November 17, 2026)<table><tr><th>Weapon</th><th>Change Details</th></tr><tr><td>Squeezer</td><td>Something else.</td></tr></table></li></ul></body></html>`;

Deno.test("Nintendo's page: each version with its day and its tables, the names of a cell one by one", () => {
  const n = parseNotes(PAGE);
  assertEquals(n.map((x) => [x.version, x.date, x.changes.length]), [["13.0.1", "2027-02-09", 0], ["13.0.0", "2027-02-02", 4], ["12.0.0", "2026-11-17", 1]]);
  assertEquals(n[1].changes[0], { names: ["Squeezer", "Foil Squeezer"], lines: ["Increased maximum damage from 38.0 to 40.0.", "Increased ink consumption by approximately 5%."] });
  assertEquals(n[1].changes[1].names, [".52 Gal", ".52 Gal Deco"]);
  assertEquals(n[1].changes[3], { names: ["S-BLAST '92"], lines: [], points: [190, 200] });
});

Deno.test("Nintendo's page written another way, or another page: nothing is made up", () => {
  assertEquals(parseNotes("<html><body><h1>Access denied</h1></body></html>"), []);
  assertEquals(parseNotes("<h2>Ver. 13.0.0 (Released Someday 2, 2027)</h2><table><tr><td>a</td></tr></table>"), []);
  assertEquals(parseNotes("<h2>Ver. 13.0.0 (Released May 2, 2027)</h2><table><tr><td>Weapon</td></tr><tr><td>Squeezer</td></tr></table>")[0].changes, []);
});

Deno.test("a line of the page: what it is about, which way, how much, and whether that helps", () => {
  const r = (s: string) => {
    const x = readLine(s);
    return [x.what, x.up, x.good, x.value ?? null];
  };
  assertEquals(r("Increased maximum damage from 38.0 to 40.0."), ["damage", true, true, { from: 38, to: 40 }]);
  assertEquals(r("Decreased ink consumption by approximately 6%."), ["ink", false, true, { pct: 6 }]);
  assertEquals(r("Increased ink consumption by approximately 5%."), ["ink", true, false, { pct: 5 }]);
  assertEquals(r("Decreased the radius inked by spray droplets created by shots by approximately 8%."), ["paint", false, false, { pct: 8 }]);
  assertEquals(r("Extended the amount of time it takes for the wall to deploy after placement by approximately 5/60 second."), ["time", true, false, null]);
  assertEquals(r("Shortened the time before ink begins to recover by approximately 4/60 second."), ["time", false, true, null]);
  assertEquals(r("Increased the firing range by approximately 4%."), ["range", true, true, { pct: 4 }]);
  assertEquals(r("Reduced movement speed while firing by approximately 3%."), ["speed", false, false, { pct: 3 }]);
  assertEquals(r("Increased the durability of the wall from 800 to 850."), ["hp", true, true, { from: 800, to: 850 }]);
  // Not sure: said as a change, never as a gain or a loss.
  assertEquals(r("Increased damage taken by the canopy by approximately 10%."), ["other", null, null, { pct: 10 }]);
  assertEquals(r("Changed the way the effect ends when the player is splatted."), ["other", null, null, null]);
  assertEquals(r("Increased damage at close range, and decreased damage at long range."), ["other", null, null, null]);
});

const P = (i: number, team: string, isSelf: boolean, weaponId: string, outcome: "win" | "loss", specialId = "Sp0"): TeamRow => ({
  key: `m${i}`, outcome, rule: "zones", mode: "x", durationSec: 300, playedAt: `2027-01-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00Z`, team, isSelf, uid: `${team}${weaponId}`, name: "x", weaponId, weaponName: weaponId, specialId, specialName: specialId,
  kills: 1, assists: 1, deaths: 1, specials: 1, paint: 1, crown: false, nameId: "1",
} as TeamRow);

Deno.test("the patch for me: my weapons and their kit first, then what the players who beat me carry, and what touches neither only in the count", () => {
  const rows = Array.from({ length: 40 }, (_, i) => [P(i, "mine", true, i < 34 ? "Gal" : "Rare", i % 2 ? "win" : "loss"), P(i, "mine", false, "Squeezer", i % 2 ? "win" : "loss"), P(i, "other1", false, i % 4 === 0 ? "Squeezer" : "Blast", i % 2 ? "win" : "loss", i % 4 === 0 ? "Sp0" : "SpBlast")]).flat();
  const notes = { version: "13.0.0", date: "2027-02-02", changes: [
    { keys: [{ kind: "weapon" as const, key: "Gal" }], names: [".52 Gal"], lines: ["Decreased the radius inked by droplets by approximately 8%."] },
    { keys: [{ kind: "sub" as const, key: "Wall" }], names: ["Splash Wall"], lines: ["Extended the amount of time it takes to deploy by approximately 5/60 second."] },
    { keys: [{ kind: "weapon" as const, key: "Squeezer" }], names: ["Squeezer"], lines: ["Increased ink consumption by approximately 5%.", "Increased maximum damage from 38.0 to 40.0."] },
    { keys: [{ kind: "special" as const, key: "SpBlast" }], names: ["Kraken"], lines: ["Reduced its movement speed by approximately 3%."] },
    { keys: [{ kind: "weapon" as const, key: "Never" }], names: ["Never met"], lines: ["Changed."], points: [190, 180] as [number, number] },
    { keys: [], names: ["Unknown"], lines: ["Changed."] },
  ] };
  const kits = new Map([["Gal", { subId: "Wall", specialId: "Sp0" }], ["Squeezer", { subId: "Other", specialId: "Sp0" }], ["Blast", { subId: "Other", specialId: "SpBlast" }]]);
  const f = forMe(notes, rows, kits)!;
  assertEquals([f.version, f.total, f.mine.map((x) => x.key), f.theirs.map((x) => [x.key, x.lost, x.lines.map((l) => l.good)])], ["13.0.0", 8, ["Gal", "Wall"], [["Squeezer", 10, [true, false]], ["SpBlast", 10, [true]]]]);
  assertEquals(f.mine.map((x) => [x.of, x.lines.map((l) => l.good)]), [["Gal", [false]], ["Gal", [false]]], "a weaker wall is a loss for the one who carries it");
  assertEquals([f.losses, f.helps, f.hurts], [20, 2, 3]);
  assertEquals(forMe(notes, [], kits), null);
});
