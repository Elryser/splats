// The players and the teams watched (1.9.5): a pro in their own videos, a team through a league, a streamer. Whoever has the same name in several
// matches is one player: what they play, how they go down, what they do with their specials, what comes back; and the same figures for whoever is
// chosen, to see where the two differ: the player of this PC, a teammate, another player watched.
import type { App } from "../app.ts";
import type { Repo, Seat } from "../db/repo.ts";
import { Localizer } from "../lexicon/localize.ts";
import { weaponRole } from "../analyze/roles.ts";
import type { Film } from "../ui/js/vision/facts.js";
import { flip } from "../ui/js/vision/coach.js";
import { addCounts, gaps, playerCounts, rates } from "../ui/js/vision/player.js";
import { matesOf, metSide, most, tally } from "./sides.ts";
import { digest, type FilmView, teamOf } from "./store.ts";
import { filmSummary } from "./summary.ts";
import { cleanWatched, type Watched, watchedSeats, word } from "./watched.ts";
import { ownTeams, plainName, teamPage, teamsWatched } from "./watched_sets.ts";

type Seen = { key: string; at: string; w: Watched; ord: number };
type Side = "win" | "loss" | "draw";

/** Everybody with a name in the matches watched, the latest match first. */
function named(repo: Repo, acc: string): Seen[] {
  return repo.watched(acc).flatMap((r) => {
    const w = cleanWatched(r.info);
    return w ? w.names.flatMap((n, ord) => (plainName(n) ? [{ key: r.id, at: r.at, w, ord }] : [])) : [];
  });
}
const other = (o: Side): Side => (o === "win" ? "loss" : o === "loss" ? "win" : o);
/** How the match ended for one of the eight: those of the left win when it is won. */
const endFor = (s: Seen): Side => (s.ord < 4 ? s.w.outcome : other(s.w.outcome));

/** Those with a page: followed at least once, or named by the player. The others of a match, whose names were read on the picture (1.9.6), would fill the list. */
export function playersWatched(repo: Repo, acc: string, loc: Localizer) {
  const all = named(repo, acc), kept = new Set(all.filter((s) => s.w.who === s.ord || !s.w.auto.includes(s.ord)).map((s) => plainName(s.w.names[s.ord])));
  const by = new Map<string, { name: string; at: string; matches: number; wins: number; guns: (string | null)[] }>();
  for (const s of all) {
    const k = plainName(s.w.names[s.ord]);
    if (!kept.has(k)) continue;
    const e = by.get(k) ?? { name: s.w.names[s.ord], at: s.at, matches: 0, wins: 0, guns: [] };
    e.matches++;
    if (endFor(s) === "win") e.wins++;
    e.guns.push(s.w.weapons[s.ord]);
    by.set(k, e);
  }
  return [...by.values()].map(({ guns, ...e }) => {
    const n = guns.reduce((m, g) => (g ? m.set(g, (m.get(g) ?? 0) + 1) : m), new Map<string, number>());
    return { ...e, weapons: [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => ({ name: loc.name("weapon", id, ""), img: loc.img("weapon", id) })) };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

/** Everything known of a player watched; null when nobody has this name. */
function watchedSide(app: App, acc: string, name: string, loc: Localizer) {
  const repo = app.repo, k = plainName(name), list = k ? named(repo, acc).filter((s) => plainName(s.w.names[s.ord]) === k) : [];
  if (!list.length) return null;
  const info = repo.weaponInfo(), digests = new Map<string, unknown>(), played = list.map((s) => {
    const film = repo.film(acc, s.key)?.film as Film | undefined, id = s.w.weapons[s.ord], role = s.w.roles[s.ord] ?? (id ? weaponRole(id, info) : null);
    if (!film) return { ...s, id, role, counts: null };
    const eyes = s.w.who === s.ord && film.eyes ? film.eyes : (repo.filmExtra(acc, s.key, "views") as FilmView[]).find((v) => v.who === s.ord)?.eyes ?? null;
    // The match as their team lived it: always on the left.
    const seats = watchedSeats(s.w, film), left = s.ord < 4, own: Seat[] = left ? seats : seats.map((x) => ({ ...x, team: x.team === "mine" ? "other1" : "mine" }));
    digests.set(s.key, digest(left ? film : flip(film), s.ord, endFor(s), own, teamOf(repo, acc, s.w.rule, own, s.w.roles)));
    return { ...s, id, role, counts: playerCounts(film, s.ord, eyes) };
  });
  const counts = addCounts(played.map((x) => x.counts)), sum = filmSummary(played.map((x) => ({ key: x.key, outcome: endFor(x) })), digests), won = (x: Seen) => endFor(x) === "win", written = list[0].w.names[list[0].ord];
  return {
    ref: `p:${written}`, kind: "watched" as const, name: written, gun: most(played.map((x) => x.id)), role: most(played.map((x) => x.role)), matches: played.length, films: counts.n, wins: played.filter(won).length, losses: played.filter((x) => endFor(x) === "loss").length,
    weapons: tally(played, (x) => x.id, won), rules: tally(played, (x) => x.w.rule, won), rates: rates(counts),
    gear: gearSeen(list, loc),
    // Only what is theirs, not their team's of the day.
    found: sum.found.filter((f) => f.you), phases: sum.phases, killers: { ...sum.killers, list: sum.killers.list.map((x) => ({ ...x, ...img(loc, x.id)! })) },
    list: played.map((x) => ({ key: x.key, at: x.at, title: x.w.title, rule: x.w.rule, stage: x.w.stage ? loc.name("stage", x.w.stage, "") : null, duration: x.w.duration, outcome: endFor(x), weapon: img(loc, x.id), deaths: x.counts?.deaths ?? null, kills: x.counts?.eyes ? x.counts.kills : null, specials: x.counts?.specials ?? null })),
  };
}
/** The main abilities seen with each weapon (1.9.6), the latest first; how many matches showed the same three. */
function gearSeen(list: Seen[], loc: Localizer) {
  const by = new Map<string, { weapon: string | null; three: (string | null)[]; n: number }>();
  for (const s of list) {
    const three = s.w.gear[s.ord], weapon = s.w.weapons[s.ord];
    if (!three) continue;
    const k = [weapon, ...three].join("|"), e = by.get(k) ?? { weapon, three, n: 0 };
    e.n++;
    by.set(k, e);
  }
  return [...by.values()].slice(0, 6).map((e) => ({ weapon: img(loc, e.weapon), n: e.n, mains: e.three.map((id) => (id ? { name: loc.name("power", id, ""), img: loc.img("power", id) } : null)) }));
}
const img = (loc: Localizer, id: string | null) => (id ? { name: loc.name("weapon", id, ""), img: loc.img("weapon", id) } : null);

/** A player, `p:<name>` for one watched and `m:<id>` for one of the matches kept, next to another or to the player of this PC, `me`; null when the first is nobody. */
export function playerReport(app: App, acc: string, who: string, next: string, loc: Localizer) {
  const met = (ref: string, like: Parameters<typeof metSide>[3]) => {
    const s = metSide(app.repo, acc, ref === "me" ? null : ref.slice(2), like);
    return s && { ...s, ref, name: ref === "me" ? "" : s.name, found: [], phases: null, killers: { of: 0, list: [] }, gear: [], list: [] };
  };
  const side = (ref: string, like: Parameters<typeof metSide>[3] = null) => (ref.startsWith("p:") ? watchedSide(app, acc, ref.slice(2), loc) : ref.startsWith("m:") ? met(ref, like) : null), left = side(who);
  if (!left) return null;
  const chosen = side(next, left), right = chosen && chosen.ref !== left.ref ? chosen : met("me", left), guns = (x: typeof left, n: number) => x.weapons.slice(0, n).map((g) => ({ ...g, ...img(loc, g.id)! }));
  return {
    ...left, gun: img(loc, left.gun), weapons: guns(left, 6), gaps: right ? gaps(left.rates, right.rates) : [],
    other: right && { ref: right.ref, kind: right.kind, name: right.name, gun: img(loc, right.gun), weapons: guns(right, 3), matches: right.matches, films: right.films, rates: right.rates },
  };
}

/** One name written instead of another, for a player or for a team, in every match watched. @returns how many were changed */
export function renameWatched(repo: Repo, acc: string, kind: "player" | "team", from: string, to: string): number {
  const k = plainName(from), name = word(to, kind === "team" ? 40 : 24);
  let n = 0;
  if (!k || !plainName(name)) return 0;
  for (const r of repo.watched(acc)) {
    const w = cleanWatched(r.info);
    if (!w) continue;
    const hit = (s: string) => plainName(s) === k, next = kind === "player" ? { ...w, names: w.names.map((x) => (hit(x) ? name : x)) } : w.set ? { ...w, set: { ...w.set, a: hit(w.set.a) ? name : w.set.a, b: hit(w.set.b) ? name : w.set.b } } : w;
    if (JSON.stringify(next) === JSON.stringify(w)) continue;
    repo.saveWatched(acc, r.id, next);
    n++;
  }
  return n;
}

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export async function proRoute(app: App, acc: string, req: Request, url: URL, remote: boolean, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname, asked = (k: string) => url.searchParams.get(k) ?? "", loc = new Localizer(app.repo.lexicon(), app.settings().lang);
  if (req.method === "POST" && p === "/api/pros/rename") {
    if (remote) return json({ code: "read_only" }, 403);
    const b = await body();
    return b.kind === "player" || b.kind === "team" ? json({ changed: renameWatched(app.repo, acc, b.kind, String(b.from ?? ""), String(b.to ?? "")) }) : json({ code: "bad_request" }, 400);
  }
  if (req.method !== "GET") return null;
  if (p === "/api/pros") return json({ players: playersWatched(app.repo, acc, loc), teams: teamsWatched(app.repo, acc), mates: matesOf(app.repo, acc), own: ownTeams(app.repo, acc) });
  const r = p === "/api/pros/player" ? playerReport(app, acc, asked("who"), asked("with"), loc) : p === "/api/pros/team" ? teamPage(app, acc, asked("name"), asked("with"), loc) : undefined;
  return r === undefined ? null : r ? json(r) : json({ code: "not_found" }, 404);
}
