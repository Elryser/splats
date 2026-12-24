// X Battles in a pair (trial since Chill Season 2026): which X matches you played with a partner, and how solo
// and duo compare. SplatNet does not say it in the match data SPLATS reads, so a duo is recognised as the same
// teammate beside you in back-to-back X matches. A friend on your team once is not enough (at high X Power the
// pool is small and friends meet by chance); when two teammates repeat, the friend is taken as the partner.
import type { TeamRow } from "./performance.ts";
import type { MatchRow } from "../types.ts";
import { put } from "./group.ts";

export const DUO_FROM = "2026-12-01T00:00:00Z";
const GAP_MS = 15 * 60_000;

export type Partner = { id: string; name: string; nameId: string | null };
export type DuoSide = { matches: number; wins: number; losses: number; rate: number | null; xpPerMatch: number | null };
export type DuoSplit = {
  solo: DuoSide;
  duo: DuoSide;
  partners: (Partner & { matches: number; wins: number; losses: number; rate: number | null })[];
};

const pid = (r: TeamRow) => r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;

type XMatch = { key: string; start: number; end: number; outcome: string; allies: Partner[] };

function xMatches(rows: TeamRow[]): XMatch[] {
  const byKey = new Map<string, TeamRow[]>();
  for (const r of rows) if (r.mode === "x" && r.playedAt >= DUO_FROM) put(byKey, r.key, r);
  const out: XMatch[] = [];
  for (const [key, rs] of byKey) {
    const self = rs.find((r) => r.isSelf);
    if (!self) continue;
    const start = Date.parse(self.playedAt);
    out.push({
      key, start, end: start + self.durationSec * 1000, outcome: self.outcome,
      allies: rs.filter((r) => r.team === "mine" && !r.isSelf).map((r) => ({ id: pid(r), name: r.name, nameId: r.nameId })),
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Match key → the partner of that X match, or null when played solo (X matches since the trial only). */
export function duoMatches(rows: TeamRow[], friendNames: string[] = []): Map<string, Partner | null> {
  const ms = xMatches(rows);
  const friends = new Set(friendNames);
  const out = new Map<string, Partner | null>();
  ms.forEach((m, i) => {
    const near = [ms[i - 1], ms[i + 1]].filter((o) => o && (o.start > m.start ? o.start - m.end : m.start - o.end) <= GAP_MS);
    const again = m.allies.filter((a) => near.some((o) => o!.allies.some((b) => b.id === a.id)));
    out.set(m.key, again.find((a) => friends.has(a.name)) ?? again[0] ?? null);
  });
  return out;
}

function side(keys: string[], outcome: Map<string, string>, xp: Map<string, number>): DuoSide {
  const wins = keys.filter((k) => outcome.get(k) === "win").length, losses = keys.filter((k) => outcome.get(k) === "loss").length;
  const deltas = keys.filter((k) => xp.has(k));
  return {
    matches: keys.length, wins, losses, rate: wins + losses ? wins / (wins + losses) : null,
    // over the matches with an X Power change only: placement matches have none
    xpPerMatch: deltas.length ? Math.round((deltas.reduce((a, k) => a + xp.get(k)!, 0) / deltas.length) * 10) / 10 : null,
  };
}

export function duoSplit(rows: TeamRow[], matches: MatchRow[], friendNames: string[] = []): DuoSplit {
  const d = duoMatches(rows, friendNames);
  const outcome = new Map(xMatches(rows).map((m) => [m.key, m.outcome]));
  const xp = new Map(matches.filter((m) => m.xpBefore != null && m.xpAfter != null).map((m) => [m.key, m.xpAfter! - m.xpBefore!]));
  const duoKeys = [...d].filter(([, p]) => p).map(([k]) => k), soloKeys = [...d].filter(([, p]) => !p).map(([k]) => k);
  const byPartner = new Map<string, { p: Partner; keys: string[] }>();
  for (const [k, p] of d) if (p) byPartner.set(p.id, { p, keys: [...(byPartner.get(p.id)?.keys ?? []), k] });
  return {
    solo: side(soloKeys, outcome, xp),
    duo: side(duoKeys, outcome, xp),
    partners: [...byPartner.values()].map(({ p, keys }) => {
      const s = side(keys, outcome, xp);
      return { ...p, matches: s.matches, wins: s.wins, losses: s.losses, rate: s.rate };
    }).sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name)),
  };
}
