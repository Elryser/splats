// Several matches watched in a row between the same two teams are one set (1.9.5): a tournament's cast, a league match, a scrim of others.
// The films say for each team what they do well, what gives way, who falls first; a team met later is prepared with it.
import type { App } from "../app.ts";
import type { Repo, Seat } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { battles, digest, type Film, lastPoints } from "../ui/js/vision/facts.js";
import { findings, flip, runs } from "../ui/js/vision/coach.js";
import { type Role, weaponRole } from "../analyze/roles.ts";
import { shows } from "../team/scrim_report.ts";
import { teamOf, together } from "./store.ts";
import { SAME_NAME, sameName } from "../ui/js/vision/names.js";
import type { Pic } from "./pic.ts";
import { cleanWatched, type Watched, watchedSeats } from "./watched.ts";
import { teamMatchKeys } from "../team/team_api.ts";

/** `seats`: those of a match of the history, which SplatNet gives. */
type One = { key: string; at: string; w: Watched; film: Film; seats?: Seat[] };
/** How the name of a team is compared: neither its case nor its accents, spaces or signs. */
export const plainName = (s: string) => s.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

function rows(repo: Repo, acc: string): { key: string; at: string; w: Watched }[] {
  return repo.watched(acc).flatMap((r) => {
    const w = cleanWatched(r.info);
    return w?.set ? [{ key: r.id, at: r.at, w }] : [];
  }).reverse();
}
const filmed = (repo: Repo, acc: string, l: { key: string; at: string; w: Watched }[]): One[] => l.flatMap((x) => {
  const film = repo.film(acc, x.key)?.film as Film | undefined;
  return film ? [{ ...x, film }] : [];
});

/** The match from the side of the set's first team (0) or of the second (1), always on the left: its film, and how it ended for that team. */
function sideOf(x: One, team: 0 | 1): { film: Film; outcome: Watched["outcome"] } {
  const left = (team === 0) !== x.w.set!.flip, o = x.w.outcome;
  return { film: left ? x.film : flip(x.film), outcome: left || o === "draw" ? o : o === "win" ? "loss" : "win" };
}

const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((n, x) => n + f(x), 0);
type Who = { name: string; tag: Pic | null; n: number; deaths: number; specials: number; first: number; group: number; guns: Map<string, number> };
/** The four of a team over the matches, whatever they played (1.9.6): by their name, else by the way the game writes it. */
function whoPlayed(list: One[], team: 0 | 1): (Omit<Who, "guns"> & { weapons: string[] })[] {
  const all: Who[] = [];
  for (const x of list) {
    const { film } = sideOf(x, team), lost = battles(film).filter((f) => f.us > 1 && f.result === "lost");
    film.who.slice(0, 4).forEach((ord, k) => {
      const name = ord === null ? "" : x.w.names[ord] ?? "", tag = ord === null ? null : x.w.tags[ord] ?? null, plain = plainName(name);
      if (ord === null || (!plain && !tag)) return;
      let p = all.find((y) => (plain && plainName(y.name) === plain) || (tag && y.tag && (!plain || !y.name) && sameName(tag, y.tag) >= SAME_NAME));
      if (!p) all.push(p = { name, tag, n: 0, deaths: 0, specials: 0, first: 0, group: 0, guns: new Map() });
      p.name ||= name;
      p.tag ??= tag;
      p.n++;
      p.deaths += film.down[k].length;
      p.specials += film.ready[k].filter(([, e]) => e < film.len - 0.5).length;
      p.first += lost.filter((f) => f.list.find((y) => !y.side)?.k === k).length;
      p.group += lost.length;
      const gun = x.w.weapons[ord];
      if (gun) p.guns.set(gun, (p.guns.get(gun) ?? 0) + 1);
    });
  }
  return all.sort((p, q) => q.n - p.n).slice(0, 8).map(({ guns, ...p }) => ({ ...p, weapons: [...guns].sort((p, q) => q[1] - p[1]).map(([id]) => id) }));
}
/** The specials of a team thrown two by two, and what became of the fight: those seen at least twice. */
function specialsTogether(list: One[], team: 0 | 1, special: (weaponId: string) => string | null) {
  const by = new Map<string, { a: string; b: string; won: number; lost: number }>();
  for (const x of list) {
    const { film } = sideOf(x, team), seats = (x.seats ?? watchedSeats(x.w, x.film)).map((s) => ({ ...s, specialId: s.specialId ?? special(s.weaponId) }));
    for (const [a, b, fight] of together(film, seats)) {
      if (!b || (fight !== "won" && fight !== "lost")) continue;
      const e = by.get(`${a}|${b}`) ?? { a, b, won: 0, lost: 0 };
      e[fight]++;
      by.set(`${a}|${b}`, e);
    }
  }
  return [...by.values()].filter((p) => p.won + p.lost > 1).sort((p, q) => q.won + q.lost - p.won - p.lost || q.won - p.won).slice(0, 4);
}
/** What a team's films show over some matches, in counts; the weapons by their number. */
export function teamReport(repo: Repo, acc: string, list: One[], team: 0 | 1) {
  const guns = new Map<string, { id: string; role: Role | null; n: number; sec: number; deaths: number; specials: number; first: number; group: number }>(), info = repo.weaponInfo(), kit = repo.kitOf(acc), seen = list.map((x) => {
    const { film, outcome } = sideOf(x, team), seats = x.seats ?? watchedSeats(x.w, x.film), d = digest(film, -1, outcome), b = battles(film);
    film.who.slice(0, 4).forEach((ord, k) => {
      const id = ord === null ? null : x.w.weapons[ord];
      if (!id) return;
      const g = guns.get(id) ?? { id, role: x.w.roles[ord!] ?? weaponRole(id, info), n: 0, sec: 0, deaths: 0, specials: 0, first: 0, group: 0 }, lost = b.filter((f) => f.us > 1 && f.result === "lost");
      g.n++;
      g.sec += film.len;
      g.deaths += film.down[k].length;
      g.specials += film.ready[k].filter(([, e]) => e < film.len - 0.5).length;
      g.first += lost.filter((f) => f.list.find((y) => !y.side)?.k === k).length;
      g.group += lost.length;
      guns.set(id, g);
    });
    const found = findings(film, -1, outcome, teamOf(repo, acc, x.w.rule, seats, x.seats ? undefined : x.w.roles)).filter((f) => f.who === "team" && (f.good || f.id !== "run"));
    return { film, outcome, d, found, takes: runs(film, 0).filter((r) => r.points >= 3), ko: film.counts?.[0]?.at(-1)?.[1] === 0 };
  });
  const t = seen.map((s) => s.d.team[0]), pair = (f: (x: typeof t[number]) => number[]) => [sum(t, (x) => f(x)[0]), sum(t, (x) => f(x)[1])], takes = seen.flatMap((s) => s.takes);
  const back = pair((x) => x.regroup);
  return {
    wins: seen.filter((s) => s.outcome === "win").length, kos: seen.filter((s) => s.ko && s.outcome === "win").length, films: seen.length,
    fights: [0, 1, 2].map((i) => sum(seen, (s) => s.d.fights[i])), opened: [0, 1].map((side) => [sum(seen, (s) => s.d.opened[side ? 0 : 1][0]), sum(seen, (s) => s.d.opened[side ? 0 : 1][1])]),
    more: sum(seen, (s) => s.d.balance[0]), fewer: sum(seen, (s) => s.d.balance[2]), takes: [takes.length, sum(takes, (r) => r.points)],
    adv: pair((x) => x.adv), regroup: back[1] ? Math.round(back[0] / back[1]) : null, duo: pair((x) => x.duo), solo: pair((x) => x.solo), lost: pair((x) => x.lost),
    weak: shows(seen.map((s) => s.found.filter((f) => !f.good).map((f) => ({ id: f.id, w: f.weight }))), 4), good: shows(seen.map((s) => s.found.filter((f) => f.good).map((f) => ({ id: f.id, w: f.weight }))), 3),
    weapons: [...guns.values()].sort((a, b) => b.n - a.n || b.sec - a.sec).slice(0, 8), players: whoPlayed(list, team), pairs: specialsTogether(list, team, (id) => kit(id)?.specialId ?? null),
  };
}
export type TeamReport = ReturnType<typeof teamReport>;

/** The eight of a match with the set's first team first. */
const turned = <T>(w: Watched, l: T[]) => (w.set!.flip ? [...l.slice(4), ...l.slice(0, 4)] : l);
const img = (loc: Localizer, id: string | null) => (id ? { name: loc.name("weapon", id, ""), img: loc.img("weapon", id) } : null);
const spec = (loc: Localizer, id: string) => ({ name: loc.name("special", id, ""), img: loc.img("special", id) });
/** One match of a set, the first team on the left whatever the film says. */
function line(loc: Localizer, x: { key: string; at: string; w: Watched }, film: Film | undefined) {
  const { w } = x, won = w.outcome === "draw" ? null : (w.outcome === "win") !== w.set!.flip ? 0 : 1, left = lastPoints([0, 1].map((s) => film?.counts?.[w.set!.flip ? 1 - s : s]?.at(-1)?.[1] ?? null), won, w.rule);
  return { key: x.key, at: x.at, title: w.title, rule: w.rule, stage: (w.stage && loc.name("stage", w.stage, "")) || null, duration: w.duration, left, won, weapons: turned(w, w.weapons).map((id) => img(loc, id)) };
}

/** Every set watched, the latest first: its teams, its score and its matches. */
export function watchedSets(app: App, acc: string, loc: Localizer) {
  const by = new Map<string, ReturnType<typeof rows>>();
  for (const x of rows(app.repo, acc)) by.set(x.w.set!.id, [...(by.get(x.w.set!.id) ?? []), x]);
  return [...by].map(([id, l]) => {
    const all = l.map((x) => line(loc, x, app.repo.film(acc, x.key)?.film as Film | undefined));
    return { id, a: l.at(-1)!.w.set!.a, b: l.at(-1)!.w.set!.b, at: l[0].at, score: [0, 1].map((s) => all.filter((m) => m.won === s).length), guns: turned(l.at(-1)!.w, l.at(-1)!.w.weapons), matches: all };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

/** One set with the report of both teams; null when nothing was kept of it. */
export function setReport(app: App, acc: string, id: string, loc: Localizer) {
  const s = watchedSets(app, acc, loc).find((x) => x.id === id);
  if (!s) return null;
  const list = filmed(app.repo, acc, rows(app.repo, acc).filter((x) => x.w.set!.id === id));
  return { ...s, teams: ([0, 1] as const).map((t) => {
    const r = teamReport(app.repo, acc, list, t);
    return { ...r, weapons: r.weapons.map((g) => ({ ...g, ...img(loc, g.id)! })), players: r.players.map((p) => ({ ...p, weapons: p.weapons.map((id) => img(loc, id)) })), pairs: r.pairs.map((p) => ({ ...p, a: spec(loc, p.a), b: spec(loc, p.b) })) };
  }) };
}

/** The names of a set's teams changed on every match of it, or which of the two is on the left in one of them; false when it is not there. */
export function changeSet(repo: Repo, acc: string, id: string, o: { a?: unknown; b?: unknown }): boolean {
  const l = rows(repo, acc).filter((x) => x.w.set!.id === id);
  for (const x of l) repo.saveWatched(acc, x.key, cleanWatched({ ...x.w, set: { ...x.w.set, ...(typeof o.a === "string" ? { a: o.a } : {}), ...(typeof o.b === "string" ? { b: o.b } : {}) } }));
  return l.length > 0;
}

/** The teams seen in the sets watched, by name, and in how many matches. */
export function teamsWatched(repo: Repo, acc: string): { name: string; matches: number }[] {
  const by = new Map<string, { name: string; matches: number }>();
  for (const x of rows(repo, acc)) for (const name of [x.w.set!.a, x.w.set!.b]) {
    const k = plainName(name);
    if (!k) continue;
    const e = by.get(k) ?? { name, matches: 0 };
    e.matches++;
    by.set(k, { ...e, name });
  }
  return [...by.values()].sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));
}
/** The matches of a team, which may be the first in one set and the second in another: everything is brought to the first place. The latest last. */
function ofTeam(repo: Repo, acc: string, name: string) {
  const k = plainName(name);
  return !k ? [] : rows(repo, acc).filter((x) => plainName(x.w.set!.a) === k || plainName(x.w.set!.b) === k).map((x) => (plainName(x.w.set!.a) === k ? x : { ...x, w: { ...x.w, set: { ...x.w.set!, a: x.w.set!.b, b: x.w.set!.a, flip: !x.w.set!.flip } } }));
}
/** The matches of one of the player's own teams that were read on video, as if they had been watched: their team is always on the left. */
function ownMatches(repo: Repo, acc: string, id: number): One[] {
  const keys = teamMatchKeys(repo, acc, id);
  return !keys ? [] : repo.films(acc, "").filter((f) => keys.has(f.key)).flatMap((f) => {
    const m = repo.getMatch(acc, f.key), seats = repo.seats(acc, f.key), guns = Array.from({ length: 8 }, (_, k) => seats.find((s) => s.ord === k)?.weaponId ?? null);
    return m ? [{ key: f.key, at: m.playedAt, film: f.film as Film, seats, w: { title: "", rule: m.rule, outcome: m.outcome === "win" || m.outcome === "loss" ? m.outcome : "draw", duration: m.durationSec, weapons: guns, names: Array(8).fill(""), who: 0, roles: Array(8).fill(null), video: null, set: { id: "", a: "", b: "", flip: false }, stage: null, tags: Array(8).fill(null), auto: [], gear: Array(8).fill(null) } }] : [];
  });
}
/** The player's own teams that can stand next to a team watched: those with a match read on video. */
export const ownTeams = (repo: Repo, acc: string): { ref: string; name: string; films: number }[] => (repo.films(acc, "").length ? repo.teams(acc).reverse().map((t) => ({ ref: `o:${t.id}`, name: t.name, films: ownMatches(repo, acc, t.id).length })).filter((t) => t.films) : []);

/** Every set of a team at once, next to all its opponents together, or to the team chosen, `o:<id>` for one's own; null when it was never watched. */
export function teamPage(app: App, acc: string, name: string, next: string, loc: Localizer) {
  const l = ofTeam(app.repo, acc, name), list = filmed(app.repo, acc, l);
  if (!l.length) return null;
  const all = l.map((x) => ({ ...line(loc, x, list.find((f) => f.key === x.key)?.film), against: x.w.set!.b, set: x.w.set!.id })).reverse();
  const own = /^o:\d+$/.test(next) ? app.repo.teams(acc).find((t) => `o:${t.id}` === next) : null, met = own || plainName(next) === plainName(name) ? [] : ofTeam(app.repo, acc, next), other = own ? ownMatches(app.repo, acc, own.id) : filmed(app.repo, acc, met);
  const against = !other.length ? null : own ? { ref: next, name: own.name } : { ref: met.at(-1)!.w.set!.a, name: met.at(-1)!.w.set!.a };
  return { name: l.at(-1)!.w.set!.a, score: [0, 1].map((s) => all.filter((m) => m.won === s).length), sets: new Set(all.map((m) => m.set)).size, matches: all, against, teams: ([0, 1] as const).map((t) => {
    const r = t && against ? teamReport(app.repo, acc, other, 0) : teamReport(app.repo, acc, list, t);
    return { ...r, weapons: r.weapons.map((g) => ({ ...g, ...img(loc, g.id)! })), players: r.players.map((p) => ({ ...p, weapons: p.weapons.map((id) => img(loc, id)) })), pairs: r.pairs.map((p) => ({ ...p, a: spec(loc, p.a), b: spec(loc, p.b) })) };
  }) };
}
/** What the films of a team seen elsewhere show, to prepare a match against it; null when it was never watched. */
export function watchedTeam(repo: Repo, acc: string, name: string): (TeamReport & { rules: { rule: string; n: number; wins: number }[] }) | null {
  const own = filmed(repo, acc, ofTeam(repo, acc, name));
  if (!own.length) return null;
  const rules = new Map<string, { rule: string; n: number; wins: number }>();
  for (const x of own) {
    const r = rules.get(x.w.rule) ?? { rule: x.w.rule, n: 0, wins: 0 };
    r.n++;
    if (sideOf(x, 0).outcome === "win") r.wins++;
    rules.set(x.w.rule, r);
  }
  return { ...teamReport(repo, acc, own, 0), rules: [...rules.values()].sort((a, b) => b.n - a.n) };
}
