// What the Team (captain mode) screens receive, names in the app language.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { localizeRow } from "../analyze/localize_payload.ts";
import { buildRoster, buildSets, groupOpponents, nameOf, nameTeam, setReport, teamOfSet, type TeamNames } from "./sets.ts";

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

/** All private battles, or only the sets of one of your teams (teamId). null when that team does not exist. */
export function teamPayload(repo: Repo, accountId: string, loc: Localizer, teamId: number | null = null) {
  const all = load(repo, accountId);
  const teams = repo.teams(accountId);
  const owner = new Map(all.sets.map((s) => [s.id, teamOfSet(s, teams.map((t) => ({ id: t.id, members: t.members.map((m) => m.id) })))]));
  const team = teamId == null ? null : teams.find((t) => t.id === teamId) ?? undefined;
  if (team === undefined) return null;
  const sets = team ? all.sets.filter((s) => owner.get(s.id) === team.id) : all.sets;
  const rows = team ? sets.flatMap((s) => s.rows) : all.rows;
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
    const ss = all.sets.filter((s) => owner.get(s.id) === id);
    return { sets: ss.length, wins: ss.filter((s) => s.result === "win").length, losses: ss.filter((s) => s.result === "loss").length };
  };
  return {
    team,
    teams: teams.map((t) => ({ ...t, ...record(t.id) })),
    /** Everyone who played on your side in private battles: the pool to build a team from. */
    pool: buildRoster(all.rows).filter((p) => !p.isSelf).map((p) => ({ id: p.id, name: p.name, nameId: p.nameId, matches: p.matches })),
    totals: {
      sets: { wins: count("win"), losses: count("loss"), draws: count("draw") },
      matches: { wins: sets.reduce((a, s) => a + s.wins, 0), losses: sets.reduce((a, s) => a + s.losses, 0) },
    },
    sets: sets.map(({ rows: _rows, mine: _mine, theirs: _theirs, ...s }) => ({
      ...s, opponent: oppOf.get(s.id)!, team: owner.get(s.id) ?? null,
    })).reverse(),
    opponents: opps,
    roster: buildRoster(rows).map((p) => ({ ...p, weapons: p.weapons.map(weapon) })),
  };
}

/** Checks and completes a team sent by the page: a name, an optional event, members as player ids. */
export function readTeam(repo: Repo, accountId: string, raw: Record<string, unknown>) {
  const name = String(raw.name ?? "").trim().slice(0, 40);
  if (!name) return null;
  const event = String(raw.event ?? "").trim().slice(0, 60) || null;
  const ids = Array.isArray(raw.members) ? [...new Set(raw.members.map(String))].slice(0, 30) : [];
  const members = ids.map((id) => {
    const seen = repo.playerRows(accountId, id)[0];
    const [n, tag] = id.startsWith("n:") ? id.slice(2).split("#") : ["", ""];
    return { id, name: seen?.name ?? (n || id), nameId: seen?.nameId ?? (tag || null) };
  });
  return { name, event, members };
}

export function setPayload(repo: Repo, accountId: string, id: string, loc: Localizer) {
  const { sets, opponents } = load(repo, accountId);
  const set = sets.find((s) => s.id === id);
  if (!set) return null;
  const opp = opponents.find((o) => o.sets.includes(id))!;
  const keys = new Set(set.matches.map((m) => m.key));
  const rows = repo.allMatches({ accountId, modes: ["private"] }).filter((m) => keys.has(m.key)).map((m) => localizeRow(m, loc));
  const { players } = setReport(set);
  const { rows: _rows, ...summary } = set;
  return {
    ...summary,
    opponent: { id: opp.id, name: nameOf(names(repo, accountId), opp), lead: opp.players[0]?.name ?? "?" },
    matches: rows,
    players: players.map((p) => ({
      ...p,
      weapons: p.weapons.map((w) => ({ ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId) })),
    })),
  };
}

/** false when no opponent team has this id. */
export function nameOpponent(repo: Repo, accountId: string, id: string, name: string): boolean {
  const team = load(repo, accountId).opponents.find((o) => o.id === id);
  if (!team) return false;
  repo.setMeta(namesKey(accountId), JSON.stringify(nameTeam(names(repo, accountId), team, name)));
  return true;
}
