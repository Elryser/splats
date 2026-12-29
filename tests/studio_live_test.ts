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
  let t = 0, seed = 0;
  const live = new Live({
    shot: () => {
      const look = at(t);
      return Promise.resolve(bmp(draw({ sec: 0, places: UP, map: !look, seed: ++seed, ...(look ?? {}) } as Look)));
    },
    sources: () => Promise.resolve([{ name: "Switch", kind: "dshow_input" }]), linked: () => true, prefs: () => cleanLive({ on: true, source: "Switch" }), known: () => [], film: () => null, art: () => Promise.resolve(new Map()),
    now: () => t, wall: () => 1_800_000_000_000 + t * 1000, casting: () => r.casting(), onBegin: () => r.begin(), onWide: (px, when) => void r.wide(px, when), onOver: (m) => void r.over(m),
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
  assert_(Math.abs(g.sec! - 70) < 3, String(g.sec));
  // The same point by hand, just after: once is enough. And if the two teams were the other way round, one touch says it.
  s.app.studio.write(s.acc, { ...s.show(), games: s.show().games.map((x, i) => (i ? x : { ...x, at: new Date().toISOString() })) });
  assertEquals((await s.ask("/api/studio/game", { side: "a" })).d.code, "counted");
  assertEquals((await s.ask("/api/studio/read", { turn: true })).d.score, { a: 0, b: 1 });
  s.app.close();
});

Deno.test("a match being played shows nothing before its end; equal counters, and the caster is asked", async () => {
  const s = await studio(match(6, 60, (m) => [100, m > 20 ? 70 : 100]), { own: "b" });
  await s.go(40, async (t) => {
    if (t !== 30) return;
    const d = (await s.ask("/api/studio/read")).d;
    assertEquals([d.mode, d.casting, d.match, d.facts], ["play", false, null, []]);
  });
  await s.go(80);
  // Yours is the team on the left: Nautilus lost it.
  assertEquals([s.show().games[0].winner, s.show().games[0].a, s.show().games[0].b], ["a", 30, 0]);
  s.app.close();
  const e = await studio(match(6, 60, () => [100, 100]), { own: null });
  await e.go(80);
  assertEquals([e.show().games[0].winner, (await e.ask("/api/studio/read")).d.asked.left], [null, [100, 100]]);
  assertEquals((await e.ask("/api/studio/read", { side: "b" })).d.score, { a: 0, b: 1 });
  assertEquals([e.r.asked, e.show().scene, e.show().games[0].a], [null, "between", 0]);
  e.app.close();
});
