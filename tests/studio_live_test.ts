import { stageIdOf } from "../app/ui/js/plans.js";
import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { cleanLive, Live } from "../app/film/live.ts";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { draw, type Look, type Place } from "./vision_draw.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const W = 1280, H = 720, UP: Place[] = Array(8).fill("up"), inside = (l: [number, number][], t: number) => l.some(([a, b]) => t >= a && t < b);
const bmp = (strip: Uint8ClampedArray) => {
  const line = W * 3, out = new Uint8Array(54 + line * H).fill(60), v = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  v.setUint32(2, out.length, true), v.setUint32(10, 54, true), v.setUint32(14, 40, true), v.setInt32(18, W, true), v.setInt32(22, H, true), v.setUint16(26, 1, true), v.setUint16(28, 24, true);
  for (let y = 0; y < STRIP.h; y++) for (let x = 0; x < STRIP.w; x++) for (let k = 0; k < 3; k++) out[54 + (H - 1 - STRIP.y - y) * line + (STRIP.x + x) * 3 + k] = strip[(y * STRIP.w + x) * 4 + 2 - k];
  return out;
};
/** SPLATS and OBS in front of a game: `at(t)` says what the picture shows at each second. */
async function studio(at: (t: number) => Partial<Look> | null, show: Record<string, unknown>) {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), acc = app.accountId!, r = app.studio.reading;
  let t = 0, seed = 0, told: Promise<void> | null = null;
  const live = new Live({
    shot: () => {
      const look = at(t);
      return Promise.resolve(bmp(draw({ sec: 0, places: UP, map: !look, seed: ++seed, ...(look ?? {}) } as Look)));
    },
    sources: () => Promise.resolve([{ name: "Switch", kind: "dshow_input" }]), linked: () => true, prefs: () => cleanLive({ on: true, source: "Switch" }), known: () => [], film: () => null, art: () => Promise.resolve(new Map()),
    now: () => t, wall: () => 1_800_000_000_000 + t * 1000, casting: () => r.casting(), onBegin: (start) => r.begin(start), onGoing: () => r.going(), onJudged: (raw, won, share) => void r.judged(raw, won, share), onWide: (px, when) => void r.wide(px, when), onOver: (m) => void (told = r.over(m)),
  });
  Object.assign(app.live as Any, { live });
  const ask = async (path: string, body?: unknown) => {
    const x = await handle(new Request(`http://127.0.0.1:47392${path}`, { method: body === undefined ? "GET" : "POST", headers: { "x-splats": "1", "content-type": "application/json", host: "127.0.0.1:47392" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, 47392);
    return { status: x.status, d: await x.json() as Any };
  };
  await ask("/api/studio", { bo: 3, a: { name: "Night Reef" }, b: { name: "Nautilus" }, ...show });
  await ask("/api/studio/scene", { scene: "teams" });
  return { app, acc, ask, live, r, show: () => app.studio.show(acc), async go(to: number, each?: (t: number) => Promise<void> | void) {
    for (; t < to; t = Math.round((t + 0.25) * 100) / 100) {
      await live.look();
      await each?.(t);
    }
    // The end of a match is told once its weapons were compared, one after the other.
    await told;
    await new Promise((ok) => setTimeout(ok, 30));
  } };
}
/** A match that starts at `from` and stops after `len` seconds; the counters go down as `left` says. */
const match = (from: number, len: number, left: (m: number) => [number, number], down: [number, number][][] = []) => (t: number): Partial<Look> | null => {
  const m = t - from;
  return m < -3 || m >= len ? null : { sec: Math.floor(300 - Math.max(0, m)), places: UP.map((_, k) => (inside(down[k] ?? [], m) ? "down" : "up") as Place), counts: left(Math.max(0, m)) };
};

Deno.test("a caster who only watches: the studio follows the match, counts it when it ends, and changes scene", async () => {
  // The four on the left take their counter to zero after 70 seconds.
  const down: [number, number][][] = [[], [], [], [], [[20, 28]], [[21, 29]], [[22, 30]], []], s = await studio(match(6, 70, (m) => [Math.max(0, Math.round(100 - m * 1.5)), m > 30 ? 88 : 100], down), { own: null });
  assertEquals([s.r.casting(), s.show().scene], [true, "teams"]);
  let seen: Any = null;
  await s.go(40, async (t) => {
    if (t === 32) {
      await s.r.tick();
      seen = (await s.ask("/api/studio/read")).d;
    }
  });
  assertEquals([s.show().scene, seen.mode, seen.casting], ["live", "watch", true]);
  assertEquals([seen.match.rule, seen.match.four[0].side, seen.match.four[1].side, seen.match.four[1].up], ["zones", "a", "b", 1]);
  assert_(Math.abs(seen.match.t - 26) < 2 && seen.match.four[0].left! < 70 && seen.facts.some((f: Any) => f.side === "b" && f.text.startsWith("Nautilus")), JSON.stringify(seen));
  await s.go(90);
  const g = s.show().games[0];
  assertEquals([g.winner, g.ko, g.a, g.b, g.rule, g.read, s.show().scene], ["a", true, 100, 12, "zones", true, "between"]);
  assertEquals(g.players, null, "without a weapon nor a name, a player is nobody");
  // What the map was made of is there to be said, until the next match is on (1.9.8).
  const say = async () => (await s.ask("/api/studio")).d.points.find((p: Any) => p.id === "turn"), told = await say();
  assertEquals([told?.value, told?.text.includes("Night Reef"), /à \d:\d\d,/.test(told?.text ?? "")], ["+100", true, true], JSON.stringify(told));
  (s.r as Any).match = seen.match;
  assertEquals(await say(), undefined);
  (s.r as Any).match = null;
  // Shown again between two maps, whole or in part: it is on the score already.
  assertEquals(s.r.asked, null);
  assert_(Math.abs(g.sec! - 70) < 3, String(g.sec));
  // The same point by hand, just after: once is enough. And if the two teams were the other way round, one touch says it.
  s.app.studio.write(s.acc, { ...s.show(), games: s.show().games.map((x, i) => (i ? x : { ...x, at: new Date().toISOString() })) });
  assertEquals((await s.ask("/api/studio/game", { side: "a" })).d.code, "counted");
  assertEquals((await s.ask("/api/studio/read", { turn: true })).d.score, { a: 0, b: 1 });
  s.app.close();
});

Deno.test("1.9.7: joined in the middle of a match, the point counts and the numbers of the players do not", async () => {
  // The four on the left take their counter to zero 70 seconds after the picture starts, whether it is the start of the match or two minutes later.
  for (const late of [0, 150]) {
    const from = 6 - late, s = await studio((t) => (t < 4 ? null : match(from, late + 70, (m) => [Math.max(0, Math.round(100 - Math.max(0, m - late) * 1.5)), 90], [[], [], [], [], [[late + 20, late + 28]]])(t)), { own: null });
    Object.assign(s.live as Any, { likes: () => Promise.resolve(UP.map((_, k) => ({ [btoa(`Weapon-${[50, 40, 70, 90, 100, 210, 250, 10][k]}`)]: 0.9 }))) });
    await s.go(90);
    const g = s.show().games[0];
    assertEquals([late, g.winner, g.ko, g.players?.length], [late, "a", true, 8]);
    assertEquals([late, g.players!.map((p) => p.deaths), g.players!.every((p) => p.name === "")], [late, late ? Array(8).fill(null) : [0, 0, 0, 0, 1, 0, 0, 0], true]);
    s.app.close();
  }
});

Deno.test("a match being played shows nothing before its end; equal counters, and the caster is asked", async () => {
  // Played from 1:00 to the end of the time.
  const s = await studio((t) => (t < 6 || t >= 66 ? null : { sec: Math.max(0, Math.ceil(66 - t)), places: UP, counts: [100, t > 26 ? 70 : 100] }), { own: "b" });
  await s.go(40, async (t) => {
    if (t !== 30) return;
    const d = (await s.ask("/api/studio/read")).d;
    assertEquals([d.mode, d.casting, d.match, d.facts], ["play", false, null, []]);
  });
  await s.go(90);
  // Yours is the team on the left: Nautilus lost it.
  assertEquals([s.show().games[0].winner, s.show().games[0].a, s.show().games[0].b], ["a", 30, 0]);
  s.app.close();
  const e = await studio((t) => (t < 6 || t >= 46 ? null : { sec: Math.max(0, Math.ceil(46 - t)), places: UP, counts: [100, 100] }), { own: null });
  await e.go(80);
  assertEquals([e.show().games[0].winner, (await e.ask("/api/studio/read")).d.asked.left], [null, [100, 100]]);
  assertEquals((await e.ask("/api/studio/read", { side: "b" })).d.score, { a: 0, b: 1 });
  assertEquals([e.r.asked, e.show().scene, e.show().games[0].a], [null, "between", 0], "joined on the way, the match is on screen all the same (1.9.8)");
  e.app.close();
});

Deno.test("1.9.8: nobody can tell who won a map: the set goes on with the next one, and the answer goes to the right map, whenever it comes", async () => {
  // A tie, a minute of break, then a knockout for the four on the right.
  const s = await studio((t) => (t < 6 ? null : t < 46 ? { sec: Math.max(0, Math.ceil(46 - t)), places: UP, counts: [100, 100] } : match(100, 60, (m) => [100, Math.max(0, Math.round(100 - m * 1.8))])(t)), { own: null }), at = () => s.show().games.slice(0, 3).map((g) => [g.winner, g.open]);
  await s.go(90);
  assertEquals([at(), (await s.ask("/api/studio/read")).d.asked.n, s.show().scene], [[[null, true], [null, false], [null, false]], 1, "between"]);
  await s.go(130);
  assertEquals([s.show().scene, (await s.ask("/api/studio/read")).d.asked?.n], ["live", 1], "the next match has begun, and the question is still there");
  await s.go(180);
  assertEquals(at(), [[null, true], ["b", false], [null, false]]);
  assertEquals((await s.ask("/api/studio/read", { side: "a" })).d.score, { a: 1, b: 1 });
  assertEquals([at(), s.r.asked, s.show().games[0].sec! > 30], [[["a", false], ["b", false], [null, false]], null, true]);
  s.app.close();
});

Deno.test("1.9.8: the point given by hand answers the question; a match that was not one of the set gives its map back", async () => {
  const tie = (t: number) => (t < 6 || t >= 46 ? null : { sec: Math.max(0, Math.ceil(46 - t)), places: UP, counts: [100, 100] as [number, number] }), s = await studio(tie, { own: null });
  await s.go(80);
  await s.ask("/api/studio/game", { side: "b" });
  assertEquals([s.show().games.slice(0, 2).map((g) => [g.winner, g.open]), s.r.asked], [[["b", false], [null, false]], null]);
  s.app.close();
  const e = await studio(tie, { own: null });
  await e.go(80);
  await e.ask("/api/studio/read", { skip: true });
  assertEquals([e.show().games.slice(0, 2).map((g) => [g.winner, g.open, g.rule]), e.r.asked], [[[null, false, null], [null, false, null]], null]);
  e.app.close();
});

Deno.test("1.9.8: what SPLATS had put on a map itself gives way to what it sees next; what the caster chose never does", async () => {
  const s = await studio(() => null, { own: null }), r = s.r as Any, first = () => s.show().games[0];
  await s.ask("/api/studio/scene", { scene: "live" });
  await r.named(12);
  await r.named(9);
  assertEquals(first().stageId, stageIdOf(9), "the name of another map: the first one was not this match's");
  await r.on(s.acc, 0, { rule: "zones", stageId: null });
  await r.on(s.acc, 0, { rule: "tower", stageId: null });
  assertEquals(first().rule, "tower");
  await s.ask("/api/studio", { games: [{ rule: "clams", stageId: stageIdOf(3) }] });
  await r.named(12);
  await r.on(s.acc, 0, { rule: "tower", stageId: null });
  assertEquals([first().rule, first().stageId], ["clams", stageIdOf(3)]);
  s.app.close();
});

Deno.test("a stream that loads, a replay on pause or wound back: one match all along, counted once at its end", async () => {
  // Paused for ten seconds after 20 s, wound back by 15 s, then on to the knockout; and the whole of it again.
  const at = (x: number) => (x < 20 ? x : x < 30 ? 20 : x < 90 ? x - 25 : null), run = match(0, 60, (m) => [Math.max(0, Math.round(100 - m * 1.8)), 100]);
  const s = await studio((t) => {
    const x = t < 6 ? null : t < 120 ? at(t - 6) : t < 126 ? null : t < 190 ? t - 126 : null;
    return x === null ? null : run(x);
  }, { own: null });
  const shown = new Set<string>();
  await s.go(92, async (t) => {
    if (t < 9 || t > 89) return;
    const d = (await s.ask("/api/studio/read")).d;
    shown.add(d.mode);
  });
  assertEquals([...shown], ["watch"], "never lost on the way");
  await s.go(118);
  assertEquals([s.show().games[0].winner, s.show().games[1].winner], ["a", null]);
  await s.go(215);
  assertEquals([s.show().games.filter((g) => g.winner).length, s.r.asked], [1, null], "the same one, shown again");
  // Another set begins: the same recording counts once more.
  await s.ask("/api/studio/new", {});
  await s.ask("/api/studio/scene", { scene: "live" });
  s.app.close();
});

Deno.test("what was read gives way to the match of the history, at once or as soon as it comes; the judges settle a tie", async () => {
  const s = await studio(() => null, { own: null }), r = s.r as Any;
  await s.app.sync!.runOnce();
  const m = s.app.repo.allMatches({ accountId: s.acc }).map((x) => s.app.repo.getMatch(s.acc, x.key)!).find((x) => x.rule !== "turf" && (x.outcome === "win" || x.outcome === "loss") && x.myScore !== null && x.players.filter((p) => p.team === "other1").length === 4)!;
  await s.ask("/api/studio/scene", { scene: "live" });
  const mine = m.players.filter((p) => p.team === "mine"), theirs = m.players.filter((p) => p.team === "other1"), at = new Date(1_800_000_000_000).toISOString();
  // The other team is on the left of the picture, and the counters were badly read: the wrong four won.
  const eight = [...theirs, ...mine], won = m.outcome === "win" ? 0 : 1, raw = { down: Array(8).fill([]), from: -300, to: 0 };
  r.counted = [{ at, key: null, raw, like: eight.map((p) => ({ [p.weaponId]: 0.9 })), deaths: eight.map((p) => p.deaths ?? 0), len: m.durationSec, turf: false, won }];
  const read = { winner: won ? "b" : "a", a: 40, b: 60, rule: m.rule, stageId: null, at, read: true, sec: 300, ko: false, key: null, players: null };
  s.app.studio.write(s.acc, { ...s.show(), games: s.show().games.map((x, i) => (i ? x : { ...x, ...read })) } as Any);
  await s.app.studio.onMatches(s.acc, [m.key]);
  const g = s.show().games[0];
  assertEquals([g.key, g.read, g.winner, g.stageId, g.players!.length], [m.key, false, m.outcome === "win" ? "b" : "a", m.stageId, 8]);
  assertEquals([g.b, g.a, g.players!.filter((p) => p.side === "b").map((p) => p.kills)], [m.myScore, m.theirScore, mine.map((p) => p.kills)]);
  // A tie: the question is asked, then the judges answer it.
  const tie = { ...raw, id: 2 }, at2 = new Date(1_800_000_600_000).toISOString();
  r.counted.push({ at: at2, key: null, raw: tie, like: [], deaths: [], len: 300, turf: false, won: null });
  await r.wait(s.acc, s.show(), { at: at2, rule: "clams", stageId: null, sec: 400, left: [100, 100], winner: null, players: [] }, "b");
  assertEquals([s.show().games[1].open, r.asked.n], [true, 1]);
  await r.judged(tie, 0, 1);
  assertEquals([r.asked, s.show().games[1].winner, s.show().games[1].rule], [null, "b", "clams"]);
  // Nobody knows how many points the last basket brought: no score is made up (1.9.8).
  assertEquals([s.show().games[1].a, s.show().games[1].b], [null, null]);
  // They showed the other side for a map already counted: it changes hands.
  await r.judged(tie, 1, 0.3);
  assertEquals(s.show().games[1].winner, "a");
  s.app.close();
});

Deno.test("the points of a map follow the judges: whoever won is ahead (1.9.8)", async () => {
  const s = await studio(() => null, { own: null }), r = s.r as Any, raw = { down: Array(8).fill([]), from: -300, to: 0 }, at = new Date(1_800_000_000_000).toISOString();
  await s.ask("/api/studio/scene", { scene: "live" });
  r.counted.push({ at, key: null, raw, like: [], deaths: [], len: 330, turf: false, won: null });
  await r.wait(s.acc, s.show(), { at, rule: "zones", stageId: null, sec: 320, left: [18, 18], winner: null, players: [] }, "a");
  await r.judged(raw, 0, 0.51);
  assertEquals([s.show().games[0].winner, s.show().games[0].a, s.show().games[0].b], ["a", 83, 82]);
  // Read again, they show the other side.
  await r.judged(raw, 1, 0.49);
  assertEquals([s.show().games[0].winner, s.show().games[0].a, s.show().games[0].b], ["b", 83, 84]);
  s.app.close();
});

Deno.test("the name of the map before a match fills the next map of the set, and never the one after it", async () => {
  const s = await studio(() => null, { own: null }), r = s.r as Any;
  await s.ask("/api/studio/scene", { scene: "live" });
  assert_(r.wanted, "the set counts by itself");
  await r.named(12);
  assertEquals([r.stageId, s.show().games.find((g) => !g.winner)!.stageId], [stageIdOf(12), stageIdOf(12)]);
  r.begin(true);
  assertEquals(r.stageId, stageIdOf(12), "the match it was written for");
  // Another match begins, and nothing said where it is played.
  r.begin(true);
  assertEquals(r.stageId, null);
  // Its first seconds were not seen, and the name had just been read; joined on the way, a long time after it, it belonged to something else.
  r.named(9);
  r.begin(false);
  assertEquals(r.stageId, stageIdOf(9));
  r.named(9, Date.now() - 200_000);
  r.begin(false);
  assertEquals(r.stageId, null);
  s.app.close();
});
