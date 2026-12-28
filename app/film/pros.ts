// The players and the teams watched (1.9.5): a pro in their own videos, a team through a league, a streamer. Whoever has the same name in several
// matches is one player: what they play, how they go down, what they do with their specials, what comes back; and the same figures for the
// player of this PC, with the same weapon when there is enough of it, to see where the two differ.
import type { App } from "../app.ts";
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import { Localizer } from "../lexicon/localize.ts";
import { type Role, rolesOf, weaponRole } from "../analyze/roles.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import type { Film } from "../ui/js/vision/facts.js";
import { flip } from "../ui/js/vision/coach.js";
import { addCounts, FIVE, gaps, playerCounts, rates } from "../ui/js/vision/player.js";
import { digest, type FilmView, teamOf } from "./store.ts";
import { filmSummary } from "./summary.ts";
import { cleanWatched, type Watched, watchedSeats, word } from "./watched.ts";
import { plainName, teamPage, teamsWatched } from "./watched_sets.ts";

const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"];
/** Matches of one's own with a weapon before it is compared with, and films. */
const OWN = 10, OWN_FILMS = 3;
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
const most = <T extends string | null>(l: T[]): T | null => [...l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].filter(([x]) => x).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

export function playersWatched(repo: Repo, acc: string, loc: Localizer) {
  const by = new Map<string, { name: string; at: string; matches: number; wins: number; guns: (string | null)[] }>();
  for (const s of named(repo, acc)) {
    const k = plainName(s.w.names[s.ord]), e = by.get(k) ?? { name: s.w.names[s.ord], at: s.at, matches: 0, wins: 0, guns: [] };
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

/** A weapon whatever its kit. */
const base = (id: string) => Math.floor((weaponNumber(id) ?? -1) / 10);
/** The player of this PC, on the same measures: with this weapon, else in this part, else in every ranked battle. */
function yours(repo: Repo, acc: string, gun: string | null, role: Role | null) {
  const roleOf = rolesOf(repo), all = repo.allMatches({ accountId: acc, rules: RANKED }).filter((m) => m.outcome === "win" || m.outcome === "loss"), part = (m: MatchRow) => roleOf({ isSelf: true, name: "", weaponId: m.weaponId });
  const kinds = [["weapon", (m: MatchRow) => !!gun && base(m.weaponId) === base(gun)], ["role", (m: MatchRow) => !!role && part(m) === role], ["all", () => true]] as const;
  const [kind, f] = kinds.find(([, f]) => all.filter(f).length >= OWN) ?? [null, () => false], l = all.filter(f);
  if (!kind) return null;
  // The films say the rest: those of the same matches when there are some.
  const films = new Map(repo.films(acc, "").map((x) => [x.key, x.film as Film])), shot = kinds.map(([, g]) => all.filter((m) => g(m) && films.has(m.key))).find((x) => x.length >= OWN_FILMS) ?? [];
  const seen = rates(addCounts(shot.map((m) => {
    const film = films.get(m.key)!, me = repo.seats(acc, m.key).find((s) => s.isSelf)?.ord;
    return me === undefined ? null : playerCounts(film, me, film.eyes);
  })));
  const five = (v: (m: MatchRow) => number | null | undefined) => {
    const k = l.filter((m) => typeof v(m) === "number"), sec = k.reduce((n, m) => n + m.durationSec, 0);
    return sec ? Math.round((k.reduce((n, m) => n + v(m)!, 0) / sec) * FIVE * 10) / 10 : null;
  };
  return { kind, gun: kind === "weapon" ? most(l.map((m) => m.weaponId)) : null, matches: l.length, films: shot.length, rates: { ...(shot.length ? seen : rates(addCounts([]))), deaths: five((m) => m.deaths), kills: five((m) => m.kills), specials: five((m) => m.specials) } };
}

/** Everything known of a player watched; null when nobody has this name. */
export function playerReport(app: App, acc: string, name: string, loc: Localizer) {
  const repo = app.repo, k = plainName(name), list = k ? named(repo, acc).filter((s) => plainName(s.w.names[s.ord]) === k) : [];
  if (!list.length) return null;
  const info = repo.weaponInfo(), img = (id: string | null) => (id ? { name: loc.name("weapon", id, ""), img: loc.img("weapon", id) } : null);
  const digests = new Map<string, unknown>(), played = list.map((s) => {
    const film = repo.film(acc, s.key)?.film as Film | undefined, id = s.w.weapons[s.ord], role = s.w.roles[s.ord] ?? (id ? weaponRole(id, info) : null);
    if (!film) return { ...s, id, role, counts: null };
    const eyes = s.w.who === s.ord && film.eyes ? film.eyes : (repo.filmExtra(acc, s.key, "views") as FilmView[]).find((v) => v.who === s.ord)?.eyes ?? null;
    // The match as their team lived it: always on the left.
    const seats = watchedSeats(s.w, film), left = s.ord < 4, own: Seat[] = left ? seats : seats.map((x) => ({ ...x, team: x.team === "mine" ? "other1" : "mine" }));
    digests.set(s.key, digest(left ? film : flip(film), s.ord, endFor(s), own, teamOf(repo, acc, s.w.rule, own, s.w.roles)));
    return { ...s, id, role, counts: playerCounts(film, s.ord, eyes) };
  });
  const gun = most(played.map((x) => x.id)), role = most(played.map((x) => x.role)), counts = addCounts(played.map((x) => x.counts)), him = rates(counts), you = yours(repo, acc, gun, role), sum = filmSummary(played.map((x) => ({ key: x.key, outcome: endFor(x) })), digests);
  const group = <T extends string>(of: (x: typeof played[number]) => T | null) => {
    const by = new Map<T, { id: T; n: number; wins: number }>();
    for (const x of played) {
      const id = of(x), e = id && (by.get(id) ?? { id, n: 0, wins: 0 });
      if (!id || !e) continue;
      e.n++;
      if (endFor(x) === "win") e.wins++;
      by.set(id, e);
    }
    return [...by.values()].sort((a, b) => b.n - a.n);
  };
  return {
    name: list[0].w.names[list[0].ord], matches: played.length, films: counts.n, wins: played.filter((x) => endFor(x) === "win").length, losses: played.filter((x) => endFor(x) === "loss").length, role,
    weapons: group((x) => x.id).slice(0, 6).map((g) => ({ ...g, ...img(g.id)! })), rules: group((x) => x.w.rule), rates: him, you: you && { ...you, gun: img(you.gun) }, gaps: you ? gaps(him, you.rates) : [],
    // Only what is theirs, not their team's of the day.
    found: sum.found.filter((f) => f.you), phases: sum.phases, killers: { ...sum.killers, list: sum.killers.list.map((x) => ({ ...x, ...img(x.id)! })) },
    list: played.map((x) => ({ key: x.key, at: x.at, title: x.w.title, rule: x.w.rule, stage: x.w.stage ? loc.name("stage", x.w.stage, "") : null, duration: x.w.duration, outcome: endFor(x), weapon: img(x.id), deaths: x.counts?.deaths ?? null, kills: x.counts?.eyes ? x.counts.kills : null, specials: x.counts?.specials ?? null })),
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
  const p = url.pathname, name = url.searchParams.get("name") ?? "", loc = new Localizer(app.repo.lexicon(), app.settings().lang);
  if (req.method === "POST" && p === "/api/pros/rename") {
    if (remote) return json({ code: "read_only" }, 403);
    const b = await body();
    return b.kind === "player" || b.kind === "team" ? json({ changed: renameWatched(app.repo, acc, b.kind, String(b.from ?? ""), String(b.to ?? "")) }) : json({ code: "bad_request" }, 400);
  }
  if (req.method !== "GET") return null;
  if (p === "/api/pros") return json({ players: playersWatched(app.repo, acc, loc), teams: teamsWatched(app.repo, acc) });
  const r = p === "/api/pros/player" ? playerReport(app, acc, name, loc) : p === "/api/pros/team" ? teamPage(app, acc, name, loc) : undefined;
  return r === undefined ? null : r ? json(r) : json({ code: "not_found" }, 404);
}
