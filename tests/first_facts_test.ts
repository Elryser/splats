import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { row } from "./fixtures/rows.ts";
import { firstFacts } from "../app/analyze/first_facts.ts";
import type { MatchRow } from "../app/types.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 18) + i * 600_000).toISOString();
const ms = (n: number, wins: (i: number) => boolean, extra: (i: number) => Partial<MatchRow> = () => ({}), from = 0) => Array.from({ length: n }, (_, i) => row(at(from + i), wins(i) ? "win" : "loss", extra(i)));
/** The players of each match: me, and in front of me one with my weapon and one regular. */
const team = (rows: MatchRow[], other: (i: number) => { deaths: number; name?: string }): TeamRow[] => rows.flatMap((m, i) => {
  const base = { key: m.key, outcome: m.outcome, rule: m.rule, mode: m.mode, durationSec: 300, playedAt: m.playedAt, weaponId: "W", weaponName: "Weapon", specialId: null, specialName: null, kills: 5, assists: 2, specials: 2, paint: 900, crown: false, nameId: "1" };
  const o = other(i);
  return [{ ...base, team: "mine", isSelf: true, uid: "me", name: "Me", deaths: m.deaths }, { ...base, team: "other1", isSelf: false, uid: o.name ?? `u${i}`, name: o.name ?? `p${i}`, deaths: o.deaths }] as TeamRow[];
});

Deno.test("first facts: your deaths next to those of the players met with the same weapon", () => {
  const rows = ms(20, (i) => i % 2 === 0, () => ({ deaths: 5 })), f = firstFacts(rows, team(rows, () => ({ deaths: 7 })));
  const d = f.find((x) => x.kind === "deaths")!;
  assertEquals(d, { kind: "deaths", weaponId: "W", weaponName: "Weapon", mine: 5, theirs: 7, n: 20, others: 20 });
  assertEquals(firstFacts(rows.slice(0, 6), team(rows.slice(0, 6), () => ({ deaths: 7 }))).some((x) => x.kind === "deaths"), false, "six matches say nothing");
});

Deno.test("first facts: the mode one wins the most, and the one one plays the most when it is another", () => {
  const rows = [...ms(17, (i) => i < 12, () => ({ rule: "zones" })), ...ms(25, (i) => i % 2 === 0, () => ({ rule: "tower" }), 20)];
  const m = firstFacts(rows, team(rows, () => ({ deaths: 4 }))).find((x) => x.kind === "mode")!;
  assertEquals(m, { kind: "mode", rule: "zones", wins: 12, losses: 5, most: "tower" });
  const one = ms(20, (i) => i < 12);
  assertEquals(firstFacts(one, team(one, () => ({ deaths: 4 }))).find((x) => x.kind === "mode"), undefined, "one mode only: nothing to compare");
});

Deno.test("first facts: the same player in front, again", () => {
  const rows = ms(20, (i) => i % 2 === 0), f = firstFacts(rows, team(rows, (i) => ({ deaths: 4, name: [3, 4, 9].includes(i) ? "Again" : undefined })));
  assertEquals(f.find((x) => x.kind === "again"), { kind: "again", name: "Again", n: 3, lost: 2 });
});

Deno.test("first facts: the longest run of wins and the K.O.s when the rest is missing, three at most", () => {
  const rows = ms(9, (i) => i > 1 && i < 8, (i) => ({ knockout: i > 4 && i < 8 ? "win" : null })), f = firstFacts(rows, team(rows, () => ({ deaths: 4 })));
  assertEquals(f, [{ kind: "streak", n: 6 }, { kind: "ko", n: 3, wins: 6 }]);
  assertEquals(firstFacts([], []), []);
});

Deno.test("first facts: the first evening asks for them", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47325;
  await app.sync!.runOnce();
  const r = await (await handle(new Request(`http://127.0.0.1:${PORT}/api/first-facts`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT)).json();
  assertEquals(r.facts.length, 3);
});
