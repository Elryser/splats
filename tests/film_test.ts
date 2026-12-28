import { assert_, assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { cleanFolders, serveVideo, spanOf, timeInName, VideoShelf } from "../app/film/videos.ts";
import { cleanFilm, cleanNotes, cleanViews, readShifts } from "../app/film/store.ts";
import { comesBack, filmSummary, killers, gap, specialPairs } from "../app/film/summary.ts";
import { together } from "../app/film/store.ts";
import { distance, NEAR, stateOf, twins } from "../app/film/twins.ts";
import { battles, type Film } from "../app/ui/js/vision/facts.js";

const at = (y: number, mo: number, d: number, h: number, mi: number, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime();

Deno.test("recordings: the time in the name of a file, whoever wrote it", () => {
  const t = at(2026, 12, 27, 21, 8, 14);
  for (const n of ["2026-12-27 21-08-14.mkv", "Replay 2026-12-27 21-08-14.mp4", "SPLATS_2026-12-27_21-08-14.mp4", "Splatoon 3 2026-12-27 21-08-14.mp4", "20261227_210814.mp4", "2026.12.27 - 21.08.14.02.mp4", "vod 2026-12-27T21:08:14.mov"]) {
    assertEquals(timeInName(n), { at: t, end: false }, n);
  }
  assertEquals(timeInName("2026122721081400-1234567890ABCDEF1234567890ABCDEF.mp4"), { at: t, end: true });
  for (const n of ["scrim.mp4", "2026-13-45 99-08-14.mkv", "best of 2026.mp4", "1000026010.mp4"]) assertEquals(timeInName(n), null, n);
});

Deno.test("recordings: when they start and end", () => {
  const start = at(2026, 12, 27, 20, 0), end = at(2026, 12, 27, 22, 30);
  assertEquals(spanOf("2026-12-27 20-00-00.mkv", { mtime: end, birth: start }), { from: start, to: end, by: "name" });
  assertEquals(spanOf("scrim.mkv", { mtime: end, birth: start }), { from: start, to: end, by: "birth" });
  // Copied to another disk: born after its last change. Only the end is known.
  assertEquals(spanOf("scrim.mkv", { mtime: end, birth: end + 86_400_000 }).by, "end");
  // A name whose time is after the last change is not the time of the recording.
  assertEquals(spanOf("2026-12-28 20-00-00.mkv", { mtime: end, birth: start }).by, "birth");
});

Deno.test("recordings: the one that holds a match", () => {
  const v = (id: string, from: number, to: number, more = {}) => ({ id, path: id, name: id, size: 1, from, to, by: "name" as const, plays: true, ...more });
  const a = v("a", at(2026, 12, 27, 20, 0), at(2026, 12, 27, 21, 0)), b = v("b", at(2026, 12, 27, 21, 5), at(2026, 12, 27, 23, 0)), flv = { ...v("flv", a.from, a.to), plays: false };
  const pick = (h: number, m: number, list = [flv, a, b]) => VideoShelf.holding(list, at(2026, 12, 27, h, m), at(2026, 12, 27, h, m) + 300_000)?.id ?? null;
  assertEquals([pick(20, 30), pick(21, 30), pick(23, 30), pick(20, 59), pick(20, 30, [flv])], ["a", "b", null, "a", "flv"]);
  // Only its end is known: it may hold any match of the four hours before, until its length is learnt.
  const late = { ...v("late", at(2026, 12, 27, 18, 0), at(2026, 12, 27, 22, 0)), by: "end" as const }, hold = (h: number, known = {}) => VideoShelf.holding([late], at(2026, 12, 27, h, 0), at(2026, 12, 27, h, 5), known)?.id ?? null;
  assertEquals([hold(19), hold(21), hold(19, { late: { l: 5400 } }), hold(21, { late: { l: 5400 } })], ["late", "late", null, "late"]);
});

Deno.test("recordings: the one OBS is still writing lasts until now, whatever time Windows gives it", async () => {
  const dir = await Deno.makeTempDir(), d = new Date(Date.now() - 40 * 60_000), two = (n: number) => String(n).padStart(2, "0"), name = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.mkv`, path = join(dir, name);
  const write = async (n: number) => {
    await Deno.writeFile(path, new Uint8Array(n), { append: true });
    await Deno.utime(path, d, d); // the time of change stays the one of the start until the file is closed
  };
  await write(1000);
  const shelf = new VideoShelf(120), ask = async () => (await shelf.list([dir], [], true)).map((v) => [!!v.live, Math.round((v.to - v.from) / 60_000)])[0];
  const first = shelf.list([dir], [], true);
  setTimeout(() => write(500), 30);
  const [v] = await first;
  assertEquals([v.live, Math.round((v.to - v.from) / 60_000)], [true, 40]);
  assert_(VideoShelf.holding([v], Date.now() - 8 * 60_000, Date.now() - 3 * 60_000) !== null);
  await write(500);
  assertEquals(await ask(), [true, 40]);
  // Stopped: its own times are right from then on.
  assertEquals(await ask(), [false, 0]);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("recordings: folders as they are typed", () => {
  const f = Deno.build.os === "windows" ? "C:\\Users\\me\\Videos" : "/home/me/Videos";
  assertEquals(cleanFolders([` "${f}" `, f, `${f}/`, "Videos", 3, ""]), [f]);
  assertEquals(cleanFolders("x"), []);
});

Deno.test("recordings: a part of the file, as a player asks for it", async () => {
  const dir = await Deno.makeTempDir(), path = join(dir, "a.mp4"), bytes = Uint8Array.from({ length: 700_000 }, (_, i) => i % 251);
  await Deno.writeFile(path, bytes);
  const v = { id: "x", path, name: "a.mp4", size: bytes.length, from: 0, to: 1, by: "name" as const, plays: true };
  const ask = async (range: string | null) => {
    const r = await serveVideo(v, range);
    return { status: r.status, range: r.headers.get("content-range"), len: r.headers.get("content-length"), body: new Uint8Array(await r.arrayBuffer()) };
  };
  const all = await ask(null);
  assertEquals([all.status, all.body.length, all.body[699_999]], [200, 700_000, 699_999 % 251]);
  const part = await ask("bytes=300000-600000");
  assertEquals([part.status, part.range, part.body.length, part.body[0]], [206, "bytes 300000-600000/700000", 300_001, 300_000 % 251]);
  assertEquals((await ask("bytes=-10")).body.length, 10);
  assertEquals([(await ask("bytes=699990-")).body.length, (await ask("bytes=800000-")).status], [10, 416]);
  await Deno.remove(path);
  assertEquals((await serveVideo(v, null)).status, 404);
  await Deno.remove(dir, { recursive: true });
});

const PORT = 47322;
async function open() {
  const dataDir = await Deno.makeTempDir(), app = await createApp({ dataDir, demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, o: { method?: string; body?: unknown; readOnly?: boolean } = {}) => {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method: o.method ?? "GET", headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), app, PORT, { readOnly: o.readOnly });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.arrayBuffer() };
  };
  return { app, call, dataDir };
}

Deno.test("a match, its recording and its film", async () => {
  const { app, call } = await open(), dir = await Deno.makeTempDir();
  const m = app.repo.allMatches({ accountId: app.accountId! }).findLast((x) => x.mode === "x")!, start = new Date(Date.parse(m.playedAt) - 20 * 60_000), two = (n: number) => String(n).padStart(2, "0");
  const name = `${start.getFullYear()}-${two(start.getMonth() + 1)}-${two(start.getDate())} ${two(start.getHours())}-${two(start.getMinutes())}-${two(start.getSeconds())}.mkv`;
  await Deno.mkdir(join(dir, "soir"));
  await Deno.writeFile(join(dir, "soir", name), new Uint8Array(5000));
  await Deno.utime(join(dir, "soir", name), new Date(start.getTime() + 3600_000), new Date(start.getTime() + 3600_000));
  await Deno.writeTextFile(join(dir, "notes.txt"), "not a video");

  const before = (await call(`/api/film/${m.key}`)).body;
  assertEquals([before.video, before.film, before.videos, before.readable, before.players.length], [null, null, false, true, 8]);
  const set = (await call("/api/videos", { method: "POST", body: { on: true, folders: [dir] } })).body;
  assertEquals([set.on, set.files, set.folders], [true, 1, [{ path: dir, n: 1 }]]);
  const f = (await call(`/api/film/${m.key}`)).body;
  assertEquals([f.video.name, Math.abs(f.video.at - 1200) < 2, f.video.found], [name, true, false]);
  assertEquals((await call(`/api/videos/${f.video.id}`)).status, 200);
  assertEquals((await call("/api/videos/0123456789abcdef01")).status, 404, "only the files found there");

  const seats = f.players as { ord: number; team: string; isSelf: boolean }[], us = seats.filter((s) => s.team === "us").map((s) => s.ord), them = seats.filter((s) => s.team === "them").map((s) => s.ord), me = seats.find((s) => s.isSelf)!.ord;
  const film = {
    v: 1, len: 9999, who: [...us, ...them], sure: [true, true], down: Array.from({ length: 8 }, (_, k) => (us[k] === me ? [[10, 18]] : k === 5 ? [[12, 20], [-4, 7], ["x", 3]] : [])), ready: Array(8).fill([]),
    counts: null, hold: [[], []], blind: [], ink: [[1, 2, 3], [4, 5, 6]], check: { seen: 2, of: 2, off: 0, covered: 1 }, extra: "no",
  };
  const kept = await call(`/api/film/${m.key}`, { method: "POST", body: { film, video: { id: f.video.id, shift: 3.24, length: 3600.4 } } });
  assertEquals(kept.status, 200);
  assertEquals([kept.body.film.len, kept.body.film.down[5], "extra" in kept.body.film, kept.body.digest.deaths, kept.body.via], [m.durationSec, [[12, 20]], false, 1, "file"]);
  assertEquals(readShifts(app.repo), { [f.video.id]: { s: 3.24, l: 3600 } });
  assertEquals([kept.body.video.found, Math.abs(kept.body.video.at - 1203.2) < 2], [true, true]);

  const list = (await call(`/api/films?keys=${m.key},nope`)).body;
  assertEquals([list.items.length, list.items[0].digest.deaths, list.items[0].video.id], [1, 1, f.video.id]);
  assertEquals((await call("/api/films?group=x")).body.matches, 1);
  assertEquals([list.items[0].len, list.items[0].digest.list], [m.durationSec, [[10, 4, 4, 4]]]);
  // The player's notes stay when the match is read again, and go with the film's match alone.
  const notes = [{ t: 30, text: "  too  far ", draw: [], who: 2 }, { t: 12.34, text: "", draw: [{ k: "arrow", c: "win", p: [0, 10, 500, 1000] }, { k: "arrow", c: "red", p: [1, 2] }] }, { t: 40, text: " ", draw: [] }];
  assertEquals((await call(`/api/film/${m.key}/notes`, { method: "POST", body: { notes } })).body.notes, [{ t: 12.3, text: "", draw: [{ k: "arrow", c: "win", p: [0, 10, 500, 1000] }], who: null }, { t: 30, text: "too far", draw: [], who: 2 }]);
  assertEquals((await call(`/api/film/${m.key}/notes`, { method: "POST", body: { notes: [] }, readOnly: true })).status, 403);
  await call(`/api/film/${m.key}`, { method: "POST", body: { film } });
  assertEquals((await call(`/api/film/${m.key}`)).body.notes.length, 2);
  // Another recording of the same match, from a teammate: proposed, then placed on it.
  const mate = `kaze ${name}`;
  await Deno.writeFile(join(dir, mate), new Uint8Array(4000));
  await Deno.utime(join(dir, mate), new Date(start.getTime() + 3600_000), new Date(start.getTime() + 3600_000));
  const files = (await call("/api/videos/list")).body.files as { id: string; name: string }[], other = files.find((x) => x.name === mate)!;
  assertEquals([files.length, (await call(`/api/film/${m.key}`)).body.others.map((x: { name: string }) => x.name)], [2, [mate]]);
  const placed = await call(`/api/film/${m.key}/views`, { method: "POST", body: { views: [{ id: other.id, who: 1, segs: [[12.004, 80, 0], [90, 90.5, 70]] }, { id: other.id, who: 12, segs: [[0, 5, 0]] }] } });
  assertEquals([placed.body.views, placed.body.others, placed.body.film !== null], [[{ id: other.id, who: 1, segs: [[12, 80, 0]], eyes: null, name: mate }], [], true]);
  assertEquals((await call("/api/videos/list", { readOnly: true })).status, 403);
  // A phone reads, and changes nothing.
  assertEquals([(await call(`/api/film/${m.key}`, { readOnly: true })).status, (await call(`/api/film/${m.key}`, { method: "DELETE", readOnly: true })).status], [200, 403]);
  assertEquals((await call("/api/videos", { readOnly: true })).body, { on: true }, "nor sees the folders of the PC");
  assertEquals((await call(`/api/film/${m.key}`, { method: "POST", body: { film: { v: 1, who: [1] } } })).status, 400);
  assertEquals((await call(`/api/film/${m.key}`, { method: "DELETE" })).body.film, null);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("a film goes with its match", async () => {
  const { app } = await open(), acc = app.accountId!, m = app.repo.allMatches({ accountId: acc })[0];
  app.repo.saveFilm(acc, m.key, "file", { v: 1 }, {}, "2026-12-27T00:00:00.000Z");
  assertEquals(app.repo.digests(acc).size, 1);
  app.repo.deleteMatches(acc, [m.key]);
  assertEquals(app.repo.digests(acc).size, 0);
});

Deno.test("a film whose players are not those of the match is refused, or keeps only the places known", () => {
  const seat = (ord: number, team: string) => ({ ord, team, isSelf: ord === 0, uid: null, name: "", weaponId: "", weaponName: "", specialId: null, specialName: null, kills: 0, assists: 0, deaths: 0, specials: 0 });
  const seats = [0, 1, 2, 3].map((o) => seat(o, "mine")).concat([4, 5, 6, 7].map((o) => seat(o, "other1"))), ok = { v: 1, who: [0, 0, 2, 9, 4, 5, 6, 7] };
  assertEquals(cleanFilm(ok, seats, 100)!.who, [0, null, 2, null, 4, 5, 6, 7]);
  assertEquals([cleanFilm(null, seats, 100), cleanFilm({ v: 2, who: ok.who }, seats, 100), cleanFilm({ v: 1, who: [9, 9, 9, 9, 4, 5, 6, 7] }, seats, 100)], [null, null, null]);
});

Deno.test("notes on a film: only what the page can draw is kept", () => {
  const pen = (n: number) => ({ k: "pen", c: "white", p: Array(n).fill(5) });
  assertEquals(cleanNotes("x", 100), []);
  assertEquals(cleanNotes([{ t: 101, text: "late" }, { t: 5, text: 3 }, { t: 5, draw: [pen(3), pen(2000), { k: "pen", c: "white", p: [1001, 2] }] }, null], 100), []);
  assertEquals(cleanNotes([{ t: 5, text: "x".repeat(400), draw: Array(90).fill(pen(4)) }], 100).map((n) => [n.text.length, n.draw.length]), [[240, 40]]);
});

Deno.test("other views of a match: one per player, and only stretches that hold", () => {
  const id = "0123456789abcdef01", seg = [10, 20, 0];
  assertEquals(cleanViews([{ id, who: "top", segs: [seg], eyes: { gauge: [[1, 50.4], ["x", 3]], kills: [[5, 4], [6, null], [900, 1]] } }, { id, who: 3, segs: [[20, 10, 0], [1, 2, 500]] }, { id: "x", who: 3, segs: [seg] }, { id, who: "top", segs: [seg] }], 100), [{ id, who: "top", segs: [[10, 20, 0]], eyes: { gauge: [[1, 50]], kills: [[5, 4], [6, null]] } }]);
  assertEquals(cleanViews(null, 100), []);
});

Deno.test("many films: sums, and what chance cannot explain", () => {
  const d = (over = {}) => ({ deaths: 5, out: 3, even: 1, up: 1, first: 2, group: 4, traded: 1, lost: 1, held: 10, specials: 4, fights: [3, 4, 1], opened: [[4, 1], [4, 3]], balance: [60, 100, 80], wipes: [1, 0], ...over });
  const rows = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, outcome: i % 2 ? "win" as const : "loss" as const })), all = new Map<string, unknown>(rows.slice(0, 10).map((r) => [r.key, d(r.outcome === "win" ? { out: 1 } : { out: 5 })]));
  const s = filmSummary(rows, all);
  assertEquals([s.matches, s.deaths, s.out, s.win.out, s.loss.out, s.need, s.held], [10, 50, 30, 5, 25, 0, 10]);
  assertEquals(s.sure, { opened: true, out: true });
  assertEquals(gap([1, 3], [2, 9]), null);
  assert_(Math.abs(gap([5, 10], [5, 10])!) < 1e-9);
  assertEquals(filmSummary(rows, new Map()).need, 8);
});

type S = [number, number][];
const film = (over: Partial<Film> = {}): Film => ({
  v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: Array.from({ length: 8 }, () => [] as S), ready: Array.from({ length: 8 }, () => [] as S), counts: null, hold: [[], []], blind: [], ink: [null, null],
  check: { seen: 0, of: 0, off: 0, covered: 1 }, eyes: null, ...over,
});
const dn = (...t: number[]): S => t.map((x) => [x, x + 8]);

Deno.test("films: the specials that go well together, over several matches", () => {
  const seats = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "mine" : "other1", isSelf: !ord, uid: null, name: "", weaponId: "", weaponName: "", specialId: ["Zooka", "Wave", "Zooka", "Rain"][ord] ?? "X", specialName: null, kills: 0, assists: 0, deaths: 0, specials: 0 }));
  // Two together before a fight won, then one alone before a fight lost; theirs do not count.
  const f = film({ down: [dn(103), dn(104), [], [], dn(53), dn(54), [], []], ready: [[[40, 50]], [[45, 51]], [], [[90, 100]], [[90, 100]], [], [], []] });
  assertEquals(together(f, seats), [["Wave", "Zooka", "won"], ["Rain", null, "lost"]]);
  const one = { together: together(f, seats) }, table = specialPairs([one, one, one]);
  assertEquals(table.map((x) => [x.a, x.b, x.won, x.lost]), [["Wave", "Zooka", 3, 0], ["Rain", null, 0, 3]]);
  assertEquals(specialPairs([one, one]), []);
});

Deno.test("films: what comes back from one to the next", () => {
  const d = (outcome: string, ...ids: string[]) => ({ outcome, found: ids.map((id) => ({ id, good: id === "duo", w: 1, you: id === "again" })) });
  const l = comesBack([d("loss", "again", "solo"), d("win", "duo"), d("loss", "again"), d("loss", "again", "duo"), d("win", "late")]);
  assertEquals(l.map((x) => [x.id, x.n, x.win, x.loss, x.good, x.you]), [["again", 3, 0, 3, false, true], ["duo", 2, 1, 1, true, false]]);
});

Deno.test("films: the same situation in another match, the other outcome first", () => {
  // Four against four, two specials ready each time; lost here.
  const ready = [[[40, 60]], [[40, 60]], [], [], [], [], [], []] as S[], lost = film({ down: [dn(50), dn(51), [], [], [], [], [], []], ready });
  const won = film({ down: [[], [], [], [], dn(50), dn(52), [], []], ready }), later = film({ down: [dn(45), dn(44), [], [], dn(53), dn(54), [], []], ready });
  const t = twins(lost, 50, [{ key: "same", film: lost, same: 0 }, { key: "won", film: won, same: 0.5 }, { key: "both", film: later, same: 0.2 }])!;
  assertEquals([t.result, t.state.us, t.state.ready, t.list.map((x) => [x.key, x.result]), t.seen], ["lost", 4, [2, 0], [["won", "won"], ["same", "lost"], ["both", "lost"]], [1, 2, 0]]);
  assertEquals(twins(lost, 200, []), null);
  const at = (f: Film) => stateOf(f, battles(f)[0]);
  assert_(distance(at(lost), at(won)) === 0 && distance(at(lost), { ...at(lost), us: 2 }) > NEAR);
});

Deno.test("films: what puts the player down, per match against it", () => {
  const l = [{ by: ["40", "40", null], faced: ["40", "50", "60", "70"] }, { by: ["50"], faced: ["40", "50"] }, { by: ["40"], faced: ["40", "90"] }, {}, { by: ["90"], faced: ["90", "50"] }] as Parameters<typeof killers>[0], k = killers(l);
  assertEquals([k.of, k.matches, k.other], [6, 4, 1]);
  assertEquals(k.list.map((x) => [x.id, x.n, x.met]), [["40", 3, 3], ["90", 1, 2], ["50", 1, 3]]);
  assertEquals(killers([{}, {}]), { of: 0, matches: 0, other: 0, list: [] });
});
