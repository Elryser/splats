import { assert_, assertEquals } from "./_assert.ts";
import { alike, type Aside, cleanLive, type Deps, filmOf, Live, type Over, type Source } from "../app/film/live.ts";
import { mediaLength, readBmp, readPng } from "../app/film/pixels.ts";
import { Pace } from "../app/ui/js/vision/pace.js";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { GAUGE } from "../app/ui/js/vision/gauge.js";
import { FEED } from "../app/ui/js/vision/feed.js";
import type { Film } from "../app/ui/js/vision/facts.js";
import { draw, drawFeed, drawGauge, type Look, type Place } from "./vision_draw.ts";
import { deflateSync } from "node:zlib";

const W = 1280, H = 720;
/** The game's picture as OBS gives it: only the parts that are read are drawn. */
function bmp(parts: [Uint8ClampedArray, { x: number; y: number; w: number; h: number }][]): Uint8Array {
  const line = W * 3, out = new Uint8Array(54 + line * H).fill(60), v = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  v.setUint32(2, out.length, true), v.setUint32(10, 54, true), v.setUint32(14, 40, true), v.setInt32(18, W, true), v.setInt32(22, H, true), v.setUint16(26, 1, true), v.setUint16(28, 24, true);
  for (const [px, a] of parts) {
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const p = 54 + (H - 1 - a.y - y) * line + (a.x + x) * 3, q = (y * a.w + x) * 4;
      out[p] = px[q + 2], out[p + 1] = px[q + 1], out[p + 2] = px[q];
    }
  }
  return out;
}
const UP: Place[] = Array(8).fill("up"), inside = (l: [number, number][], t: number) => l.some(([a, b]) => t >= a && t < b);
type Scene = { look: Partial<Look> | null; gauge?: number; feed?: [string | null, string | null]; still?: boolean };

/** SPLATS in front of a screen: `at(t)` says what it shows at each second. */
function room(at: (t: number) => Scene, over: Partial<Deps> = {}) {
  let t = 0, n = 0;
  const ends: Aside[] = [], asked: string[] = [], clips: number[] = [], overs: Over[] = [];
  let begins = 0;
  const live = new Live({
    shot: (s) => {
      asked.push(s);
      const c = at(t), seed = c.still ? 5 : ++n, strip = draw({ sec: 0, places: UP, map: !c.look, seed, ...(c.look ?? {}) } as Look);
      return Promise.resolve(bmp([[strip, STRIP], [drawGauge(c.gauge ?? 0.3, { seed: 1 + (seed >> 3) % 9, none: !c.look }), GAUGE], [drawFeed(c.feed ?? [null, null], { seed: 1 + (seed >> 3) % 9 }), FEED]]));
    },
    sources: () => Promise.resolve([{ name: "Micro", kind: "x" }, { name: "Switch", kind: "dshow_input" }] as Source[]), linked: () => true, prefs: () => cleanLive({ on: true, source: "Switch", clips: "both" }), known: () => [], film: () => null,
    art: () => Promise.resolve(new Map()), onEnd: (a) => ends.push(a), onOver: (o) => overs.push(o), onBegin: () => begins++, now: () => t, wall: () => 1_800_000_000_000 + t * 1000, saveClip: () => (clips.push(t), Promise.resolve(`clip${clips.length}.mkv`)), ...over,
  });
  return { live, ends, asked, clips, overs, get begins() {
    return begins;
  }, get t() {
    return t;
  }, async go(to: number, each?: (t: number) => void) {
    for (; t < to; t = Math.round((t + 0.25) * 100) / 100) {
      await live.look();
      each?.(t);
    }
  } };
}
/** A match that starts at `from` and is knocked out after `len` seconds. */
const match = (from: number, len: number, down: [number, number][][]) => (t: number): Partial<Look> | null => {
  const m = t - from;
  return m < -3 || m >= len ? null : { sec: Math.floor(300 - Math.max(0, m)), places: UP.map((_, k) => (inside(down[k] ?? [], m) ? "down" : "up") as Place) };
};

Deno.test("live: nothing is said of a match being played; its film waits for SplatNet", async () => {
  const down: [number, number][][] = [[[12, 20], [40, 48]], [], [[41, 49]], [], [[13, 21]], [[55, 63]], [], []], scene = match(10, 70, down), r = room((t) => ({ look: scene(t), gauge: t < 22 ? 0.2 + t / 50 : t < 24 ? 0.05 : 0.1 + (t - 24) / 60, feed: t > 23.2 && t < 28 ? [null, "AA1"] : [null, null] }));
  const modes = new Set<string>();
  await r.go(95, (t) => {
    if (t > 11 && t < 78) {
      modes.add(r.live.mode);
      assertEquals(r.live.view(), { mode: "play" });
    }
  });
  assertEquals([[...modes], r.live.mode, r.ends.length], [["play"], "idle", 1]);
  // SplatNet gives the match a minute later: the reading put aside is the one of that hour, once.
  const playedAt = new Date(1_800_000_000_000 + 9000).toISOString(), m = { playedAt, durationSec: 70, rule: "turf" as const };
  assertEquals(r.live.take(m), null, "a three-minute match ends elsewhere");
  const a = r.live.take({ ...m, rule: "zones" })!, seats = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "mine" : "other1", isSelf: ord === 3, uid: null, name: "", weaponId: `w${ord}`, weaponName: "", specialId: null, specialName: null, kills: 1, assists: 0, deaths: [0, 1, 0, 2, 0, 1, 1, 0][ord], specials: 0 }));
  assertEquals(r.live.take({ ...m, rule: "zones" }), null);
  const film = filmOf(a, { durationSec: 70, rule: "zones" }, seats, Array(8).fill(null))!;
  assertEquals([film.len, film.check.of, film.check.off, film.who[0], film.who[2]], [70, 5, 0, 3, 1]);
  film.down[0].forEach(([x], i) => assert_(Math.abs(x - down[0][i][0]) < 1, `${x}`));
  assertEquals(film.eyes!.kills.length, 1);
  // One moment asked of OBS for the splat, a couple of seconds after it.
  assert_(r.clips.length >= 1 && r.clips[0] > 25 && r.clips[0] < 27 && a.clips.length === r.clips.length, JSON.stringify(r.clips));
});

Deno.test("live: a replay on pause, then wound, is followed; none of it becomes a match of the history", async () => {
  // 0:40 watched, five seconds on pause, back by twenty seconds, then on.
  const at = (t: number) => (t < 5 ? null : t < 45 ? t - 5 : t < 50 ? 40 : t < 90 ? 20 + t - 50 : null), down: [number, number][][] = [[[10, 18]], [], [], [], [[30, 38]], [], [], []];
  const r = room((t) => {
    const m = at(t);
    return { look: m === null ? null : { sec: Math.floor(300 - m), places: UP.map((_, k) => (inside(down[k], m) ? "down" : "up") as Place) } };
  });
  await r.go(44);
  assertEquals(r.live.mode, "play");
  await r.go(49.5);
  const v = r.live.view();
  assert_(v.mode === "watch" && v.still && Math.abs(v.t - 40) < 1.2, JSON.stringify(v));
  await r.go(63);
  const w = r.live.view();
  assert_(w.mode === "watch" && !w.still && Math.abs(w.t - 33) < 1.2 && w.places[4].down && !w.places[0].down, JSON.stringify(w));
  await r.go(110);
  const x = r.live.view();
  assert_(x.mode === "watch" && x.away, "a cast may come back to the match");
  await r.go(140);
  assertEquals([r.live.mode, r.ends.length, r.live.aside.length, r.clips.length], ["idle", 0, 0, 0]);
  // One match all along, from its first second to the last one seen, whatever was done with the video.
  const l = r.live.last!.raw;
  assertEquals([r.overs.length, r.overs[0]?.whole, r.begins], [1, false, 1]);
  assert_(Math.abs(l.from + 300) < 1.5 && Math.abs(l.to + 240) < 1.5 && l.down[0].length === 1 && l.down[4].length === 1, JSON.stringify([l.from, l.to, l.down]));
});

Deno.test("live: the player may say it is a replay, and those right after it are; a video, a page or a window in OBS always is one", async () => {
  const one = match(5, 40, []), two = match(70, 30, []), three = match(220, 30, []), r = room((t) => ({ look: one(t) ?? two(t) ?? three(t) }));
  assertEquals(r.live.say(), false);
  await r.go(20);
  assertEquals([r.live.mode, r.live.say(), r.live.view().mode], ["play", true, "watch"]);
  await r.go(80);
  assertEquals(r.live.mode, "watch", "the next replay of the list");
  await r.go(235);
  assertEquals([r.live.mode, r.live.view()], ["play", { mode: "play" }], "long enough to have found a match: nothing is said");
  for (const kind of ["ffmpeg_source", "browser_source", "window_capture", "monitor_capture", "game_capture"]) {
    const v = room((t) => ({ look: one(t) }), { sources: () => Promise.resolve([{ name: "VOD", kind }]), prefs: () => cleanLive({ on: true }) });
    await v.go(8);
    assertEquals([v.live.mode, v.asked[0]], ["watch", "VOD"], kind);
  }
});

Deno.test("live: the video stops on its last picture: the match is over all the same, once", async () => {
  // From 0:40 to the end of the time, then the same picture for a minute; and the video is started again.
  const last = { sec: 0, places: UP, counts: [30, 60] as [number, number], seed: 5 };
  const r = room((t) => (t < 3 ? { look: null } : t < 43 ? { look: { sec: Math.floor(43 - t), places: UP, counts: [30, 60] } } : t < 100 ? { look: last, still: true } : t < 140 ? { look: { sec: Math.floor(140 - t), places: UP, counts: [30, 60] } } : { look: null }), { sources: () => Promise.resolve([{ name: "Switch", kind: "ffmpeg_source" }]) });
  await r.go(46);
  assertEquals([r.live.mode, r.overs.length], ["watch", 0]);
  await r.go(56);
  assertEquals([r.live.mode, r.overs.length, r.overs[0].whole], ["idle", 1, true]);
  await r.go(99);
  assertEquals([r.live.mode, r.overs.length], ["idle", 1]);
  await r.go(150);
  assertEquals([r.live.mode, r.overs.length], ["idle", 2], "seen again: whoever counts decides");
});

Deno.test("live: the source that shows the game is found by itself, and nothing is asked when it is off", async () => {
  const seen: string[] = [], r = room(() => ({ look: null }), { prefs: () => cleanLive({ on: true }), shot: (s) => (seen.push(s), Promise.resolve(null)) });
  await r.go(2);
  assertEquals([new Set(seen).size, r.live.mode], [2, "no_picture"]);
  const off = room(() => ({ look: null }), { prefs: () => cleanLive({}) }), no = room(() => ({ look: null }), { linked: () => false });
  await off.go(2);
  await no.go(2);
  assertEquals([off.live.mode, off.asked.length, no.live.mode, no.asked.length], ["off", 0, "no_obs", 0]);
  assertEquals(cleanLive({ on: 1, source: "", clips: "all" }), { on: false, source: null, clips: "none", voice: false });
});

Deno.test("the pace of the clock: a match never stops, never goes back; a picture badly read is not a replay", () => {
  const run = (f: (t: number) => number | null, to = 120) => {
    const p = new Pace();
    for (let t = 0; t < to; t += 0.25) if (p.add(t, f(t))) return Math.round(t);
    return null;
  };
  const sec = (m: number) => Math.max(0, Math.floor(300 - m));
  assertEquals(run((t) => sec(Math.max(0, t - 6))), null, "it stands still before the start");
  assertEquals(run((t) => (Math.abs(t - 40) < 0.4 ? 77 : t > 60 && t < 66 ? null : sec(t))), null, "a wrong number, the map open");
  assertEquals(run((t) => Math.max(0, Math.floor(20 - t)), 60), null, "overtime");
  assertEquals(run((t) => (t < 30 ? sec(t) : t < 45 ? null : sec(t - 45))), null, "another match");
  const pause = run((t) => sec(t < 50 ? t : t < 60 ? 50 : t - 10))!, back = run((t) => sec(t < 50 ? t : t - 20))!, slow = run((t) => sec(t / 2))!;
  assert_(pause >= 52 && pause <= 55 && back >= 51 && back <= 53 && slow < 14, `${pause} ${back} ${slow}`);
});

Deno.test("the deaths seen so far against a film", () => {
  const f = { down: [[[10, 18], [60, 68]], [[30, 38]], [], [], [[12, 20]], [[33, 41]], [], []], len: 100 } as unknown as Film, seen = (d: number[][]) => ({ from: -300, to: -255, down: Array.from({ length: 8 }, (_, k) => (d[k] ?? []).map((t) => [t - 300, t - 292] as [number, number])) });
  assertEquals([alike(seen([[10.4], [30.2], [], [], [12.3], [33.1]]), f, 300), alike(seen([[], [], [], [12.3], [10.1, 30], [], [], []]), f, 300) > 0.7, alike(seen([[22], [40]]), f, 300)], [1, true, 0]);
});

Deno.test("pictures: a BMP read in place, a PNG of each kind", async () => {
  const strip = draw({ sec: 125, places: UP, seed: 3 }), b = readBmp(bmp([[strip, STRIP]]))!;
  assertEquals([b.w, b.h], [W, H]);
  assertEquals([...b.crop(STRIP).slice(5000, 5040)], [...strip.slice(5000, 5040)]);
  assertEquals([readBmp(new Uint8Array(10)), readBmp(new Uint8Array(100))], [null, null]);
  const chunk = (type: string, body: number[] | Uint8Array) => {
    const out = new Uint8Array(12 + body.length);
    new DataView(out.buffer).setUint32(0, body.length);
    out.set([...type].map((c) => c.charCodeAt(0)), 4), out.set(body, 8);
    return out;
  };
  const png = (kind: number, rows: number[][], more: Uint8Array[] = []) => {
    const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", [0, 0, 0, 2, 0, 0, 0, 2, 8, kind, 0, 0, 0]), ...more, chunk("IDAT", deflateSync(Uint8Array.from(rows.flat()))), chunk("IEND", [])];
    return Uint8Array.from(parts.flatMap((p) => [...p]));
  };
  // Second line: from the one above (filter 2).
  assertEquals([...readPng(png(6, [[0, 1, 2, 3, 4, 5, 6, 7, 8], [2, 1, 1, 1, 1, 1, 1, 1, 1]]))!.data], [1, 2, 3, 4, 5, 6, 7, 8, 2, 3, 4, 5, 6, 7, 8, 9]);
  assertEquals([...readPng(png(2, [[1, 1, 2, 3, 1, 1, 1], [0, 9, 9, 9, 8, 8, 8]]))!.data], [1, 2, 3, 255, 2, 3, 4, 255, 9, 9, 9, 255, 8, 8, 8, 255]);
  assertEquals([...readPng(png(3, [[0, 0, 1], [0, 1, 0]], [chunk("PLTE", [10, 20, 30, 40, 50, 60]), chunk("tRNS", [0])]))!.data].slice(0, 8), [10, 20, 30, 0, 40, 50, 60, 255]);
  assertEquals([readPng(new Uint8Array(60)), await mediaLength("/nowhere.mkv")], [null, null]);
});
