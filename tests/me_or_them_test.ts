import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { meOrThem } from "../app/analyze/me_or_them.ts";
import { cleanDuel, duelState, eligible, type Duel } from "../app/analyze/duo_duel.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

type Line = { k: number; a: number; d: number; s?: number };
const T0 = Date.UTC(2026, 11, 2, 18);
const match = (i: number, won: boolean, me: Line, mates: Line[], o: { mode?: string; ids?: string[]; min?: number } = {}): TeamRow[] => {
  const at = new Date(T0 + i * 8 * 60_000).toISOString();
  const base = { key: `m${String(i).padStart(4, "0")}`, playedAt: at, outcome: won ? "win" : "loss", rule: "zones", mode: o.mode ?? "x", durationSec: (o.min ?? 5) * 60, weaponId: "W", weaponName: "W", specialId: null, specialName: null, paint: 900, crown: false, nameId: "1", team: "mine" };
  const line = (l: Line) => ({ kills: l.k, assists: l.a, deaths: l.d, specials: l.s ?? 3 });
  return [{ ...base, isSelf: true, uid: "me", name: "Moi", ...line(me) }, ...mates.map((l, k) => ({ ...base, isSelf: false, uid: o.ids?.[k] ?? `r${i}-${k}`, name: o.ids?.[k] ?? `r${k}`, ...line(l) }))] as TeamRow[];
};
const three = (l: Line) => [l, l, l];
/** Real matches are never twice the same: a small wave on the deaths. */
const w = (i: number) => (i % 3) - 1;

Deno.test("me or them: what a kill is worth in deaths, won and lost, me next to an average teammate", () => {
  const rows = Array.from({ length: 60 }, (_, i) => i % 2 ? match(i, true, { k: 8, a: 2, d: 5 + w(i) }, three({ k: 7, a: 3, d: 5 + w(i) })) : match(i, false, { k: 6, a: 2, d: 8 + w(i) }, three({ k: 4, a: 1, d: 10 + w(i) }))).flat();
  const m = meOrThem(rows)!;
  assertEquals([m.n, m.wins, m.losses, m.me, m.them], [60, 30, 30, { win: 2, loss: 1 }, { win: 2, loss: 0.5 }]);
  assertEquals([m.verdict, m.change], ["hold", null], "they fall more than me on everything: nothing to point at");
});

Deno.test("me or them: the part that is mine to change is the one that moves more for me than for them", () => {
  const rows = Array.from({ length: 60 }, (_, i) => i % 2 ? match(i, true, { k: 8, a: 2, d: 5 + w(i) }, three({ k: 7, a: 3, d: 5 + w(i + 1) })) : match(i, false, { k: 6, a: 2, d: 9 + w(i) }, three({ k: 5, a: 2, d: 6 + w(i + 1) }))).flat();
  const m = meOrThem(rows)!;
  assertEquals([m.verdict, m.change], ["drop", { what: "deaths", me: 4, them: 1, sure: true }]);
});

Deno.test("me or them: by the minute, since a knockout is short; ranked without friends only; and not from a handful", () => {
  const short = Array.from({ length: 40 }, (_, i) => i % 2 ? match(i, true, { k: 10, a: 0, d: 5 }, three({ k: 10, a: 0, d: 5 })) : match(i, false, { k: 5, a: 0, d: 2.5 }, three({ k: 5, a: 0, d: 2.5 }), { min: 2.5 })).flat();
  assertEquals([meOrThem(short)!.verdict, meOrThem(short)!.change], ["same", null], "half the deaths in half the time is the same");
  const all = Array.from({ length: 40 }, (_, i) => match(i, i % 2 > 0, { k: 5, a: 1, d: 4 }, three({ k: 5, a: 1, d: 4 }), { mode: i % 4 < 2 ? "private" : "turf" })).flat();
  assertEquals(meOrThem(all), null);
  assertEquals(meOrThem(short.slice(0, 60)), null);
});

const LUZ = "luz";
const pairOf = (n: number, from: number, me: (i: number) => number, her: (i: number) => number) => Array.from({ length: n }, (_, i) => match(from + i, i % 2 > 0, { k: 5, a: 2, d: me(i) }, [{ k: 5, a: 2, d: her(i) }, { k: 5, a: 2, d: 6 }, { k: 5, a: 2, d: 6 }], { ids: [LUZ] })).flat();
const at = (i: number) => new Date(T0 + i * 8 * 60_000 - 1000).toISOString();

Deno.test("a duel for two: each against their own average with the other, over their X matches as a pair", () => {
  const rows = [...pairOf(20, 0, () => 6, () => 10), ...pairOf(6, 20, () => 5, () => 8)], d: Duel = { id: "1", partner: LUZ, name: "Luz", what: "deaths", from: at(20), n: 15 };
  const s = duelState(rows, d);
  assertEquals([s.played, s.left, s.over], [6, 9, false]);
  assertEquals([s.me, s.them], [{ before: 6, now: 5, change: -0.167 }, { before: 10, now: 8, change: -0.2 }]);
  assertEquals(s.ahead, "them", "less often dead than usual, by more");
  const done = duelState([...pairOf(20, 0, () => 6, () => 10), ...pairOf(18, 20, () => 4, () => 9)], d);
  assertEquals([done.played, done.left, done.over, done.ahead], [15, 0, true, "me"]);
  assertEquals(duelState(rows, { ...d, what: "ka" }).ahead, null, "nobody moved");
});

Deno.test("a duel for two: only with a partner of ten X matches at least", () => {
  assertEquals(eligible([...pairOf(12, 0, () => 6, () => 10)]).map((p) => [p.id, p.matches, p.need]), [[LUZ, 12, 0]]);
  assertEquals(eligible(pairOf(4, 0, () => 6, () => 10)).map((p) => p.need), [6]);
  assertEquals(eligible([]), []);
  assertEquals([cleanDuel({ partner: LUZ, what: "deaths" }), cleanDuel({ partner: LUZ, what: "hats" }), cleanDuel({ what: "ka" })], [{ partner: LUZ, what: "deaths" }, null, null]);
});

Deno.test("a duel for two: started from the page with a partner who has enough matches, one at a time, and put away", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47329, rows = pairOf(20, 0, () => 6, () => 10), real = app.repo.teamRows.bind(app.repo);
  app.repo.teamRows = (f) => (f.modes?.join() === "x" ? rows : real(f));
  const post = async (body: unknown) => {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/duo/duel`, { method: "POST", headers: { host: `127.0.0.1:${PORT}`, "content-type": "application/json", "x-splats": "1" }, body: JSON.stringify(body) }), app, PORT);
    return { status: r.status, d: await r.json() };
  };
  assertEquals([(await post({ partner: "nobody", what: "deaths" })).status, (await post({ partner: LUZ, what: "hats" })).status], [400, 400]);
  const a = (await post({ partner: LUZ, what: "deaths" })).d;
  assertEquals([a.duel.name, a.duel.what, a.duel.played, a.duel.me.before, a.duel.them.before, a.rivals[0].need], ["luz", "deaths", 0, 6, 10, 0]);
  assertEquals((await post({ partner: LUZ, what: "ka" })).d.duel.what, "ka");
  assertEquals((await post({ stop: true })).d.duel.what, "deaths", "the one before it is back in sight");
  assertEquals((await post({ stop: true })).d.duel, null);
});
