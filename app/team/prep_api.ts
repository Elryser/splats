// Getting ready for a set (1.5, captain mode): the maps of the tournament, how your team did on each in private
// battles, and what the chosen opponent did and played against you. The advice itself is drawn by the page
// (ui/js/set_prep.js), so what it says and what it shows cannot differ.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { stageList, versusTwin } from "../lexicon/stages.ts";
import { winRate } from "../analyze/stats.ts";
import type { Rule } from "../types.ts";
import { opponentsNamed, teamMatchKeys } from "./team_api.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];
const BEST_OF = [3, 5, 7, 9];
const prepKey = (acc: string) => `prep:${acc}`;

/** The tournament's maps as "rule|stageId", and the best of. */
export function readPrep(repo: Repo, accountId: string): { maps: string[]; bo: number } {
  try {
    const v = JSON.parse(repo.getMeta(prepKey(accountId)) ?? "{}");
    return { maps: Array.isArray(v?.maps) ? v.maps.filter((x: unknown) => typeof x === "string") : [], bo: BEST_OF.includes(v?.bo) ? v.bo : 5 };
  } catch {
    return { maps: [], bo: 5 };
  }
}

/** The same, without the maps of Salmon Run that could be ticked before 1.7. */
export function prepFor(repo: Repo, accountId: string, loc: Localizer): { maps: string[]; bo: number } {
  const { maps, bo } = readPrep(repo, accountId);
  return { maps: [...new Set(maps.flatMap((k) => {
    const i = k.indexOf("|"), id = versusTwin(loc, k.slice(i + 1));
    return id ? [`${k.slice(0, i)}|${id}`] : [];
  }))], bo };
}

export function savePrep(repo: Repo, accountId: string, raw: Record<string, unknown>): void {
  const cur = readPrep(repo, accountId);
  const maps = Array.isArray(raw.maps)
    ? [...new Set(raw.maps.map(String))].filter((x) => x.length < 120 && RULES.includes(x.split("|")[0] as Rule) && !!x.split("|")[1]).slice(0, 120)
    : cur.maps;
  repo.setMeta(prepKey(accountId), JSON.stringify({ maps, bo: BEST_OF.includes(raw.bo as number) ? raw.bo : cur.bo }));
}

/** null when the team does not exist. With no map chosen, every map and rule already played counts. */
export function prepPayload(repo: Repo, accountId: string, loc: Localizer, o: { team: number | null; opponent: string | null }) {
  const keys = o.team ? teamMatchKeys(repo, accountId, o.team) : null;
  if (o.team && !keys) return null;
  const ranked = repo.allMatches({ accountId, modes: ["private"] }).filter((m) => RULES.includes(m.rule));
  const mine = keys ? ranked.filter((m) => keys.has(m.key)) : ranked;
  const { list, rowsOf } = opponentsNamed(repo, accountId);
  const opp = list.find((x) => x.id === o.opponent) ?? null;
  const theirs = opp ? rowsOf(opp.id) : [];
  const vsKeys = new Set(theirs.map((r) => r.key));
  const vs = ranked.filter((m) => vsKeys.has(m.key));

  const { maps, bo } = prepFor(repo, accountId, loc), all = stageList(repo, accountId, loc), names = new Map(all.map((s) => [s.id, s.name]));
  const stage = (id: string) => ({ stageId: id, stageName: names.get(id) ?? loc.name("stage", id, id), stageImg: loc.img("stage", id) });
  const wanted = maps.length ? maps : [...new Set([...mine, ...vs].map((m) => `${m.rule}|${m.stageId}`))];
  const cells = wanted.map((k) => {
    const [rule, id] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
    const on = (l: typeof ranked) => winRate(l.filter((m) => m.rule === rule && m.stageId === id));
    const v = on(vs);
    return { rule, ...stage(id), wr: on(mine), vs: { wins: v.wins, losses: v.losses } };
  });
  const seen = new Map<string, { weaponId: string; weaponName: string; matches: Set<string> }>();
  for (const r of theirs) {
    const w = seen.get(r.weaponId) ?? { weaponId: r.weaponId, weaponName: r.weaponName, matches: new Set<string>() };
    w.matches.add(r.key);
    seen.set(r.weaponId, w);
  }
  return {
    maps, bo, bestOf: BEST_OF, rules: RULES, avg: winRate(mine), cells,
    stages: all.map((s) => stage(s.id)),
    opponents: list.map(({ id, name, lead, matches }) => ({ id, name, lead, matches })),
    opponent: opp
      ? {
        id: opp.id, name: opp.name, lead: opp.lead, matches: vsKeys.size, wins: winRate(vs).wins, losses: winRate(vs).losses,
        weapons: [...seen.values()].map((w) => ({ weaponId: w.weaponId, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId), n: w.matches.size }))
          .sort((a, b) => b.n - a.n || a.weaponName.localeCompare(b.weaponName)).slice(0, 6),
      }
      : null,
  };
}
