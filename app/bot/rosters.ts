// Several teams in one server (1.9.3): each roster has its role, its channel, its captains. Captains plan a scrim, call it off,
// give its score or start a poll from Discord, without SPLATS: nothing they ask for touches the player's own SPLATS.
import { fmtTime } from "../ui/js/format.js";
import type { Ctx } from "./message.ts";
import type { PollPlan, Roster, ServerSettings } from "./settings.ts";
import type { Scrim } from "./state.ts";

export const rosterOf = (set: Pick<ServerSettings, "rosters">, id: string | null | undefined): Roster | null => (id ? set.rosters.list.find((r) => r.id === id) ?? null : null);
/** The role a scrim calls: its roster's, else the server's. */
export const roleOf = (c: Pick<Ctx, "set">, s: Pick<Scrim, "roster">): string => rosterOf(c.set, s.roster)?.role ?? c.set.scrims.role;
/** Its name on the message, once there are several to tell apart. */
export const rosterName = (set: Pick<ServerSettings, "rosters">, id: string | null | undefined): string => (set.rosters.list.length > 1 ? rosterOf(set, id)?.name ?? "" : "");

const ADMIN = 1n << 3n;
/** The rosters somebody runs: those whose captains' role they have. The same role for all of them: only the ones they play in. */
export function runs(set: Pick<ServerSettings, "rosters">, roles: string[], permissions = "0"): Roster[] {
  const l = set.rosters.list;
  if (BigInt(permissions || "0") & ADMIN) return l;
  return l.filter((r) => r.captain && roles.includes(r.captain) && (l.filter((x) => x.captain === r.captain).length < 2 || !r.role || roles.includes(r.role)));
}
/** What a member sees of the scrims or the polls: those of their rosters when they are in some, else everything. */
export function ofMine<T extends { roster?: string | null }>(set: Pick<ServerSettings, "rosters">, roles: string[], l: T[]): T[] {
  const mine = set.rosters.list.filter((r) => r.role && roles.includes(r.role)).map((r) => r.id);
  return mine.length ? l.filter((x) => !x.roster || mine.includes(x.roster)) : l;
}
/** Where a poll goes: to each of its rosters, or to its own channel. */
export function goesTo(set: Pick<ServerSettings, "rosters">, p: Pick<PollPlan, "rosters" | "channel" | "role">): { roster: string | null; channel: string; role: string }[] {
  const l = set.rosters.list.filter((r) => p.rosters.includes(r.id));
  return l.length ? l.map((r) => ({ roster: r.id, channel: r.polls || r.channel, role: r.role })) : [{ roster: null, channel: p.channel, role: p.role }];
}

/** The scrim a set of private battles was, when several could be: its team in SPLATS, its opponent, then the nearest hour. */
export function scrimOf(l: Scrim[], s: { start: string; team: number | null; opp: string; name: string | null }, set: Pick<ServerSettings, "rosters">): Scrim | null {
  const plain = (x: string | null) => (x ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const score = (x: Scrim) => {
    const team = rosterOf(set, x.roster)?.team ?? null;
    if (team != null && s.team != null && team !== s.team) return -Infinity;
    return (team != null && team === s.team ? 4 : 0) + (x.opp && x.opp === s.opp ? 4 : 0) + (x.vs && s.name && plain(x.vs) === plain(s.name) ? 3 : 0) - Math.abs(Date.parse(s.start) - Date.parse(x.at)) / 3_600_000;
  };
  return l.map((x) => ({ x, v: score(x) })).filter((y) => y.v > -Infinity).sort((a, b) => b.v - a.v)[0]?.x ?? null;
}

// ---------------------------------------------------------------- what a captain types

const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim(), DAYS = 21;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Choice = { name: string; value: string };
/** The days to come, by their name. */
export function daysFor(c: Pick<Ctx, "lang" | "now">, typed: string): Choice[] {
  const q = bare(typed), l = Array.from({ length: DAYS }, (_, i) => new Date(c.now.getFullYear(), c.now.getMonth(), c.now.getDate() + i)).map((d) => ({ name: d.toLocaleDateString(c.lang, { weekday: "long", day: "numeric", month: "long" }), value: iso(d) }));
  return l.filter((x) => !q || bare(x.name).includes(q) || x.value.includes(q)).slice(0, 25);
}
export function hoursFor(c: Pick<Ctx, "lang">, typed: string): Choice[] {
  const at = (h: number, m: number) => ({ name: fmtTime(new Date(2026, 0, 1, h, m).toISOString(), c.lang), value: `${h}:${String(m).padStart(2, "0")}` }), own = hourOf(typed), usual = [18, 19, 20, 21, 22, 23].flatMap((h) => [at(h, 0), at(h, 30)]);
  return own ? [at(own[0], own[1])] : usual;
}
/** "21h", "21:30", "9 pm", "21時": an hour and its minutes. */
export function hourOf(s: string): [number, number] | null {
  const m = /^\s*(\d{1,2})(?:\s*(?:h|:|\.|時|시|点|點|uhr|uur)\s*(\d{2})?)?\s*(am|pm|a\.m\.|p\.m\.)?/i.exec(s);
  if (!m) return null;
  const half = m[3]?.[0].toLowerCase(), h = half ? Number(m[1]) % 12 + (half === "p" ? 12 : 0) : Number(m[1]), min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? [h, min] : null;
}
/** The day and the hour together; null: not understood. */
export function whenOf(c: Pick<Ctx, "lang" | "now">, day: string, hour: string): Date | null {
  const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day.trim()) ?? /^(\d{4})-(\d\d)-(\d\d)$/.exec(daysFor(c, day)[0]?.value ?? ""), h = hourOf(hour);
  return d && h ? new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), h[0], h[1]) : null;
}
/** Something by its name or its number. */
export const pickFrom = <T extends { id: string }>(l: T[], typed: string, name: (x: T) => string): T | null => l.find((x) => x.id === typed) ?? l.find((x) => bare(name(x)) === bare(typed)) ?? (bare(typed) ? l.find((x) => bare(name(x)).includes(bare(typed))) ?? null : null);
export const listOf = <T extends { id: string }>(l: T[], typed: string, name: (x: T) => string): Choice[] => l.filter((x) => bare(name(x)).includes(bare(typed))).slice(0, 25).map((x) => ({ name: name(x).slice(0, 100), value: x.id }));
