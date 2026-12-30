// The set being watched on a stream (1.9.5): it goes on whatever page of SPLATS is open. Each match is kept when it is over, in the set of its
// two teams; one of the player's own is recognised and its film goes to it. What a stream shows is shown all the time (1.9.8), whatever the player does.
import { api } from "./api.js";
import { armoury, gunsNow, likes, tagsFor, weaponsOf } from "./film_scan.js";
import { tagsOf } from "./film_reader.js";
import { groundPlans, rest } from "./film_trail.js";
import { Above } from "./vision/above.js";
import { planIndex, shapesOf, stageIdOf, stageNames } from "./plans.js";
import { LiveSpots } from "./vision/live_spots.js";
import { shapeOf } from "./vision/open_map.js";
import { FarSteps } from "./vision/far_steps.js";
import { StageName } from "./vision/stage_name.js";
import { StreamReader } from "./stream_reader.js";
import { filmOfAny, isTurf, ruleSeen } from "./vision/watcher.js";
import { situations } from "./vision/situations.js";
import { settle } from "./vision/settle.js";
import { crossed, holds, teamsOf } from "./vision/teams.js";

/** Between two writings of the film so far, in milliseconds. */
const FILM = 1000;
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
  /** Who plays the match that comes, as its banners have just said (1.9.8). @type {{ tags: any[], names: (string | null)[] | null, met: any[] | null, stage: number | null, rule: string | null } | null} */ next: null,
  /** What the engine says of the set: its score, its matches, both teams. @type {any} */ report: null,
  /** The player's own matches met on the way, with their replay codes. @type {any[]} */ own: [],
  /** A match seen for too short a time to be kept. */ short: false,
  /** The match that has just ended, with its film: what it says of both teams is shown until the next one is on (1.9.8). @type {any} */ after: null,
};
let last = null, swapped = null, guns = null, called = { of: null, n: 0, names: null, tags: null, rule: null }, art = null, timers = [], kept = [], work = Promise.resolve();
/** Who won each match, as the judges showed it (1.9.7): 0 for the places 0 to 3. @type {(0 | 1 | null)[]} */
let verdicts = [];
/** What was seen, for the support zip (1.9.8): numbers and names of the game, never a player nor the title of a window. */
let journal = [], noted = { of: null, at: 0, told: "" }, placed = "";
const note = (what, v = {}) => void journal.push(`${what} ${JSON.stringify(v)}`);
function sendJournal() {
  if (journal.length) api.post("/api/watched/journal", { lines: journal.splice(0).slice(-150) }).catch(() => {});
}
/** The match on the picture: when it is first seen, each time what is known of it changes, and once in a while. */
function noteMatch(m, raw, w, r) {
  const c = session.cur, len = Math.round(c.film.len), known = { rule: c.rule, kind: raw.kind, stage: c.stage, guns: c.weapons.filter(Boolean).length, names: (c.names ?? []).filter(Boolean).length, eyes: c.place, flip: !!c.flip }, now = JSON.stringify(known);
  if (noted.of === m && (now === noted.told ? len - noted.at < 60 : len - noted.at < 2)) return;
  noted = { of: m, at: len, told: now };
  const counts = c.film.counts?.map((l) => l?.at(-1)?.[1] ?? null) ?? null, spots = Object.entries(c.trails ?? {}).map(([k, l]) => `${k}:${l.length}`).join(" ");
  note("match", { n: w.done.length, len, ...known, counts, down: c.film.down.flat().length, seen: c.film.check.covered, light: w.light.was ?? null, spots, look: Math.round(r.spent * 1000), step: Math.round(eye?.cost ?? 0) });
}
const watchers = new Set();
const tell = () => watchers.forEach((fn) => fn(session));

export const streamNow = () => session;
/** @returns {() => void} stop following */
export function followStream(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export async function startStream() {
  const reader = new StreamReader({ onLook: beat, onMatch: (raw, i) => later(() => keep(raw, i)), onBetter: (raw, i) => later(() => keep(raw, i)), onWide: fromAbove, onNamed: byName, onJudged: heard, onEnd: ended, onOpened: opened, onStep: stepped });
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
  timers = [setInterval(beat, FILM), setInterval(sendJournal, 30_000)];
  note("start", { follow: session.follow.kind });
  tell();
  return true;
}
export function stopStream() {
  session.reader?.stop();
}
function ended() {
  for (const t of timers) clearInterval(t);
  timers = [];
  session.cur = session.next = null;
  session.reader = null;
  eye?.end();
  eye = null;
  note("stop");
  sendJournal();
  tell();
}
/** Another set; `again`: the last one goes on when it was watched a moment ago. */
export async function freshSet(again = false) {
  const old = again ? (await api.get("/api/watched").catch(() => null))?.sets?.[0] : null, on = old && Date.now() - Date.parse(old.matches.at(-1).at) < SET_MS;
  session.set = on ? { id: old.id, a: old.a, b: old.b, at: Date.parse(old.matches.at(-1).at) } : { id: `s-${crypto.randomUUID().slice(0, 13)}`, a: "", b: "", at: Date.now() };
  session.after = null;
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

/** The banners before a match: asked about once they are there, and again when more pictures have made them clearer. @type {{ of: any, n: number, names: any, met: any, rule: any }} */
let lines = { of: null, n: 0, names: null, met: null, rule: null };
/** How long they are shown while the match does not come, in seconds. */
const COMING = 60;
/** @param {any} w the watcher */
function soon(w) {
  const l = w.lineup;
  if (!l || performance.now() / 1000 - l.at > COMING) return null;
  const i = w.done.length;
  if (lines.of !== i || l.n > lines.n) {
    const had = lines.of === i ? lines : null, mine = lines = { of: i, n: l.n, names: had?.names ?? null, met: had?.met ?? null, rule: had?.rule ?? null };
    api.post("/api/films/names", { tags: l.pics, met: true, look: l.mode }).then((x) => {
      if (lines === mine) Object.assign(mine, { names: x.names, met: x.met, rule: x.rule ?? mine.rule }), beat();
    }, () => {});
  }
  return { tags: l.pics, names: lines.names, met: lines.met, stage: grounds[i]?.no ?? null, rule: lines.rule };
}

let told = 0;
/** Each picture sets the pace, or a clock when none comes: the browser may let the timers of a hidden page run once a minute only. */
function beat() {
  // The first pictures come before the set is known.
  if (!timers.length) return;
  const now = performance.now();
  if (now - told < FILM * 0.9) return;
  told = now;
  follow();
}

/** The film of the match so far, once per second. */
async function follow() {
  const r = session.reader, w = r?.watcher, raw = w?.sofar(), shelf = await art, pics = shelf?.art;
  if (r?.rect) {
    // Where the game is in the window, guessed or read.
    const at = JSON.stringify({ x: +r.rect.x.toFixed(3), y: +r.rect.y.toFixed(3), w: +r.rect.w.toFixed(3), sure: r.sure, size: r.size });
    if (at !== placed) note("place", JSON.parse(placed = at));
  }
  if (!r || r !== session.reader || !raw) {
    if (session.cur && !w?.cur) {
      session.cur = null;
      guns = swapped = null;
    }
    session.next = r && r === session.reader && !w?.cur ? soon(w) : null;
    return tell();
  }
  session.next = null;
  const m = w.cur, n = m?.rows.length ?? 0, i = w.done.length;
  if (guns?.of !== m) guns = { of: m, step: 0, list: Array(8).fill(null), rule: null };
  if (pics && n >= (GUNS[guns.step] ?? Infinity)) {
    while (n >= (GUNS[guns.step] ?? Infinity)) guns.step++;
    const mine = guns;
    gunsNow(raw, pics, guns.list).then((l) => (mine.list = l));
  }
  const turf = isTurf(raw), made = filmOfAny({ ...raw, eyes: null, charge: r.fine ? raw.charge : null }, { turf, guns: guns.list, art: pics ?? new Map() }), rule = guns.rule = ruleSeen(raw) ?? guns.rule;
  if (!made) return tell();
  // The banners said who plays, or the map was opened: whose names are known on this PC (1.9.6).
  const heard = w.cards.list.size + (w.cards.lineup ? 1 : 0);
  if (called.of !== m) called = { of: m, n: 0, names: null, tags: null, rule: null };
  // The counters have said the mode: the way its name is written is known for the next time.
  if (rule && w.cards.mode && called.rule !== rule) {
    called.rule = rule;
    api.post("/api/films/names", { look: w.cards.mode, rule }).catch(() => {});
  }
  if (heard > called.n) {
    called.n = heard;
    const mine = called, seen = tagsOf({ cards: w.cards }, made.film, null, made.L);
    if (seen) {
      mine.tags = seen.tags;
      api.post("/api/films/names", seen).then((x) => (mine.names = x.names), () => {});
    }
  }
  session.cur = { film: made.film, L: made.L, weapons: guns.list, names: called.names, tags: called.tags, stage: grounds[i]?.no ?? null, rule, ...places(m, raw, made, rule, grounds[i]?.no ?? null, turf), flip: swapped ?? crossed(guns.list, last), list: situations(made.film, { live: true, rule, roles: guns.list.map((id) => shelf?.weapons.find((x) => x.weaponId === id)?.role ?? null) }) };
  noteMatch(m, raw, w, r);
  tell();
}

// ---- where everybody is (1.9.8): the map each time it is open on the picture, and the way of whoever is followed in between
/** Seconds of the match between two questions about whose eyes these are, and between two times their way goes on on the plan; their steps are counted from the first second, before anything says who they are,
 * and for so long at most until something does; how many opened maps the plan does not fit before the stage is looked for again. */
const WHOSE = 4, GOES = 0.25, UNKNOWN = 60, UNFIT = 3;
/** The way of whoever is followed, worked out next to the page. @type {FarSteps | null} */
let eye = null;
/** @type {{ of: any, spots: LiveSpots, who: number | null, asked: number, last: number, told: number, veil: boolean, unfit: number, shots: { px: Uint8ClampedArray, t: number }[] }} `shots`: the last opened maps, for when the
 * stage is known */
let where = nowhere(null);
function nowhere(of) {
  eye?.fresh();
  return { of, spots: new LiveSpots(), who: null, asked: -99, last: -9, told: -9, veil: true, unfit: 0, shots: [] };
}
/** Every stage as it is on the opened map, by mode. @type {Map<string, Promise<any[]>>} */
const stages = new Map();
function everyStage(rule) {
  const key = rule ?? "zones";
  if (!stages.has(key)) stages.set(key, planIndex().then((all) => Promise.all(Object.keys(all).map(async (no) => {
    const r = all[no].rules[key] ? key : "turf";
    return shapeOf(Number(no), await shapesOf(Number(no), r, all[no].rules[r].states[0]), all[no], all[no].rules[r].base);
  }))).catch((e) => {
    stages.delete(key);
    throw e;
  }));
  return /** @type {Promise<any[]>} */ (stages.get(key));
}
async function planFor(no, rule) {
  const info = (await planIndex())[no], r = info?.rules[rule];
  return r ? { no, rule, info, shapes: await shapesOf(no, rule, r.states[0]) } : null;
}
/** What is known of the places, once per second. */
function places(m, raw, made, rule, no, turf) {
  if (where.of !== m) where = nowhere(m);
  const mine = where, { spots } = mine, len = made.film.len;
  if (Math.abs(len - mine.asked) >= WHOSE) {
    mine.asked = len;
    // A cast goes from one player to the next: these are nobody's eyes.
    mine.who = raw.turns ? null : filmOfAny({ ...raw, charge: null }, { turf, guns: [], art: new Map() })?.who ?? mine.who;
  }
  spots.update(made.film, mine.who);
  if (no && rule && (spots.plan?.no !== no || spots.plan.rule !== rule)) planFor(no, rule).then(async (p) => {
    if (!p || mine !== where) return;
    spots.on(p);
    for (const { px, t } of mine.shots.splice(0)) await spots.open(px, t, rest);
  }).catch((e) => console.error("the plan of the stage was not used", e));
  if (session.reader) session.reader.stepping = !raw.turns && (mine.who !== null || len < UNKNOWN) && !eye?.tired;
  return { place: mine.who, trails: spots.trails() };
}
/** The map is open on the picture. @param {Uint8ClampedArray} px @param {number} m seconds from the clock's 0:00 */
async function opened(px, m) {
  const c = session.cur, mine = where, i = session.reader?.watcher.done.length ?? -1;
  if (!c || !mine.of) return;
  const t = m + c.L;
  try {
    if (mine.spots.plan && mine.unfit < UNFIT) {
      const busy = mine.spots.busy, fits = await mine.spots.open(px, t, rest);
      if (!busy) mine.unfit = fits ? 0 : mine.unfit + 1;
      if (fits) return;
    }
    if (mine.spots.plan && mine.unfit < UNFIT) return;
    mine.shots = [...mine.shots, { px, t }].slice(-3);
    const no = await mine.spots.stage(px, () => everyStage(c.rule), rest);
    if (no === null || mine !== where) return;
    mine.unfit = 0;
    if (no !== grounds[i]?.no) byName(no, i);
  } catch (e) {
    console.error("the opened map was not read", e);
  }
}
/** One small picture of the match, or none while the clock is hidden. @param {Uint8ClampedArray<ArrayBuffer> | null} px @param {number} m */
function stepped(px, m) {
  const c = session.cur, mine = where;
  if (!c) return;
  const far = eye ??= new FarSteps(), t = m + c.L;
  if (!px) {
    if (!mine.veil) far.after(() => mine.spots.hidden(t)), far.cut();
    mine.veil = true;
    return;
  }
  mine.veil = false;
  // Those before are still being worked out: this one is let go.
  if (!far.free) return;
  // Moved in the video, or a moment without a picture.
  if (t <= mine.last || t - mine.last > 0.4) far.cut();
  mine.last = t;
  far.next(t, px).then((s) => {
    if (!s) return;
    mine.spots.step(s);
    if (mine !== where || !session.cur || Math.abs(t - mine.told) < GOES) return;
    mine.told = t;
    session.cur.trails = mine.spots.trails();
  });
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
  note("stage", { n: i, no });
  grounds[i] = Object.assign(new Above(rest), { no });
  titled = i;
  tell();
}
const stageAt = (i) => (grounds[i]?.no ? stageIdOf(grounds[i].no) : null);

/** The judges come a few seconds after the end, once the match is written: they are right where the counters were equal, or badly read. @param {0 | 1 | null} won @param {number} i which match */
function heard(won, i) {
  note("judges", { n: i, won });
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

/** What was kept of a match, for the advice to both teams. @param {string} key */
async function ending(key) {
  const d = await api.get(`/api/film/${encodeURIComponent(key)}`).catch(() => null);
  if (d?.film) session.after = { ...d, key };
}
/** One thing after the other: a match is written before the next one. */
const later = (fn) => (work = work.then(fn).catch((e) => console.error("a match of the stream was not kept", e)));
async function keep(raw, i) {
  const { art: pics, stuff } = await armoury(), turf = isTurf(raw), like = likes(raw, pics), list = weaponsOf(like), made = filmOfAny({ ...raw, eyes: raw.turns ? null : raw.eyes }, { turf, guns: list, art: pics });
  session.short = !made || made.film.check.covered < SEEN || made.len < SHORT;
  note("over", { n: i, kept: !session.short, kind: raw.kind, from: Math.round(raw.from), to: Math.round(raw.to), whole: raw.whole, turns: raw.turns, len: made && Math.round(made.len), seen: made?.film.check.covered ?? null, eyes: made?.who ?? null, guns: list.filter(Boolean).length, counts: made?.film.counts?.map((l) => l?.at(-1)?.[1] ?? null) ?? null });
  if (session.short) return tell();
  const { film, len, who } = made, deaths = film.down.map((l) => l.length), old = kept[i];
  const told = await api.post("/api/films/recognise", { like, deaths, len, turf }).catch(() => ({ found: [], sure: false })), seen = tagsOf(raw, film, raw.turns ? null : who, made.L), tags = seen?.tags ?? null, gear = raw.cards.stuff(raw.turns ? null : who, stuff);
  if (told.sure) {
    const key = told.found[0].key, d = await api.get(`/api/film/${encodeURIComponent(key)}`).catch(() => null), own = d && !d.film ? settle({ ...raw, eyes: null }, d, (k, p) => like[k]?.[p.weaponId] ?? null, true) : null;
    if (own) await api.post(`/api/film/${encodeURIComponent(key)}`, { film: own }).catch(() => {});
    if (seen) await api.post("/api/films/names", { key, ...tagsFor(seen, told.found[0].swapped), look: raw.cards.mode }).catch(() => {});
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
    await ending(r.key);
    session.which = [...session.which.filter((x) => x.key !== old?.key), ...(place === null ? [{ key: r.key, weapons: list }] : [])];
    session.report = await playerSoFar();
    return tell();
  }
  const flip = old?.flip ?? swapped ?? crossed(list, last), { id, a, b } = session.set;
  if (old) await api.del(`/api/watched/${old.key}`).catch(() => {});
  const r = await api.post("/api/watched", { title: "", duration: len, turf, kind: raw.kind, weapons: list, who: raw.turns ? 0 : who ?? 0, tags, gear, film, stage: stageAt(i), via: "stream", set: { id, a, b, flip }, ...end(i) }).catch(() => null);
  if (!r) return;
  kept[i] = { key: r.key, flip };
  await ending(r.key);
  if (!old) {
    last = teamsOf(flip ? [...list.slice(4), ...list.slice(0, 4)] : list);
    swapped = null;
  }
  session.set.at = Date.now();
  session.report = await api.get(`/api/watched/sets/${id}`).catch(() => session.report);
  tell();
}
