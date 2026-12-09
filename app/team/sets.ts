// Captain mode (spec §4.2 screen 10): private battles grouped into sets, opposing teams recognised by
// their players, and your roster's stats. Nothing is needed from your teammates.
import { winRate, type WinRate } from "../analyze/stats.ts";
import { SMALL_SAMPLE } from "../config.ts";
import { MIN_DURATION_SEC, type TeamRow } from "../analyze/performance.ts";
import type { Outcome, Rule } from "../types.ts";

/** A pause longer than this between two private battles starts a new set. */
export const SET_GAP_MIN = 20;
/** Players that must be the same as in the previous match to stay in the same set. */
const SAME_ENEMIES = 3, SAME_ALLIES = 2;

export const playerId = (r: { uid: string | null; name: string; nameId: string | null }) => r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;

type Match = {
  key: string;
  playedAt: string;
  durationSec: number;
  outcome: Outcome;
  rule: Rule;
  rows: TeamRow[];
  allies: string[];
  enemies: string[];
};

export type SetSummary = {
  id: string;
  start: string;
  end: string;
  matches: { key: string; playedAt: string; outcome: Outcome; rule: Rule }[];
  wins: number;
  losses: number;
  /** "BO3", "BO5"... when the score fits one (the winner reached the majority), else null. */
  format: string | null;
  result: "win" | "loss" | "draw";
  /** Player ids, most present first. */
  mine: string[];
  theirs: string[];
  rows: TeamRow[];
};

function toMatches(rows: TeamRow[]): Match[] {
  const m = new Map<string, TeamRow[]>();
  for (const r of rows) m.set(r.key, [...(m.get(r.key) ?? []), r]);
  const out: Match[] = [];
  for (const [key, rs] of m) {
    const self = rs.find((r) => r.isSelf);
    if (!self) continue; // spectator
    out.push({
      key, playedAt: self.playedAt, durationSec: self.durationSec, outcome: self.outcome, rule: self.rule, rows: rs,
      allies: rs.filter((r) => r.team === "mine" && !r.isSelf).map(playerId),
      enemies: rs.filter((r) => r.team !== "mine").map(playerId),
    });
  }
  return out.sort((a, b) => a.playedAt.localeCompare(b.playedAt));
}

const overlap = (a: string[], b: string[]) => a.filter((x) => b.includes(x)).length;

function byPresence(ids: string[][]): string[] {
  const c = new Map<string, number>();
  for (const list of ids) for (const id of list) c.set(id, (c.get(id) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id);
}

function formatOf(wins: number, losses: number): string | null {
  const w = Math.max(wins, losses), l = Math.min(wins, losses);
  return w > l ? `BO${2 * w - 1}` : null;
}

export function buildSets(rows: TeamRow[], gapMin = SET_GAP_MIN): SetSummary[] {
  const groups: Match[][] = [];
  let prev: Match | null = null;
  for (const m of toMatches(rows)) {
    const pause = prev ? (Date.parse(m.playedAt) - Date.parse(prev.playedAt)) / 1000 - prev.durationSec : 0;
    const same = prev && pause <= gapMin * 60 &&
      overlap(m.enemies, prev.enemies) >= Math.min(SAME_ENEMIES, prev.enemies.length) &&
      overlap(m.allies, prev.allies) >= Math.min(SAME_ALLIES, prev.allies.length);
    if (same) groups[groups.length - 1].push(m);
    else groups.push([m]);
    prev = m;
  }
  return groups.map((ms) => {
    const wins = ms.filter((m) => m.outcome === "win").length;
    const losses = ms.filter((m) => m.outcome === "loss").length;
    const last = ms[ms.length - 1];
    return {
      id: ms[0].key,
      start: ms[0].playedAt,
      end: new Date(Date.parse(last.playedAt) + last.durationSec * 1000).toISOString(),
      matches: ms.map((m) => ({ key: m.key, playedAt: m.playedAt, outcome: m.outcome, rule: m.rule })),
      wins,
      losses,
      format: formatOf(wins, losses),
      result: wins > losses ? "win" : wins < losses ? "loss" : "draw",
      mine: byPresence(ms.map((m) => m.allies)),
      theirs: byPresence(ms.map((m) => m.enemies)),
      rows: ms.flatMap((m) => m.rows),
    };
  });
}

/** Players met at least twice in one cluster: two sets share an opponent team when 2 of their players match. */
export function groupOpponents(sets: SetSummary[]) {
  const parent = sets.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < sets.length; i++) {
    for (let j = 0; j < i; j++) {
      if (overlap(sets[i].theirs.slice(0, 4), sets[j].theirs.slice(0, 4)) >= 2) parent[find(i)] = find(j);
    }
  }
  const clusters = new Map<number, SetSummary[]>();
  sets.forEach((s, i) => clusters.set(find(i), [...(clusters.get(find(i)) ?? []), s]));
  return [...clusters.values()].map((ss) => {
    const rows = ss.flatMap((s) => s.rows).filter((r) => r.team !== "mine");
    const count = new Map<string, { id: string; name: string; nameId: string | null; matches: Set<string> }>();
    for (const r of rows) {
      const id = playerId(r);
      const e = count.get(id) ?? { id, name: r.name, nameId: r.nameId, matches: new Set() };
      e.matches.add(r.key);
      count.set(id, e);
    }
    const players = [...count.values()]
      .map((p) => ({ id: p.id, name: p.name, nameId: p.nameId, matches: p.matches.size }))
      .sort((a, b) => b.matches - a.matches || a.id.localeCompare(b.id));
    const ms = ss.flatMap((s) => s.matches);
    return {
      id: players[0]?.id ?? ss[0].id,
      players,
      sets: ss.map((s) => s.id),
      setWins: ss.filter((s) => s.result === "win").length,
      setLosses: ss.filter((s) => s.result === "loss").length,
      matchWins: ms.filter((m) => m.outcome === "win").length,
      matchLosses: ms.filter((m) => m.outcome === "loss").length,
      last: ss.map((s) => s.end).sort().pop()!,
    };
  }).sort((a, b) => b.last.localeCompare(a.last));
}

type Stat = "kills" | "assists" | "deaths" | "specials" | "paint";
const STATS: Stat[] = ["kills", "assists", "deaths", "specials", "paint"];

/** Your team in private battles: you first, then by matches played. */
export function buildRoster(rows: TeamRow[]) {
  const m = new Map<string, TeamRow[]>();
  for (const r of rows) if (r.team === "mine") m.set(playerId(r), [...(m.get(playerId(r)) ?? []), r]);
  return [...m].map(([id, rs]) => {
    const timed = rs.filter((r) => r.durationSec >= MIN_DURATION_SEC && r.kills != null);
    const min = timed.reduce((a, r) => a + r.durationSec / 60, 0);
    const perMin = Object.fromEntries(STATS.map((s) => [s, min ? timed.reduce((a, r) => a + (r[s] ?? 0), 0) / min : null])) as Record<Stat, number | null>;
    const weapons = new Map<string, { weaponId: string; weaponName: string; n: number }>();
    for (const r of rs) {
      const w = weapons.get(r.weaponId) ?? { weaponId: r.weaponId, weaponName: r.weaponName, n: 0 };
      w.n++;
      weapons.set(r.weaponId, w);
    }
    const last = rs[rs.length - 1];
    return {
      id,
      name: last.name,
      nameId: last.nameId,
      isSelf: rs.some((r) => r.isSelf),
      matches: rs.length,
      wr: winRate(rs) as WinRate,
      perMin,
      weapons: [...weapons.values()].sort((a, b) => b.n - a.n).slice(0, 3),
      last: last.playedAt,
    };
  }).sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || b.matches - a.matches || a.name.localeCompare(b.name));
}

/** The game's weapon number in a SplatNet id (base64 of "Weapon-50"), for the game's order; else the id. */
function weaponOrder(id: string): number | string {
  try {
    const m = /^Weapon-(\d+)$/.exec(atob(id));
    if (m) return Number(m[1]);
  } catch { /* not base64 */ }
  return id;
}

const byWeapon = (a: { weaponId: string }, b: { weaponId: string }) => {
  const x = weaponOrder(a.weaponId), y = weaponOrder(b.weaponId);
  return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true });
};

/**
 * Your side's compositions (1.3.8): the 4 weapons of each match, whoever held them, with the win % of the
 * matches played with them. A match where your side was not 4 (someone left) has no full comp and is skipped.
 * Most played first.
 */
export function buildComps(rows: TeamRow[]) {
  const byMatch = new Map<string, TeamRow[]>();
  for (const r of rows) if (r.team === "mine") byMatch.set(r.key, [...(byMatch.get(r.key) ?? []), r]);
  const comps = new Map<string, { weapons: { weaponId: string; weaponName: string }[]; games: TeamRow[] }>();
  for (const side of byMatch.values()) {
    if (side.length !== 4) continue;
    const weapons = side.map((r) => ({ weaponId: r.weaponId, weaponName: r.weaponName })).sort(byWeapon);
    const id = weapons.map((w) => w.weaponId).join(",");
    const c = comps.get(id) ?? { weapons, games: [] };
    c.games.push(side[0]);
    comps.set(id, c);
  }
  return [...comps].map(([id, c]) => {
    const wr = winRate(c.games) as WinRate;
    return { id, weapons: c.weapons, matches: c.games.length, wr, low: wr.n < SMALL_SAMPLE };
  })
    .sort((a, b) => b.matches - a.matches || (b.wr.rate ?? 0) - (a.wr.rate ?? 0) || a.id.localeCompare(b.id));
}

/** Totals of each player of both teams over one set: your team first, you on top, then by kills. */
export function setReport(set: SetSummary) {
  const m = new Map<string, TeamRow[]>();
  for (const r of set.rows) m.set(playerId(r), [...(m.get(playerId(r)) ?? []), r]);
  const sum = (rs: TeamRow[], s: Stat) => rs.reduce((a, r) => a + (r[s] ?? 0), 0);
  const players = [...m].map(([id, rs]) => {
    const timed = rs.filter((r) => r.durationSec >= MIN_DURATION_SEC && r.kills != null);
    const min = timed.reduce((a, r) => a + r.durationSec / 60, 0);
    const weapons = [...new Map(rs.map((r) => [r.weaponId, { weaponId: r.weaponId, weaponName: r.weaponName }])).values()];
    return {
      id,
      name: rs[0].name,
      nameId: rs[0].nameId,
      team: rs[0].team === "mine" ? "mine" as const : "theirs" as const,
      isSelf: rs.some((r) => r.isSelf),
      matches: rs.length,
      weapons,
      kills: sum(rs, "kills"),
      assists: sum(rs, "assists"),
      deaths: sum(rs, "deaths"),
      specials: sum(rs, "specials"),
      paint: sum(rs, "paint"),
      perMin: Object.fromEntries(STATS.map((s) => [s, min ? sum(timed, s) / min : null])) as Record<Stat, number | null>,
    };
  });
  players.sort((a, b) =>
    Number(b.team === "mine") - Number(a.team === "mine") || Number(b.isSelf) - Number(a.isSelf) || b.kills - a.kills
  );
  return { players };
}

export type TeamNames = Record<string, string>;
type Named = { players: { id: string }[] };

/** The name given to an opponent team, found through its players (its line-up can change). */
export function nameOf(names: TeamNames, team: Named): string | null {
  const votes = new Map<string, number>();
  for (const p of team.players) {
    const n = names[p.id];
    if (n) votes.set(n, (votes.get(n) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Gives a name to the team's 4 most present players; an empty name removes it. */
export function nameTeam(names: TeamNames, team: Named, name: string): TeamNames {
  const next = { ...names };
  const clean = name.trim().slice(0, 40);
  for (const p of team.players) if (next[p.id] && (!clean || next[p.id] === nameOf(names, team))) delete next[p.id];
  if (clean) for (const p of team.players.slice(0, 4)) next[p.id] = clean;
  return next;
}

/**
 * The team you made that played each match: at least 2 of its players (starters or subs) beside you, or all of
 * them if it has fewer, and none of them against you; someone outside the team filling in does not matter.
 * Ties go to the team made first. Match key → team id, or null.
 */
export function matchOwners(rows: TeamRow[], teams: { id: number; members: string[] }[]): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const m of toMatches(rows)) {
    let best: { id: number; n: number } | null = null;
    for (const t of teams) {
      if (!t.members.length || t.members.some((id) => m.enemies.includes(id))) continue;
      const n = t.members.filter((id) => m.allies.includes(id)).length;
      if (n >= Math.min(2, t.members.length) && (!best || n > best.n)) best = { id: t.id, n };
    }
    out.set(m.key, best?.id ?? null);
  }
  return out;
}
