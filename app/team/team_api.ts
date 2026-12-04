// What the Team (captain mode) screens receive, names in the app language.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { localizeRow } from "../analyze/localize_payload.ts";
import { buildRoster, buildSets, groupOpponents, nameOf, nameTeam, setReport, type TeamNames } from "./sets.ts";

const namesKey = (acc: string) => `teamNames:${acc}`;
const myNameKey = (acc: string) => `teamName:${acc}`;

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

export function teamPayload(repo: Repo, accountId: string, loc: Localizer) {
  const { rows, sets, opponents } = load(repo, accountId);
  const nm = names(repo, accountId);
  const oppOf = new Map<string, { id: string; name: string | null; lead: string }>();
  const opps = opponents.map((o) => {
    const v = { ...o, name: nameOf(nm, o), lead: o.players[0]?.name ?? "?" };
    for (const s of o.sets) oppOf.set(s, { id: v.id, name: v.name, lead: v.lead });
    return v;
  });
  const weapon = (w: { weaponId: string; weaponName: string }) => ({
    ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
  });
  const count = (r: "win" | "loss" | "draw") => sets.filter((s) => s.result === r).length;
  return {
    name: repo.getMeta(myNameKey(accountId)),
    totals: {
      sets: { wins: count("win"), losses: count("loss"), draws: count("draw") },
      matches: { wins: sets.reduce((a, s) => a + s.wins, 0), losses: sets.reduce((a, s) => a + s.losses, 0) },
    },
    sets: sets.map(({ rows: _rows, mine: _mine, theirs: _theirs, ...s }) => ({ ...s, opponent: oppOf.get(s.id)! })).reverse(),
    opponents: opps,
    roster: buildRoster(rows).map((p) => ({ ...p, weapons: p.weapons.map(weapon) })),
  };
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

export function nameMyTeam(repo: Repo, accountId: string, name: string) {
  const clean = name.trim().slice(0, 40);
  if (clean) repo.setMeta(myNameKey(accountId), clean);
  else repo.deleteMeta(myNameKey(accountId));
}
