// Medals (1.3.7): the game gives up to 3 per match, named in the language SplatNet answered in. Two kinds
// matter here: the objective ones (the Rainmaker carried longest, #1 Score Booster in Tower, Clam Blitz or
// Rainmaker, #1 Splat Zone Guard) and the first splat of the match. Only presences count: a match without a
// medal says nothing, since 3 medals go to 8 players.
import type { Award, MatchRow, Rule } from "../types.ts";
import { winRate, type WinRate } from "./stats.ts";

const OBJECTIVE = new Set(["GachihokoHold", "GachiyaguraInvasion", "GachiasariInvasion", "GachihokoInvasion", "GachiareaFrontHold"]);
const FIRST_SPLAT = "FirstSplat";
const RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];

/** Name → award id, from the medal names of every language loaded ({ id: name } each). */
export function awardDict(tables: Record<string, string>[]): Map<string, string> {
  const d = new Map<string, string>();
  for (const t of tables) for (const [id, name] of Object.entries(t)) if (typeof name === "string") d.set(name.trim(), id);
  return d;
}

/** The game's id prefix of each ranked mode's medals. */
const MODE_PREFIX: Partial<Record<string, string>> = { zones: "Gachiarea", tower: "Gachiyagura", rainmaker: "Gachihoko", clams: "Gachiasari" };

/**
 * The medal of the match's own mode (1.3.8). Most languages give the Score Booster and Record-Score medals one
 * name for Tower, Rainmaker and Clams, so a name alone can point at another mode's medal; a language that names
 * them apart (Russian) would then show another mode's name. `known` says which ids the target language has.
 */
export function awardForRule(id: string, rule: string | null | undefined, known: (id: string) => boolean): string {
  const m = /^(Gachiarea|Gachiyagura|Gachihoko|Gachiasari)(.*)$/.exec(id);
  const prefix = rule ? MODE_PREFIX[rule] : undefined;
  if (!m || !prefix || m[1] === prefix) return id;
  return known(prefix + m[2]) ? prefix + m[2] : id;
}

/** What a medal stands for here: "objective", "firstKo", or null for the others and unknown ones. */
export function medalKind(id: string | null | undefined): "objective" | "firstKo" | null {
  return !id ? null : OBJECTIVE.has(id) ? "objective" : id === FIRST_SPLAT ? "firstKo" : null;
}

/** The ids of a match's medals that matter: objective, first splat. Unknown names count for nothing. */
export function medalsOf(awards: Award[], dict: Map<string, string>): { objective: boolean; firstKo: boolean } {
  const ids = awards.map((a) => dict.get(a.name.trim())).filter((x): x is string => !!x);
  return { objective: ids.some((id) => OBJECTIVE.has(id)), firstKo: ids.includes(FIRST_SPLAT) };
}

export type MedalSummary = {
  /** Win % of the matches where you made the first splat, and over all the matches given. */
  firstKo: WinRate;
  overall: WinRate;
  /** Per ranked rule played: matches, and how many earned an objective medal. */
  objective: { rule: Rule; matches: number; with: number }[];
};

export function medalSummary(rows: MatchRow[], dict: Map<string, string>): MedalSummary {
  const tagged = rows.map((r) => ({ r, m: medalsOf(r.awards ?? [], dict) }));
  return {
    firstKo: winRate(tagged.filter((x) => x.m.firstKo).map((x) => x.r)),
    overall: winRate(rows),
    objective: RULES.map((rule) => {
      const on = tagged.filter((x) => x.r.rule === rule);
      return { rule, matches: on.length, with: on.filter((x) => x.m.objective).length };
    }).filter((x) => x.matches > 0),
  };
}
