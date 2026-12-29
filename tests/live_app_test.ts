import { assert_, assertEquals } from "./_assert.ts";
import { fakeObs, until } from "./_fake_obs.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { Aside } from "../app/film/live.ts";
import type { FilmView } from "../app/film/store.ts";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { draw, type Place } from "./vision_draw.ts";
import { deaths, type Film } from "../app/ui/js/vision/facts.js";
import { join } from "node:path";
import { Cards } from "../app/ui/js/vision/names.js";

// deno-lint-ignore no-explicit-any
type Any = any;
const UP: Place[] = Array(8).fill("up");
const bmp = (strip: Uint8ClampedArray | null) => {
  const W = 1280, H = 720, line = W * 3, out = new Uint8Array(54 + line * H).fill(60), v = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  v.setUint32(2, out.length, true), v.setUint32(10, 54, true), v.setUint32(14, 40, true), v.setInt32(18, W, true), v.setInt32(22, H, true), v.setUint16(26, 1, true), v.setUint16(28, 24, true);
  if (strip) for (let y = 0; y < STRIP.h; y++) for (let x = 0; x < STRIP.w; x++) for (let k = 0; k < 3; k++) out[54 + (H - 1 - STRIP.y - y) * line + (STRIP.x + x) * 3 + k] = strip[(y * STRIP.w + x) * 4 + 2 - k];
  return `data:image/bmp;base64,${out.toBase64()}`;
};
/** The start of an MP4: how long it lasts, and nothing else. */
const mp4 = (sec: number) => {
  const out = new Uint8Array(8 + 108 + 40), v = new DataView(out.buffer), type = (s: string, at: number) => out.set([...s].map((c) => c.charCodeAt(0)), at);
  v.setUint32(0, 116), type("moov", 4), v.setUint32(8, 108), type("mvhd", 12), v.setUint32(28, 1000), v.setUint32(32, sec * 1000), v.setUint32(116, 40), type("mdat", 120);
  return out;
};
const make = async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const ask = async (path: string, o: { method?: string; body?: unknown } = {}, readOnly = false) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: o.method ?? (o.body === undefined ? "GET" : "POST"), headers: { "x-splats": "1", "content-type": "application/json", host: "127.0.0.1:47391" }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), app, 47391, { readOnly });
    return { status: r.status, d: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.bytes() } as { status: number; d: Any };
  };
  return { app, ask };
};

Deno.test("live, in the app: its own link with OBS, the right source, and a match being played says nothing else", async () => {
  let shown: string | null = null;
  const o = fakeObs({ on: (type, d) => {
    if (type === "GetInputList") return { inputs: [{ inputName: "Mic", inputKind: "wasapi_input_capture" }, { inputName: "Logo", inputKind: "image_source" }, { inputName: "Bureau", inputKind: "monitor_capture" }, { inputName: "Switch", inputKind: "dshow_input" }] };
    if (type === "GetCurrentProgramScene") return { currentProgramSceneName: "Jeu" };
    if (type === "GetSourceScreenshot") return d.sourceName === "Switch" ? { imageData: shown ?? bmp(null) } : { error: 600, comment: "no" };
  } }), { app, ask } = await make();
  app.repo.setMeta("obs", JSON.stringify({ host: "127.0.0.1", port: o.port }));
  assertEquals((await ask("/api/live")).d, { on: false, kept: false, prefs: { on: false, source: null, clips: "none", voice: false }, obs: "off", mode: "off" });
  shown = bmp(draw({ sec: 251, places: UP, seed: 4 }));
  const on = await ask("/api/live", { body: { on: true, clips: "wrong" } });
  assertEquals([on.d.prefs, app.studio.link.state], [{ on: true, source: null, clips: "none", voice: false }, "off"]);
  await until(() => app.live.live.mode === "play", 15_000);
  assertEquals((await ask("/api/live/sources")).d.sources, [{ name: "Switch", kind: "dshow_input" }, { name: "Bureau", kind: "monitor_capture" }, { name: "Jeu", kind: "scene" }]);
  assertEquals((await ask("/api/live", {}, true)).d, { on: true, kept: false, mode: "play" }, "a phone learns that a match is being played, nothing else");
  assertEquals([(await ask("/api/live", { body: { on: false } }, true)).status, (await ask("/api/live/sources", {}, true)).status], [403, 403]);
  assertEquals((await ask("/api/live/say", { body: {} })).d.mode, "watch");
  const w = (await ask("/api/live")).d;
  assert_(w.mode === "watch" && w.places.length === 8 && w.match === null && Math.abs(w.t - 49) < 3, JSON.stringify(w));
  assertEquals([(await ask("/api/live/keep", { body: {} })).status, (await ask("/api/live", { body: { on: false } })).d.mode, app.live.link.state], [404, "off", "off"]);
  app.close();
  await o.stop();
});

Deno.test("live, in the app: the film and the moments of a match arrive with it; the files leave after a day", async () => {
  const dir = await Deno.makeTempDir(), { app, ask } = await make(), acc = app.accountId!, repo = app.repo;
  // A match of the history that has eight players and no Tricolor teams, and what the reading put aside at that hour.
  const m = repo.allMatches({ accountId: acc }).find((x) => x.rule !== "turf" && x.durationSec > 150 && repo.seats(acc, x.key).length === 8 && repo.seats(acc, x.key).some((s) => s.isSelf && s.deaths! > 1))!, seats = repo.seats(acc, m.key), L = 300;
  const down = seats.map((s) => Array.from({ length: s.deaths ?? 0 }, (_, i) => [10 + i * 12 + s.ord - L, 17 + i * 12 + s.ord - L] as [number, number])), me = seats.find((s) => s.isSelf)!.ord;
  const raw = { zero: 1000, from: -L, to: m.durationSec - L, top: 300, down, ready: down.map(() => []), counts: [null, null], hold: [[], []], blind: [], ink: [null, null], kind: null, art: Array(8).fill(null), eyes: { gauge: [], ready: [], kills: [] } } as unknown as Aside["raw"];
  const path = join(dir, "Replay 1.mp4"), other = join(dir, "Replay 2.mp4"), mine = join(dir, "à moi.mp4");
  await Deno.writeFile(path, mp4(20)), await Deno.writeFile(other, mp4(20)), await Deno.writeFile(mine, mp4(9));
  repo.setMeta("liveClips", JSON.stringify([{ path, id: "0123456789abcdef01", at: Date.now(), size: 156, key: null }, { path: other, id: "0123456789abcdef02", at: Date.now() - 25 * 3600_000, size: 156, key: null }]));
  // The banners were seen before it (1.9.8): eight pictures of names, each as wide as nobody else's.
  const pics = seats.map((_, k) => ({ w: 50 + k, px: btoa(String.fromCharCode(...new Uint8Array(Math.ceil(((50 + k) * 26) / 4)).map((_, i) => (i * 37 + k * 11) % 251))) }));
  Object.assign(raw, { cards: Object.assign(new Cards(), { lineup: pics }), words: [] });
  // Saved 40 s into the match, then 8 s into it: the twelve seconds before the match stay out.
  app.live.live.aside.push({ raw, zeroAt: Date.parse(m.playedAt) + L * 1000 + 4000, clips: [{ path, at: 1000 - L + 40 }, { path: other, at: 1000 - L + 8 }, { path: mine, at: 1000 }] });
  assertEquals(await app.live.onMatches(acc, [repo.allMatches({ accountId: acc }).find((x) => x.key !== m.key)!.key]), []);
  assertEquals(await app.live.onMatches(acc, [m.key]), [m.key]);
  const kept = repo.film(acc, m.key)!, film = kept.film as Film, d = (await ask(`/api/film/${m.key}`)).d;
  const learned = new Map(repo.namePics().map((x) => [x.w, x.name]));
  assertEquals(pics.map((p) => learned.get(p.w)), film.who.map((ord) => seats.find((s) => s.ord === ord)!.name), "how the game writes these names is known from now on");
  const said = (await ask("/api/films/names", { body: { tags: pics, met: true } })).d as { names: (string | null)[]; met: ({ n: number; won: number; lost: number } | null)[] };
  assertEquals([said.names.length, said.met.length, said.met.every((x, k) => (x === null) === !said.names[k] || (x && x.n > 0))], [8, 8, true]);
  assertEquals([kept.via, deaths(film).length, d.views.length], ["obs", seats.reduce((n, s) => n + (s.deaths ?? 0), 0), 2]);
  assertEquals((repo.filmExtra(acc, m.key, "views") as FilmView[]).map((v) => [v.id.at(-1), v.who, v.segs, v.clip]), [["1", me, [[0, 20, 20]], true], ["2", me, [[12, 20, 0]], true]]);
  assertEquals([(await ask("/api/videos/0123456789abcdef01")).d.length, (await ask("/api/videos/0123456789abcdef0f")).status], [156, 404]);
  // A day later: the file and its place on the match go, and what SPLATS did not ask for stays.
  assertEquals([await app.live.sweep(), app.live.clips().length, await Deno.stat(other).then(() => true, () => false), await Deno.stat(mine).then(() => true, () => false)], [1, 1, false, true]);
  assertEquals((repo.filmExtra(acc, m.key, "views") as FilmView[]).length, 1);
  assertEquals([await app.live.sweep(Date.now() + 25 * 3600_000), app.live.clips().length], [1, 0]);
  app.close();
  await Deno.remove(dir, { recursive: true });
});

Deno.test("live, in the app: a replay watched to its end may be kept as a match watched", async () => {
  const { app, ask } = await make();
  const down = Array.from({ length: 8 }, (_, k) => [[-280 + k * 9, -272 + k * 9], [-150 + k * 5, -142 + k * 5]] as [number, number][]);
  app.live.live.last = { raw: { zero: 500, from: -300, to: -60, top: 300, down, ready: down.map(() => []), counts: [[[-300, 100], [-100, 0]], [[-300, 100], [-200, 60]]], hold: [[], []], blind: [], ink: [null, null], kind: "rail", art: Array(8).fill(null), eyes: { gauge: [], ready: [], kills: [] } }, weapons: ["40", "40", null, null, null, null, null, null], like: null, turf: false } as never;
  assertEquals((await ask("/api/live")).d.kept, true);
  const { key } = (await ask("/api/live/keep", { body: {} })).d, d = (await ask(`/api/film/${key}`)).d;
  assertEquals([d.own, d.rule, d.outcome, d.duration, d.film.down.flat().length, d.via], [false, "tower", "win", 240, 16, "obs"]);
  assertEquals([(await ask("/api/live")).d.kept, (await ask("/api/live/keep", { body: {} })).status], [false, 404]);
  app.close();
});
Deno.test("live, in the app: the judges say who won, whether the match is kept before them or after them", async () => {
  const { app, ask } = await make(), live = app.live.live, down = Array.from({ length: 8 }, (_, k) => [[-280 + k * 9, -272 + k * 9]] as [number, number][]);
  const tie = () => ({ zero: 500, from: -300, to: 12, top: 300, down, ready: down.map(() => []), counts: [[[-300, 100], [-100, 18]], [[-300, 100], [-200, 18]]], hold: [[], []], blind: [], ink: [null, null], kind: "box", art: Array(8).fill(null), eyes: null }) as unknown as NonNullable<typeof live.last>["raw"];
  const watch = (raw: ReturnType<typeof tie>) => (live.last = { raw, weapons: Array(8).fill(null), like: null, turf: false });
  const keep = async () => (await ask("/api/live/keep", { body: {} })).d.key as string, end = async (key: string) => (await ask(`/api/film/${key}`)).d.outcome;
  const a = tie();
  watch(a);
  const first = await keep();
  assertEquals(await end(first), "draw", "the two counters say nothing");
  live.heard(a, 1);
  assertEquals(await end(first), "loss", "kept a moment before the judges");
  const b = tie();
  watch(b);
  live.heard(b, 0);
  assertEquals([await end(await keep()), await end(first)], ["win", "loss"]);
  live.heard(a, 0);
  assertEquals(await end(first), "loss", "only the last one kept waits for them");
  app.close();
});
