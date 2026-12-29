// The set being watched on a stream (1.9.5): it goes on whatever page of SPLATS is open. Each match is kept when it is over, in the set of its
// two teams; one of the player's own is recognised and its film goes to it. While the player is in a session of their own, nothing of the match on
// the picture is said before its end: it could be theirs.
import { api } from "./api.js";
import { armoury, gunsNow, likes, tagsFor, weaponsOf } from "./film_scan.js";
import { tagsOf } from "./film_reader.js";
import { groundPlans, rest } from "./film_trail.js";
import { Above } from "./vision/above.js";
import { stageIdOf, stageNames } from "./plans.js";
import { StageName } from "./vision/stage_name.js";
import { StreamReader } from "./stream_reader.js";
import { filmOfAny, isTurf, ruleSeen } from "./vision/watcher.js";
import { situations } from "./vision/situations.js";
import { settle } from "./vision/settle.js";
import { crossed, holds, teamsOf } from "./vision/teams.js";

/** Between two writings of the film so far, and two looks at whether the player is playing, in milliseconds. */
const FILM = 1000, PLAYS = 12_000;
/** The weapons are looked at again when that many pictures of the match were seen. */
const GUNS = [7, 14, 24, 40, 70, 150, 400, 900, 1600];
/** Seen for less than this part, or shorter than this in seconds, a match is not kept. */
const SEEN = 0.35, SHORT = 60;
/** After this long without a match, the next one begins another set. */
const SET_MS = 45 * 60_000;

const FOLLOW = "splats.follow";
/** What is followed, as the last time: the set of two teams, or one player from match to match. @returns {{ kind: "set" | "player", name: string }} */
function lastFollowed() {
  try {
    const v = JSON.parse(localStorage.getItem(FOLLOW) ?? "null");
    if (v?.kind === "player") return { kind: "player", name: String(v.name ?? "").slice(0, 24) };
  } catch { /* private window */ }
  return { kind: "set", name: "" };
}

const session = {
  follow: lastFollowed(),
  /** The matches where nothing says which of the eight is the player followed. @type {{ key: string, weapons: (string | null)[] }[]} */ which: [],
  /** @type {StreamReader | null} */ reader: null,
  /** @type {{ id: string, a: string, b: string, at: number } | null} */ set: null,
  /** The match on the picture: its film so far. @type {any} */ cur: null,
  /** What the engine says of the set: its score, its matches, both teams. @type {any} */ report: null,
  /** The player's own matches met on the way, with their replay codes. @type {any[]} */ own: [],
  /** A match seen for too short a time to be kept. */ short: false,
  quiet: false,
};
let last = null, swapped = null, guns = null, called = { of: null, n: 0, names: null }, art = null, timers = [], alone = false, kept = [], work = Promise.resolve();
/** Who won each match, as the judges showed it (1.9.7): 0 for the places 0 to 3. @type {(0 | 1 | null)[]} */
let verdicts = [];
const watchers = new Set();
const tell = () => watchers.forEach((fn) => fn(session));

export const streamNow = () => session;
/** @returns {() => void} stop following */
export function followStream(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export async function startStream() {
  const reader = new StreamReader({ onLook: beat, onMatch: (raw, i) => later(() => keep(raw, i)), onBetter: (raw, i) => later(() => keep(raw, i)), onWide: fromAbove, onNamed: byName, onJudged: heard, onEnd: ended });
  stageNames().then((names) => (reader.name = new StageName(names)), () => {});
  // The window is asked for first: the browser wants the player's touch for it.
  if (!await reader.start()) return false;
  session.reader?.stop(true);
  session.reader = reader;
  kept = [];
  grounds = [];
  titled = -1;
  verdicts = [];
  session.short = false;
  art ??= armoury().then((x) => x, () => (art = null));
  if (!session.set || Date.now() - session.set.at > SET_MS) await freshSet(true);
  session.which = [];
  if (session.follow.kind === "player") session.report = await playerSoFar();
  for (const t of timers) clearInterval(t);
  timers = [setInterval(beat, FILM)];
  asked = performance.now();
  await plays();
  tell();
  return true;
}
export function stopStream() {
  session.reader?.stop();
}
function ended() {
  for (const t of timers) clearInterval(t);
  timers = [];
  session.cur = null;
  session.reader = null;
  tell();
}
/** Another set; `again`: the last one goes on when it was watched a moment ago. */
export async function freshSet(again = false) {
  const old = again ? (await api.get("/api/watched").catch(() => null))?.sets?.[0] : null, on = old && Date.now() - Date.parse(old.matches.at(-1).at) < SET_MS;
  session.set = on ? { id: old.id, a: old.a, b: old.b, at: Date.parse(old.matches.at(-1).at) } : { id: `s-${crypto.randomUUID().slice(0, 13)}`, a: "", b: "", at: Date.now() };
  session.report = session.follow.kind === "player" ? await playerSoFar() : on ? await api.get(`/api/watched/sets/${old.id}`).catch(() => null) : null;
  // A set that goes on: its teams are known by the weapons of its last match.
  last = on ? teamsOf(old.guns) : null;
  swapped = null;
  session.own = [];
  tell();
}
const playerSoFar = () => (session.follow.name ? api.get(`/api/pros/player?name=${encodeURIComponent(session.follow.name)}`).catch(() => null) : Promise.resolve(null));
/** Whom to follow from now on: the two teams, or one player. @param {"set" | "player"} kind @param {string} [name] */
export async function followWhom(kind, name = session.follow.name) {
  session.follow = { kind, name };
  try {
    localStorage.setItem(FOLLOW, JSON.stringify(session.follow));
  } catch { /* private window */ }
  // Matches read before the name was written.
  if (kind === "player" && name) for (const x of kept) if (x?.solo && x.place !== null) await api.post(`/api/watched/${x.key}`, { names: Array.from({ length: 8 }, (_, k) => (k === x.place ? name : "")) }).catch(() => {});
  session.report = kind === "player" ? await playerSoFar() : session.set ? await api.get(`/api/watched/sets/${session.set.id}`).catch(() => null) : null;
  tell();
}
/** The player says which of the eight they are watching. */
export async function thisOne(key, place) {
  await api.post(`/api/watched/${key}`, { who: place, names: Array.from({ length: 8 }, (_, k) => (k === place ? session.follow.name : "")) }).catch(() => {});
  const x = kept.find((y) => y?.key === key);
  if (x) x.place = place;
  session.which = session.which.filter((y) => y.key !== key);
  session.report = await playerSoFar();
  tell();
}
/** The names of the two teams. */
export async function nameTeams(a, b) {
  Object.assign(session.set, { a, b });
  if (session.report) session.report = await api.post(`/api/watched/sets/${session.set.id}`, { a, b }).catch(() => session.report);
  tell();
}
/** The two teams change places, in the match on the picture. */
export function swapSides() {
  if (!session.cur) return;
  swapped = session.cur.flip = !session.cur.flip;
  tell();
}
/** The player says it: they are not playing, this is somebody else's match. */
export function notPlaying() {
  alone = true;
  session.quiet = false;
  follow();
}
async function plays() {
  const s = await api.get("/api/live").catch(() => null), now = !!s?.playing;
  if (!now) alone = false;
  const quiet = now && (s.mode === "play" || !alone);
  if (quiet === session.quiet) return;
  session.quiet = quiet;
  tell();
}

let told = 0, asked = 0;
/** Each picture sets the pace, or a clock when none comes: the browser may let the timers of a hidden page run once a minute only. */
function beat() {
  // The first pictures come before the set is known.
  if (!timers.length) return;
  const now = performance.now();
  if (now - asked >= PLAYS) {
    asked = now;
    plays();
  }
  if (now - told < FILM * 0.9) return;
  told = now;
  follow();
}

/** The film of the match so far, once per second. */
async function follow() {
  const r = session.reader, w = r?.watcher, raw = w?.sofar(), shelf = await art, pics = shelf?.art;
  if (!r || r !== session.reader || !raw) {
    if (session.cur && !w?.cur) {
      session.cur = null;
      guns = swapped = null;
    }
    return tell();
  }
  const m = w.cur, n = m?.rows.length ?? 0;
  if (guns?.of !== m) guns = { of: m, step: 0, list: Array(8).fill(null) };
  if (pics && n >= (GUNS[guns.step] ?? Infinity)) {
    while (n >= (GUNS[guns.step] ?? Infinity)) guns.step++;
    const mine = guns;
    gunsNow(raw, pics, guns.list).then((l) => (mine.list = l));
  }
  const turf = isTurf(raw), made = filmOfAny({ ...raw, eyes: null, charge: r.fine ? raw.charge : null }, { turf, guns: guns.list, art: pics ?? new Map() }), rule = ruleSeen(raw);
  if (!made) return tell();
  // The map was opened: whose names are known on this PC (1.9.6).
  if (called.of !== m) called = { of: m, n: 0, names: null };
  if (w.cards.list.size > called.n) {
    called.n = w.cards.list.size;
    const mine = called, tags = tagsOf({ cards: w.cards }, made.film, null, made.L);
    if (tags) api.post("/api/films/names", { tags }).then((x) => (mine.names = x.names), () => {});
  }
  session.cur = { film: made.film, L: made.L, weapons: guns.list, names: called.names, stage: grounds[w.done.length]?.no ?? null, rule, flip: swapped ?? crossed(guns.list, last), list: situations(made.film, { live: true, rule, roles: guns.list.map((id) => shelf?.weapons.find((x) => x.weaponId === id)?.role ?? null) }) };
  tell();
}

/** The stage of each match seen, told by the views from above; one picture at a time. @type {Above[]} */
let grounds = [], looking = false;
/** The match whose map was read by its name: nothing seen from above says better. */
let titled = -1;
/** @param {Uint8ClampedArray} px @param {"start" | "end"} when @param {number} i which match @param {boolean} fresh the clock has just started to wait: whatever was said before belongs to another match */
async function fromAbove(px, when, i, fresh) {
  if (fresh && !(grounds[i]?.no && i === titled)) grounds[i] = new Above(rest);
  const a = grounds[i] ??= new Above(rest);
  if (looking || a.no || i < 0) return;
  looking = true;
  try {
    if (!(await a.see(px, await groundPlans(session.cur?.rule ?? null), when)) || grounds[i] !== a) return;
    // Kept without its stage already: told now.
    if (kept[i]?.key) later(() => api.post(`/api/watched/${kept[i].key}`, { stage: stageIdOf(a.no) }));
    tell();
  } catch (e) {
    console.error("the stage was not looked for", e);
  } finally {
    looking = false;
  }
}
/** The game wrote the name of the map of the match to come (1.9.7). @param {number} no @param {number} i which match */
function byName(no, i) {
  grounds[i] = Object.assign(new Above(rest), { no });
  titled = i;
  tell();
}
const stageAt = (i) => (grounds[i]?.no ? stageIdOf(grounds[i].no) : null);

/** The judges come a few seconds after the end, once the match is written: they are right where the counters were equal, or badly read. @param {0 | 1 | null} won @param {number} i which match */
function heard(won, i) {
  if (won === null || i < 0) return;
  verdicts[i] = won;
  later(async () => {
    if (!kept[i]?.key) return;
    await api.post(`/api/watched/${kept[i].key}`, end(i)).catch(() => {});
    session.report = session.follow.kind === "player" ? await playerSoFar() : await api.get(`/api/watched/sets/${session.set.id}`).catch(() => session.report);
    tell();
  });
}
/** How that match ended for the four on the left; nothing when only the counters can tell. */
const end = (i) => (typeof verdicts[i] === "number" ? { outcome: verdicts[i] ? "loss" : "win" } : {});

/** One thing after the other: a match is written before the next one. */
const later = (fn) => (work = work.then(fn).catch((e) => console.error("a match of the stream was not kept", e)));
async function keep(raw, i) {
  const { art: pics, stuff } = await armoury(), turf = isTurf(raw), like = likes(raw, pics), list = weaponsOf(like), made = filmOfAny({ ...raw, eyes: raw.turns ? null : raw.eyes }, { turf, guns: list, art: pics });
  session.short = !made || made.film.check.covered < SEEN || made.len < SHORT;
  if (session.short) return tell();
  const { film, len, who } = made, deaths = film.down.map((l) => l.length), old = kept[i];
  const told = await api.post("/api/films/recognise", { like, deaths, len, turf }).catch(() => ({ found: [], sure: false })), tags = tagsOf(raw, film, raw.turns ? null : who, made.L), gear = raw.cards.stuff(raw.turns ? null : who, stuff);
  if (told.sure) {
    const key = told.found[0].key, d = await api.get(`/api/film/${encodeURIComponent(key)}`).catch(() => null), own = d && !d.film ? settle({ ...raw, eyes: null }, d, (k, p) => like[k]?.[p.weaponId] ?? null, true) : null;
    if (own) await api.post(`/api/film/${encodeURIComponent(key)}`, { film: own }).catch(() => {});
    if (tags) await api.post("/api/films/names", { key, tags: tagsFor({ tags }, told.found[0].swapped) }).catch(() => {});
    if (!session.own.some((x) => x.key === key)) session.own.push(told.found[0]);
    return tell();
  }
  if (session.follow.kind === "player") {
    // Whose screen it is: the special gauge tells, else the weapon they always play, else whoever watches.
    const place = old?.place ?? (raw.turns ? null : who) ?? holds(list, session.report?.weapons?.[0]?.id), name = session.follow.name;
    if (old) await api.del(`/api/watched/${old.key}`).catch(() => {});
    const r = await api.post("/api/watched", { title: "", duration: len, turf, kind: raw.kind, weapons: list, who: place ?? 0, names: Array.from({ length: 8 }, (_, k) => (k === place ? name : "")), tags, gear, film, stage: stageAt(i), via: "stream", ...end(i) }).catch(() => null);
    if (!r) return;
    kept[i] = { key: r.key, place, solo: true };
    session.which = [...session.which.filter((x) => x.key !== old?.key), ...(place === null ? [{ key: r.key, weapons: list }] : [])];
    session.report = await playerSoFar();
    return tell();
  }
  const flip = old?.flip ?? swapped ?? crossed(list, last), { id, a, b } = session.set;
  if (old) await api.del(`/api/watched/${old.key}`).catch(() => {});
  const r = await api.post("/api/watched", { title: "", duration: len, turf, kind: raw.kind, weapons: list, who: raw.turns ? 0 : who ?? 0, tags, gear, film, stage: stageAt(i), via: "stream", set: { id, a, b, flip }, ...end(i) }).catch(() => null);
  if (!r) return;
  kept[i] = { key: r.key, flip };
  if (!old) {
    last = teamsOf(flip ? [...list.slice(4), ...list.slice(0, 4)] : list);
    swapped = null;
  }
  session.set.at = Date.now();
  session.report = await api.get(`/api/watched/sets/${id}`).catch(() => session.report);
  tell();
}
