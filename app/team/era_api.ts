// What SPLATS proposes about the teams (1.9.4): one found in the scrims, a new start for one of yours, or its roster to bring up to date.
// Nothing changes until the player says yes; a no is remembered.
import type { Repo, UserTeam } from "../db/repo.ts";
import type { TeamRow } from "../analyze/performance.ts";
import { type Era, type FoundTeam, type Mate, TEAM_SETS } from "./eras.ts";
import { buildSets, matchOwners } from "./sets.ts";

/** A team's page goes from its start to its end; `parent`: the page it continues. */
export type Span = { since?: string; until?: string; parent?: number };
export type SpanTeam = UserTeam & Span;
export type Proposal = { id: string; name: string; era: Era } & (
  | { kind: "found" }
  | { kind: "start"; teamId: number }
  | { kind: "roster"; teamId: number; came: Mate[]; gone: Mate[] }
);

const spansKey = (acc: string) => `teamSpans:${acc}`, noKey = (acc: string) => `teamNo:${acc}`;
function readJson<T>(raw: string | null, dflt: T): T {
  try {
    const v = JSON.parse(raw ?? "null");
    return v && typeof v === "object" ? v : dflt;
  } catch {
    return dflt;
  }
}
export const readSpans = (repo: Repo, acc: string): Record<string, Span> => readJson(repo.getMeta(spansKey(acc)), {});
export const refused = (repo: Repo, acc: string): Set<string> => new Set(readJson<string[]>(repo.getMeta(noKey(acc)), []));
export function refuse(repo: Repo, acc: string, id: string) {
  repo.setMeta(noKey(acc), JSON.stringify([...refused(repo, acc).add(id.slice(0, 80))].slice(-200)));
}

/** The teams made by the player, each with the stretch of time its page covers. */
export function spanTeams(repo: Repo, acc: string): SpanTeam[] {
  const spans = readSpans(repo, acc);
  return repo.teams(acc).map((t) => ({ ...t, ...spans[t.id] }));
}
export const ownersOf = (rows: TeamRow[], teams: SpanTeam[]) => matchOwners(rows, teams.map((t) => ({ id: t.id, members: t.members.map((m) => m.id), since: t.since, until: t.until })));

/** A name for a team without one: its tag, or its players. */
export const eraName = (e: Era) => e.tag ?? e.players.slice(0, 3).map((p) => p.name).join(", ");

/** The era's sets mostly played by one of the player's teams, or that would be if its roster were up to date. */
function teamOf(e: Era, owners: Map<string, number | null>, teams: SpanTeam[], sets: Map<string, string[]>): SpanTeam | null {
  const n = new Map<number, number>();
  for (const s of e.sets) for (const k of sets.get(s) ?? []) if (owners.get(k) != null) n.set(owners.get(k)!, (n.get(owners.get(k)!) ?? 0) + 1);
  const total = e.sets.reduce((a, s) => a + (sets.get(s)?.length ?? 0), 0), top = [...n].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] * 2 > total ? teams.find((t) => t.id === top[0]) ?? null : null;
}

const HALF = 2;
/** The roster an era gives a page: the regulars, then the others as subs. */
export const rosterOf = (e: Era) => {
  const regular = (p: Mate) => p.sets * HALF >= e.sets.length;
  return e.players.map((p) => ({ id: p.id, name: p.name, nameId: p.nameId, sub: !regular(p) }));
};

/** Yes to a proposal: the page is opened (or the roster completed) and the pages before and after it are bounded. Its id, or null. */
export function accept(repo: Repo, acc: string, found: FoundTeam[], p: Proposal, as: { name?: string; event?: string | null }): number | null {
  const team = repo.teams(acc).find((t) => "teamId" in p && t.id === p.teamId), spans = readSpans(repo, acc);
  if (p.kind === "roster") {
    if (!team) return null;
    const left = new Set(p.gone.map((g) => g.id)), kept = team.members.map((m) => (left.has(m.id) ? { ...m, sub: true } : m));
    return repo.saveTeam(acc, team.id, { name: team.name, event: team.event, members: [...kept, ...p.came.map((c) => ({ id: c.id, name: c.name, nameId: c.nameId, sub: false }))] });
  }
  const eras = found.find((f) => f.eras.some((e) => e.id === p.era.id))?.eras ?? [p.era], i = eras.findIndex((e) => e.id === p.era.id), next = eras[i + 1];
  const id = repo.saveTeam(acc, null, { name: as.name?.trim().slice(0, 40) || p.name.slice(0, 40), event: as.event?.trim().slice(0, 60) || null, members: rosterOf(p.era) });
  if (id == null) return null;
  const before = p.kind === "start" ? p.teamId : null;
  spans[id] = { ...(i > 0 ? { since: p.era.from } : {}), ...(next ? { until: next.from } : {}), ...(before != null ? { parent: before } : {}) };
  if (before != null) spans[before] = { ...spans[before], until: p.era.from };
  // The page of the next start, opened first, now continues this one.
  if (next) for (const t of spanTeams(repo, acc)) if (t.id !== id && t.since === next.from && t.parent == null) spans[t.id] = { ...spans[t.id], parent: id };
  repo.setMeta(spansKey(acc), JSON.stringify(spans));
  return id;
}

/** A new start asked for by the player: from that day the matches go to the new page. */
export function restart(repo: Repo, acc: string, teamId: number, team: { name: string; event: string | null; members: UserTeam["members"] }, from: string): number | null {
  const spans = readSpans(repo, acc), old = repo.teams(acc).find((t) => t.id === teamId);
  if (!old || Number.isNaN(Date.parse(from))) return null;
  const at = new Date(from).toISOString(), id = repo.saveTeam(acc, null, team);
  if (id == null) return null;
  spans[id] = { since: at, parent: teamId, ...(spans[teamId]?.until && spans[teamId].until! > at ? { until: spans[teamId].until } : {}) };
  spans[teamId] = { ...spans[teamId], until: at };
  repo.setMeta(spansKey(acc), JSON.stringify(spans));
  return id;
}

/** A page deleted: the one it continued goes on where it ended, and the one after it continues that one. */
export function forget(repo: Repo, acc: string, id: number) {
  const spans = readSpans(repo, acc), gone = spans[id];
  if (!gone) return;
  delete spans[id];
  const parent = gone.parent != null ? spans[gone.parent] : null;
  if (parent && parent.until === gone.since) {
    if (gone.until) parent.until = gone.until;
    else delete parent.until;
  }
  for (const s of Object.values(spans)) if (s.parent === id) gone.parent != null ? s.parent = gone.parent : delete s.parent;
  repo.setMeta(spansKey(acc), JSON.stringify(spans));
}

/** The pages of one team's life, oldest first: those it continues and those that continue it. */
export function chainOf(teams: SpanTeam[], id: number): SpanTeam[] {
  const by = new Map(teams.map((t) => [t.id, t])), out: SpanTeam[] = [];
  for (let t = by.get(id); t && !out.includes(t); t = by.get(t.parent ?? -1)) out.unshift(t);
  for (let t = teams.find((x) => x.parent === id); t && !out.includes(t); t = teams.find((x) => x.parent === t!.id)) out.push(t);
  return out;
}

export function proposals(found: FoundTeam[], rows: TeamRow[], teams: SpanTeam[], no: Set<string>): Proposal[] {
  const owners = ownersOf(rows, teams), sets = new Map(buildSets(rows).map((s) => [s.id, s.matches.map((m) => m.key)])), out: Proposal[] = [];
  for (const f of found) {
    let past: SpanTeam | null = null; // the player's team that the era before this one belongs to
    f.eras.forEach((era, i) => {
      const own = teamOf(era, owners, teams, sets), last = i === f.eras.length - 1, name = eraName(era);
      // A new start: this era has no page of its own yet, and the one before it has one.
      if (past && (!own || own.id === past.id) && era.why) out.push({ kind: "start", id: `start:${era.id}`, name, era, teamId: past.id });
      else if (!own && !past && era.sets.length >= TEAM_SETS) out.push({ kind: "found", id: `found:${era.id}`, name, era });
      else if (own && last) {
        // The regulars of the last sets who are not in the roster, and the starters no longer seen.
        const known = new Set(own.members.map((m) => m.id)), lately = new Set(era.lately.map((p) => p.id)), came = era.lately.filter((p) => !known.has(p.id) && p.sets >= TEAM_SETS), gone = own.members.filter((m) => !m.sub && !lately.has(m.id)).map((m) => ({ id: m.id, name: m.name, nameId: m.nameId, sets: 0 }));
        if (came.length) out.push({ kind: "roster", id: `roster:${own.id}:${came.map((p) => p.id).sort().join(",").slice(0, 60)}`, name: own.name, era, teamId: own.id, came, gone });
      }
      past = own ?? past;
    });
  }
  return out.filter((p) => !no.has(p.id)).sort((a, b) => b.era.to.localeCompare(a.era.to));
}
