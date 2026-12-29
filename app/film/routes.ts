// The addresses of the films and of the recordings (1.9.5). A phone may watch and read them, and change nothing.
import type { App } from "../app.ts";
import type { Seat } from "../db/repo.ts";
import type { Filters, Outcome } from "../types.ts";
import { Localizer } from "../lexicon/localize.ts";
import { chooseRole, type Role, ROLES, weaponRole, weaponStyle } from "../analyze/roles.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import { cleanFilm, cleanNotes, cleanSpots, cleanTrail, cleanViews, countAgain, digest as count, type Digest, type FilmView, keepFilm, pastOf, readShifts, saveShift, sidesOf, teamOf } from "./store.ts";
import { cleanFolders, findFile, otherPlaces, readVideos, serveVideo, usualFolders, type Video, VideoShelf, VIDEOS_KEY } from "./videos.ts";
import { filmSummary } from "./summary.ts";
import { twins } from "./twins.ts";
import { type Known, recognise, type Seen } from "./recognise.ts";
import { cleanTags } from "./pic.ts";
import { learnMatch, learnNames, readNames, spreadNames, whoIs } from "./names.ts";
import { metBefore } from "./met.ts";
import { cleanLook, cleanRule, learnMode, modeSaid } from "./modes.ts";
import { cleanWatched, isWatched, outcomeOf, recognised, ruleOf, seatsOf, subject, type Watched, watchedSeats } from "./watched.ts";
import { changeSet, plainName, setReport, watchedSets } from "./watched_sets.ts";
import type { Film } from "../ui/js/vision/facts.js";

/** How long the page of the videos waits for the pictures of all the weapons, the first time. */
const FIRST_MS = 6000;
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const KEY = /^[\w-]{1,80}$/;

/** Where OBS records, when SPLATS is linked to it. */
async function obsFolder(app: App): Promise<string | null> {
  if (app.studio.link.state !== "on") return null;
  const r = await app.studio.link.request("GetRecordDirectory").catch(() => null);
  return typeof r?.recordDirectory === "string" && r.recordDirectory ? r.recordDirectory : null;
}

/** The recordings of the folders, when they are looked at, and the ones chosen one by one. */
async function recordings(app: App, fresh = false) {
  const p = readVideos(app.repo);
  return p.on || p.files.length ? await app.shelf.list(p.on ? p.folders : [], p.files, fresh) : [];
}
const listed = (v: Video) => ({ id: v.id, name: v.name, at: new Date(v.by === "end" ? v.to : v.from).toISOString(), size: v.size, len: v.by === "end" ? null : Math.round((v.to - v.from) / 1000), live: !!v.live });

async function videosPayload(app: App, fresh = false) {
  const p = readVideos(app.repo), list = await recordings(app, fresh), obs = await obsFolder(app);
  const usual = [...new Set([obs, ...await usualFolders()].filter((x): x is string => !!x))];
  return {
    on: p.on, folders: p.folders.map((path) => ({ path, n: list.filter((v) => v.path.startsWith(path)).length })), usual, obs,
    files: list.filter((v) => v.plays).length, flv: list.filter((v) => !v.plays).length, newest: list[0] ? new Date(list[0].to).toISOString() : null,
  };
}

/** The recording that holds a match and where the match begins in it, in seconds. */
async function videoFor(app: App, playedAt: string, sec: number, shifts = readShifts(app.repo)) {
  const from = Date.parse(playedAt), v = VideoShelf.holding(await recordings(app), from, from + sec * 1000, shifts);
  if (!v) return null;
  const shift = shifts[v.id]?.s, base = Math.round((from - v.from) / 100) / 10;
  return { id: v.id, name: v.name, plays: v.plays, base, at: Math.round((base + (shift ?? 0)) * 100) / 100, found: shift !== undefined, by: v.by, ends: v.to };
}

/** The recording a match watched was read in, when it is still there. */
async function watchedVideo(app: App, v: Watched["video"]) {
  const file = v ? (await recordings(app)).find((x) => x.id === v.id) : null;
  return v && file ? { id: v.id, name: file.name, plays: file.plays, base: v.start, at: v.start, found: true, by: "name" as const, ends: file.to, eyes: v.eyes === true, cut: v.cut === true, ...(v.segs ? { segs: v.segs } : {}) } : null;
}

/** A special with its name and its picture in the player's language; null when nothing says which one it is. */
const named = (loc: Localizer, id: string | null | undefined, name: string | null = null) => (id ? { id, name: loc.name("special", id, name ?? ""), img: loc.img("special", id) } : null);

/** Every match of the history with its eight weapons, to find the one a picture shows. */
export function knownMatches(app: App, acc: string): Known[] {
  const by = new Map<string, Known>(), no = new Set<string>();
  for (const r of app.repo.teamRows({ accountId: acc })) {
    if (r.team === "other2") no.add(r.key);
    const m = by.get(r.key) ?? { key: r.key, rule: r.rule, durationSec: r.durationSec, playedAt: r.playedAt, players: [] };
    m.players.push({ ord: m.players.length, team: r.team === "mine" ? "us" : "them", weaponId: r.weaponId, deaths: r.deaths });
    by.set(r.key, m);
  }
  return [...by.values()].filter((m) => !no.has(m.key));
}

/** What a page or the live reading saw on the strip, in its bounds. */
export function cleanSeen(raw: Record<string, unknown>): Seen | null {
  if (!Array.isArray(raw.like) || raw.like.length !== 8) return null;
  const like = raw.like.map((l) => (l && typeof l === "object" ? Object.fromEntries(Object.entries(l).slice(0, 400).filter(([, v]) => typeof v === "number" && v >= -1 && v <= 1)) as Record<string, number> : null));
  const n = (v: unknown, hi: number) => (typeof v === "number" && v >= 0 && v <= hi ? v : null);
  return {
    like, deaths: Array.isArray(raw.deaths) && raw.deaths.length === 8 && raw.deaths.every((v) => n(v, 60) !== null) ? raw.deaths as number[] : null,
    len: n(raw.len, 900), turf: typeof raw.turf === "boolean" ? raw.turf : null, at: n(raw.at, 1e14),
  };
}

export async function filmRoute(app: App, acc: string, req: Request, url: URL, o: { remote: boolean; filters: () => Filters }, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname, get = req.method === "GET";
  if (!get && o.remote) return json({ code: "read_only" }, 403);
  // The latest recordings, to choose the one that shows a match from somewhere else.
  if (p === "/api/videos/list" && get) {
    if (o.remote) return json({ code: "read_only" }, 403);
    return json({ files: (await recordings(app, true)).filter((v) => v.plays).slice(0, 80).map(listed) });
  }
  // A file chosen in the window of Windows (1.9.6): found again on the disk, it can be watched at any time; otherwise the page plays it as it was given.
  if (p === "/api/videos/find" && req.method === "POST") {
    const b = await body(), pref = readVideos(app.repo), had = (await recordings(app)).find((v) => v.name === b.name && v.size === b.size);
    if (typeof b.name !== "string" || typeof b.size !== "number") return json({ code: "bad_request" }, 400);
    if (had) return json({ file: listed(had) });
    const path = await findFile([...new Set([...pref.folders, await obsFolder(app) ?? "", ...await usualFolders(), ...otherPlaces()])], b.name, b.size);
    if (!path) return json({ file: null });
    app.repo.setMeta(VIDEOS_KEY, JSON.stringify({ ...pref, files: [path, ...pref.files.filter((x) => x !== path)].slice(0, 200) }));
    const v = (await recordings(app, true)).find((x) => x.path === path);
    return json({ file: v ? listed(v) : null });
  }
  if (p === "/api/videos") {
    if (get) return json(o.remote ? { on: readVideos(app.repo).on } : await videosPayload(app));
    if (req.method === "POST") {
      const b = await body(), cur = readVideos(app.repo);
      app.repo.setMeta(VIDEOS_KEY, JSON.stringify({ ...cur, on: typeof b.on === "boolean" ? b.on : cur.on, folders: b.folders === undefined ? cur.folders : cleanFolders(b.folders) }));
      return json(await videosPayload(app, true));
    }
    return null;
  }
  const file = /^\/api\/videos\/([0-9a-f]{18})$/.exec(p);
  if (file && (get || req.method === "HEAD")) {
    const find = async (fresh: boolean) => (await recordings(app, fresh)).find((v) => v.id === file[1]);
    const v = await app.live.clipFile(file[1]) ?? await find(false) ?? await find(true);
    return v ? await serveVideo(v, req.headers.get("range")) : json({ code: "not_found" }, 404);
  }
  if (p === "/api/films" && get) {
    const keys = url.searchParams.get("keys")?.split(",").filter((k) => KEY.test(k)).slice(0, 200), digests = app.repo.digests(acc);
    if (!keys) {
      const s = filmSummary(app.repo.allMatches(o.filters()), digests), loc = new Localizer(app.repo.lexicon(), app.settings().lang), sp = (id: string | null) => (id ? { name: loc.name("special", id, ""), img: loc.img("special", id) } : null);
      const gun = (id: string) => ({ name: loc.name("weapon", id, ""), img: loc.img("weapon", id) });
      return json({ ...s, killers: { ...s.killers, list: s.killers.list.map((x) => ({ ...x, ...gun(x.id) })) }, pairs: s.pairs.map((x) => ({ ...x, aName: sp(x.a)!.name, aImg: sp(x.a)!.img, bName: sp(x.b)?.name ?? null, bImg: sp(x.b)?.img ?? null })), videos: readVideos(app.repo).on });
    }
    // One line per match: its film in a few numbers, and the recording that holds it.
    const shifts = readShifts(app.repo), rows = app.repo.matchRows(acc, keys);
    const out = await Promise.all(rows.map(async (m) => ({ key: m.key, len: m.durationSec, digest: digests.get(m.key) as Digest ?? null, video: await videoFor(app, m.playedAt, m.durationSec, shifts) })));
    return json({ items: out, videos: readVideos(app.repo).on, summary: filmSummary(rows, digests) });
  }
  // What a picture is compared with: every weapon whose picture is on this PC, then every match of the history.
  if (p === "/api/films/weapons" && get) {
    // The weapons nobody has met yet (1.9.8) are asked for in the back; the very first time, the page waits a little for them.
    const first = !app.repo.getMeta("weaponPicsNext"), more = app.everyWeapon();
    if (first) await Promise.race([more, new Promise((ok) => setTimeout(ok, FIRST_MS))]);
    const loc = new Localizer(app.repo.lexicon(), app.settings().lang), info = app.repo.weaponInfo(), kit = app.repo.kitOf(acc);
    return json({ weapons: loc.known("weapon").flatMap((id) => (loc.img("weapon", id) ? [{ weaponId: id, weaponName: loc.name("weapon", id, ""), weaponImg: loc.img("weapon", id), role: weaponRole(id, info), style: weaponStyle(id), special: named(loc, kit(id)?.specialId), range: info.get(weaponNumber(id) ?? -1)?.range ?? null }] : [])),
      powers: loc.known("power").flatMap((id) => (loc.img("power", id) ? [{ id, name: loc.name("power", id, ""), img: loc.img("power", id) }] : [])) });
  }
  // Who the names on the picture are, as far as this PC knows: for a match that is on (1.9.6).
  if (p === "/api/films/names" && req.method === "POST") {
    const b = await body(), tags = cleanTags(b.tags), also = cleanTags(b.also), look = cleanLook(b.look), rule = cleanRule(b.rule);
    // Those of a match of the history: SplatNet says who they are, and the way the game writes them is learned for the videos of others.
    const film = typeof b.key === "string" && KEY.test(b.key) && !isWatched(b.key) ? app.repo.film(acc, b.key)?.film as Film | undefined : undefined;
    if (film) {
      learnMatch(app.repo, b.key as string, film, app.repo.seats(acc, b.key as string), [tags, also]);
      spreadNames(app.repo, acc, "");
      learnMode(app.repo, look, app.repo.matchRows(acc, [b.key as string])[0]?.rule ?? null);
    } else learnMode(app.repo, look, rule);
    const names = whoIs(app.repo, tags, also);
    // Asked before a match: who of them was met before (1.9.8).
    return json({ names: names.map((n) => n || null), rule: rule ?? modeSaid(app.repo, look), ...(b.met ? { met: metBefore(app.repo, acc, names, new Localizer(app.repo.lexicon(), app.settings().lang)) } : {}) });
  }
  if (p === "/api/films/recognise" && req.method === "POST") {
    const seen = cleanSeen(await body());
    if (!seen) return json({ code: "bad_request" }, 400);
    const r = recognise(seen, knownMatches(app, acc)), loc = new Localizer(app.repo.lexicon(), app.settings().lang), by = new Map(app.repo.matchRows(acc, r.found.map((x) => x.key)).map((m) => [m.key, m]));
    return json({ sure: r.sure, found: r.found.map((x) => ({ ...x, ...recognised(app, by.get(x.key)!, loc) })) });
  }
  // What the page of the streams saw, for the support zip (1.9.8).
  if (p === "/api/watched/journal" && req.method === "POST") {
    const { lines } = await body();
    if (!Array.isArray(lines) || !lines.every((x) => typeof x === "string")) return json({ code: "bad_request" }, 400);
    app.journal.add(lines.map((x) => `stream ${x}`));
    return json({ ok: true });
  }
  const setOne = /^\/api\/watched\/sets\/([\w-]{8,40})$/.exec(p);
  if (setOne) {
    if (req.method === "POST" && !changeSet(app.repo, acc, setOne[1], await body())) return json({ code: "not_found" }, 404);
    const r = get || req.method === "POST" ? setReport(app, acc, setOne[1], new Localizer(app.repo.lexicon(), app.settings().lang)) : null;
    return r ? json(r) : json({ code: "not_found" }, 404);
  }
  const seenOne = /^\/api\/watched(?:\/(w-[\w-]{1,60}))?$/.exec(p);
  if (seenOne) {
    const id = seenOne[1];
    if (get && !id) {
      const loc = new Localizer(app.repo.lexicon(), app.settings().lang);
      return json({ sets: watchedSets(app, acc, loc), items: app.repo.watched(acc).flatMap((r) => {
        const w = cleanWatched(r.info);
        // A player with a name has a page of their own.
        return w && !w.set && !plainName(w.names[w.who]) ? [{ key: r.id, at: r.at, title: w.title, rule: w.rule, outcome: w.outcome, duration: w.duration, who: w.who, weapons: w.weapons.map((x) => (x ? { img: loc.img("weapon", x), name: loc.name("weapon", x, "") } : null)) }] : [];
      }) });
    }
    if (req.method === "DELETE" && id) return json({ ok: app.repo.dropWatched(acc, id) });
    if (req.method !== "POST") return null;
    const b = await body(), old = id ? cleanWatched(app.repo.watched(acc, id)[0]?.info) : null;
    if (id && !old) return json({ code: "not_found" }, 404);
    // A new one comes with its film; an old one has its title, its mode, its winner or its names changed.
    const raw = { ...(old ?? {}), ...b, ...(old ? { weapons: old.weapons, duration: old.duration, video: old.video } : { rule: b.rule ?? ruleOf(b.kind, b.turf === true) }) }, w = cleanWatched(raw);
    if (!w) return json({ code: "bad_request" }, 400);
    // Another place for the player followed: their name goes with them.
    if (old && b.who !== undefined && b.names === undefined && w.who !== old.who && old.names[old.who] && !old.names[w.who]) [w.names[old.who], w.names[w.who]] = ["", old.names[old.who]];
    const film = old ? app.repo.film(acc, id!)!.film as Film : cleanFilm(b.film, watchedSeats(w, null), w.duration);
    if (!film) return json({ code: "bad_request" }, 400);
    if (!old && b.outcome === undefined) w.outcome = outcomeOf(film);
    // The names: what the player types is learned with the way the game writes it, and what is already known is filled in.
    if (old && b.names !== undefined) {
      const typed = w.names.map((name, k) => ({ name, pic: name && name !== old.names[k] ? w.tags[k] : null }));
      w.auto = w.auto.filter((k) => w.names[k] === old.names[k]);
      learnNames(app.repo, id!, typed, true);
      if (typed.some((x) => x.pic)) spreadNames(app.repo, acc, id!);
    }
    if (!old) Object.assign(w, readNames(app.repo, w) ?? {});
    const key = id ?? `w-${crypto.randomUUID()}`, seats = watchedSeats(w, film), d = count(film, w.who, w.outcome, seats, teamOf(app.repo, acc, w.rule, seats, w.roles));
    if (old) {
      app.repo.saveWatched(acc, key, w);
      app.repo.saveFilm(acc, key, app.repo.film(acc, key)!.via, film, d, "");
    } else app.repo.saveWatched(acc, key, w, { at: new Date().toISOString(), via: b.via === "obs" || b.via === "stream" ? b.via : "file", film, digest: d });
    return json({ key });
  }
  const one = /^\/api\/film\/([\w-]{1,80})(?:\/(notes|views|role|twins|trail))?$/.exec(p);
  if (!one) return null;
  const m = subject(app, acc, one[1]), watched = m?.watched ?? null;
  if (!m) return json({ code: "not_found" }, 404);
  if (one[2] === "twins") {
    const film = app.repo.film(acc, m.key)?.film as Film | undefined, at = Number(url.searchParams.get("t"));
    if (!get || !film || !Number.isFinite(at)) return json({ code: "bad_request" }, 400);
    // The same mode first, then the same map.
    const films = app.repo.films(acc, m.key), rows = new Map(app.repo.matchRows(acc, films.map((x) => x.key)).map((x) => [x.key, x])), loc = new Localizer(app.repo.lexicon(), app.settings().lang);
    const found = twins(film, at, films.flatMap((x) => {
      const r = rows.get(x.key);
      return r ? [{ key: x.key, film: x.film as Film, same: (r.rule === m.rule ? 0 : 0.5) + (r.stageId === m.stageId ? 0 : 0.2) }] : [];
    }));
    if (!found) return json({ code: "bad_request" }, 400);
    const shifts = readShifts(app.repo), list = await Promise.all(found.list.map(async (x) => {
      const r = rows.get(x.key)!, video = await videoFor(app, r.playedAt, r.durationSec, shifts);
      return { ...x, playedAt: r.playedAt, rule: r.rule, stage: loc.name("stage", r.stageId, r.stageName), outcome: r.outcome, len: r.durationSec, video: video?.plays ? { id: video.id, at: video.at } : null };
    }));
    return json({ ...found, list, films: films.length });
  }
  if (one[2]) {
    if (req.method !== "POST") return null;
    const what = one[2] as "notes" | "views" | "role" | "trail", b = await body();
    if (what === "trail") {
      const trail = cleanTrail(b.trail, m.durationSec), seen = b.seen === undefined ? null : cleanSpots(b.seen, m.durationSec);
      if (!trail || (b.seen !== undefined && !seen) || !Number.isInteger(b.who) || (b.who as number) < 0 || (b.who as number) > 7 || !app.repo.film(acc, m.key)) return json({ code: "bad_request" }, 400);
      app.repo.saveTrail(acc, m.key, b.who as number, trail, seen);
      return json({ trails: app.repo.trails(acc, m.key) });
    }
    if (what === "role") {
      const s = seatsOf(app.repo, acc, m).find((x) => x.ord === b.who);
      if (!s || !ROLES.includes(b.role as Role)) return json({ code: "bad_request" }, 400);
      if (watched) {
        watched.roles[s.ord] = b.role as Role;
        app.repo.saveWatched(acc, m.key, watched);
      } else {
        chooseRole(app.repo, s, b.role as Role);
        countAgain(app.repo, acc);
      }
    }
    if (what !== "role") app.repo.saveFilmExtra(acc, m.key, what, what === "notes" ? cleanNotes(b.notes, m.durationSec) : cleanViews(b.views, m.durationSec));
    if (what === "notes") return json({ notes: app.repo.filmExtra(acc, m.key, "notes") });
  }
  const seats = seatsOf(app.repo, acc, m), sides = sidesOf(seats), loc = new Localizer(app.repo.lexicon(), app.settings().lang);
  if (req.method === "POST" && !one[2]) {
    const b = await body(), film = sides && cleanFilm(b.film, seats, m.durationSec);
    if (!film) return json({ code: "bad_request" }, 400);
    const v = b.video as { id?: unknown; shift?: unknown; length?: unknown } | undefined;
    if (typeof v?.id === "string" && /^[0-9a-f]{18}$/.test(v.id) && typeof v.shift === "number" && Math.abs(v.shift) < 50_000) {
      saveShift(app.repo, v.id, v.shift, typeof v.length === "number" && v.length > 0 && v.length < 200_000 ? v.length : null);
    }
    const was = app.repo.film(acc, m.key)?.film as Film | undefined, blind = (f: Film) => JSON.stringify({ ...f, eyes: null });
    keepFilm(app.repo, acc, { ...m, outcome: m.outcome as Outcome }, "file", film, new Date(), seats, watched?.roles);
    // The player's own eyes, added to a film that was already there: the ways on the plan are still right (1.9.7).
    if (!was || was.eyes || !film.eyes || blind(was) !== blind(film)) app.repo.saveTrail(acc, m.key, null);
  } else if (req.method === "DELETE" && !watched) app.repo.dropFilm(acc, m.key);
  else if (!get && !one[2]) return null;
  const kept = app.repo.film(acc, m.key), pref = readVideos(app.repo), video = watched ? await watchedVideo(app, watched.video) : await videoFor(app, m.playedAt, m.durationSec), t0 = Date.parse(m.playedAt);
  // The other matches of the evening: when the recording's clock is far off, their rhythm says which one is which.
  const near = watched || !video || video.found || o.remote ? [] : app.repo.allMatches({ accountId: acc, from: new Date(t0 - 6 * 3600_000).toISOString(), to: new Date(t0 + 6 * 3600_000).toISOString() })
    .filter((x) => x.key !== m.key).slice(0, 80).map((x) => ({ at: Math.round((Date.parse(x.playedAt) - t0) / 1000), rule: x.rule }));
  // The other recordings of the match: those already placed on it, and those of the same evening that may show it as well.
  const all = await recordings(app), views = (app.repo.filmExtra(acc, m.key, "views") as FilmView[]).flatMap((x) => {
    const file = x.clip ? { plays: true, name: "" } : all.find((y) => y.id === x.id);
    return file?.plays ? [{ ...x, name: file.name }] : [];
  });
  const others = o.remote || watched ? [] : VideoShelf.allHolding(all, t0, t0 + m.durationSec * 1000, readShifts(app.repo)).filter((x) => x.plays && x.by !== "end" && x.id !== video?.id && !views.some((y) => y.id === x.id)).slice(0, 8).map((x) => ({ id: x.id, name: x.name }));
  const team = sides ? teamOf(app.repo, acc, m.rule, seats, watched?.roles) : null, role = new Map(team?.players?.map((x) => [x.ord, x.role]));
  const guns = app.repo.weaponInfo(), kit = app.repo.kitOf(acc), sp = (s: Seat) => s.specialId ?? kit(s.weaponId)?.specialId ?? null, player = (s: Seat) => ({
    ord: s.ord, team: s.team === "mine" ? "us" : "them", isSelf: s.isSelf, name: s.name, weaponId: s.weaponId, weaponName: loc.name("weapon", s.weaponId, s.weaponName), weaponImg: loc.img("weapon", s.weaponId),
    kills: s.kills, assists: s.assists, deaths: s.deaths, specials: s.specials, role: role.get(s.ord) ?? null, style: weaponStyle(s.weaponId), special: named(loc, sp(s), s.specialName), range: guns.get(weaponNumber(s.weaponId) ?? -1)?.range ?? null,
    // The main abilities, as the opened map showed them (1.9.6).
    ...(watched?.gear[s.ord] ? { gear: watched.gear[s.ord]!.map((id) => (id ? { name: loc.name("power", id, ""), img: loc.img("power", id) } : null)) } : {}),
    // As the game wrote it, where nobody knows what it says yet.
    ...(watched && !s.name && watched.tags[s.ord] ? { tag: watched.tags[s.ord] } : {}),
  });
  return json({
    key: m.key, own: m.own, title: watched?.title ?? null, set: watched?.set ?? null, stageId: m.stageId || null, rule: m.rule, duration: m.durationSec, outcome: m.outcome, playedAt: m.playedAt, readable: !!sides, players: sides ? seats.map(player) : [],
    film: kept?.film ?? null, via: kept?.via ?? null, digest: kept?.digest ?? null, norms: team?.norms ?? null, past: watched ? { n: 0, found: {} } : pastOf(app.repo, acc, m.playedAt), notes: app.repo.filmExtra(acc, m.key, "notes"), trails: app.repo.trails(acc, m.key), video, views, others, near, videos: pref.on || pref.files.length > 0, asked: pref.on || pref.folders.length > 0 || pref.files.length > 0,
  });
}
