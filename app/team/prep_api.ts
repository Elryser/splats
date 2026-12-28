// Getting ready for a set (1.5, captain mode): the maps of the tournament, how your team did on each in private
// battles, and what the chosen opponent did and played against you. The advice itself is drawn by the page
// (ui/js/set_prep.js), so what it says and what it shows cannot differ.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { stageList, versusTwin } from "../lexicon/stages.ts";
import { winRate } from "../analyze/stats.ts";
import type { Rule } from "../types.ts";
import { opponentsNamed, teamMatchKeys } from "./team_api.ts";
import { weakPoints } from "./scrim_report.ts";
import { plainName, teamsWatched, watchedTeam } from "../film/watched_sets.ts";

const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];
const BEST_OF = [3, 5, 7, 9];
const prepKey = (acc: string) => `prep:${acc}`;

/** The maps drawn for the scrim (1.9.5), when, and what became of each when the player says it before SplatNet does. */
export type Run = { at: string; list: string[]; done: Record<string, "win" | "loss"> };
const MAX_RUN = 15, RUN_MS = 10 * 3600_000;
const isCell = (x: unknown): x is string => typeof x === "string" && x.length < 120 && RULES.includes(x.split("|")[0] as Rule) && !!x.split("|")[1];
function cleanRun(raw: unknown, at: string | null): Run | null {
  const v = raw as { list?: unknown; done?: unknown; at?: unknown } | null, list = Array.isArray(v?.list) ? [...new Set(v.list.filter(isCell))].slice(0, MAX_RUN) : [], when = at ?? (typeof v?.at === "string" && Number.isFinite(Date.parse(v.at)) ? v.at : null);
  if (!list.length || !when) return null;
  const done = Object.fromEntries(Object.entries(v?.done && typeof v.done === "object" ? v.done : {}).filter(([k, o]) => list.includes(k) && (o === "win" || o === "loss"))) as Run["done"];
  return { at: when, list, done };
}

/** The tournament's maps as "rule|stageId", and the best of. */
export function readPrep(repo: Repo, accountId: string): { maps: string[]; bo: number; run: Run | null } {
  try {
    const v = JSON.parse(repo.getMeta(prepKey(accountId)) ?? "{}");
    return { maps: Array.isArray(v?.maps) ? v.maps.filter((x: unknown) => typeof x === "string") : [], bo: BEST_OF.includes(v?.bo) ? v.bo : 5, run: cleanRun(v?.run, null) };
  } catch {
    return { maps: [], bo: 5, run: null };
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
  // A new draw starts now; one line changed or a result said by hand keep the same scrim going.
  const run = raw.run === undefined ? cur.run : raw.run === null ? null : cleanRun(raw.run, raw.start === true || !cur.run ? new Date().toISOString() : cur.run.at);
  repo.setMeta(prepKey(accountId), JSON.stringify({ maps, bo: BEST_OF.includes(raw.bo as number) ? raw.bo : cur.bo, run }));
}

/** null when the team does not exist. With no map chosen, every map and rule already played counts. */
export function prepPayload(repo: Repo, accountId: string, loc: Localizer, o: { team: number | null; opponent: string | null }) {
  const keys = o.team ? teamMatchKeys(repo, accountId, o.team) : null;
  if (o.team && !keys) return null;
  const ranked = repo.allMatches({ accountId, modes: ["private"] }).filter((m) => RULES.includes(m.rule));
  const mine = keys ? ranked.filter((m) => keys.has(m.key)) : ranked;
  const { list, rowsOf } = opponentsNamed(repo, accountId);
  const opp = list.find((x) => x.id === o.opponent) ?? null;
  // Teams met on a stream only (1.9.5): their films say as much, without a match against them. Yours are not among them.
  const own = new Set([...repo.teams(accountId).map((x) => x.name), ...list.map((x) => x.name ?? "")].map(plainName)), elsewhere = teamsWatched(repo, accountId).filter((x) => !own.has(plainName(x.name))).map((x) => ({ id: `w:${plainName(x.name)}`, name: x.name, lead: x.name, matches: 0, seen: x.matches }));
  const other = opp ? null : elsewhere.find((x) => x.id === o.opponent) ?? null, name = opp?.name ?? other?.name, seenOn = name ? watchedTeam(repo, accountId, name) : null;
  const watched = seenOn && { films: seenOn.films, wins: seenOn.wins, weak: seenOn.weak, good: seenOn.good, rules: seenOn.rules, weapons: seenOn.weapons.slice(0, 6).map((w) => ({ weaponId: w.id, weaponName: loc.name("weapon", w.id, ""), weaponImg: loc.img("weapon", w.id), n: w.n })) };
  const theirs = opp ? rowsOf(opp.id) : [];
  const vsKeys = new Set(theirs.map((r) => r.key));
  const vs = ranked.filter((m) => vsKeys.has(m.key));

  const { maps, bo } = prepFor(repo, accountId, loc), { run } = readPrep(repo, accountId), all = stageList(repo, accountId, loc), names = new Map(all.map((s) => [s.id, s.name]));
  // What was played since the draw: SPLATS ticks the maps by itself as SplatNet gives them.
  const since = run ? Date.parse(run.at) : 0, played = run ? ranked.filter((m) => Date.parse(m.playedAt) >= since && Date.parse(m.playedAt) < since + RUN_MS && (m.outcome === "win" || m.outcome === "loss")).map((m) => ({ key: `${m.rule}|${m.stageId}`, outcome: m.outcome as "win" | "loss", match: m.key })) : [];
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
    maps, bo, bestOf: BEST_OF, rules: RULES, avg: winRate(mine), cells, run: run && { ...run, played },
    stages: all.map((s) => stage(s.id)),
    opponents: [...list.map(({ id, name, lead, matches }) => ({ id, name, lead, matches })), ...elsewhere],
    opponent: opp
      ? {
        id: opp.id, name: opp.name, lead: opp.lead, matches: vsKeys.size, wins: winRate(vs).wins, losses: winRate(vs).losses,
        weapons: [...seen.values()].map((w) => ({ weaponId: w.weaponId, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId), n: w.matches.size }))
          .sort((a, b) => b.n - a.n || a.weaponName.localeCompare(b.weaponName)).slice(0, 6),
        /** 1.9.5: what the films of the matches against them showed, to make use of. */
        weak: weakPoints(repo, accountId, vs), watched,
      }
      : other ? { id: other.id, name: other.name, lead: other.lead, matches: 0, wins: 0, losses: 0, weapons: [], weak: { films: 0, found: [] }, watched } : null,
  };
}
