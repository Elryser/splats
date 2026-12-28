// The players of your teams in the X Ranking's top 500 (1.9.5). SPLATS reads that list once a day already, for its own pages: nothing
// more is asked of Nintendo. What is kept: each player's rank in each mode, the one of the time before, and the best of the season.
import type { Repo } from "../db/repo.ts";
import type { RankedRule, XRegion } from "../collect/records.ts";
import { type CrownIndex, crownKey } from "../analyze/crowns.ts";
import type { Alert } from "../coach/stoploss.ts";
import type { AppLang } from "../lang.ts";
import { msg, ruleName } from "../coach/messages.ts";
import { spanTeams } from "./era_api.ts";

/** `r`: the rank; `p`: the X Power; `was`: the rank at the reading before, null when they were not in it; `best`: of the season. */
export type TopLine = { r: number; p: number | null; was: number | null; best: number };
type Ranks = Partial<Record<RankedRule, TopLine>>;
export type TeamTop = { season: string; seasonName: string; region: XRegion; at: string; players: Record<string, Ranks> };
export type Person = { id: string; name: string; nameId: string | null; isSelf?: boolean };
export type Entered = { id: string; name: string; rule: RankedRule; rank: number; power: number | null };

const topKey = (acc: string) => `teamTop:${acc}`;
export function readTeamTop(repo: Repo, acc: string): TeamTop | null {
  try {
    const v = JSON.parse(repo.getMeta(topKey(acc)) ?? "null");
    return v && typeof v === "object" && v.players ? v : null;
  } catch {
    return null;
  }
}

/** The new state after a reading, and who has just come in. Nobody is announced on the very first reading: they were there already. */
export function rollTeamTop(old: TeamTop | null, idx: CrownIndex, people: Person[]): { state: TeamTop; entered: Entered[] } {
  const same = old?.season === idx.seasonId && old.region === idx.region ? old : null, players: TeamTop["players"] = {}, entered: Entered[] = [];
  for (const p of people) {
    const found = idx.players[crownKey(p.name, p.nameId)] ?? [], before = same?.players[p.id] ?? {}, now: Ranks = {};
    for (const [rule, r, power] of found) {
      const b = before[rule];
      // Out and back in the same season: the best rank stays.
      now[rule] = { r, p: power, was: b && b.r > 0 ? b.r : null, best: Math.min(r, b?.best ?? r) };
      if (old && !p.isSelf && !(b && b.r > 0)) entered.push({ id: p.id, name: p.name, rule, rank: r, power });
    }
    // Not in it any more: rank 0, so that a return is told, and the best is not lost.
    for (const [rule, b] of Object.entries(before) as [RankedRule, TopLine][]) if (!now[rule]) now[rule] = { r: 0, p: null, was: b.r || null, best: b.best };
    if (Object.keys(now).length) players[p.id] = now;
  }
  return { state: { season: idx.seasonId, seasonName: idx.seasonName, region: idx.region, at: idx.at, players }, entered };
}

/** Everybody of the teams still going, once each, then the player. */
export function peopleOf(repo: Repo, acc: string): Person[] {
  const out = new Map<string, Person>(), a = repo.listAccounts().find((x) => x.id === acc);
  for (const t of spanTeams(repo, acc)) if (!t.until) for (const m of t.members) out.set(m.id, { id: m.id, name: m.name, nameId: m.nameId });
  if (a) out.set("me", { id: "me", name: a.name, nameId: a.nameId, isSelf: true });
  return [...out.values()];
}

/** After a reading of the top 500: what is kept, and one notice per player who has just come in. */
export function followTeamTop(repo: Repo, acc: string, idx: CrownIndex, lang: AppLang): Alert[] {
  const { state, entered } = rollTeamTop(readTeamTop(repo, acc), idx, peopleOf(repo, acc));
  repo.setMeta(topKey(acc), JSON.stringify(state));
  return entered.map((e) => ({
    key: `teamtop:${state.season}:${e.id}:${e.rule}`,
    title: msg(lang, "teamTopTitle", { name: e.name }),
    body: msg(lang, e.power === null ? "teamTopBodyShort" : "teamTopBody", { rule: ruleName(lang, e.rule), rank: e.rank, power: e.power === null ? "" : e.power.toLocaleString(lang, { maximumFractionDigits: 1 }) }),
  }));
}

/** What the Team page shows: the players of a team (or of all of them) who are in it, the best first; null before the first reading. */
export function topOfTeam(repo: Repo, acc: string, members: string[] | null) {
  const s = readTeamTop(repo, acc);
  if (!s) return null;
  const list = peopleOf(repo, acc).filter((p) => p.isSelf || !members || members.includes(p.id)).flatMap((p) => {
    const ranks = (Object.entries(s.players[p.id] ?? {}) as [RankedRule, TopLine][]).filter(([, l]) => l.r > 0).map(([rule, l]) => ({ rule, ...l })).sort((a, b) => a.r - b.r);
    return ranks.length ? [{ id: p.id, name: p.name, isSelf: !!p.isSelf, ranks }] : [];
  }).sort((a, b) => a.ranks[0].r - b.ranks[0].r);
  return { at: s.at, seasonName: s.seasonName, region: s.region, list };
}
