// The films kept (1.9.5): what the pictures of a match showed, already checked against SplatNet by the page or by the live reading,
// cleaned here before it is written. A film weighs one or two thousand characters; no picture is ever kept.
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow } from "../types.ts";
import { digest, type Film } from "../ui/js/vision/facts.js";

const SHIFT_KEY = "videoShift", MAX_SHIFTS = 300;
export type Digest = ReturnType<typeof digest>;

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
  const counts = Array.isArray(r.counts) ? [count(r.counts[0]), count(r.counts[1])] : null, c = (r.check ?? {}) as Record<string, unknown>;
  return {
    v: 1, len, who, sure: [0, 1].map((k) => (r.sure as unknown[])?.[k] === true), down: eight(r.down), ready: eight(r.ready),
    counts: counts?.some((x) => x) ? counts : null, hold: [0, 1].map((k) => spans((r.hold as unknown[])?.[k], len)), blind: spans(r.blind, len),
    ink: [0, 1].map((k) => {
      const i = (r.ink as unknown[])?.[k];
      return Array.isArray(i) && i.length === 3 && i.every((x) => num(x, 0, 255) !== null) ? i.map((x) => Math.round(x as number)) : null;
    }),
    check: { seen: num(c.seen, 0, 999) ?? 0, of: num(c.of, 0, 999) ?? 0, off: num(c.off, 0, 999) ?? 999, covered: num((c.covered as number) * 10, 0, 10) === null ? 0 : Math.round((c.covered as number) * 100) / 100 },
  };
}

export function keepFilm(repo: Repo, acc: string, m: Pick<MatchRow, "key" | "outcome">, via: "file" | "obs", film: Film, at = new Date()): Digest | null {
  const me = repo.seats(acc, m.key).find((s) => s.isSelf)?.ord;
  if (me === undefined) return null;
  const d = digest(film, me, m.outcome);
  repo.saveFilm(acc, m.key, via, film, d, at.toISOString());
  return d;
}

/** How far a recording's clock is from SplatNet's, learnt on the first match found in it: the others are then opened right on time. */
export function readShifts(repo: Repo): Record<string, number> {
  try {
    const v = JSON.parse(repo.getMeta(SHIFT_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
export function saveShift(repo: Repo, id: string, sec: number) {
  const all = { ...readShifts(repo) };
  delete all[id];
  all[id] = Math.round(sec * 10) / 10;
  repo.setMeta(SHIFT_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-MAX_SHIFTS))));
}
