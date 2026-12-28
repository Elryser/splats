// The report of a scrim, for the coach (1.9.5): each player next to what they usually do, two matches to look at again and why, and what the
// films of the evening keep showing, on your side and on theirs. It is drawn on the PC; nothing of it leaves by itself.
import type { Repo } from "../db/repo.ts";
import type { MatchRow } from "../types.ts";
import type { SetSummary } from "./sets.ts";
import { MIN_DURATION_SEC, type TeamRow } from "../analyze/performance.ts";
import { type Digest, teamOf } from "../film/store.ts";
import type { Film } from "../ui/js/vision/facts.js";
import { against } from "../ui/js/vision/coach.js";

/** Scrims before a player has a "usual", and how far from it says something: this share, and more than chance often gives. */
const USUAL_MIN = 10, GAP = 0.2, ODD = 1.3;
const STATS = ["kills", "deaths", "specials"] as const;
type Stat = typeof STATS[number];
export type Usual = Record<Stat, { now: number; usual: number | null; way: "up" | "down" | null }>;

const idOf = (r: TeamRow) => r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;
const timed = (l: TeamRow[]) => l.filter((r) => r.durationSec >= MIN_DURATION_SEC && r.kills != null);
const minutes = (l: TeamRow[]) => l.reduce((n, r) => n + r.durationSec / 60, 0);

/** Each of your players over the set, per match, and what they do in their other scrims in matches as long. */
export function usualOf(rows: TeamRow[], set: Pick<SetSummary, "rows">): Map<string, Usual> {
  const here = new Set(set.rows.map((r) => r.key)), out = new Map<string, Usual>(), own = set.rows.filter((r) => r.team === "mine");
  for (const id of new Set(own.map(idOf))) {
    const l = timed(own.filter((r) => idOf(r) === id)), before = timed(rows.filter((r) => r.team === "mine" && !here.has(r.key) && idOf(r) === id)), min = minutes(l), long = minutes(before);
    if (!l.length) continue;
    out.set(id, Object.fromEntries(STATS.map((s) => {
      const n = l.reduce((a, r) => a + (r[s] ?? 0), 0), due = before.length >= USUAL_MIN && long ? before.reduce((a, r) => a + (r[s] ?? 0), 0) / long * min : null;
      const plain = due !== null && Math.abs(n - due) >= Math.max(due * GAP, ODD * Math.sqrt(Math.max(due, 1)));
      return [s, { now: n / l.length, usual: due === null ? null : due / l.length, way: plain ? n > due! ? "up" as const : "down" as const : null }];
    })) as Usual);
  }
  return out;
}

export type Why = { id: "led"; p: number } | { id: "close"; n: number } | { id: "late"; sec: number } | { id: "film"; found: string } | { id: "won"; n: number } | { id: "lost" };
/** Points between the two counters under which a match could have gone the other way. */
const CLOSE = 25;
/**
 * Two matches to look at again. A defeat says more than a win, one that could have gone the other way more than one lost from the start; the
 * films say why when there are some. Never twice the same map and mode when there is a choice.
 */
export function toReview(matches: Pick<MatchRow, "key" | "rule" | "stageId" | "outcome" | "knockout" | "myScore" | "theirScore" | "durationSec">[], digests: Map<string, unknown>, most = 2): { key: string; why: Why }[] {
  const list = matches.filter((m) => m.outcome === "win" || m.outcome === "loss").map((m) => {
    const lost = m.outcome === "loss", gap = m.myScore !== null && m.theirScore !== null && m.rule !== "turf" ? Math.abs(m.myScore - m.theirScore) : null, d = digests.get(m.key) as Digest | undefined;
    const bad = (d?.found ?? []).filter((f) => !f.good && !f.you).sort((a, b) => b.w - a.w), led = bad.find((f) => f.id === "led" || f.id === "final");
    let why: Why = lost ? { id: "lost" } : { id: "won", n: gap ?? 0 }, v = lost ? 2 : 0;
    if (gap !== null && !m.knockout) v += Math.max(0, 1 - gap / 60);
    if (lost && m.knockout && m.durationSec >= 210) (why = { id: "late", sec: m.durationSec }), v += 0.5;
    if (lost && gap !== null && !m.knockout && gap <= CLOSE) why = { id: "close", n: gap };
    if (lost && bad[0]) {
      const f = led ?? bad[0];
      v += 0.3 + Math.min(0.6, f.w / 2);
      if (led || !("n" in why) || why.id !== "close") why = { id: "film", found: f.id };
    }
    return { key: m.key, why, v, cell: `${m.rule}|${m.stageId}` };
  }).sort((a, b) => b.v - a.v);
  const out: typeof list = [];
  for (const pass of [true, false]) for (const x of list) if (out.length < most && !out.includes(x) && (!pass || !out.some((y) => y.cell === x.cell))) out.push(x);
  return out.map(({ key, why }) => ({ key, why }));
}

/** What the films of these matches show more than once, the most often first; a single film gives what stands out in it. */
export function shows(list: { id: string; w: number }[][], most: number): { id: string; n: number }[] {
  const by = new Map<string, { id: string; n: number; w: number }>();
  for (const l of list) for (const f of l) {
    const e = by.get(f.id) ?? { id: f.id, n: 0, w: 0 };
    e.n++;
    e.w += f.w;
    by.set(f.id, e);
  }
  return [...by.values()].filter((e) => e.n >= Math.min(2, list.length)).sort((a, b) => b.n - a.n || b.w - a.w).slice(0, most).map(({ id, n }) => ({ id, n }));
}

/** Their faults over these matches, from the films read: how many films, and what comes up. */
export function weakPoints(repo: Repo, acc: string, rows: MatchRow[], most = 3): { films: number; found: { id: string; n: number }[] } {
  const list = rows.flatMap((m) => {
    const f = repo.film(acc, m.key)?.film as Film | undefined;
    if (!f) return [];
    const x = against(f, m.outcome, teamOf(repo, acc, m.rule, repo.seats(acc, m.key)));
    return [[...x.work, ...x.rest].map((y) => ({ id: y.id, w: y.weight }))];
  });
  return { films: list.length, found: shows(list, most) };
}

/** Everything the image needs beyond the set's own page. */
export function reportOf(repo: Repo, acc: string, rows: TeamRow[], set: SetSummary, matches: MatchRow[]) {
  const digests = repo.digests(acc), films = matches.flatMap((m) => (digests.has(m.key) ? [digests.get(m.key) as Digest] : [])), team = (good: boolean) => films.map((d) => (d.found ?? []).filter((f) => f.good === good && !f.you));
  return {
    usual: Object.fromEntries(usualOf(rows, set)), review: toReview(matches, digests), films: films.length,
    work: shows(team(false), 3), well: shows(team(true), 2), theirs: weakPoints(repo, acc, matches).found,
  };
}
