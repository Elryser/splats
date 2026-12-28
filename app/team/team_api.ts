// What the Team (captain mode) screens receive, names in the app language.
import type { Repo, UserTeam } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { localizeRow } from "../analyze/localize_payload.ts";
import { buildRoster, buildSets, groupOpponents, nameOf, nameTeam, setReport, type TeamNames } from "./sets.ts";
import { accept, chainOf, eraName, ownersOf, type Proposal, proposals, refuse, refused, spanTeams } from "./era_api.ts";
import { findTeams } from "./eras.ts";
import { pairs, withWithout } from "./together.ts";
import { facing } from "./against.ts";
import { reportOf } from "./scrim_report.ts";
import { topOfTeam } from "./top500_team.ts";
import { withReplay } from "../analyze/replay_status.ts";
import { paintHeavy, profilesByMap } from "../analyze/composition.ts";
import { SMALL_SAMPLE } from "../config.ts";
import type { Patch } from "../analyze/patches.ts";
import { winRate } from "../analyze/stats.ts";
import { MIN_DURATION_SEC, type TeamRow } from "../analyze/performance.ts";
import type { Outcome, Rule } from "../types.ts";

const namesKey = (acc: string) => `teamNames:${acc}`;

function names(repo: Repo, acc: string): TeamNames {
  try {
    const v = JSON.parse(repo.getMeta(namesKey(acc)) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function load(repo: Repo, accountId: string) {
  const rows = repo.teamRows({ accountId, modes: ["private"] });
  const sets = buildSets(rows);
  const opponents = groupOpponents(sets);
  return { rows, sets, opponents };
}

/** The sets of one of your teams, rebuilt from the matches it played (see matchOwners). */
function teamSets(all: ReturnType<typeof load>, owners: Map<string, number | null>, id: number) {
  return buildSets(all.rows.filter((r) => owners.get(r.key) === id));
}

/** The team most of a set's matches belong to, for the list of all private battles. */
function setOwner(set: { matches: { key: string }[] }, owners: Map<string, number | null>): number | null {
  const n = new Map<number, number>();
  for (const m of set.matches) {
    const o = owners.get(m.key);
    if (o != null) n.set(o, (n.get(o) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

/** You, the team's starters, then its subs; members who have not played yet are listed with no match. */
type RosterRow = Omit<ReturnType<typeof buildRoster>[number], "last"> & { last: string | null; sub: boolean };

function teamRoster(rows: TeamRow[], team: UserTeam): RosterRow[] {
  const played = buildRoster(rows);
  const sub = new Map(team.members.map((m) => [m.id, m.sub]));
  const out: RosterRow[] = played.filter((p) => p.isSelf || sub.has(p.id)).map((p) => ({ ...p, sub: sub.get(p.id) === true }));
  for (const m of team.members) {
    if (out.some((p) => p.id === m.id)) continue;
    out.push({
      id: m.id, name: m.name, nameId: m.nameId, isSelf: false, matches: 0, wr: winRate([]),
      perMin: { kills: null, assists: null, deaths: null, specials: null, paint: null }, weapons: [], last: null, sub: m.sub,
    });
  }
  return out.sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || Number(a.sub) - Number(b.sub) || b.matches - a.matches || a.name.localeCompare(b.name));
}

const RULE_ORDER: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf", "tricolor", "other"];

/** The keys of the matches one of your teams played (its Maps tab); null when that team does not exist. */
export function teamMatchKeys(repo: Repo, accountId: string, teamId: number): Set<string> | null {
  const all = load(repo, accountId);
  const teams = spanTeams(repo, accountId);
  if (!teams.some((t) => t.id === teamId)) return null;
  const owners = ownersOf(all.rows, teams);
  return new Set(teamSets(all, owners, teamId).flatMap((s) => s.matches.map((m) => m.key)));
}

/**
 * All private battles, or only the matches of one of your teams (teamId). null when that team does not exist.
 * `rule` narrows the roster and the compos to one mode (1.3.8); the sets and totals stay whole.
 */
export function teamPayload(repo: Repo, accountId: string, loc: Localizer, teamId: number | null = null, rule: string | null = null) {
  const all = load(repo, accountId);
  const teams = spanTeams(repo, accountId);
  const owners = ownersOf(all.rows, teams);
  const owner = new Map(all.sets.map((s) => [s.id, setOwner(s, owners)]));
  const team = teamId == null ? null : teams.find((t) => t.id === teamId) ?? undefined;
  if (team === undefined) return null;
  const sets = team ? teamSets(all, owners, team.id) : all.sets;
  const rows = team ? sets.flatMap((s) => s.rows) : all.rows;
  const rules = RULE_ORDER.filter((r) => rows.some((x) => x.rule === r));
  const only = rules.find((r) => r === rule) ?? null;
  const shown = only ? rows.filter((r) => r.rule === only) : rows;
  const nm = names(repo, accountId);
  const oppOf = new Map<string, { id: string; name: string | null; lead: string }>();
  const opps = groupOpponents(sets).map((o) => {
    const v = { ...o, name: nameOf(nm, o), lead: o.players[0]?.name ?? "?" };
    for (const s of o.sets) oppOf.set(s, { id: v.id, name: v.name, lead: v.lead });
    return v;
  });
  const weapon = (w: { weaponId: string; weaponName: string }) => ({
    ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
  });
  const count = (r: "win" | "loss" | "draw") => sets.filter((s) => s.result === r).length;
  const record = (id: number) => {
    const ss = teamSets(all, owners, id);
    return { sets: ss.length, wins: ss.filter((s) => s.result === "win").length, losses: ss.filter((s) => s.result === "loss").length };
  };
  const chain = team ? chainOf(teams, team.id) : [];
  return {
    team,
    /** 1.9.4: the pages of this team's life when it started again, and what its scrims suggest. */
    chain: chain.length > 1 ? chain.map((t) => {
      const ss = teamSets(all, owners, t.id);
      return { id: t.id, name: t.name, event: t.event, from: t.since ?? ss[0]?.start ?? null, to: t.until ?? null, players: t.members.length + 1, ...record(t.id) };
    }) : [],
    news: proposals(findTeams(all.sets), all.rows, teams, refused(repo, accountId)).filter((p) => !team || ("teamId" in p && p.teamId === team.id)).map(told),
    teams: teams.map((t) => ({ ...t, ...record(t.id) })),
    /** Everyone who played on your side in private battles: the pool to build a team from. */
    pool: buildRoster(all.rows).filter((p) => !p.isSelf).map((p) => ({ id: p.id, name: p.name, nameId: p.nameId, matches: p.matches })),
    totals: {
      sets: { wins: count("win"), losses: count("loss"), draws: count("draw") },
      matches: { wins: sets.reduce((a, s) => a + s.wins, 0), losses: sets.reduce((a, s) => a + s.losses, 0) },
    },
    sets: sets.map(({ rows: _rows, mine: _mine, theirs: _theirs, ...s }) => ({
      ...s, opponent: oppOf.get(s.id)!, team: team ? team.id : owner.get(s.id) ?? null,
    })).reverse(),
    opponents: opps,
    rules,
    rule: only,
    /** 1.9.4: what each pair wins together, and the players on trial. */
    pairs: pairs(shown, repo.weaponInfo(), team ? team.members.map((m) => m.id) : undefined),
    /** 1.9.5: what the team wins against each kind of team, and those of its players who are in the top 500. */
    against: (() => {
      const f = facing(shown, repo.weaponInfo());
      return { ...f, weapons: f.weapons.map((w) => ({ ...weapon(w), wr: w.wr })) };
    })(),
    top: topOfTeam(repo, accountId, team ? team.members.map((m) => m.id) : null),
    tried: team ? onTrial(repo, accountId, team.id).map((id) => ({ id, name: team.members.find((m) => m.id === id)?.name ?? "?", ...withWithout(rows, id) })) : [],
    roster: (team ? teamRoster(shown, team) : buildRoster(shown)).map((p) => ({ ...p, weapons: p.weapons.map(weapon) })),
    // Your side's profile by map and mode (1.3.8), never exact lineups.
    comps: (() => {
      const stages = new Map(repo.allMatches({ accountId, modes: ["private"] }).map((m) => [m.key, { stageId: m.stageId, stageName: m.stageName }]));
      return profilesByMap(shown, stages, repo.weaponInfo(), paintHeavy(repo.teamRows({ accountId })), SMALL_SAMPLE)
        .map((c) => ({ ...c, stageName: loc.name("stage", c.stageId, c.stageName), stageImg: loc.img("stage", c.stageId) }));
    })(),
  };
}

const tryKey = (acc: string) => `teamTry:${acc}`;
function trying(repo: Repo, acc: string): Record<string, string[]> {
  try {
    const v = JSON.parse(repo.getMeta(tryKey(acc)) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
const onTrial = (repo: Repo, acc: string, team: number) => trying(repo, acc)[team] ?? [];

/** Puts a player of a team on trial, or takes them off it. It stays in SPLATS: nothing of it is told anywhere. */
export function setTrial(repo: Repo, acc: string, teamId: number, id: string, on: boolean): boolean {
  const team = repo.teams(acc).find((t) => t.id === teamId), all = trying(repo, acc);
  if (!team?.members.some((m) => m.id === id)) return false;
  const rest = (all[teamId] ?? []).filter((x) => x !== id);
  repo.setMeta(tryKey(acc), JSON.stringify({ ...all, [teamId]: on ? [...rest, id].slice(-4) : rest }));
  return true;
}

/** The team's scrims with this player and without them; null when the team or the player is not known. */
export function playerInTeam(repo: Repo, accountId: string, teamId: number, id: string) {
  const all = load(repo, accountId), teams = spanTeams(repo, accountId), team = teams.find((t) => t.id === teamId), m = team?.members.find((x) => x.id === id);
  if (!team || !m) return null;
  return { id, name: m.name, on: onTrial(repo, accountId, teamId).includes(id), ...withWithout(teamSets(all, ownersOf(all.rows, teams), teamId).flatMap((s) => s.rows), id) };
}

/** A proposal as the page tells it. */
function told(p: Proposal) {
  const { era } = p, few = (l: { id: string; name: string }[]) => l.map((x) => ({ id: x.id, name: x.name }));
  return {
    id: p.id, kind: p.kind, name: p.name, teamId: "teamId" in p ? p.teamId : null, from: era.from, to: era.to, wins: era.wins, losses: era.losses, sets: era.sets.length, players: few(era.players.slice(0, 7)),
    why: p.kind === "roster" ? { tag: null, came: few(p.came), gone: few(p.gone), gapDays: 0 } : era.why ? { tag: era.why.tag, came: few(era.why.came), gone: few(era.why.gone), gapDays: era.why.gapDays } : null,
  };
}

/** The player's answer to a proposal: `yes` opens its page (or completes the roster), else it is not made again. */
export function answerNews(repo: Repo, accountId: string, b: { id: string; yes: boolean; name?: string; event?: string }): { id: number | null } | null {
  const all = load(repo, accountId), found = findTeams(all.sets), p = proposals(found, all.rows, spanTeams(repo, accountId), new Set()).find((x) => x.id === b.id);
  if (!p) return null;
  if (!b.yes) refuse(repo, accountId, p.id);
  return { id: b.yes ? accept(repo, accountId, found, p, { name: b.name ?? eraName(p.era), event: b.event }) : null };
}

/** Checks and completes a team sent by the page: a name, an optional event, members as player ids, subs among them. */
export function readTeam(repo: Repo, accountId: string, raw: Record<string, unknown>) {
  const name = String(raw.name ?? "").trim().slice(0, 40);
  if (!name) return null;
  const event = String(raw.event ?? "").trim().slice(0, 60) || null;
  const ids = Array.isArray(raw.members) ? [...new Set(raw.members.map(String))].slice(0, 30) : [];
  const subs = new Set(Array.isArray(raw.subs) ? raw.subs.map(String) : []);
  const members = ids.map((id) => {
    const seen = repo.playerRows(accountId, id)[0];
    const [n, tag] = id.startsWith("n:") ? id.slice(2).split("#") : ["", ""];
    return { id, name: seen?.name ?? (n || id), nameId: seen?.nameId ?? (tag || null), sub: subs.has(id) };
  });
  return { name, event, members };
}

export function setPayload(repo: Repo, accountId: string, id: string, loc: Localizer, patches: Patch[] = []) {
  const all = load(repo, accountId);
  const { sets, opponents } = all;
  const set = sets.find((s) => s.id === id);
  if (!set) return null;
  const opp = opponents.find((o) => o.sets.includes(id))!;
  const keys = new Set(set.matches.map((m) => m.key));
  const own = repo.allMatches({ accountId, modes: ["private"] }).filter((m) => keys.has(m.key)), rows = own.map((m) => withReplay(localizeRow(m, loc), patches));
  const { players } = setReport(set);
  const { rows: _rows, ...summary } = set;
  const teams = spanTeams(repo, accountId);
  const owners = ownersOf(all.rows, teams);
  const mine = teams.find((t) => t.id === setOwner(set, owners));
  return {
    ...summary,
    /** Your team that played it, when it is one of yours. */
    team: mine ? { id: mine.id, name: mine.name } : null,
    opponent: { id: opp.id, name: nameOf(names(repo, accountId), opp), lead: opp.players[0]?.name ?? "?" },
    matches: rows,
    /** 1.9.5: what the report for the coach adds. */
    report: reportOf(repo, accountId, all.rows, set, own),
    players: players.map((p) => ({
      ...p,
      weapons: p.weapons.map((w) => ({ ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId) })),
    })),
  };
}

/** The opposing teams met, the last one first, and the lines of their players in the matches against you. */
export function opponentsNamed(repo: Repo, accountId: string) {
  const { sets, opponents } = load(repo, accountId), nm = names(repo, accountId);
  return {
    list: opponents.map((o) => ({ id: o.id, name: nameOf(nm, o), lead: o.players[0]?.name ?? "?", matches: o.matchWins + o.matchLosses, sets: o.sets })),
    rowsOf: (id: string) => {
      const own = new Set(opponents.find((o) => o.id === id)?.sets ?? []);
      return sets.filter((s) => own.has(s.id)).flatMap((s) => s.rows).filter((r) => r.team !== "mine");
    },
  };
}

/** false when no opponent team has this id. */
export function nameOpponent(repo: Repo, accountId: string, id: string, name: string): boolean {
  const team = load(repo, accountId).opponents.find((o) => o.id === id);
  if (!team) return false;
  repo.setMeta(namesKey(accountId), JSON.stringify(nameTeam(names(repo, accountId), team, name)));
  return true;
}

/**
 * Before playing them again: the weapons their players use, your record per map and mode against them, and how
 * each player of your side does against them (win %, per-minute stats). null when no opponent has this id.
 */
export function opponentSheet(repo: Repo, accountId: string, id: string, loc: Localizer) {
  const { sets, opponents } = load(repo, accountId);
  const o = opponents.find((x) => x.id === id);
  if (!o) return null;
  const ss = sets.filter((s) => o.sets.includes(s.id));
  const rows = ss.flatMap((s) => s.rows);
  const keys = new Set(rows.map((r) => r.key));
  const info = new Map(repo.allMatches({ accountId, modes: ["private"] }).filter((m) => keys.has(m.key)).map((m) => [m.key, m]));
  const outcome = new Map(rows.filter((r) => r.isSelf).map((r) => [r.key, r.outcome]));

  const weapons = new Map<string, { weaponId: string; weaponName: string; n: number; players: Set<string> }>();
  for (const r of rows.filter((r) => r.team !== "mine")) {
    const w = weapons.get(r.weaponId) ?? { weaponId: r.weaponId, weaponName: r.weaponName, n: 0, players: new Set() };
    w.n++;
    w.players.add(r.name);
    weapons.set(r.weaponId, w);
  }
  const maps = new Map<string, { stageId: string; stageName: string; rule: string; outcomes: { outcome: Outcome }[] }>();
  for (const [key, out] of outcome) {
    const m = info.get(key);
    if (!m) continue;
    const k = `${m.stageId}|${m.rule}`;
    const e = maps.get(k) ?? { stageId: m.stageId, stageName: m.stageName, rule: m.rule, outcomes: [] };
    e.outcomes.push({ outcome: out });
    maps.set(k, e);
  }
  const mine = new Map<string, { id: string; name: string; isSelf: boolean; rows: TeamRow[] }>();
  for (const r of rows.filter((r) => r.team === "mine")) {
    const pid = r.uid ?? `n:${r.name}#${r.nameId ?? ""}`;
    const p = mine.get(pid) ?? { id: pid, name: r.name, isSelf: r.isSelf, rows: [] };
    p.rows.push(r);
    mine.set(pid, p);
  }
  const avg = (rs: TeamRow[]) => {
    const ok = rs.filter((r) => r.durationSec >= MIN_DURATION_SEC && r.kills != null);
    const min = ok.reduce((a, r) => a + r.durationSec / 60, 0);
    const sum = (f: (r: TeamRow) => number) => ok.reduce((a, r) => a + f(r), 0) / (min || 1);
    return { kills: sum((r) => r.kills ?? 0), assists: sum((r) => r.assists ?? 0), deaths: sum((r) => r.deaths ?? 0), specials: sum((r) => r.specials ?? 0) };
  };
  const all = [...outcome.values()].map((x) => ({ outcome: x }));
  return {
    id: o.id,
    name: nameOf(names(repo, accountId), o),
    lead: o.players[0]?.name ?? "?",
    theirPlayers: o.players,
    sets: ss.map((s) => ({ id: s.id, start: s.start, wins: s.wins, losses: s.losses, format: s.format, result: s.result })).reverse(),
    matches: { wins: all.filter((x) => x.outcome === "win").length, losses: all.filter((x) => x.outcome === "loss").length },
    weapons: [...weapons.values()].sort((a, b) => b.n - a.n).slice(0, 12).map((w) => ({
      weaponId: w.weaponId, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
      n: w.n, players: [...w.players],
    })),
    maps: [...maps.values()].map((m) => ({
      stageId: m.stageId, stageName: loc.name("stage", m.stageId, m.stageName), stageImg: loc.img("stage", m.stageId), rule: m.rule,
      wr: winRate(m.outcomes),
    })).sort((a, b) => b.wr.n - a.wr.n),
    players: [...mine.values()].map((p) => ({
      id: p.id, name: p.name, isSelf: p.isSelf, wr: winRate(p.rows.map((r) => ({ outcome: outcome.get(r.key) ?? r.outcome }))),
      perMin: avg(p.rows),
    })).sort((a, b) => b.wr.n - a.wr.n),
  };
}
