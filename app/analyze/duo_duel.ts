// A duel for two (1.9.4), in the X Battles played as a pair: each against their own average with the other, so that someone who starts can
// beat an old hand. The partner has nothing to install: their numbers are in the matches we share.
import { DUO_FROM, duoMatches } from "./duo.ts";
import type { TeamRow } from "./performance.ts";

export type Duel = { id: string; partner: string; name: string; what: "deaths" | "ka" | "specials"; from: string; n: number };
type Line = { before: number; now: number | null; change: number | null };
export type DuelState = Duel & { played: number; left: number; over: boolean; me: Line; them: Line; ahead: "me" | "them" | null };

export const DUEL_MATCHES = 15;
const NEED = 10, BEFORE = 50, TIE = 0.02;
const OF: Record<Duel["what"], (r: TeamRow) => number> = { deaths: (r) => r.deaths ?? 0, ka: (r) => (r.kills ?? 0) + (r.assists ?? 0), specials: (r) => r.specials ?? 0 };
const pid = (r: TeamRow) => r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;

/** The X matches played as a pair with this partner, oldest first: my line and theirs. */
function together(rows: TeamRow[], partner: string, friends: string[] = []): { at: string; me: TeamRow; them: TeamRow }[] {
  const x = rows.filter((r) => r.mode === "x" && r.playedAt >= DUO_FROM), duo = duoMatches(x, friends), by = new Map<string, { me?: TeamRow; them?: TeamRow }>();
  for (const r of x) {
    if (r.team !== "mine" || duo.get(r.key)?.id !== partner || r.kills == null) continue;
    const e = by.get(r.key) ?? {};
    if (r.isSelf) e.me = r;
    else if (pid(r) === partner) e.them = r;
    by.set(r.key, e);
  }
  return [...by.values()].filter((e): e is { me: TeamRow; them: TeamRow } => !!e.me && !!e.them).map((e) => ({ at: e.me.playedAt, ...e })).sort((a, b) => a.at.localeCompare(b.at));
}

/** The partners of the season, and how many matches are missing before a duel with them. */
export function eligible(rows: TeamRow[], friends: string[] = []): { id: string; name: string; matches: number; need: number }[] {
  const seen = new Map<string, string>();
  for (const p of duoMatches(rows, friends).values()) if (p) seen.set(p.id, p.name);
  return [...seen].map(([id, name]) => ({ id, name, matches: together(rows, id, friends).length })).map((p) => ({ ...p, need: Math.max(0, NEED - p.matches) })).sort((a, b) => b.matches - a.matches);
}

export function cleanDuel(raw: Record<string, unknown>): { partner: string; what: Duel["what"] } | null {
  const what = raw.what as Duel["what"];
  return typeof raw.partner === "string" && raw.partner && Object.hasOwn(OF, String(what)) ? { partner: raw.partner.slice(0, 120), what } : null;
}

export function duelState(rows: TeamRow[], d: Duel, friends: string[] = []): DuelState {
  const all = together(rows, d.partner, friends), before = all.filter((m) => m.at < d.from).slice(-BEFORE), now = all.filter((m) => m.at >= d.from).slice(0, d.n), f = OF[d.what];
  const mean = (l: { me: TeamRow; them: TeamRow }[], k: "me" | "them") => (l.length ? l.reduce((a, m) => a + f(m[k]), 0) / l.length : null), r1 = (x: number) => Math.round(x * 10) / 10;
  const line = (k: "me" | "them"): Line => {
    const b = mean(before, k) ?? 0, n = mean(now, k);
    return { before: r1(b), now: n == null ? null : r1(n), change: n == null || !b ? null : Math.round((n / b - 1) * 1000) / 1000 };
  };
  const me = line("me"), them = line("them"), better = d.what === "deaths" ? -1 : 1, gap = me.change != null && them.change != null ? better * (me.change - them.change) : 0;
  return { ...d, played: now.length, left: d.n - now.length, over: now.length >= d.n, me, them, ahead: Math.abs(gap) < TIE ? null : gap > 0 ? "me" : "them" };
}
