// The films kept (1.9.5): what the pictures of a match showed, already checked against SplatNet by the page or by the live reading,
// cleaned here before it is written. A film weighs one or two thousand characters; no picture is ever kept.
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import { type Role, roleNorms, rolesOf, weaponRole } from "../analyze/roles.ts";
import { digest as inFacts, type Film, uses } from "../ui/js/vision/facts.js";
import { findings, phases } from "../ui/js/vision/coach.js";

const SHIFT_KEY = "videoShift", MAX_SHIFTS = 300;
export type Team = NonNullable<Parameters<typeof findings>[3]>;
/** One match in a few numbers, with what a coach would point at. */
export const digest = (film: Film, me: number, outcome: string, seats: Seat[], team?: Team) => ({
  ...inFacts(film, me, outcome), found: findings(film, me, outcome, team).map((f) => ({ id: f.id, good: f.good, w: f.weight, you: f.who === "you" })), phases: phases(film), together: together(film, seats), ...putDown(film, me, seats),
});
/** What put the player down, each time the game was seen saying it: the weapon, or null for a bomb, a special, or two of the same; and the weapons that were in front. */
function putDown(film: Film, me: number, seats: Seat[]): { by?: (string | null)[]; faced?: string[] } {
  const k = film.who.indexOf(me), gun = (p: number) => seats.find((s) => s.ord === film.who[p])?.weaponId || null, by = (film.by ?? []).filter((x) => x[1] === k).map((x) => (x[2] === null ? null : gun(x[2])));
  const front = [0, 1, 2, 3].map((i) => (k > 3 ? i : i + 4)).flatMap((p) => gun(p) ?? []);
  return by.length ? { by, faced: [...new Set(front)] } : {};
}
/** Your team's specials as they were used: alone, or two within a few seconds, and what became of the fight. */
export function together(film: Film, seats: Seat[]): [string, string | null, "won" | "lost" | "even" | null][] {
  const id = (k: number) => seats.find((s) => s.ord === film.who[k])?.specialId ?? null, own = uses(film).filter((u) => !u.side);
  return own.flatMap((u, i) => {
    const a = id(u.k), next = own.slice(i + 1).filter((x) => x.k !== u.k && x.t - u.t <= 4), out: [string, string | null, "won" | "lost" | "even" | null][] = [];
    if (!a) return out;
    if (!u.mates) out.push([a, null, u.fight]);
    for (const x of next) {
      const b = id(x.k);
      if (b) out.push([...[a, b].sort() as [string, string], u.fight ?? x.fight]);
    }
    return out;
  });
}
export type Digest = ReturnType<typeof digest>;

/** The eight with their part in the team, and what each part usually does. `given`: the parts of a match watched, by place. */
export function teamOf(repo: Repo, acc: string, rule: Rule, seats: Seat[], given?: (Role | null)[]): Team {
  const known = rolesOf(repo), info = repo.weaponInfo(), role = (s: Seat) => (given ? given[s.ord] ?? weaponRole(s.weaponId, info) : known(s));
  return { players: seats.map((s) => ({ ord: s.ord, role: role(s), kills: s.kills, deaths: s.deaths, specials: s.specials })), norms: roleNorms(repo, acc, rule) };
}

/** SplatNet's teams, as the strip shows them; null for a Tricolor battle, whose strip is another one. */
export function sidesOf(seats: Seat[]): { ord: number; team: "us" | "them"; deaths: number | null; isSelf: boolean; weaponId: string }[] | null {
  if (seats.some((s) => s.team === "other2") || !seats.some((s) => s.isSelf)) return null;
  return seats.map((s) => ({ ord: s.ord, team: s.team === "mine" ? "us" as const : "them" as const, deaths: s.deaths, isSelf: s.isSelf, weaponId: s.weaponId }));
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null);
function spans(raw: unknown, len: number, max = 200): [number, number][] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, max).flatMap((x) => {
    const a = num(x?.[0], 0, len), b = num(x?.[1], 0, len);
    return a === null || b === null || b < a ? [] : [[a, b] as [number, number]];
  });
}

/** A film sent by a page: only what a film holds, in its bounds. null when it is not one. */
export function cleanFilm(raw: unknown, seats: Seat[], len: number): Film | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || r.v !== 1 || !Array.isArray(r.who) || r.who.length !== 8) return null;
  const known = new Set(seats.map((s) => s.ord)), used = new Set<number>();
  const who = r.who.map((x) => {
    if (typeof x !== "number" || !known.has(x) || used.has(x)) return null;
    used.add(x);
    return x;
  });
  if (!who.slice(0, 4).some((x) => x !== null)) return null;
  const eight = (v: unknown) => Array.from({ length: 8 }, (_, k) => spans((v as unknown[])?.[k], len));
  const count = (v: unknown): [number, number][] | null => {
    if (!Array.isArray(v)) return null;
    const l = v.slice(0, 150).flatMap((x) => {
      const t = num(x?.[0], 0, len), n = num(x?.[1], 0, 100);
      return t === null || n === null ? [] : [[t, Math.round(n)] as [number, number]];
    });
    return l.length ? l : null;
  };
  /** Times with a number: where the objective is, or a special gauge. */
  const marks = (v: unknown, lo: number, hi: number, max: number): [number, number][] => (Array.isArray(v) ? v.slice(0, max) : []).flatMap((x) => {
    const t = num(x?.[0], 0, len), n = num(x?.[1], lo, hi);
    return t === null || n === null ? [] : [[t, Math.round(n)] as [number, number]];
  });
  const line = marks(r.line, -100, 100, 400), charge = Array.isArray(r.charge) && r.charge.length === 8 ? r.charge.map((l) => marks(l, 1, 99, 120)) : [];
  const carry = (Array.isArray(r.carry) ? r.carry.slice(0, 80) : []).flatMap((x) => {
    const k = x?.[2];
    return Number.isInteger(k) && k >= 0 && k < 8 ? spans([x], len).map(([a, b]) => [a, b, k] as [number, number, number]) : [];
  });
  const place = (k: unknown) => (Number.isInteger(k) && (k as number) >= 0 && (k as number) < 8 ? k as number : null);
  const by = (Array.isArray(r.by) ? r.by.slice(0, 80) : []).flatMap((x) => {
    const t = num(x?.[0], 0, len), a = place(x?.[1]);
    return t === null || a === null ? [] : [[t, a, place(x?.[2])] as [number, number, number | null]];
  });
  const counts = Array.isArray(r.counts) ? [count(r.counts[0]), count(r.counts[1])] : null, c = (r.check ?? {}) as Record<string, unknown>;
  return {
    eyes: cleanEyes(r.eyes, len), v: 1, len, who, sure: [0, 1].map((k) => (r.sure as unknown[])?.[k] === true), down: eight(r.down), ready: eight(r.ready),
    counts: counts?.some((x) => x) ? counts : null, hold: [0, 1].map((k) => spans((r.hold as unknown[])?.[k], len)), blind: spans(r.blind, len),
    ...(by.length ? { by } : {}), ...(line.length ? { line } : {}), ...(carry.length ? { carry } : {}), ...(charge.some((l) => l.length) ? { charge } : {}),
    ink: [0, 1].map((k) => {
      const i = (r.ink as unknown[])?.[k];
      return Array.isArray(i) && i.length === 3 && i.every((x) => num(x, 0, 255) !== null) ? i.map((x) => Math.round(x as number)) : null;
    }),
    check: { seen: num(c.seen, 0, 999) ?? 0, of: num(c.of, 0, 999) ?? 0, off: num(c.off, 0, 999) ?? 999, covered: num((c.covered as number) * 10, 0, 10) === null ? 0 : Math.round((c.covered as number) * 100) / 100,
      ...(Array.isArray(c.kills) && c.kills.length === 2 && c.kills.every((x) => num(x, 0, 99) !== null) ? { kills: c.kills as number[] } : {}),
    },
  };
}

export function keepFilm(repo: Repo, acc: string, m: Pick<MatchRow, "key" | "outcome" | "rule">, via: "file" | "obs", film: Film, at = new Date(), seats = repo.seats(acc, m.key), roles?: (Role | null)[]): Digest | null {
  const me = seats.find((s) => s.isSelf)?.ord;
  if (me === undefined) return null;
  const d = digest(film, me, m.outcome, seats, teamOf(repo, acc, m.rule, seats, roles));
  repo.saveFilm(acc, m.key, via, film, d, at.toISOString());
  return d;
}

/** Every film said again in numbers, after somebody's part in the team was corrected. */
export function countAgain(repo: Repo, acc: string) {
  for (const m of repo.matchRows(acc, [...repo.digests(acc).keys()])) {
    const f = repo.film(acc, m.key);
    if (f) keepFilm(repo, acc, m, f.via as "file" | "obs", f.film as Film, new Date(f.at));
  }
}

/** What the last films before this one had already shown: how many of them, and how often each finding was there. */
export function pastOf(repo: Repo, acc: string, playedAt: string, last = 10): { n: number; found: Record<string, number> } {
  const all = repo.digests(acc), l = repo.matchRows(acc, [...all.keys()]).filter((m) => m.playedAt < playedAt).sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, last);
  const found: Record<string, number> = {};
  for (const m of l) for (const f of (all.get(m.key) as Digest).found ?? []) found[f.id] = (found[f.id] ?? 0) + 1;
  return { n: l.length, found };
}

/** A note put on a moment by the player: a few words, a drawing on the picture, or both, for one of the eight or for everybody. The
 * drawing is points from 0 to 1000. */
export type FilmNote = { t: number; text: string; draw: { k: string; c: string; p: number[] }[]; who: number | null };
const NOTES = 60, STROKES = 40, POINTS = 1000;
/** Lines, arrows and circles, as points from 0 to 1000 of what they are drawn on. */
export function cleanStrokes(raw: unknown): FilmNote["draw"] {
  return (Array.isArray(raw) ? raw.slice(0, STROKES) : []).flatMap((s: Record<string, unknown>) => {
    const p = Array.isArray(s?.p) && s.p.length % 2 === 0 && s.p.length >= 2 && s.p.length <= POINTS && s.p.every((v) => num(v, 0, 1000) !== null) ? s.p.map((v) => Math.round(v as number)) : null;
    return p && ["pen", "arrow", "ring"].includes(s.k as string) && ["win", "loss", "white", "yellow"].includes(s.c as string) ? [{ k: s.k as string, c: s.c as string, p }] : [];
  });
}
export function cleanNotes(raw: unknown, len: number): FilmNote[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, NOTES).flatMap((x) => {
    const t = num(x?.t, 0, len), text = typeof x?.text === "string" ? x.text.replace(/\s+/g, " ").trim().slice(0, 240) : "";
    const draw = cleanStrokes(x?.draw);
    return t === null || (!text && !draw.length) ? [] : [{ t: Math.round(t * 10) / 10, text, draw, who: Number.isInteger(x?.who) && x.who >= 0 && x.who < 8 ? x.who : null }];
  }).sort((a, b) => a.t - b.t);
}

/**
 * The match seen by somebody else: a teammate's recording, or the game's replay filmed later. `who`: their place in SplatNet's list,
 * "top" from above. `segs`: stretches of the file, from and to in seconds, and the time of the match where each begins; a replay is
 * paused and wound, so there may be several.
 */
export type FilmView = { id: string; who: number | "top"; segs: [number, number, number][]; eyes: Eyes | null; /** a moment saved by OBS: there may be many */ clip?: true };
/** What a view tells of the player whose eyes it shows: their special gauge, in percent, and each of their splats with who went down. */
export type Eyes = { gauge: [number, number][]; kills: [number, number | null][] };
function cleanEyes(raw: unknown, len: number): Eyes | null {
  const e = raw as Record<string, unknown> | null | undefined;
  if (!e || typeof e !== "object") return null;
  const own = (v: unknown, hi: number, max: number) => (Array.isArray(v) ? v.slice(0, max) : []).flatMap((x) => {
    const t = num(x?.[0], 0, len), n = num(x?.[1], 0, hi);
    return t === null || (n === null && x?.[1] !== null) ? [] : [[t, n === null ? null : Math.round(n)] as [number, number | null]];
  });
  return { gauge: own(e.gauge, 100, 600).filter((x): x is [number, number] => x[1] !== null), kills: own(e.kills, 7, 80) };
}
/** A way on the plan, in its bounds: stretches of five whole numbers for each place (tenths of a second, tenths of a unit twice, degrees, how far off it may be). */
export function cleanTrail(raw: unknown, len: number): number[][] | null {
  if (!Array.isArray(raw) || raw.length > 120) return null;
  const most = [(len + 5) * 10, 9000, 9000, 360, 9999], ok = (l: unknown) => Array.isArray(l) && l.length >= 10 && l.length <= 9000 && l.length % 5 === 0 && l.every((v, i) => Number.isInteger(v) && v >= (i % 5 === 0 ? 0 : i % 5 < 3 ? -500 : 0) && v <= most[i % 5]);
  return raw.every(ok) && raw.reduce((n, l) => n + l.length, 0) <= 12_000 ? raw as number[][] : null;
}
/** Who the opened map showed, and where somebody fell (1.9.8): tenths of a second, the player (or -1 and -2 for somebody of either side), tenths of a unit twice, 1 for a fall. */
export function cleanSpots(raw: unknown, len: number): number[][] | null {
  if (!Array.isArray(raw) || raw.length > 1200) return null;
  const low = [0, -2, -500, -500, 0], most = [(len + 5) * 10, 7, 9000, 9000, 1];
  return raw.every((l) => Array.isArray(l) && l.length === 5 && l.every((v, i) => Number.isInteger(v) && v >= low[i] && v <= most[i])) ? raw as number[][] : null;
}
export function cleanViews(raw: unknown, len: number): FilmView[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, 80).flatMap((x) => {
    const who = x?.who === "top" ? "top" as const : Number.isInteger(x?.who) && x.who >= 0 && x.who < 8 ? x.who as number : null;
    const segs = (Array.isArray(x?.segs) ? x.segs.slice(0, 60) : []).flatMap((s: unknown[]) => {
      const [a, b, m] = [num(s?.[0], 0, 400_000), num(s?.[1], 0, 400_000), num(s?.[2], -30, len + 30)];
      return a !== null && b !== null && m !== null && b - a >= 1 ? [[a, b, m].map((v) => Math.round(v * 100) / 100) as [number, number, number]] : [];
    });
    if (typeof x?.id !== "string" || !/^[0-9a-f]{18}$/.test(x.id) || who === null || !segs.length) return [];
    const one = x.clip === true ? `clip ${x.id}` : `${who}`;
    if (seen.has(one)) return [];
    seen.add(one);
    return [{ id: x.id, who, segs, eyes: cleanEyes(x.eyes, len), ...(x.clip === true ? { clip: true as const } : {}) }];
  });
}

/** How far a recording's clock is from SplatNet's, learnt on the first match found in it: the others are then opened right on time.
 * `l`: how long the recording is, for a file whose end alone is known. */
export type Shift = { s: number; l: number | null };
export function readShifts(repo: Repo): Record<string, Shift> {
  try {
    const v = JSON.parse(repo.getMeta(SHIFT_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function saveShift(repo: Repo, id: string, sec: number, length: number | null = null) {
  const all = { ...readShifts(repo) }, l = length ?? all[id]?.l ?? null;
  delete all[id];
  all[id] = { s: Math.round(sec * 100) / 100, l: l === null ? null : Math.round(l) };
  repo.setMeta(SHIFT_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-MAX_SHIFTS))));
}
